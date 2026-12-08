import { tipoDaImagem } from "../lib/assinatura-arquivo";
import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { armazenamento, armazenamentoObrigatorio, caminhoDoArquivo, extensaoDoMime } from "../lib/armazenamento";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { dataCurta, numero, unidadeMedida } from "../lib/formato";
import { avancoCalculado, cabeNoSaldo, modoDoAvanco, saldoDaAtividade, type ModoDoAvanco } from "./avanco-semanal";
import { diaDeTrabalho, diasEntre, somarDias, type Calendario } from "./cpm";
import type { Ator } from "./obras";
import { conferirPerfisDoDiario, ehPadraoDoDiario, PADRAO_DO_DIARIO, podeConfigurarDiario, podeNoDiario, type PapelNoDiario, type PerfisDoDiario } from "./perfis-do-diario";
import { exigir, pode, SemPermissao, type Acao } from "./permissoes";
import type { Situacao } from "./rotulos";

export const ctxCampo = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
export const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
export const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};
export const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export type ObraCampo = {
  id: string; codigo: string; nome: string; situacao: Situacao; inicio: string | null; latitude: number | null; longitude: number | null;
  /** Perfis que preenchem o diário e que dão o visto nesta obra. Nulo: a obra segue o padrão do sistema. */
  diarioPerfis: PerfisDoDiario | null;
};
export const OBRA_EM_CAMPO: Situacao[] = ["em_execucao", "paralisada", "concluida"];

/** Início da obra: primeira ordem de serviço de contrato, a ordem de serviço da obra ou o primeiro diário. */
export const inicioDaObraSql = (o: string) =>
  `to_char(coalesce((select min(k.data_ordem_servico) from contrato k where k.obra_id = ${o}.id and k.situacao <> 'rascunho'),
                    ${o}.ordem_servico_data, (select min(d.data) from diario d where d.obra_id = ${o}.id)), 'YYYY-MM-DD')`;

/**
 * Dias sem acidente: desde o último acidente registrado na obra; sem nenhum, desde o início da obra.
 * Obra sem data de início (ou que ainda não começou) fica sem contagem.
 */
export function diasSemAcidente(ultimoAcidente: string | null, inicio: string | null, h = hoje()): number | null {
  const desde = ultimoAcidente ?? inicio;
  return desde && desde <= h ? diasEntre(desde, h) : null;
}

/** Obra no acesso do usuário. Direção vê todas; os demais, as obras a que estão vinculados. */
export async function obraNoAcesso(c: PoolClient, a: Ator, obraId: string): Promise<ObraCampo> {
  if (!uuid(obraId)) throw new ErroDeRegra("Obra não encontrada.");
  const todas = pode(a, "obra.ver_todas");
  const r = await c.query(
    `select o.id, o.codigo, o.nome, o.situacao, o.latitude::float8 as latitude, o.longitude::float8 as longitude,
            ${inicioDaObraSql("o")} as inicio,
            (select jsonb_build_object('preenchem', to_jsonb(p.preenchem), 'visto', to_jsonb(p.visto)) from obra_diario_perfis p where p.obra_id = o.id) as "diarioPerfis"
       from obra o
      where o.id = $1 and (${todas ? "true" : "exists (select 1 from vinculo_obra v where v.obra_id = o.id and v.usuario_id = $2 and (v.fim is null or v.fim >= hoje_local()))"})`,
    todas ? [obraId] : [obraId, a.id]);
  if (!r.rows[0]) throw new ErroDeRegra("Obra não encontrada ou fora do seu acesso.");
  return r.rows[0];
}

/** Filtro SQL de obras visíveis (alias da coluna obra_id). */
export function obrasVisiveis(a: Ator, coluna: string, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `exists (select 1 from vinculo_obra v where v.obra_id = ${coluna} and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local()))`,
    params: [a.id] as unknown[],
  };
}

export function exigirVer(a: Ator, acao: Acao) {
  if (!pode(a, acao)) throw new SemPermissao();
}

/** Preencher ou dar o visto no diário desta obra, pela configuração dela (ou pelo padrão do sistema). */
export function exigirNoDiario(a: Ator, obra: Pick<ObraCampo, "diarioPerfis">, papel: PapelNoDiario) {
  if (!podeNoDiario(a, obra.diarioPerfis, papel)) {
    throw new SemPermissao(papel === "preenchem" ? "Seu perfil não preenche o diário desta obra." : "Seu perfil não dá o visto no diário desta obra.");
  }
}

/**
 * Filtro SQL das obras em que a pessoa preenche (ou dá o visto) no diário. `coluna` é o id da obra e `n`, a posição do parâmetro.
 * Obra sem configuração segue a matriz de permissões.
 */
export function obrasDoDiario(a: Ator, papel: PapelNoDiario, coluna: string, n: number) {
  if (podeNoDiario(a, { preenchem: [], visto: [] }, papel)) return { sql: "true", params: [] as unknown[] }; // administrador e direção
  const padrao = podeNoDiario(a, null, papel);
  return {
    sql: `coalesce((select $${n}::perfil_usuario = any(p.${papel}) from obra_diario_perfis p where p.obra_id = ${coluna}), ${padrao})`,
    params: [a.perfil] as unknown[],
  };
}

async function feriados(c: PoolClient): Promise<Calendario> {
  const r = await c.query("select to_char(data, 'YYYY-MM-DD') as d from feriado");
  return { tipo: "uteis", feriados: new Set(r.rows.map((l) => l.d as string)) };
}

// ---------------------------------------------------------------------------
// Rótulos
// ---------------------------------------------------------------------------
export type Clima = "bom" | "nublado" | "chuva_fraca" | "chuva_forte";
export type Condicao = "praticavel" | "parcial" | "impraticavel";
export type Motivo = "chuva" | "falta_frente" | "falta_material" | "falta_mao_de_obra" | "embargo" | "pagamento" | "seguranca" | "outro";
export type TipoOcorrenciaDiario = "ocorrencia" | "visita" | "paralisacao";

export const ROTULO_CLIMA: Record<Clima, string> = { bom: "Bom", nublado: "Nublado", chuva_fraca: "Chuva fraca", chuva_forte: "Chuva forte" };
export const ROTULO_CONDICAO: Record<Condicao, string> = { praticavel: "Praticável", parcial: "Parcialmente praticável", impraticavel: "Impraticável" };
export const ROTULO_MOTIVO: Record<Motivo, string> = {
  chuva: "Chuva", falta_frente: "Falta de frente", falta_material: "Falta de material", falta_mao_de_obra: "Falta de mão de obra",
  embargo: "Embargo", pagamento: "Atraso de pagamento", seguranca: "Segurança", outro: "Outro",
};
export const ROTULO_OCORRENCIA_DIARIO: Record<TipoOcorrenciaDiario, string> = { ocorrencia: "Ocorrência", visita: "Visita", paralisacao: "Paralisação" };
export const CLIMAS = Object.keys(ROTULO_CLIMA) as Clima[];
export const CONDICOES = Object.keys(ROTULO_CONDICAO) as Condicao[];
export const MOTIVOS = Object.keys(ROTULO_MOTIVO) as Motivo[];
export const FUNCOES_SUGERIDAS = ["Engenheiro", "Mestre de obras", "Encarregado", "Pedreiro", "Servente", "Carpinteiro", "Armador", "Eletricista", "Encanador", "Pintor", "Operador de máquina", "Motorista", "Técnico de segurança", "Topógrafo"];

// ---------------------------------------------------------------------------
// Calendário do diário
// ---------------------------------------------------------------------------
export type DiaDiario = { data: string; id: string; numero: number; situacao: "rascunho" | "assinado"; visto: boolean; efetivo: number; horasParadas: number; chuva: boolean };
export type ResumoDiarios = {
  obra: ObraCampo; mes: string; dias: DiaDiario[]; pendentes: string[]; totalPendentes: number;
  /** De onde vem o total: período contado (início da obra até ontem) e quantos dias úteis sem diário há em cada mês. */
  contadoDe: string | null; contadoAte: string; pendentesPorMes: { mes: string; dias: number }[];
  hoje: string; diarioDeHoje: { id: string; situacao: string } | null; semVisto: number;
  paradas: { motivo: Motivo; horas: number; dias: number }[]; diasChuva: number; podeLancar: boolean;
};

/** Soma os dias pendentes por mês ("2026-10"), na ordem do calendário. O total dos meses é o número mostrado na tela. */
export function pendentesPorMes(pendentes: string[]): { mes: string; dias: number }[] {
  const m = new Map<string, number>();
  for (const d of pendentes) m.set(d.slice(0, 7), (m.get(d.slice(0, 7)) ?? 0) + 1);
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, dias]) => ({ mes, dias }));
}

/** Frase que explica o período contado nos dias úteis sem diário. */
export function periodoSemDiario(de: string | null, ate: string): string {
  const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return de ? `Contados do início da obra (${br(de)}) até ontem (${br(ate)}), sem fins de semana e feriados.` : "A contagem começa na data de início da obra.";
}

/** Dias úteis sem diário desde o início da obra até ontem (obra em execução). */
export async function diasPendentes(c: PoolClient, obra: ObraCampo): Promise<string[]> {
  if (obra.situacao !== "em_execucao" || !obra.inicio) return [];
  const feitos = new Set((await c.query("select to_char(data, 'YYYY-MM-DD') as d from diario where obra_id = $1", [obra.id])).rows.map((r) => r.d as string));
  const cal = await feriados(c);
  const ontem = somarDias(hoje(), -1);
  const pend: string[] = [];
  for (let d = obra.inicio; d <= ontem; d = somarDias(d, 1)) {
    if (diaDeTrabalho(d, cal) && !feitos.has(d)) pend.push(d);
  }
  return pend;
}

export async function resumoDiarios(a: Ator, obraId: string, mes?: string): Promise<ResumoDiarios> {
  exigirVer(a, "diario.ver");
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    const m = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : hoje().slice(0, 7);
    const dias = (await c.query(
      `select to_char(d.data, 'YYYY-MM-DD') as data, d.id, d.numero, d.situacao, d.visto_em is not null as visto,
              coalesce((select sum(quantidade) from diario_efetivo where diario_id = d.id), 0)::int as efetivo,
              coalesce((select sum(horas) from diario_ocorrencia where diario_id = d.id and tipo = 'paralisacao'), 0)::float8 as "horasParadas",
              (d.clima_manha in ('chuva_fraca', 'chuva_forte') or d.clima_tarde in ('chuva_fraca', 'chuva_forte')) as chuva
         from diario d where d.obra_id = $1 and to_char(d.data, 'YYYY-MM') = $2 order by d.data`, [obraId, m])).rows as DiaDiario[];
    const pendentes = await diasPendentes(c, obra);
    const hj = (await c.query("select id, situacao from diario where obra_id = $1 and data = $2", [obraId, hoje()])).rows[0] ?? null;
    const semVisto = (await c.query("select count(*)::int as n from diario where obra_id = $1 and situacao = 'assinado' and visto_em is null", [obraId])).rows[0].n;
    const paradas = (await c.query(
      `select o.motivo, sum(o.horas)::float8 as horas, count(distinct o.diario_id)::int as dias
         from diario_ocorrencia o join diario d on d.id = o.diario_id
        where d.obra_id = $1 and o.tipo = 'paralisacao' group by o.motivo order by 2 desc`, [obraId])).rows;
    const diasChuva = (await c.query(
      `select count(*)::int as n from diario where obra_id = $1 and (clima_manha in ('chuva_fraca', 'chuva_forte') or clima_tarde in ('chuva_fraca', 'chuva_forte'))`, [obraId])).rows[0].n;
    return {
      obra, mes: m, dias, pendentes: pendentes.filter((d) => d.startsWith(m)), totalPendentes: pendentes.length, hoje: hoje(), diarioDeHoje: hj,
      contadoDe: obra.inicio, contadoAte: somarDias(hoje(), -1), pendentesPorMes: pendentesPorMes(pendentes),
      semVisto, paradas, diasChuva, podeLancar: podeNoDiario(a, obra.diarioPerfis, "preenchem") && OBRA_EM_CAMPO.includes(obra.situacao),
    };
  });
}

// ---------------------------------------------------------------------------
// Quem preenche e quem dá o visto, por obra
// ---------------------------------------------------------------------------
export type ConfiguracaoDoDiario = PerfisDoDiario & {
  /** A obra segue o padrão do sistema (nunca foi configurada ou voltou a ele). */
  padrao: boolean; podeConfigurar: boolean; alteradoPor: string | null; alteradoEm: Date | null;
};

export async function configuracaoDoDiario(a: Ator, obraId: string): Promise<ConfiguracaoDoDiario> {
  exigirVer(a, "diario.ver");
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    const r = (await c.query(
      `select coalesce(p.alterado_em, p.criado_em) as em, u.nome as por
         from obra_diario_perfis p left join usuario u on u.id = coalesce(p.alterado_por, p.criado_por) where p.obra_id = $1`, [obraId])).rows[0];
    const cfg = obra.diarioPerfis ?? PADRAO_DO_DIARIO;
    return { preenchem: [...cfg.preenchem], visto: [...cfg.visto], padrao: ehPadraoDoDiario(obra.diarioPerfis), podeConfigurar: podeConfigurarDiario(a),
      alteradoPor: r?.por ?? null, alteradoEm: r?.em ?? null };
  });
}

/**
 * Grava os perfis que preenchem o diário e os que dão o visto nesta obra. Só a direção ou um administrador.
 * Vale para os próximos lançamentos: diário assinado ou com visto não muda. A mudança entra na linha do tempo da obra.
 */
export async function salvarConfiguracaoDoDiario(a: Ator, obraId: string, d: { preenchem: readonly string[]; visto: readonly string[] }): Promise<"gravada" | "igual"> {
  if (!podeConfigurarDiario(a)) throw new SemPermissao("Só a direção ou um administrador altera quem preenche e quem dá o visto.");
  const novo = conferirPerfisDoDiario(d);
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    const atual = obra.diarioPerfis ?? PADRAO_DO_DIARIO;
    const mesma = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((p) => y.includes(p));
    if (mesma(novo.preenchem, atual.preenchem) && mesma(novo.visto, atual.visto)) return "igual";
    await c.query(
      `insert into obra_diario_perfis (orgao_id, obra_id, preenchem, visto) values ($1, $2, $3::perfil_usuario[], $4::perfil_usuario[])
       on conflict (obra_id) do update set preenchem = excluded.preenchem, visto = excluded.visto`,
      [a.orgaoId, obraId, novo.preenchem, novo.visto]);
    return "gravada";
  });
}

/** Diários assinados que esperam o visto desta pessoa (não os que ela mesma assinou), do mais antigo ao mais novo. */
export async function diariosSemVisto(a: Ator) {
  if (!pode(a, "diario.ver")) return [];
  return comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "o.id", 2);
    const dv = obrasDoDiario(a, "visto", "o.id", 2 + v.params.length);
    const r = await c.query(
      `select d.id, d.numero, to_char(d.data, 'YYYY-MM-DD') as data, o.id as "obraId", o.codigo as "obraCodigo", o.nome as "obraNome", u.nome as "assinadoPor"
         from diario d join obra o on o.id = d.obra_id left join usuario u on u.id = d.assinado_por
        where d.situacao = 'assinado' and d.visto_em is null and d.assinado_por is distinct from $1 and ${v.sql} and ${dv.sql}
        order by d.data, o.codigo limit 50`, [a.id, ...v.params, ...dv.params]);
    return r.rows as { id: string; numero: number; data: string; obraId: string; obraCodigo: string; obraNome: string; assinadoPor: string | null }[];
  });
}

/** Painel do módulo: obras em campo com o diário de hoje e as pendências. */
export async function painelDiarios(a: Ator) {
  exigirVer(a, "diario.ver");
  return comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "o.id", 1);
    const obras = (await c.query(
      `select o.id from obra o where o.situacao in ('em_execucao', 'paralisada') and ${v.sql} order by o.codigo`, v.params)).rows;
    const linhas = [];
    for (const { id } of obras) {
      const obra = await obraNoAcesso(c, a, id);
      const ultimo = (await c.query(
        `select id, numero, to_char(data, 'YYYY-MM-DD') as data, situacao from diario where obra_id = $1 order by data desc limit 1`, [id])).rows[0] ?? null;
      const hj = (await c.query("select id, situacao from diario where obra_id = $1 and data = $2", [id, hoje()])).rows[0] ?? null;
      const semVisto = (await c.query("select count(*)::int as n from diario where obra_id = $1 and situacao = 'assinado' and visto_em is null", [id])).rows[0].n;
      const pend = await diasPendentes(c, obra);
      linhas.push({ obra, ultimo, hoje: hj, semVisto, pendentes: pend.length, ultimaPendente: pend.at(-1) ?? null, primeiraPendente: pend[0] ?? null,
        podeLancar: podeNoDiario(a, obra.diarioPerfis, "preenchem") });
    }
    // Sem obra em campo, vale o padrão do perfil; com obras, basta preencher o diário de uma delas.
    return { linhas, hoje: hoje(), podeLancar: linhas.length ? linhas.some((l) => l.podeLancar) : pode(a, "diario.lancar") };
  });
}

// ---------------------------------------------------------------------------
// Diário do dia
// ---------------------------------------------------------------------------
export type Efetivo = { id: string; funcao: string; empresa: string | null; quantidade: number };
export type Equipamento = { id: string; descricao: string; quantidade: number; horas: number | null };
export type ServicoDiario = {
  id: string; atividadeId: string | null; atividadeCodigo: string | null; atividadeNome: string | null; descricao: string; local: string | null; avancoPct: number | null;
  /** Quantidade executada no período, na unidade do item do contrato, e a justificativa do avanço informado. */
  quantidade: number | null; unidade: string | null; justificativa: string | null;
  /** Ajuste do avanço de atividade com item do contrato: percentual informado no lugar da quantidade. */
  ajuste: boolean;
};
/** Menor justificativa aceita para avanço menor que o anterior ou diferente do sugerido. */
export const JUSTIFICATIVA_MINIMA = 10;
export type OcorrenciaDiario = {
  id: string; tipo: TipoOcorrenciaDiario; motivo: Motivo | null; horas: number | null; descricao: string; ocorrenciaSegurancaId: string | null;
  /** Paralisação: atividade do cronograma atingida, contrato do cronograma e para onde a equipe foi. */
  atividadeId: string | null; atividadeCodigo: string | null; atividadeNome: string | null; contratoId: string | null; remanejamento: string | null;
};
export type Complemento = { id: string; texto: string; por: string | null; em: Date };
/** Arquivo de evidência do diário que não é foto (boletim em PDF, planilha). Com servicoId, comprova aquele serviço. */
export type AnexoDiario = { id: string; servicoId: string | null; nome: string; mime: string; tamanho: number };
export type FotoResumo = { id: string; legenda: string | null; tiradaEm: Date | null; latitude: number | null; longitude: number | null; largura: number; altura: number; momento: "antes" | "depois" | null; por: string | null; criadoEm: Date };

/**
 * Atividade que recebe serviço no diário. Com item do contrato (`prevista`), o avanço sai da quantidade:
 * `base` é o último avanço informado (%) e `acumulada`, a quantidade lançada em diário assinado depois dele.
 */
export type AtividadeDoDiario = {
  id: string; codigo: string; nome: string; avanco: number; previsto: string | null;
  unidade: string | null; prevista: number | null; base: number; acumulada: number;
  modo: ModoDoAvanco;
  /** Data do avanço mais recente da atividade. O ajuste só entra em diário dessa data em diante. */
  ultimaData: string | null;
};

export type Diario = {
  id: string; obra: ObraCampo; numero: number; data: string; climaManha: Clima; climaTarde: Clima; condicao: Condicao; relato: string | null;
  situacao: "rascunho" | "assinado"; assinadoPor: string | null; assinadoEm: Date | null; vistoPor: string | null; vistoEm: Date | null; vistoObservacao: string | null;
  criadoPor: string | null; criadoEm: Date;
  efetivo: Efetivo[]; equipamentos: Equipamento[]; servicos: ServicoDiario[]; ocorrencias: OcorrenciaDiario[]; complementos: Complemento[]; fotos: FotoResumo[]; anexos: AnexoDiario[];
  totalEfetivo: number; horasParadas: number;
  atividades: AtividadeDoDiario[];
  anterior: string | null; proximo: string | null; alocados: number;
  podeEditar: boolean; podeAssinar: boolean; podeVisto: boolean; podeComplementar: boolean; assinadoPorMim: boolean;
};

export const COLUNAS_FOTO = `f.id, f.legenda, f.tirada_em as "tiradaEm", f.latitude::float8 as latitude, f.longitude::float8 as longitude, f.largura, f.altura,
  f.momento, u.nome as por, f.criado_em as "criadoEm"`;

export async function lerDiario(c: PoolClient, a: Ator, id: string): Promise<Diario> {
  if (!uuid(id)) throw new ErroDeRegra("Diário não encontrado.");
  const d = (await c.query(
    `select d.id, d.obra_id, d.numero, to_char(d.data, 'YYYY-MM-DD') as data, d.clima_manha as "climaManha", d.clima_tarde as "climaTarde", d.condicao, d.relato,
            d.situacao, ua.nome as "assinadoPor", d.assinado_por, d.assinado_em as "assinadoEm", uv.nome as "vistoPor", d.visto_em as "vistoEm",
            d.visto_observacao as "vistoObservacao", uc.nome as "criadoPor", d.criado_em as "criadoEm"
       from diario d left join usuario ua on ua.id = d.assinado_por left join usuario uv on uv.id = d.visto_por left join usuario uc on uc.id = d.criado_por
      where d.id = $1`, [id])).rows[0];
  if (!d) throw new ErroDeRegra("Diário não encontrado.");
  const obra = await obraNoAcesso(c, a, d.obra_id);
  const efetivo = (await c.query("select id, funcao, empresa, quantidade from diario_efetivo where diario_id = $1 order by empresa nulls first, funcao", [id])).rows;
  const equipamentos = (await c.query("select id, descricao, quantidade, horas::float8 as horas from diario_equipamento where diario_id = $1 order by descricao", [id])).rows;
  const servicos = (await c.query(
    `select s.id, s.atividade_id as "atividadeId", a.codigo as "atividadeCodigo", a.nome as "atividadeNome", s.descricao, s.local, s.avanco_pct::float8 as "avancoPct",
            s.quantidade::float8 as quantidade, s.unidade, s.justificativa, s.ajuste
       from diario_servico s left join atividade a on a.id = s.atividade_id where s.diario_id = $1 order by a.ordem nulls last, s.descricao`, [id])).rows;
  const ocorrencias = (await c.query(
    `select o.id, o.tipo, o.motivo, o.horas::float8 as horas, o.descricao, o.ocorrencia_seguranca_id as "ocorrenciaSegurancaId",
            o.atividade_id as "atividadeId", t.codigo as "atividadeCodigo", t.nome as "atividadeNome", g.contrato_id as "contratoId", o.remanejamento
       from diario_ocorrencia o left join atividade t on t.id = o.atividade_id left join cronograma g on g.id = t.cronograma_id
      where o.diario_id = $1 order by case o.tipo when 'paralisacao' then 0 when 'ocorrencia' then 1 else 2 end, o.id`, [id])).rows;
  const complementos = (await c.query(
    "select x.id, x.texto, u.nome as por, x.criado_em as em from diario_complemento x left join usuario u on u.id = x.criado_por where x.diario_id = $1 order by x.criado_em", [id])).rows;
  const fotos = (await c.query(`select ${COLUNAS_FOTO} from foto f left join usuario u on u.id = f.criado_por where f.diario_id = $1 order by f.tirada_em nulls last, f.criado_em`, [id])).rows;
  const anexos = (await c.query(
    `select id, servico_id as "servicoId", nome_arquivo as nome, mime, tamanho from diario_anexo where diario_id = $1 order by enviado_em`, [id])).rows;
  const atividades = (await c.query(
    `select a.id, a.codigo, a.nome, to_char(a.inicio, 'YYYY-MM-DD') as previsto, coalesce(u.percentual, 0)::float8 as avanco,
            i.unidade, (quantidade_vigente(i.id) * a.parcela / 100)::float8 as prevista, coalesce(b.percentual, 0)::float8 as base,
            coalesce((select sum(s.quantidade) from diario_servico s join diario x on x.id = s.diario_id
                       where s.atividade_id = a.id and s.quantidade is not null and s.avanco_pct is null and x.situacao = 'assinado'
                         and (b.data is null or x.data > b.data or (x.data = b.data and x.assinado_em > b.criado_em))), 0)::float8 as acumulada,
            (select to_char(max(v.data), 'YYYY-MM-DD') from avanco v where v.atividade_id = a.id) as "ultimaData",
            u.calculado, u.origem, a.item_servico_id is not null as "temItem"
       from atividade a join cronograma c on c.id = a.cronograma_id
       left join item_servico i on i.id = a.item_servico_id
       left join lateral (select v.data, v.percentual, v.criado_em from avanco v
                           where v.atividade_id = a.id and (not v.calculado or v.herdado) and v.data <= $2 order by v.data desc, v.criado_em desc limit 1) b on true
       left join lateral (select v.percentual, v.calculado, v.origem from avanco v
                           where v.atividade_id = a.id and v.data <= $2 order by v.data desc, v.criado_em desc limit 1) u on true
      where c.obra_id = $1 and c.situacao = 'linha_base' and a.duracao > 0
        and not exists (select 1 from atividade f where f.cronograma_id = a.cronograma_id and f.codigo like a.codigo || '.%')
      order by a.ordem`, [d.obra_id, d.data])).rows.map(({ calculado, origem, temItem, prevista, ...x }) => ({
        ...x, prevista: prevista != null && prevista > 0 ? prevista : null,
        modo: modoDoAvanco(origem == null ? null : { calculado, origem }, temItem && prevista > 0),
      })) as AtividadeDoDiario[];
  const viz = (await c.query(
    `select (select id from diario where obra_id = $1 and data < $2 order by data desc limit 1) as anterior,
            (select id from diario where obra_id = $1 and data > $2 order by data limit 1) as proximo,
            (select count(*)::int from alocacao_pessoa x where x.obra_id = $1 and x.inicio <= $2 and coalesce(x.fim, 'infinity'::date) >= $2)
              + (select count(*)::int from alocacao_equipamento x where x.obra_id = $1 and x.inicio <= $2 and coalesce(x.fim, 'infinity'::date) >= $2) as alocados`,
    [d.obra_id, d.data])).rows[0];
  const rascunho = d.situacao === "rascunho";
  return {
    id: d.id, obra, numero: d.numero, data: d.data, climaManha: d.climaManha, climaTarde: d.climaTarde, condicao: d.condicao, relato: d.relato,
    situacao: d.situacao, assinadoPor: d.assinadoPor, assinadoEm: d.assinadoEm, vistoPor: d.vistoPor, vistoEm: d.vistoEm, vistoObservacao: d.vistoObservacao,
    criadoPor: d.criadoPor, criadoEm: d.criadoEm, efetivo, equipamentos, servicos, ocorrencias, complementos, fotos, anexos,
    totalEfetivo: efetivo.reduce((s: number, e: Efetivo) => s + e.quantidade, 0),
    horasParadas: ocorrencias.filter((o: OcorrenciaDiario) => o.tipo === "paralisacao").reduce((s: number, o: OcorrenciaDiario) => s + (o.horas ?? 0), 0),
    atividades, anterior: viz.anterior, proximo: viz.proximo, alocados: viz.alocados,
    podeEditar: rascunho && podeNoDiario(a, obra.diarioPerfis, "preenchem"),
    podeAssinar: rascunho && pode(a, "diario.assinar"),
    podeVisto: !rascunho && !d.vistoEm && podeNoDiario(a, obra.diarioPerfis, "visto") && d.assinado_por !== a.id,
    podeComplementar: !rascunho && (podeNoDiario(a, obra.diarioPerfis, "preenchem") || podeNoDiario(a, obra.diarioPerfis, "visto")),
    assinadoPorMim: d.assinado_por === a.id,
  };
}

export async function obterDiario(a: Ator, id: string): Promise<Diario> {
  exigirVer(a, "diario.ver");
  return comContexto(ctxCampo(a), (c) => lerDiario(c, a, id));
}

/** Abre o diário da data (ou devolve o que já existe). */
export async function abrirDiario(a: Ator, obraId: string, data: string): Promise<string> {
  exigirVer(a, "diario.ver");
  if (!dataValida(data)) throw new ErroDeRegra("Informe a data do diário.");
  return comContexto(ctxCampo(a), async (c) => {
    exigirNoDiario(a, await obraNoAcesso(c, a, obraId), "preenchem");
    const ja = (await c.query("select id from diario where obra_id = $1 and data = $2", [obraId, data])).rows[0];
    if (ja) return ja.id as string;
    // Clima e condição do diário anterior como ponto de partida.
    return (await c.query(
      "insert into diario (orgao_id, obra_id, data) values ($1, $2, $3) returning id", [a.orgaoId, obraId, data])).rows[0].id as string;
  });
}

async function emRascunho(c: PoolClient, a: Ator, id: string) {
  exigirVer(a, "diario.ver");
  const d = await lerDiario(c, a, id);
  exigirNoDiario(a, d.obra, "preenchem");
  if (d.situacao !== "rascunho") throw new ErroDeRegra("Diário assinado não se altera. Registre um complemento.");
  return d;
}

export async function salvarDiario(a: Ator, id: string, x: { climaManha: string; climaTarde: string; condicao: string; relato: string | null }) {
  if (!CLIMAS.includes(x.climaManha as Clima) || !CLIMAS.includes(x.climaTarde as Clima)) throw new ErroDeRegra("Informe o clima.");
  if (!CONDICOES.includes(x.condicao as Condicao)) throw new ErroDeRegra("Informe a condição de trabalho.");
  await comContexto(ctxCampo(a), async (c) => {
    await emRascunho(c, a, id);
    await c.query("update diario set clima_manha = $2, clima_tarde = $3, condicao = $4, relato = $5 where id = $1",
      [id, x.climaManha, x.climaTarde, x.condicao, limpo(x.relato)]);
  });
}

export type LinhaDiario =
  | { tipo: "efetivo"; funcao: string; empresa?: string | null; quantidade: number }
  | { tipo: "equipamento"; descricao: string; quantidade: number; horas?: number | null }
  | { tipo: "servico"; descricao: string; local?: string | null; atividadeId?: string | null; avancoPct?: number | null;
      quantidade?: number | null; unidade?: string | null; justificativa?: string | null; ajuste?: boolean }
  | { tipo: "ocorrencia"; subtipo: TipoOcorrenciaDiario; descricao: string; motivo?: string | null; horas?: number | null; atividadeId?: string | null; remanejamento?: string | null };

const TABELA_LINHA = { efetivo: "diario_efetivo", equipamento: "diario_equipamento", servico: "diario_servico", ocorrencia: "diario_ocorrencia" } as const;

const pctBr = (v: number) => `${numero(v, Number.isInteger(v) ? 0 : 2)}%`;

function mensagemDeSaldo(at: AtividadeDoDiario, conta: { base: number; acumulada: number; prevista: number }): string {
  const saldo = saldoDaAtividade(conta);
  const un = unidadeMedida(at.unidade ?? "");
  return saldo > 0
    ? `A quantidade passa do previsto para a atividade ${at.codigo}. Ainda cabem ${numero(saldo, 2)} ${un} de ${numero(at.prevista ?? 0, 2)} ${un}.`
    : `A quantidade prevista da atividade ${at.codigo} (${numero(at.prevista ?? 0, 2)} ${un}) já foi toda lançada.`;
}

/** Avanço que a atividade terá com as quantidades deste diário, pela mesma conta do banco. Nulo para atividade sem item. */
export function avancoComODiario(d: Pick<Diario, "servicos" | "situacao">, at: AtividadeDoDiario): number | null {
  if (!at.prevista) return null;
  if (d.situacao === "assinado") return at.avanco;
  const doDiario = d.servicos.filter((x) => x.atividadeId === at.id && x.quantidade != null && x.avancoPct == null).reduce((t, x) => t + (x.quantidade ?? 0), 0);
  return avancoCalculado({ base: at.base, acumulada: at.acumulada, prevista: at.prevista, quantidade: doDiario });
}

/** Antes de assinar: as quantidades ainda cabem no previsto e o ajuste ainda é o último avanço da atividade. */
export function conferirAssinatura(d: Diario) {
  for (const at of d.atividades) {
    const meus = d.servicos.filter((x) => x.atividadeId === at.id);
    if (!meus.length || !at.prevista) continue;
    const quantidade = meus.filter((x) => x.quantidade != null && x.avancoPct == null).reduce((t, x) => t + (x.quantidade ?? 0), 0);
    const conta = { base: at.base, acumulada: at.acumulada, prevista: at.prevista };
    if (quantidade > 0 && !cabeNoSaldo(conta, quantidade)) throw new ErroDeRegra(`${mensagemDeSaldo(at, conta)} Retire o serviço e lance de novo.`);
    if (meus.some((x) => x.ajuste) && at.ultimaData && at.ultimaData > d.data) {
      throw new ErroDeRegra(`O ajuste da atividade ${at.codigo} não vale mais: ela já tem avanço em ${dataCurta(at.ultimaData)}. Retire o ajuste e registre em diário dessa data em diante.`);
    }
  }
}

export async function adicionarLinha(a: Ator, id: string, l: LinhaDiario) {
  await comContexto(ctxCampo(a), async (c) => inserirLinha(c, a, await emRascunho(c, a, id), l));
}

/** Grava uma linha no diário em elaboração, dentro da transação já aberta. */
export async function inserirLinha(c: PoolClient, a: Ator, d: Diario, l: LinhaDiario) {
  const id = d.id;
  if (l.tipo === "efetivo") {
    if (!limpo(l.funcao)) throw new ErroDeRegra("Informe a função.");
    if (!Number.isInteger(l.quantidade) || l.quantidade < 1) throw new ErroDeRegra("Informe a quantidade de pessoas.");
    const ja = (await c.query("select id from diario_efetivo where diario_id = $1 and lower(funcao) = lower($2) and coalesce(empresa, '') = coalesce($3, '')",
      [id, limpo(l.funcao), limpo(l.empresa)])).rows[0];
    if (ja) await c.query("update diario_efetivo set quantidade = quantidade + $2 where id = $1", [ja.id, l.quantidade]);
    else await c.query("insert into diario_efetivo (orgao_id, diario_id, funcao, empresa, quantidade) values ($1,$2,$3,$4,$5)",
      [a.orgaoId, id, limpo(l.funcao), limpo(l.empresa), l.quantidade]);
  } else if (l.tipo === "equipamento") {
    if (!limpo(l.descricao)) throw new ErroDeRegra("Informe o equipamento.");
    if (!Number.isInteger(l.quantidade) || l.quantidade < 1) throw new ErroDeRegra("Informe a quantidade.");
    if (l.horas != null && (l.horas < 0 || l.horas > 24)) throw new ErroDeRegra("As horas trabalhadas vão de 0 a 24.");
    await c.query("insert into diario_equipamento (orgao_id, diario_id, descricao, quantidade, horas) values ($1,$2,$3,$4,$5)",
      [a.orgaoId, id, limpo(l.descricao), l.quantidade, l.horas ?? null]);
  } else if (l.tipo === "servico") {
    const atividade = l.atividadeId && uuid(l.atividadeId) ? d.atividades.find((x) => x.id === l.atividadeId) : null;
    if (l.atividadeId && !atividade) throw new ErroDeRegra("Atividade não encontrada no cronograma da obra.");
    const descricao = limpo(l.descricao) ?? (atividade ? `${atividade.codigo} ${atividade.nome}` : null);
    if (!descricao) throw new ErroDeRegra("Descreva o serviço executado.");
    if (l.avancoPct != null) {
      if (!atividade) throw new ErroDeRegra("O avanço é lançado sobre uma atividade do cronograma.");
      if (l.avancoPct < 0 || l.avancoPct > 100) throw new ErroDeRegra("O avanço vai de 0% a 100%.");
    }
    if (l.quantidade != null && !atividade) throw new ErroDeRegra("A quantidade executada é lançada sobre uma atividade do cronograma.");
    const justificativa = limpo(l.justificativa);
    if (justificativa && justificativa.length < JUSTIFICATIVA_MINIMA) throw new ErroDeRegra(`A justificativa precisa de pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
    const ajuste = l.ajuste === true;
    let unidade: string | null = null;
    if (ajuste && !atividade?.prevista) throw new ErroDeRegra("O ajuste vale para atividade com item do contrato.");
    if (atividade?.prevista) {
      // Atividade com item do contrato: a pessoa informa a quantidade e o sistema calcula o avanço.
      const doMesmo = d.servicos.filter((x) => x.atividadeId === atividade.id);
      if (ajuste) {
        if (!pode(a, "diario.ajustar_avanco")) throw new SemPermissao("O ajuste do avanço é registrado pela direção ou pelo fiscal.");
        if (l.avancoPct == null) throw new ErroDeRegra("Informe o avanço ajustado (%).");
        if (l.quantidade != null) throw new ErroDeRegra("O ajuste informa só o percentual.");
        if (!justificativa) throw new ErroDeRegra(`Informe a justificativa do ajuste, com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
        if (Math.abs(l.avancoPct - atividade.avanco) < 0.005) throw new ErroDeRegra(`O avanço desta atividade já é ${pctBr(atividade.avanco)}. O ajuste precisa mudar o valor.`);
        if (doMesmo.length) throw new ErroDeRegra("Esta atividade já tem lançamento neste diário. Retire-o para registrar o ajuste.");
        if (atividade.ultimaData && atividade.ultimaData > d.data) {
          throw new ErroDeRegra(`Esta atividade já tem avanço em ${dataCurta(atividade.ultimaData)}. Registre o ajuste em diário dessa data em diante.`);
        }
      } else {
        if (l.avancoPct != null) throw new ErroDeRegra("Esta atividade tem item do contrato: informe a quantidade executada. O avanço é calculado pelo sistema.");
        if (doMesmo.some((x) => x.ajuste)) throw new ErroDeRegra("Esta atividade tem ajuste do avanço neste diário. Lance a quantidade no diário seguinte.");
        if (l.quantidade != null) {
          if (!(l.quantidade > 0)) throw new ErroDeRegra("Informe a quantidade executada, maior que zero.");
          const conta = { base: atividade.base, acumulada: atividade.acumulada + doMesmo.filter((x) => x.avancoPct == null).reduce((t, x) => t + (x.quantidade ?? 0), 0), prevista: atividade.prevista };
          if (!cabeNoSaldo(conta, l.quantidade)) throw new ErroDeRegra(mensagemDeSaldo(atividade, conta));
          unidade = atividade.unidade;
        }
      }
    } else if (atividade) {
      // Atividade sem item do contrato: o percentual continua informado à mão, sempre com justificativa.
      if (l.quantidade != null) throw new ErroDeRegra("Esta atividade não tem item do contrato. Informe o avanço (%) com a justificativa.");
      if (l.avancoPct != null && !justificativa) {
        throw new ErroDeRegra(l.avancoPct < atividade.avanco
          ? `O avanço anterior desta atividade é ${pctBr(atividade.avanco)}. Para registrar um valor menor, informe a justificativa.`
          : `Atividade sem item do contrato: informe a justificativa do avanço, com pelo menos ${JUSTIFICATIVA_MINIMA} caracteres.`);
      }
    }
    const novo = (await c.query(
      `insert into diario_servico (orgao_id, diario_id, atividade_id, descricao, local, avanco_pct, quantidade, unidade, justificativa, ajuste)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [a.orgaoId, id, atividade?.id ?? null, descricao, limpo(l.local), l.avancoPct ?? null, l.quantidade ?? null, l.quantidade != null ? unidade : null, justificativa, ajuste])).rows[0].id as string;
    return novo;
  } else {
    if (!limpo(l.descricao)) throw new ErroDeRegra("Descreva a ocorrência.");
    if (!["ocorrencia", "visita", "paralisacao"].includes(l.subtipo)) throw new ErroDeRegra("Escolha o tipo.");
    const par = l.subtipo === "paralisacao";
    if (par && !MOTIVOS.includes(l.motivo as Motivo)) throw new ErroDeRegra("Informe o motivo da paralisação.");
    if (par && !(l.horas && l.horas > 0 && l.horas <= 24)) throw new ErroDeRegra("Informe as horas paradas (até 24).");
    const atividade = par && l.atividadeId && uuid(l.atividadeId) ? d.atividades.find((x) => x.id === l.atividadeId) : null;
    if (par && l.atividadeId && !atividade) throw new ErroDeRegra("Atividade não encontrada no cronograma da obra.");
    if (!par && (l.atividadeId || limpo(l.remanejamento))) throw new ErroDeRegra("Atividade atingida e remanejamento da equipe valem só para paralisação.");
    await c.query("insert into diario_ocorrencia (orgao_id, diario_id, tipo, motivo, horas, descricao, atividade_id, remanejamento) values ($1,$2,$3,$4,$5,$6,$7,$8)",
      [a.orgaoId, id, l.subtipo, par ? l.motivo : null, par ? l.horas : null, limpo(l.descricao), atividade?.id ?? null, par ? limpo(l.remanejamento) : null]);
  }
}

export async function removerLinha(a: Ator, id: string, tipo: LinhaDiario["tipo"], linhaId: string) {
  if (!uuid(linhaId) || !(tipo in TABELA_LINHA)) throw new ErroDeRegra("Registro não encontrado.");
  const sobras = await comContexto(ctxCampo(a), async (c) => {
    await emRascunho(c, a, id);
    // As evidências anexadas ao serviço saem junto com ele.
    const arquivos = tipo === "servico"
      ? (await c.query("select arquivo from diario_anexo where servico_id = $1 and diario_id = $2 and arquivo is not null", [linhaId, id])).rows.map((l) => l.arquivo as string) : [];
    const r = await c.query(`delete from ${TABELA_LINHA[tipo]} where id = $1 and diario_id = $2${tipo === "ocorrencia" ? " and ocorrencia_seguranca_id is null" : ""}`, [linhaId, id]);
    if (!r.rowCount) throw new ErroDeRegra(tipo === "ocorrencia" ? "Ocorrência de segurança só sai pelo módulo de segurança." : "Registro não encontrado.");
    return arquivos;
  });
  if (sobras.length) await armazenamento()?.remover(sobras).catch(() => {});
}

/** Preenche o efetivo e os equipamentos com o que está alocado na obra no dia do diário. */
export async function trazerEquipeAlocada(a: Ator, id: string): Promise<number> {
  return comContexto(ctxCampo(a), async (c) => {
    const d = await emRascunho(c, a, id);
    let n = 0;
    if (!d.efetivo.length) {
      n += (await c.query(
        `insert into diario_efetivo (orgao_id, diario_id, funcao, empresa, quantidade)
         select $3, $4, coalesce(x.funcao, p.funcao), e.razao_social, count(*)
           from alocacao_pessoa x join pessoa p on p.id = x.pessoa_id left join empresa e on e.id = p.empresa_id
          where x.obra_id = $1 and x.inicio <= $2 and coalesce(x.fim, 'infinity'::date) >= $2
          group by coalesce(x.funcao, p.funcao), e.razao_social`, [d.obra.id, d.data, a.orgaoId, id])).rowCount ?? 0;
    }
    if (!d.equipamentos.length) {
      n += (await c.query(
        `insert into diario_equipamento (orgao_id, diario_id, descricao, quantidade, horas)
         select $3, $4, q.descricao, count(*),
                nullif((select max(z.horas) from apontamento_equipamento z join equipamento w on w.id = z.equipamento_id
                         where z.obra_id = $1 and z.data = $2 and w.descricao = q.descricao), 0)
           from alocacao_equipamento x join equipamento q on q.id = x.equipamento_id
          where x.obra_id = $1 and x.inicio <= $2 and coalesce(x.fim, 'infinity'::date) >= $2
          group by q.descricao`, [d.obra.id, d.data, a.orgaoId, id])).rowCount ?? 0;
    }
    if (!n) throw new ErroDeRegra("Não há equipe alocada na obra nesta data.");
    return n;
  });
}

/** Repete o efetivo e os equipamentos do último diário. */
export async function repetirAnterior(a: Ator, id: string): Promise<number> {
  return comContexto(ctxCampo(a), async (c) => {
    const d = await emRascunho(c, a, id);
    const ant = (await c.query("select id from diario where obra_id = $1 and data < $2 order by data desc limit 1", [d.obra.id, d.data])).rows[0];
    if (!ant) throw new ErroDeRegra("Não há diário anterior.");
    let n = 0;
    if (!d.efetivo.length) {
      n += (await c.query(`insert into diario_efetivo (orgao_id, diario_id, funcao, empresa, quantidade)
                            select orgao_id, $2, funcao, empresa, quantidade from diario_efetivo where diario_id = $1`, [ant.id, id])).rowCount ?? 0;
    }
    if (!d.equipamentos.length) {
      n += (await c.query(`insert into diario_equipamento (orgao_id, diario_id, descricao, quantidade, horas)
                            select orgao_id, $2, descricao, quantidade, horas from diario_equipamento where diario_id = $1`, [ant.id, id])).rowCount ?? 0;
    }
    if (!n) throw new ErroDeRegra("O diário já tem efetivo e equipamentos.");
    return n;
  });
}

export async function assinarDiario(a: Ator, id: string) {
  exigir(a, "diario.assinar");
  await comContexto(ctxCampo(a), async (c) => {
    const d = await lerDiario(c, a, id);
    if (d.situacao !== "rascunho") throw new ErroDeRegra("O diário já está assinado.");
    conferirAssinatura(d);
    await c.query("update diario set situacao = 'assinado' where id = $1", [id]);
  });
}

export async function vistarDiario(a: Ator, id: string, observacao: string | null) {
  exigirVer(a, "diario.ver");
  await comContexto(ctxCampo(a), async (c) => {
    const d = await lerDiario(c, a, id);
    exigirNoDiario(a, d.obra, "visto");
    if (d.situacao !== "assinado") throw new ErroDeRegra("O visto é dado no diário assinado.");
    if (d.vistoEm) throw new ErroDeRegra("O visto do fiscal já foi dado.");
    if (d.assinadoPorMim) throw new ErroDeRegra("O visto é de outra pessoa, não de quem assinou o diário.");
    await c.query("update diario set visto_em = now(), visto_observacao = $2 where id = $1", [id, limpo(observacao)]);
  });
}

export async function complementarDiario(a: Ator, id: string, texto: string) {
  exigirVer(a, "diario.ver");
  if (!limpo(texto)) throw new ErroDeRegra("Escreva o complemento.");
  await comContexto(ctxCampo(a), async (c) => {
    const d = await lerDiario(c, a, id);
    if (!podeNoDiario(a, d.obra.diarioPerfis, "preenchem") && !podeNoDiario(a, d.obra.diarioPerfis, "visto")) throw new SemPermissao();
    if (d.situacao !== "assinado") throw new ErroDeRegra("Diário em elaboração: edite o relato.");
    await c.query("insert into diario_complemento (orgao_id, diario_id, texto) values ($1,$2,$3)", [a.orgaoId, id, limpo(texto)]);
  });
}

// ---------------------------------------------------------------------------
// Relatório do período
// ---------------------------------------------------------------------------
export type RelatorioDiario = {
  obra: ObraCampo; de: string; ate: string; diarios: Diario[];
  diasCorridos: number; diasComDiario: number; diasUteisSemDiario: string[]; assinados: number; vistados: number;
  efetivoMedio: number; efetivoMaximo: number; homensDia: number; diasChuva: number;
  efetivoPorFuncao: { funcao: string; homensDia: number }[];
  paradas: { motivo: Motivo; horas: number; dias: number }[];
  avancos: { codigo: string; nome: string; de: number; ate: number }[];
  fotos: number;
};

export async function relatorioDiario(a: Ator, obraId: string, de: string, ate: string): Promise<RelatorioDiario> {
  exigirVer(a, "diario.ver");
  if (!dataValida(de) || !dataValida(ate) || ate < de) throw new ErroDeRegra("Período inválido.");
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    const ids = (await c.query("select id from diario where obra_id = $1 and data between $2 and $3 order by data", [obraId, de, ate])).rows;
    const diarios: Diario[] = [];
    for (const { id } of ids) diarios.push(await lerDiario(c, a, id));
    const cal = await feriados(c);
    const feitos = new Set(diarios.map((d) => d.data));
    const semDiario: string[] = [];
    let corridos = 0;
    const limite = ate < hoje() ? ate : somarDias(hoje(), -1);
    for (let d = de; d <= ate; d = somarDias(d, 1)) {
      corridos++;
      if (obra.inicio && d >= obra.inicio && d <= limite && diaDeTrabalho(d, cal) && !feitos.has(d)) semDiario.push(d);
    }
    const efetivos = diarios.map((d) => d.totalEfetivo);
    const porFuncao = new Map<string, number>();
    for (const d of diarios) for (const e of d.efetivo) porFuncao.set(e.funcao, (porFuncao.get(e.funcao) ?? 0) + e.quantidade);
    const paradas = new Map<Motivo, { horas: number; dias: Set<string> }>();
    for (const d of diarios) for (const o of d.ocorrencias) if (o.tipo === "paralisacao" && o.motivo) {
      const p = paradas.get(o.motivo) ?? { horas: 0, dias: new Set() };
      p.horas += o.horas ?? 0; p.dias.add(d.data); paradas.set(o.motivo, p);
    }
    const avancos = (await c.query(
      `select a.codigo, a.nome,
              coalesce((select percentual from avanco v where v.atividade_id = a.id and v.data < $2 order by v.data desc, v.criado_em desc limit 1), 0)::float8 as de,
              coalesce((select percentual from avanco v where v.atividade_id = a.id and v.data <= $3 order by v.data desc, v.criado_em desc limit 1), 0)::float8 as ate
         from atividade a join cronograma c on c.id = a.cronograma_id
        where c.obra_id = $1 and c.situacao = 'linha_base'
          and not exists (select 1 from atividade f where f.cronograma_id = a.cronograma_id and f.codigo like a.codigo || '.%')
        order by a.ordem`, [obraId, de, ate])).rows.filter((r) => r.ate > r.de);
    return {
      obra, de, ate, diarios, diasCorridos: corridos, diasComDiario: diarios.length, diasUteisSemDiario: semDiario,
      assinados: diarios.filter((d) => d.situacao === "assinado").length, vistados: diarios.filter((d) => d.vistoEm).length,
      efetivoMedio: efetivos.length ? Math.round((efetivos.reduce((s, n) => s + n, 0) / efetivos.length) * 10) / 10 : 0,
      efetivoMaximo: efetivos.length ? Math.max(...efetivos) : 0, homensDia: efetivos.reduce((s, n) => s + n, 0),
      diasChuva: diarios.filter((d) => d.climaManha.startsWith("chuva") || d.climaTarde.startsWith("chuva")).length,
      efetivoPorFuncao: [...porFuncao].map(([funcao, homensDia]) => ({ funcao, homensDia })).sort((x, y) => y.homensDia - x.homensDia),
      paradas: [...paradas].map(([motivo, p]) => ({ motivo, horas: p.horas, dias: p.dias.size })).sort((x, y) => y.horas - x.horas),
      avancos, fotos: diarios.reduce((s, d) => s + d.fotos.length, 0),
    };
  });
}

/** Diários e fotos do período, como evidência da medição. */
export async function evidenciasDoPeriodo(a: Ator, obraId: string, de: string, ate: string) {
  if (!pode(a, "diario.ver")) return null;
  return comContexto(ctxCampo(a), async (c) => {
    await obraNoAcesso(c, a, obraId);
    const diarios = (await c.query(
      `select d.id, d.numero, to_char(d.data, 'YYYY-MM-DD') as data, d.situacao, d.visto_em is not null as visto,
              coalesce((select sum(quantidade) from diario_efetivo where diario_id = d.id), 0)::int as efetivo,
              (select count(*) from foto where diario_id = d.id)::int as fotos,
              coalesce((select sum(horas) from diario_ocorrencia where diario_id = d.id and tipo = 'paralisacao'), 0)::float8 as "horasParadas"
         from diario d where d.obra_id = $1 and d.data between $2 and $3 order by d.data`, [obraId, de, ate])).rows;
    const fotos = (await c.query(
      `select ${COLUNAS_FOTO} from foto f left join usuario u on u.id = f.criado_por join diario d on d.id = f.diario_id
        where d.obra_id = $1 and d.data between $2 and $3 order by d.data, f.criado_em limit 12`, [obraId, de, ate])).rows as FotoResumo[];
    return { diarios, fotos };
  });
}

// ---------------------------------------------------------------------------
// Fotos
// ---------------------------------------------------------------------------
export type AlvoFoto = { diarioId?: string; naoConformidadeId?: string; ocorrenciaSegurancaId?: string; inspecaoId?: string; medicaoId?: string };
export type NovaFoto = {
  /** Só com medicaoId: o item do contrato que a foto comprova. */
  itemServicoId?: string | null;
  obraId: string; alvo: AlvoFoto; momento?: "antes" | "depois" | null; legenda?: string | null; tiradaEm?: string | null;
  latitude?: number | null; longitude?: number | null; mime: string; largura: number; altura: number; conteudo: Buffer; miniatura: Buffer;
};
export const TAMANHO_MAXIMO_FOTO = 3_000_000;

export async function enviarFoto(a: Ator, f: NovaFoto): Promise<string> {
  const alvos = Object.entries(f.alvo).filter(([, v]) => v);
  if (alvos.length !== 1 || !uuid(alvos[0][1] as string)) throw new ErroDeRegra("Foto sem destino.");
  const [tipo, alvoId] = alvos[0] as [keyof AlvoFoto, string];
  const acao: Acao = tipo === "medicaoId" ? "medicao.elaborar" : tipo === "diarioId" ? "diario.lancar" : tipo === "ocorrenciaSegurancaId" ? "seguranca.registrar"
    : tipo === "naoConformidadeId" ? (f.momento === "depois" ? "qualidade.corrigir" : "qualidade.registrar") : "qualidade.registrar";
  // Foto do diário: quem preenche o diário da obra, conferido adiante com a configuração dela.
  if (tipo === "diarioId" ? !pode(a, "diario.ver") : !pode(a, acao) && !(tipo === "naoConformidadeId" && pode(a, "qualidade.verificar"))) throw new SemPermissao();
  // O tipo vem do conteúdo da foto, não do que o navegador informou.
  const tipoReal = tipoDaImagem(f.conteudo);
  if (!tipoReal || !tipoDaImagem(f.miniatura)) throw new ErroDeRegra("Envie uma imagem JPEG, PNG ou WebP.");
  f = { ...f, mime: tipoReal };
  if (f.conteudo.length === 0 || f.conteudo.length > TAMANHO_MAXIMO_FOTO) throw new ErroDeRegra("A foto passa de 3 MB.");
  if (f.miniatura.length === 0 || f.miniatura.length > 200_000) throw new ErroDeRegra("Miniatura inválida.");
  if (!(f.largura > 0 && f.largura <= 4000 && f.altura > 0 && f.altura <= 4000)) throw new ErroDeRegra("Dimensões da foto inválidas.");
  const lat = f.latitude != null && Number.isFinite(f.latitude) && Math.abs(f.latitude) <= 90 ? f.latitude : null;
  const lng = f.longitude != null && Number.isFinite(f.longitude) && Math.abs(f.longitude) <= 180 ? f.longitude : null;
  const tirada = f.tiradaEm && !Number.isNaN(Date.parse(f.tiradaEm)) ? new Date(f.tiradaEm) : null;
  const arm = armazenamento();
  const id = randomUUID();
  const enviados: string[] = [];
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, f.obraId);
    if (tipo === "diarioId") exigirNoDiario(a, obra, "preenchem");
    const tabela = { diarioId: "diario", naoConformidadeId: "nao_conformidade", ocorrenciaSegurancaId: "ocorrencia_seguranca", inspecaoId: "inspecao", medicaoId: "medicao" }[tipo];
    const alvo = (await c.query(
      tipo === "medicaoId" ? "select k.obra_id, m.situacao, m.contrato_id from medicao m join contrato k on k.id = m.contrato_id where m.id = $1" : `select obra_id from ${tabela} where id = $1`,
      [alvoId])).rows[0];
    if (!alvo || alvo.obra_id !== f.obraId) throw new ErroDeRegra("Destino da foto não encontrado.");
    let item: string | null = null;
    if (tipo === "medicaoId") {
      if (alvo.situacao !== "rascunho") throw new ErroDeRegra("Só a medição em elaboração recebe fotos.");
      if (!uuid(f.itemServicoId)) throw new ErroDeRegra("Escolha o item que a foto comprova.");
      if (!(await c.query("select 1 from item_medido where medicao_id = $1 and item_servico_id = $2", [alvoId, f.itemServicoId])).rowCount) {
        throw new ErroDeRegra("Este item não tem quantidade lançada nesta medição.");
      }
      item = f.itemServicoId!;
    }
    if (tipo === "naoConformidadeId") {
      const nc = (await c.query("select situacao from nao_conformidade where id = $1", [alvoId])).rows[0];
      if (nc.situacao === "encerrada" || nc.situacao === "cancelada") throw new ErroDeRegra("Não conformidade encerrada não recebe fotos.");
    }
    const coluna = { diarioId: "diario_id", naoConformidadeId: "nao_conformidade_id", ocorrenciaSegurancaId: "ocorrencia_seguranca_id", inspecaoId: "inspecao_id", medicaoId: "medicao_id" }[tipo];
    // Com armazenamento configurado, os bytes vão para lá e o banco guarda o caminho.
    let arquivo: string | null = null, arquivoMini: string | null = null;
    if (arm) {
      arquivo = caminhoDoArquivo(a.orgaoId, "fotos", f.obraId, `${id}.${extensaoDoMime(f.mime)}`);
      arquivoMini = caminhoDoArquivo(a.orgaoId, "fotos", f.obraId, `${id}-miniatura.jpg`);
      enviados.push(arquivo);
      await arm.guardar(arquivo, f.conteudo, f.mime);
      enviados.push(arquivoMini);
      await arm.guardar(arquivoMini, f.miniatura, "image/jpeg");
    }
    return (await c.query(
      `insert into foto (id, orgao_id, obra_id, ${coluna}, momento, legenda, tirada_em, latitude, longitude, mime, largura, altura, conteudo, miniatura, arquivo, arquivo_miniatura, item_servico_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning id`,
      [id, a.orgaoId, f.obraId, alvoId, tipo === "naoConformidadeId" ? (f.momento ?? "antes") : null, limpo(f.legenda), tirada, lat, lng,
        f.mime, Math.round(f.largura), Math.round(f.altura), arm ? null : f.conteudo, arm ? null : f.miniatura, arquivo, arquivoMini, item])).rows[0].id as string;
  }).catch(async (e) => {
    // Nada fica solto no armazenamento se a gravação no banco não acontecer.
    if (arm && enviados.length) await arm.remover(enviados).catch(() => {});
    throw e;
  });
}

export async function lerFoto(a: Ator, id: string, miniatura: boolean): Promise<{ mime: string; bytes: Buffer } | null> {
  if (!uuid(id)) return null;
  if (!pode(a, "diario.ver") && !pode(a, "qualidade.ver") && !pode(a, "seguranca.ver") && !pode(a, "medicao.ver")) return null;
  const r = await comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "f.obra_id", 2);
    const r = (await c.query(
      `select ${miniatura ? "'image/jpeg' as mime, f.miniatura as bytes, f.arquivo_miniatura as arquivo" : "f.mime, f.conteudo as bytes, f.arquivo"} from foto f where f.id = $1 and ${v.sql}`,
      [id, ...v.params])).rows[0];
    return (r ?? null) as { mime: string; bytes: Buffer | null; arquivo: string | null } | null;
  });
  return lerGuardado(r);
}

/** Bytes de um arquivo que está no armazenamento ou, se ainda não mudou, no banco. */
export async function lerGuardado(r: { mime: string; bytes: Buffer | null; arquivo: string | null } | null) {
  if (!r) return null;
  // Durante a mudança, o arquivo pode estar nos dois lugares; o armazenamento vale.
  if (r.arquivo) {
    const bytes = await armazenamentoObrigatorio().ler(r.arquivo);
    if (bytes) return { mime: r.mime, bytes };
    if (!r.bytes) return null;
  }
  return r.bytes ? { mime: r.mime, bytes: r.bytes } : null;
}

/** Fotos da medição, cada uma com o item do contrato que comprova. */
export async function fotosDaMedicao(a: Ator, medicaoId: string) {
  if (!pode(a, "medicao.ver") || !uuid(medicaoId)) return [];
  return comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "f.obra_id", 2);
    return (await c.query(
      `select ${COLUNAS_FOTO}, f.item_servico_id as "itemServicoId", i.numero as "itemNumero", i.descricao as "itemDescricao"
         from foto f left join usuario u on u.id = f.criado_por join item_servico i on i.id = f.item_servico_id
        where f.medicao_id = $1 and ${v.sql} order by i.ordem, f.tirada_em nulls last, f.criado_em`, [medicaoId, ...v.params])).rows as
      (FotoResumo & { itemServicoId: string; itemNumero: string; itemDescricao: string })[];
  });
}

/** Exclui foto de medição ainda em elaboração. Depois de atestada, a evidência fica. */
export async function excluirFotoDaMedicao(a: Ator, id: string) {
  exigir(a, "medicao.elaborar");
  if (!uuid(id)) throw new ErroDeRegra("Foto não encontrada.");
  const caminhos = await comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "f.obra_id", 2);
    const r = await c.query(
      `delete from foto f using medicao m where f.id = $1 and m.id = f.medicao_id and m.situacao = 'rascunho' and ${v.sql} returning f.arquivo, f.arquivo_miniatura`, [id, ...v.params]);
    if (!r.rowCount) throw new ErroDeRegra("Foto de medição já atestada não se exclui.");
    return [r.rows[0].arquivo, r.rows[0].arquivo_miniatura].filter(Boolean) as string[];
  });
  if (caminhos.length) await armazenamentoObrigatorio().remover(caminhos).catch((e) => console.error("Foto excluída, arquivo não removido:", caminhos, e));
}

export async function excluirFoto(a: Ator, id: string) {
  exigirVer(a, "diario.ver");
  if (!uuid(id)) throw new ErroDeRegra("Foto não encontrada.");
  await comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "obra_id", 2);
    // Só quem preenche o diário da obra retira a foto dele.
    const dp = obrasDoDiario(a, "preenchem", "obra_id", 2 + v.params.length);
    if (dp.params.length && (await c.query(`select 1 from foto where id = $1 and diario_id is not null and ${v.sql} and not ${dp.sql}`, [id, ...v.params, ...dp.params])).rowCount) {
      throw new SemPermissao("Seu perfil não preenche o diário desta obra.");
    }
    const r = await c.query(`delete from foto where id = $1 and diario_id is not null and ${v.sql} returning arquivo, arquivo_miniatura`, [id, ...v.params]);
    if (!r.rowCount) throw new ErroDeRegra("Foto de evidência não se exclui.");
    return [r.rows[0].arquivo, r.rows[0].arquivo_miniatura].filter(Boolean) as string[];
  }).then(async (caminhos) => {
    // Remove do armazenamento só depois de a exclusão valer no banco.
    if (caminhos.length) await armazenamentoObrigatorio().remover(caminhos).catch((e) => console.error("Foto excluída, arquivo não removido:", caminhos, e));
  });
}

// ---------------------------------------------------------------------------
// Pendências de campo para o início
// ---------------------------------------------------------------------------
export type PendenciaCampo = { texto: string; href: string; grave: boolean };

export async function pendenciasDeCampo(a: Ator): Promise<PendenciaCampo[]> {
  const verDiario = pode(a, "diario.ver"), verQual = pode(a, "qualidade.ver"), verSeg = pode(a, "seguranca.ver");
  if (!verDiario && !verQual && !verSeg) return [];
  return comContexto(ctxCampo(a), async (c) => {
    const p: PendenciaCampo[] = [];
    const v = obrasVisiveis(a, "o.id", 1);
    const obras = (await c.query(`select o.id from obra o where o.situacao = 'em_execucao' and ${v.sql}`, v.params)).rows as { id: string }[];
    if (verDiario && obras.length) {
      let dias = 0, semHoje = 0, semVisto = 0;
      const comPendencia: { id: string; mes: string; inicio: string | null }[] = [];
      for (const { id } of obras) {
        const obra = await obraNoAcesso(c, a, id);
        const pend = await diasPendentes(c, obra);
        dias += pend.length;
        if (pend.length) comPendencia.push({ id, mes: pend[0].slice(0, 7), inicio: obra.inicio });
        if (!(await c.query("select 1 from diario where obra_id = $1 and data = $2", [id, hoje()])).rowCount) semHoje++;
        if (podeNoDiario(a, obra.diarioPerfis, "visto")) {
          semVisto += (await c.query("select count(*)::int as n from diario where obra_id = $1 and situacao = 'assinado' and visto_em is null", [id])).rows[0].n;
        }
      }
      // Com uma obra só, o número leva direto ao calendário dela, no mês da pendência mais antiga.
      if (dias) {
        const uma = comPendencia.length === 1 ? comPendencia[0] : null;
        const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
        p.push({
          texto: `${dias} ${dias === 1 ? "dia útil" : "dias úteis"} sem diário de obra, ${uma ? `contados desde o início da obra${uma.inicio ? ` (${br(uma.inicio)})` : ""}` : `em ${comPendencia.length} obras, contados desde o início de cada uma`}`,
          href: uma ? `/obras/${uma.id}/diario?mes=${uma.mes}#calendario` : "/diario#obras", grave: true,
        });
      }
      if (semHoje) p.push({ texto: `${semHoje} ${semHoje === 1 ? "obra" : "obras"} sem o diário de hoje`, href: "/diario", grave: false });
      if (semVisto) p.push({ texto: `${semVisto} ${semVisto === 1 ? "diário aguarda" : "diários aguardam"} o seu visto`, href: "/diario#sem-visto", grave: false });
    }
    const vn = obrasVisiveis(a, "n.obra_id", 1);
    if (verQual || verSeg) {
      const r = (await c.query(
        `select n.area, count(*) filter (where n.prazo < hoje_local())::int as vencidas, count(*) filter (where n.situacao = 'corrigida')::int as verificar
           from nao_conformidade n where n.situacao in ('aberta', 'corrigida') and ${vn.sql} group by n.area`, vn.params)).rows;
      for (const l of r) {
        if (l.area === "qualidade" && !verQual) continue;
        if (l.area === "seguranca" && !verSeg) continue;
        const nome = l.area === "qualidade" ? "qualidade" : "segurança";
        if (l.vencidas) p.push({ texto: `${l.vencidas} ${l.vencidas === 1 ? "não conformidade" : "não conformidades"} de ${nome} com prazo vencido`, href: `/${l.area}`, grave: true });
        if (l.verificar && pode(a, "qualidade.verificar")) p.push({ texto: `${l.verificar} ${l.verificar === 1 ? "correção aguarda" : "correções aguardam"} verificação (${nome})`, href: `/${l.area}`, grave: false });
      }
    }
    if (verSeg) {
      const vs = obrasVisiveis(a, "s.obra_id", 1);
      const n = (await c.query(`select count(*)::int as n from ocorrencia_seguranca s where s.situacao = 'aberta' and s.prazo < hoje_local() and ${vs.sql}`, vs.params)).rows[0].n;
      if (n) p.push({ texto: `${n} ${n === 1 ? "ação corretiva de segurança vencida" : "ações corretivas de segurança vencidas"}`, href: "/seguranca", grave: true });
    }
    return p;
  });
}

/** Dias e horas parados por motivo registrados no diário, para justificar prazo. */
export async function paradasDaObra(a: Ator, obraId: string) {
  if (!pode(a, "diario.ver")) return [];
  return comContexto(ctxCampo(a), async (c) => {
    await obraNoAcesso(c, a, obraId);
    return (await c.query(
      `select o.motivo, count(distinct o.diario_id)::int as dias, sum(o.horas)::float8 as horas
         from diario_ocorrencia o join diario d on d.id = o.diario_id
        where d.obra_id = $1 and o.tipo = 'paralisacao' group by o.motivo order by 3 desc`, [obraId])).rows as { motivo: Motivo; dias: number; horas: number }[];
  });
}
