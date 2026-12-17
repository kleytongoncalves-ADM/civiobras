import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { exigir, pode, SemPermissao } from "./permissoes";
import type { Ator } from "./obras";
import { obraVisivel } from "./imoveis";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

export type TipoOS = "manutencao" | "execucao";
export const ROTULO_TIPO_OS: Record<TipoOS, string> = { manutencao: "Manutenção interna", execucao: "Execução por contrato" };
export const AJUDA_TIPO_OS: Record<TipoOS, string> = {
  manutencao: "Pedido de reparo ou serviço feito pela equipe própria, sem contrato.",
  execucao: "Autoriza a contratada a executar um serviço dentro de um contrato vigente.",
};
export type SituacaoOS = "aberta" | "em_andamento" | "concluida" | "cancelada";
export const ROTULO_SITUACAO_OS: Record<SituacaoOS, string> = { aberta: "Aberta", em_andamento: "Em andamento", concluida: "Concluída", cancelada: "Cancelada" };
export type PrioridadeOS = "baixa" | "normal" | "alta" | "urgente";
export const ROTULO_PRIORIDADE_OS: Record<PrioridadeOS, string> = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente" };

export const rotuloOS = (o: { numero: number; ano: number }) => `OS ${String(o.numero).padStart(3, "0")}/${o.ano}`;

export type OrdemServico = {
  id: string; numero: number; ano: number; tipo: TipoOS; titulo: string; descricao: string | null; solicitante: string | null;
  imovelId: string | null; imovelNome: string | null; obraId: string | null; obraCodigo: string | null; obraNome: string | null;
  contratoId: string | null; contratoNumero: string | null; veiculoId: string | null; veiculoPlaca: string | null;
  responsavelId: string | null; responsavelNome: string | null; prazo: string | null; prioridade: PrioridadeOS; situacao: SituacaoOS;
  conclusao: string | null; concluidaEm: Date | null; motivoCancelamento: string | null; criadoEm: Date; criadoPor: string | null; atrasada: boolean;
};

const COLUNAS = `s.id, s.numero, s.ano, s.tipo, s.titulo, s.descricao, s.solicitante, coalesce(s.imovel_id, b.imovel_id) as "imovelId", i.nome as "imovelNome",
  s.obra_id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome", s.contrato_id as "contratoId", k.numero as "contratoNumero",
  s.veiculo_id as "veiculoId", v.placa as "veiculoPlaca", s.responsavel_id as "responsavelId", r.nome as "responsavelNome",
  to_char(s.prazo, 'YYYY-MM-DD') as prazo, s.prioridade, s.situacao, s.conclusao, s.concluida_em as "concluidaEm",
  s.motivo_cancelamento as "motivoCancelamento", s.criado_em as "criadoEm", cu.nome as "criadoPor",
  (s.situacao in ('aberta', 'em_andamento') and s.prazo < hoje_local()) as atrasada`;
// O imóvel da ordem é o dela ou, quando ela só tem a obra, o imóvel a que a obra foi vinculada depois.
const DE = `from ordem_servico s left join obra b on b.id = s.obra_id left join imovel i on i.id = coalesce(s.imovel_id, b.imovel_id) left join contrato k on k.id = s.contrato_id
  left join veiculo v on v.id = s.veiculo_id left join usuario r on r.id = s.responsavel_id left join usuario cu on cu.id = s.criado_por`;

function exigirVer(a: Ator) {
  if (!pode(a, "os.ver")) throw new SemPermissao("Seu perfil não consulta ordens de serviço.");
}

/** OS de obra segue o acesso à obra; as demais (só imóvel ou veículo) ficam visíveis a quem consulta OS. */
function visivel(a: Ator, n: number) {
  const ob = obraVisivel(a, "b", n);
  return { sql: `(s.obra_id is null or ${ob.sql})`, params: ob.params };
}

export type FiltrosOS = { imovel?: string; obra?: string; veiculo?: string; situacao?: string; tipo?: string; abertas?: boolean };

export async function listarOrdensServico(a: Ator, f: FiltrosOS = {}): Promise<OrdemServico[]> {
  exigirVer(a);
  return comContexto(ctx(a), async (c) => {
    const v = visivel(a, 1);
    const p: unknown[] = [...v.params]; const cond = [v.sql];
    if (uuid(f.imovel)) { p.push(f.imovel); cond.push(`coalesce(s.imovel_id, b.imovel_id) = $${p.length}`); }
    if (uuid(f.obra)) { p.push(f.obra); cond.push(`s.obra_id = $${p.length}`); }
    if (uuid(f.veiculo)) { p.push(f.veiculo); cond.push(`s.veiculo_id = $${p.length}`); }
    if (f.situacao && f.situacao in ROTULO_SITUACAO_OS) { p.push(f.situacao); cond.push(`s.situacao = $${p.length}`); }
    if (f.tipo && f.tipo in ROTULO_TIPO_OS) { p.push(f.tipo); cond.push(`s.tipo = $${p.length}`); }
    if (f.abertas) cond.push("s.situacao in ('aberta', 'em_andamento')");
    return (await c.query(
      `select ${COLUNAS} ${DE} where ${cond.join(" and ")}
        order by s.situacao in ('concluida', 'cancelada'), case s.prioridade when 'urgente' then 0 when 'alta' then 1 when 'normal' then 2 else 3 end,
                 s.prazo nulls last, s.ano desc, s.numero desc limit 500`, p)).rows as OrdemServico[];
  });
}

export async function obterOrdemServico(a: Ator, id: string) {
  exigirVer(a);
  if (!uuid(id)) throw new ErroDeRegra("Ordem de serviço não encontrada.");
  return comContexto(ctx(a), async (c) => {
    const v = visivel(a, 2);
    const o = (await c.query(`select ${COLUNAS} ${DE} where s.id = $1 and ${v.sql}`, [id, ...v.params])).rows[0] as OrdemServico | undefined;
    if (!o) throw new ErroDeRegra("Ordem de serviço não encontrada ou fora do seu acesso.");
    const historico = (await c.query(
      `select e.id, e.quando, e.resumo, u.nome as autor from ordem_servico_evento e left join usuario u on u.id = e.usuario_id
        where e.ordem_id = $1 order by e.quando desc, e.id`, [id])).rows as { id: string; quando: Date; resumo: string; autor: string | null }[];
    return { ...o, historico };
  });
}

/** Opções do formulário: obras e contratos visíveis (do imóvel primeiro), veículos e responsáveis. */
export async function opcoesDaOS(a: Ator, imovelId?: string | null) {
  return comContexto(ctx(a), async (c) => {
    const ob = obraVisivel(a, "b", 2);
    const obras = (await c.query(
      `select b.id, b.codigo, b.nome, b.imovel_id as "imovelId" from obra b
        where b.situacao not in ('cancelada', 'recebida_definitivamente') and ${ob.sql}
        order by (b.imovel_id = $1) desc nulls last, b.codigo`, [imovelId ?? null, ...ob.params])).rows as { id: string; codigo: string; nome: string; imovelId: string | null }[];
    const contratos = (await c.query(
      `select k.id, k.numero, k.objeto, k.obra_id as "obraId", b.codigo as "obraCodigo", e.razao_social as empresa
         from contrato k join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
        where k.situacao = 'vigente' and ${ob.sql} order by (b.imovel_id = $1) desc nulls last, k.numero`, [imovelId ?? null, ...ob.params])).rows as
        { id: string; numero: string; objeto: string; obraId: string; obraCodigo: string; empresa: string | null }[];
    const veiculos = pode(a, "veiculo.ver") ? (await c.query(
      `select v.id, v.placa, v.modelo, l.imovel_id as "imovelId" from veiculo v left join veiculo_lotacao l on l.veiculo_id = v.id and l.fim is null
        where v.situacao <> 'baixado' order by (l.imovel_id = $1) desc nulls last, v.placa`, [imovelId ?? null])).rows as
        { id: string; placa: string; modelo: string; imovelId: string | null }[] : [];
    const responsaveis = (await c.query(
      `select id, nome, perfil from usuario where ativo and perfil <> 'contratada' order by nome`)).rows as { id: string; nome: string; perfil: string }[];
    return { obras, contratos, veiculos, responsaveis };
  });
}

export type DadosOS = {
  tipo: string; titulo: string; descricao?: string | null; solicitante?: string | null; imovelId?: string | null; obraId?: string | null;
  contratoId?: string | null; veiculoId?: string | null; responsavelId?: string | null; prazo?: string | null; prioridade?: string | null;
};

function validar(d: DadosOS) {
  if (!(d.tipo in ROTULO_TIPO_OS)) throw new ErroDeRegra("Escolha a natureza da ordem de serviço.");
  if (!limpo(d.titulo)) throw new ErroDeRegra("Informe o que precisa ser feito.");
  if (d.titulo.trim().length > 160) throw new ErroDeRegra("O título pode ter até 160 caracteres.");
  if (d.tipo === "execucao" && !uuid(d.contratoId)) throw new ErroDeRegra("Ordem de execução precisa de um contrato vigente.");
  if (!uuid(d.imovelId) && !uuid(d.obraId) && !uuid(d.contratoId) && !uuid(d.veiculoId)) throw new ErroDeRegra("Informe o imóvel, a obra ou o veículo.");
  if (limpo(d.prazo) && !/^\d{4}-\d{2}-\d{2}$/.test(d.prazo!)) throw new ErroDeRegra("Prazo inválido.");
  if (d.prioridade && !(d.prioridade in ROTULO_PRIORIDADE_OS)) throw new ErroDeRegra("Escolha a prioridade.");
}
const idOuNulo = (v: string | null | undefined) => (uuid(v) ? v : null);

async function conferirAcessoObra(c: import("pg").PoolClient, a: Ator, obraId: string | null, contratoId: string | null) {
  const ob = obraVisivel(a, "b", 2);
  if (obraId && !(await c.query(`select 1 from obra b where b.id = $1 and ${ob.sql}`, [obraId, ...ob.params])).rowCount) {
    throw new ErroDeRegra("Obra fora do seu acesso.");
  }
  if (contratoId) {
    const k = (await c.query(`select k.situacao from contrato k join obra b on b.id = k.obra_id where k.id = $1 and ${ob.sql}`, [contratoId, ...ob.params])).rows[0];
    if (!k) throw new ErroDeRegra("Contrato fora do seu acesso.");
    if (k.situacao !== "vigente") throw new ErroDeRegra("Escolha um contrato vigente.");
  }
}

export async function abrirOrdemServico(a: Ator, d: DadosOS): Promise<string> {
  exigir(a, "os.gerenciar");
  validar(d);
  const contratoId = d.tipo === "execucao" ? idOuNulo(d.contratoId) : null;
  return comContexto(ctx(a), async (c) => {
    await conferirAcessoObra(c, a, idOuNulo(d.obraId), contratoId);
    const ano = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));
    await c.query("select pg_advisory_xact_lock(hashtext($1))", [`os:${a.orgaoId}:${ano}`]);
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from ordem_servico where orgao_id = $1 and ano = $2", [a.orgaoId, ano])).rows[0].n;
    return (await c.query(
      `insert into ordem_servico (orgao_id, ano, numero, tipo, imovel_id, obra_id, contrato_id, veiculo_id, titulo, descricao, solicitante, responsavel_id, prazo, prioridade)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [a.orgaoId, ano, numero, d.tipo, idOuNulo(d.imovelId), idOuNulo(d.obraId), contratoId, idOuNulo(d.veiculoId), d.titulo.trim(), limpo(d.descricao),
        limpo(d.solicitante), idOuNulo(d.responsavelId), limpo(d.prazo), d.prioridade || "normal"])).rows[0].id as string;
  });
}

export async function editarOrdemServico(a: Ator, id: string, d: Omit<DadosOS, "tipo">) {
  exigir(a, "os.gerenciar");
  const atual = await obterOrdemServico(a, id);
  validar({ ...d, tipo: atual.tipo });
  if (atual.situacao === "concluida" || atual.situacao === "cancelada") throw new ErroDeRegra("Ordem de serviço encerrada não se altera.");
  const contratoId = atual.tipo === "execucao" ? idOuNulo(d.contratoId) : null;
  await comContexto(ctx(a), async (c) => {
    await conferirAcessoObra(c, a, idOuNulo(d.obraId), contratoId);
    await c.query(
      `update ordem_servico set imovel_id = $2, obra_id = $3, contrato_id = $4, veiculo_id = $5, titulo = $6, descricao = $7, solicitante = $8,
              responsavel_id = $9, prazo = $10, prioridade = $11 where id = $1`,
      [id, idOuNulo(d.imovelId), idOuNulo(d.obraId), contratoId, idOuNulo(d.veiculoId), d.titulo.trim(), limpo(d.descricao), limpo(d.solicitante),
        idOuNulo(d.responsavelId), limpo(d.prazo), d.prioridade || "normal"]);
  });
}

/** Andamento: iniciar, concluir (com o que foi feito), cancelar (com motivo) ou reabrir. */
export async function andamentoOrdemServico(a: Ator, id: string, acao: "iniciar" | "concluir" | "cancelar" | "reabrir", texto?: string | null) {
  const o = await obterOrdemServico(a, id);
  // Quem é responsável pela OS também registra o andamento dela.
  if (!pode(a, "os.gerenciar") && o.responsavelId !== a.id) throw new SemPermissao();
  const proxima: Record<typeof acao, { de: SituacaoOS[]; para: SituacaoOS }> = {
    iniciar: { de: ["aberta"], para: "em_andamento" },
    concluir: { de: ["aberta", "em_andamento"], para: "concluida" },
    cancelar: { de: ["aberta", "em_andamento"], para: "cancelada" },
    reabrir: { de: ["em_andamento"], para: "aberta" },
  };
  const p = proxima[acao];
  if (!p) throw new ErroDeRegra("Ação inválida.");
  if (!p.de.includes(o.situacao)) throw new ErroDeRegra(`A ordem de serviço está ${ROTULO_SITUACAO_OS[o.situacao].toLowerCase()}.`);
  if (acao === "concluir" && !limpo(texto)) throw new ErroDeRegra("Descreva o que foi feito.");
  if (acao === "cancelar" && !limpo(texto)) throw new ErroDeRegra("Informe o motivo do cancelamento.");
  await comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `update ordem_servico set situacao = $2, conclusao = case when $2 = 'concluida' then $3 else conclusao end,
              motivo_cancelamento = case when $2 = 'cancelada' then $3 else motivo_cancelamento end
        where id = $1 and situacao = $4`, [id, p.para, limpo(texto), o.situacao]);
    if (!r.rowCount) throw new ErroDeRegra("A ordem de serviço mudou enquanto você editava. Abra de novo.");
  });
}
