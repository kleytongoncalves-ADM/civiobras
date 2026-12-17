import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { exigir, pode, SemPermissao } from "./permissoes";
import type { Ator } from "./obras";
import { INTERVENCOES, type Intervencao } from "./rotulos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

export const TIPOS_IMOVEL = ["sede", "unidade", "inspetoria", "posto"] as const;
export type TipoImovel = (typeof TIPOS_IMOVEL)[number];
export const ROTULO_TIPO_IMOVEL: Record<TipoImovel, string> = { sede: "Sede", unidade: "Unidade", inspetoria: "Inspetoria", posto: "Posto" };
export type SituacaoImovel = "ativo" | "inativo";
export const ROTULO_SITUACAO_IMOVEL: Record<SituacaoImovel, string> = { ativo: "Ativo", inativo: "Inativo" };

export type DadosImovel = {
  nome: string;
  tipo: TipoImovel;
  codigo?: string | null;
  municipio: string;
  uf?: string | null;
  endereco?: string | null;
  cep?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  observacao?: string | null;
};

export type Imovel = Required<Omit<DadosImovel, "codigo" | "endereco" | "cep" | "latitude" | "longitude" | "observacao" | "uf">> & {
  id: string; codigo: string | null; uf: string; endereco: string | null; cep: string | null; latitude: number | null; longitude: number | null;
  observacao: string | null; situacao: SituacaoImovel; criadoEm: Date; alteradoEm: Date | null;
};

export type ResumoImovel = Imovel & { obras: number; orcamentos: number };

export class ImovelInvalido extends Error {
  constructor(public erros: Record<string, string>) {
    super("Dados inválidos.");
    this.name = "ImovelInvalido";
  }
}

/** Confere os dados do imóvel e devolve os erros por campo. */
export function validarImovel(d: DadosImovel): Record<string, string> {
  const e: Record<string, string> = {};
  if (!limpo(d.nome)) e.nome = "Informe o nome do imóvel.";
  else if (d.nome.trim().length > 160) e.nome = "O nome pode ter até 160 caracteres.";
  if (!TIPOS_IMOVEL.includes(d.tipo)) e.tipo = "Escolha o tipo: sede, unidade, inspetoria ou posto.";
  if (!limpo(d.municipio)) e.municipio = "Informe o município.";
  if (d.uf && !/^[A-Za-z]{2}$/.test(d.uf.trim())) e.uf = "A UF tem duas letras.";
  if (limpo(d.cep) && !/^\d{8}$/.test(soDigitos(d.cep))) e.cep = "O CEP tem 8 números.";
  if (limpo(d.codigo) && d.codigo!.trim().length > 30) e.codigo = "A identificação pode ter até 30 caracteres.";
  if (d.latitude != null && (Number.isNaN(d.latitude) || d.latitude < -90 || d.latitude > 90)) e.latitude = "Latitude entre -90 e 90.";
  if (d.longitude != null && (Number.isNaN(d.longitude) || d.longitude < -180 || d.longitude > 180)) e.longitude = "Longitude entre -180 e 180.";
  if ((d.latitude == null) !== (d.longitude == null)) e.latitude = e.latitude ?? "Informe latitude e longitude juntas.";
  return e;
}

/** Dentro do território brasileiro (com folga para ilhas oceânicas). */
const noBrasil = (lat: number, lon: number) => lat >= -34.5 && lat <= 6 && lon >= -74.5 && lon <= -28.5;

/**
 * Coordenadas pelo endereço (OpenStreetMap, pela mesma busca do modo construção). Tenta o endereço completo
 * e depois o CEP com o município. Sem resposta, o imóvel fica sem local e pode ser marcado no mapa.
 */
export async function localizarEndereco(d: Pick<DadosImovel, "endereco" | "cep" | "municipio" | "uf">): Promise<{ latitude: number; longitude: number } | null> {
  const uf = (limpo(d.uf) ?? "RJ").toUpperCase();
  const cep = soDigitos(d.cep);
  const termos = [
    limpo(d.endereco) ? `${d.endereco!.trim()}, ${d.municipio.trim()} - ${uf}` : null,
    cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}, ${d.municipio.trim()} - ${uf}` : null,
  ].filter((t): t is string => !!t);
  if (!termos.length) return null;
  const { buscarEndereco } = await import("./mapa-ruas");
  for (const termo of termos) {
    try {
      const r = (await buscarEndereco(termo)).find((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon) && noBrasil(x.lat, x.lon));
      if (r) return { latitude: Math.round(r.lat * 1e6) / 1e6, longitude: Math.round(r.lon * 1e6) / 1e6 };
    } catch { /* serviço fora do ar: tenta o próximo termo ou deixa sem local */ }
  }
  return null;
}

const COLUNAS = `i.id, i.nome, i.tipo, i.codigo, i.municipio, i.uf, i.endereco, i.cep, i.latitude::float8 as latitude, i.longitude::float8 as longitude,
  i.observacao, i.situacao, i.criado_em as "criadoEm", i.alterado_em as "alteradoEm"`;

function exigirVer(a: Ator) {
  if (!pode(a, "imovel.ver")) throw new SemPermissao("Seu perfil não consulta imóveis.");
}

/** Obras que a pessoa enxerga: direção vê todas; os demais, só as obras a que estão vinculados. */
export function obraVisivel(a: Ator, alias: string, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `exists (select 1 from vinculo_obra v where v.obra_id = ${alias}.id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local()))`,
    params: [a.id],
  };
}

/** Orçamentos que a pessoa enxerga (mesma regra da página Orçamentos). */
export function orcamentoVisivel(a: Ator, n: number) {
  if (!pode(a, "orcamento.ver")) return { sql: "false", params: [] as unknown[] };
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `((o.obra_id is null and o.criado_por = $${n}) or exists (select 1 from vinculo_obra v where v.obra_id = o.obra_id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local())))`,
    params: [a.id],
  };
}

function traduzirConflito(e: unknown): never {
  const m = (e as { constraint?: string; code?: string }) ?? {};
  if (m.code === "23505" && m.constraint === "imovel_codigo_unico") throw new ImovelInvalido({ codigo: "Já existe um imóvel com esta identificação." });
  if (m.code === "23505" && m.constraint === "imovel_nome_unico") throw new ImovelInvalido({ nome: "Já existe um imóvel com este nome neste município." });
  throw e;
}

function valores(d: DadosImovel) {
  return [
    d.nome.trim(), d.tipo, limpo(d.codigo)?.toUpperCase() ?? null, d.municipio.trim(), (limpo(d.uf) ?? "RJ").toUpperCase(),
    limpo(d.endereco), d.latitude ?? null, d.longitude ?? null, limpo(d.observacao), soDigitos(d.cep) || null,
  ];
}

export async function criarImovel(a: Ator, d: DadosImovel): Promise<string> {
  exigir(a, "imovel.gerenciar");
  const erros = validarImovel(d);
  if (Object.keys(erros).length) throw new ImovelInvalido(erros);
  const dados = d.latitude == null ? { ...d, ...(await localizarEndereco(d)) } : d;
  return comContexto(ctx(a), async (c) => {
    try {
      const r = await c.query(
        `insert into imovel (orgao_id, nome, tipo, codigo, municipio, uf, endereco, latitude, longitude, observacao, cep)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`, [a.orgaoId, ...valores(dados)]);
      return r.rows[0].id as string;
    } catch (e) { traduzirConflito(e); }
  });
}

export async function editarImovel(a: Ator, id: string, d: DadosImovel): Promise<void> {
  exigir(a, "imovel.gerenciar");
  const erros = validarImovel(d);
  if (Object.keys(erros).length) throw new ImovelInvalido(erros);
  const atual = await obterImovel(a, id);
  // Endereço mudou e as coordenadas ficaram as antigas (ou não há coordenadas): localiza de novo pelo endereço.
  const mudouEndereco = (limpo(d.endereco) ?? null) !== atual.endereco || (soDigitos(d.cep) || null) !== atual.cep
    || d.municipio.trim() !== atual.municipio || (limpo(d.uf) ?? "RJ").toUpperCase() !== atual.uf;
  const coordenadasAntigas = d.latitude == null || (d.latitude === atual.latitude && d.longitude === atual.longitude);
  let dados = d;
  if (d.latitude == null || (mudouEndereco && coordenadasAntigas)) {
    const achado = await localizarEndereco(d);
    dados = achado ? { ...d, ...achado } : mudouEndereco ? { ...d, latitude: null, longitude: null } : d;
  }
  await comContexto(ctx(a), async (c) => {
    try {
      await c.query(
        `update imovel set nome=$2, tipo=$3, codigo=$4, municipio=$5, uf=$6, endereco=$7, latitude=$8, longitude=$9, observacao=$10, cep=$11 where id=$1`,
        [id, ...valores(dados)]);
    } catch (e) { traduzirConflito(e); }
  });
}

/** Inativar não apaga nada: obras, orçamentos e histórico continuam consultáveis; só não recebe vínculos novos. */
export async function mudarSituacaoImovel(a: Ator, id: string, situacao: SituacaoImovel): Promise<void> {
  exigir(a, "imovel.gerenciar");
  if (situacao !== "ativo" && situacao !== "inativo") throw new ErroDeRegra("Situação inválida.");
  await obterImovel(a, id);
  await comContexto(ctx(a), (c) => c.query("update imovel set situacao = $2 where id = $1 and situacao <> $2", [id, situacao]));
}

export async function obterImovel(a: Ator, id: string): Promise<Imovel> {
  exigirVer(a);
  if (!uuid(id)) throw new ErroDeRegra("Imóvel não encontrado.");
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(`select ${COLUNAS} from imovel i where i.id = $1`, [id]);
    if (!r.rows[0]) throw new ErroDeRegra("Imóvel não encontrado.");
    return r.rows[0] as Imovel;
  });
}

export type FiltrosImovel = { busca?: string; tipo?: string; municipio?: string; situacao?: string };

export async function listarImoveis(a: Ator, f: FiltrosImovel = {}): Promise<ResumoImovel[]> {
  exigirVer(a);
  return comContexto(ctx(a), async (c) => {
    const params: unknown[] = [];
    const ob = obraVisivel(a, "b", 1);
    params.push(...ob.params);
    const orc = orcamentoVisivel(a, params.length + 1);
    params.push(...orc.params);
    const cond: string[] = ["true"];
    if (f.busca?.trim()) {
      params.push(`%${f.busca.trim()}%`);
      const n = params.length;
      cond.push(`(i.nome ilike $${n} or i.endereco ilike $${n} or i.codigo ilike $${n} or i.municipio ilike $${n})`);
    }
    if (f.tipo && (TIPOS_IMOVEL as readonly string[]).includes(f.tipo)) { params.push(f.tipo); cond.push(`i.tipo = $${params.length}`); }
    if (f.municipio?.trim()) { params.push(f.municipio.trim()); cond.push(`lower(i.municipio) = lower($${params.length})`); }
    if (f.situacao === "ativo" || f.situacao === "inativo") { params.push(f.situacao); cond.push(`i.situacao = $${params.length}`); }
    const r = await c.query(
      `select ${COLUNAS},
              (select count(*)::int from obra b where b.imovel_id = i.id and ${ob.sql}) as obras,
              (select count(*)::int from orcamento o left join obra b on b.id = o.obra_id
                where coalesce(b.imovel_id, o.imovel_id) = i.id and o.situacao <> 'substituido' and ${orc.sql}) as orcamentos
         from imovel i where ${cond.join(" and ")}
        order by i.situacao, case i.tipo when 'sede' then 0 when 'unidade' then 1 when 'inspetoria' then 2 else 3 end, i.nome`,
      params);
    return r.rows as ResumoImovel[];
  });
}

/** Municípios já cadastrados, para o filtro da listagem. */
export async function municipiosDosImoveis(a: Ator): Promise<string[]> {
  exigirVer(a);
  return comContexto(ctx(a), async (c) =>
    (await c.query("select distinct municipio from imovel order by municipio")).rows.map((l) => l.municipio as string));
}

/** Imóveis ativos para escolher num formulário de obra ou orçamento. */
export async function imoveisParaEscolher(a: Ator): Promise<{ id: string; nome: string; tipo: TipoImovel; municipio: string; situacao: SituacaoImovel }[]> {
  if (!pode(a, "imovel.ver")) return [];
  return comContexto(ctx(a), async (c) =>
    (await c.query("select id, nome, tipo, municipio, situacao from imovel order by situacao, nome")).rows);
}

export type ObraDoImovel = { id: string; codigo: string; nome: string; situacao: string; municipio: string | null; dataFimPrevista: string | null; intervencao: Intervencao | null };
export type OrcamentoDoImovel = {
  id: string; numero: number; versao: number; nome: string; situacao: string; obraId: string | null; obraCodigo: string | null; obraNome: string | null;
  vinculo: "obra" | "direto"; alteradoEm: Date;
};

export type PlantaDoImovel = { id: string; nome: string; obraId: string; obraCodigo: string; obraNome: string; alteradoEm: Date; elementos: number };

/** Endereço que abre a planta direto na vista 3D, com a volta para a ficha do imóvel. */
export const linkPlanta3D = (imovelId: string, plantaId: string) => `/estudos/${plantaId}?vista=3d&imovel=${imovelId}`;

/**
 * Plantas (estudos do modo construção) das obras do imóvel, em uma consulta só.
 * Vale o acesso da obra e do orçamento: só quem consulta orçamentos abre plantas, cada planta segue a obra a que
 * pertence e, quando já gerou orçamento, também o acesso a ele. Planta sem obra não pertence a imóvel nenhum e fica de fora;
 * o órgão é o da sessão (RLS) e é conferido de novo na junção.
 */
export async function plantasDoImovel(a: Ator, imovelId: string): Promise<PlantaDoImovel[]> {
  exigirVer(a);
  if (!uuid(imovelId) || !pode(a, "orcamento.ver")) return [];
  return comContexto(ctx(a), async (c) => {
    const ob = obraVisivel(a, "b", 2);
    const orc = orcamentoVisivel(a, 2);
    return (await c.query(
      `select e.id, e.nome, b.id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome", coalesce(e.alterado_em, e.criado_em) as "alteradoEm",
              jsonb_array_length(coalesce(e.geometria->'elementos', '[]'::jsonb))::int as elementos
         from estudo_planta e
         join obra b on b.id = e.obra_id and b.orgao_id = e.orgao_id
         join imovel i on i.id = b.imovel_id and i.orgao_id = b.orgao_id
         left join orcamento o on o.id = e.orcamento_id
        where i.id = $1 and ${ob.sql} and (e.orcamento_id is null or ${orc.sql})
        order by coalesce(e.alterado_em, e.criado_em) desc, e.id`, [imovelId, ...ob.params])).rows as PlantaDoImovel[];
  });
}

/** Obras e orçamentos do imóvel, dentro do acesso de quem consulta. O orçamento com obra vem pela obra; sem obra, pelo vínculo direto. */
export async function conteudoDoImovel(a: Ator, id: string) {
  const imovel = await obterImovel(a, id);
  return comContexto(ctx(a), async (c) => {
    const ob = obraVisivel(a, "b", 2);
    const obras = (await c.query(
      `select b.id, b.codigo, b.nome, b.situacao, b.municipio, to_char(b.data_fim_prevista, 'YYYY-MM-DD') as "dataFimPrevista", b.intervencao
         from obra b where b.imovel_id = $1 and ${ob.sql} order by b.criado_em desc`, [id, ...ob.params])).rows as ObraDoImovel[];
    const orc = orcamentoVisivel(a, 2);
    const orcamentos = (await c.query(
      `select o.id, o.numero, o.versao, o.nome, o.situacao, o.obra_id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome",
              case when o.obra_id is null then 'direto' else 'obra' end as vinculo, coalesce(o.alterado_em, o.criado_em) as "alteradoEm"
         from orcamento o left join obra b on b.id = o.obra_id
        where coalesce(b.imovel_id, o.imovel_id) = $1 and o.situacao <> 'substituido' and ${orc.sql}
        order by b.codigo nulls first, o.numero desc, o.versao desc`, [id, ...orc.params])).rows as OrcamentoDoImovel[];
    const historico = (await c.query(
      `select e.id, e.quando, e.tipo, e.resumo, u.nome as autor, e.registro_tipo as "registroTipo", e.registro_id as "registroId"
         from imovel_evento e left join usuario u on u.id = e.usuario_id
        where e.imovel_id = $1
          and (e.registro_tipo is distinct from 'obra' or exists (select 1 from obra b where b.id = e.registro_id and ${ob.sql}))
          and (e.registro_tipo is distinct from 'orcamento' or exists (select 1 from orcamento o where o.id = e.registro_id and ${orc.sql}))
          and (e.registro_tipo is distinct from 'ordem_servico' or exists (select 1 from ordem_servico s left join obra b on b.id = s.obra_id where s.id = e.registro_id and (s.obra_id is null or ${ob.sql})))
        order by e.quando desc, e.id limit 200`, [id, ...ob.params])).rows as {
          id: string; quando: Date; tipo: string; resumo: string; autor: string | null; registroTipo: string | null; registroId: string | null }[];
    return { imovel, obras, orcamentos, historico, verOrcamentos: pode(a, "orcamento.ver") };
  });
}

/** Vincula, troca ou retira o imóvel de um orçamento sem obra. Com obra, vale o imóvel da obra. */
export async function vincularOrcamentoAoImovel(a: Ator, orcamentoId: string, imovelId: string | null): Promise<void> {
  exigir(a, "orcamento.editar");
  if (!uuid(orcamentoId)) throw new ErroDeRegra("Orçamento não encontrado.");
  if (imovelId !== null && !uuid(imovelId)) throw new ErroDeRegra("Escolha um imóvel da lista.");
  await comContexto(ctx(a), async (c) => {
    const orc = orcamentoVisivel(a, 2);
    const o = (await c.query(
      `select o.id, o.obra_id, o.imovel_id from orcamento o where o.id = $1 and ${orc.sql} for update`, [orcamentoId, ...orc.params])).rows[0];
    if (!o) throw new ErroDeRegra("Orçamento não encontrado ou fora do seu acesso.");
    if (o.obra_id) throw new ErroDeRegra("Este orçamento é de uma obra e segue o imóvel dela. Altere o imóvel na obra.");
    if (imovelId && imovelId !== o.imovel_id) {
      const i = (await c.query("select situacao from imovel where id = $1", [imovelId])).rows[0];
      if (!i) throw new ErroDeRegra("Imóvel não encontrado.");
      if (i.situacao !== "ativo") throw new ErroDeRegra("Este imóvel está inativo. Reative-o antes de vincular novos orçamentos.");
    }
    await c.query("update orcamento set imovel_id = $2 where id = $1", [orcamentoId, imovelId]);
  });
}

/** Imóvel efetivo do orçamento e da obra que vai recebê-lo, para avisar a divergência antes de vincular. */
export async function divergenciaAoVincular(a: Ator, orcamentoId: string, obraId: string) {
  if (!uuid(orcamentoId) || !uuid(obraId)) return null;
  return comContexto(ctx(a), async (c) => {
    const r = (await c.query(
      `select o.imovel_id as "orcImovel", io.nome as "orcImovelNome", b.imovel_id as "obraImovel", ib.nome as "obraImovelNome"
         from orcamento o cross join obra b left join imovel io on io.id = o.imovel_id left join imovel ib on ib.id = b.imovel_id
        where o.id = $1 and b.id = $2`, [orcamentoId, obraId])).rows[0];
    if (!r || !r.orcImovel || r.orcImovel === r.obraImovel) return null;
    return r as { orcImovel: string; orcImovelNome: string; obraImovel: string | null; obraImovelNome: string | null };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Resumo financeiro e relatório do imóvel. Usa os mesmos números de contratos, medições e pagamentos do painel
// gerencial: contratado é o valor atual dos contratos assinados, medido é o bruto das medições aprovadas e pago,
// os pagamentos registrados. O custo médio divide o que foi pago pelo tempo do período de apuração.
// ---------------------------------------------------------------------------------------------------------------

export type FinanceiroObraImovel = {
  id: string; codigo: string; nome: string; situacao: string; intervencao: Intervencao | null;
  contratos: number; contratado: number; medido: number; pago: number; aPagar: number; saldo: number; orcado: number;
  /** Medições aprovadas e pagamentos com data dentro do período apurado. */
  medidoNoPeriodo: number; pagoNoPeriodo: number;
};
/** Linha do relatório por tipo de intervenção. Obras sem o campo entram em "Não informada" (chave null). */
export type IntervencaoImovel = {
  intervencao: Intervencao | null; obras: number; orcado: number; contratado: number; medidoNoPeriodo: number; pagoNoPeriodo: number;
};

/** Soma as obras por tipo de intervenção, na ordem do cadastro; a linha "Não informada" vem por último. */
export function somarPorIntervencao(obras: FinanceiroObraImovel[]): IntervencaoImovel[] {
  const chaves: (Intervencao | null)[] = [...INTERVENCOES, null];
  return chaves.map((k) => {
    const lista = obras.filter((o) => (o.intervencao ?? null) === k);
    const soma = (f: (o: FinanceiroObraImovel) => number) => lista.reduce((s, o) => s + f(o), 0);
    return {
      intervencao: k, obras: lista.length, orcado: soma((o) => o.orcado), contratado: soma((o) => o.contratado),
      medidoNoPeriodo: soma((o) => o.medidoNoPeriodo), pagoNoPeriodo: soma((o) => o.pagoNoPeriodo),
    };
  }).filter((l) => l.obras > 0);
}
export type PagamentoImovel = { data: string; valor: number; obraCodigo: string; contratoNumero: string; empresa: string | null; medicao: number | null };
export type FinanceiroImovel = {
  verFinanceiro: boolean;
  obras: FinanceiroObraImovel[];
  porIntervencao: IntervencaoImovel[];
  totais: { contratado: number; medido: number; pago: number; aPagar: number; saldo: number; orcado: number; orcamentosAprovados: number };
  periodo: { de: string; ate: string; dias: number; informado: boolean } | null;
  noPeriodo: { pago: number; medido: number; pagamentos: number };
  medias: { dia: number; mes: number; ano: number; mesProjetado: boolean; anoProjetado: boolean } | null;
  mensal: { mes: string; medido: number; pago: number }[];
  anual: { ano: string; medido: number; pago: number; dias: number; mediaDia: number }[];
  pagamentos: PagamentoImovel[];
  orcamentos: { id: string; rotulo: string; nome: string; situacao: string; obraCodigo: string | null; total: number }[];
};

const DIA_MS = 86_400_000;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA_MS) + 1;
const dataValida = (s: string | undefined | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const hojeLocal = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const MES_MEDIO = 365.2425 / 12;

/** Lê o período pedido; datas inválidas ou invertidas voltam ao padrão (do primeiro lançamento até hoje). */
export function lerPeriodo(p: { de?: string | null; ate?: string | null }, hoje = hojeLocal()) {
  const ate = dataValida(p.ate) && p.ate <= hoje ? p.ate : hoje;
  const de = dataValida(p.de) && p.de <= ate ? p.de : null;
  return { de, ate };
}

export type PedidoDePeriodo = { de?: string | null; ate?: string | null; mes?: string | null; ano?: string | null };

/**
 * Período pedido na tela: um mês (AAAA-MM), um ano (AAAA) ou um intervalo de datas. Mês e ano viram
 * o primeiro e o último dia; o que passar de hoje é cortado por lerPeriodo.
 */
export function periodoPedido(p: PedidoDePeriodo): { de?: string | null; ate?: string | null; modo: "mes" | "ano" | "intervalo" | "tudo" } {
  if (p.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(p.mes)) {
    const [a, m] = p.mes.split("-").map(Number);
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return { de: `${p.mes}-01`, ate: `${p.mes}-${String(ultimo).padStart(2, "0")}`, modo: "mes" };
  }
  if (p.ano && /^(19|20)\d{2}$/.test(p.ano)) return { de: `${p.ano}-01-01`, ate: `${p.ano}-12-31`, modo: "ano" };
  if (p.de || p.ate) return { de: p.de, ate: p.ate, modo: "intervalo" };
  return { modo: "tudo" };
}

/** Custo médio no período: o valor dividido pelos dias corridos, pelos meses médios e pelos anos. */
export function custoMedio(valor: number, dias: number) {
  if (dias <= 0) return null;
  return {
    dia: valor / dias,
    mes: valor / (dias / MES_MEDIO),
    ano: valor / (dias / 365.2425),
    mesProjetado: dias < Math.round(MES_MEDIO),
    anoProjetado: dias < 365,
  };
}

/** Meses YYYY-MM de `de` até `ate`, inclusive. */
export function mesesDoPeriodo(de: string, ate: string) {
  const r: string[] = [];
  let a = Number(de.slice(0, 4)), m = Number(de.slice(5, 7));
  const fimA = Number(ate.slice(0, 4)), fimM = Number(ate.slice(5, 7));
  while (a < fimA || (a === fimA && m <= fimM)) {
    r.push(`${a}-${String(m).padStart(2, "0")}`);
    m += 1; if (m > 12) { m = 1; a += 1; }
  }
  return r;
}

export async function financeiroDoImovel(a: Ator, id: string, pedido: { de?: string | null; ate?: string | null } = {}): Promise<FinanceiroImovel> {
  const { imovel: _i, obras, orcamentos: _o } = await conteudoDoImovel(a, id);
  const verFinanceiro = pode(a, "contrato.ver") && pode(a, "medicao.ver");
  const { listarContratos } = await import("./contratos");
  const { listarOrcamentos } = await import("./orcamentos");
  const ids = obras.map((o) => o.id);
  const [contratos, orcs] = await Promise.all([
    verFinanceiro && ids.length ? listarContratos(a) : Promise.resolve([]),
    pode(a, "orcamento.ver") ? listarOrcamentos(a) : Promise.resolve([]),
  ]);
  const ativosDoImovel = orcs.filter((o) => o.imovelId === id && o.situacao !== "substituido");
  const doImovel = ativosDoImovel.filter((o) => o.situacao === "aprovado");
  const orcamentos = ativosDoImovel.map((o) => ({
    id: o.id, rotulo: `${String(o.numero).padStart(3, "0")} v${o.versao}`, nome: o.nome, situacao: o.situacao,
    obraCodigo: o.obraId ? o.obraCodigo : null, total: Number(o.total) || 0,
  }));
  const n = (v: string | null | undefined) => Number(v ?? 0) || 0;

  const lancamentos = verFinanceiro && ids.length ? await comContexto(ctx(a), async (c) => {
    const pagamentos = (await c.query(
      `select to_char(p.data, 'YYYY-MM-DD') as data, p.valor::float8 as valor, b.codigo as "obraCodigo", k.numero as "contratoNumero",
              e.razao_social as empresa, m.numero as medicao, k.obra_id as "obraId"
         from pagamento p left join medicao m on m.id = p.medicao_id join contrato k on k.id = p.contrato_id join obra b on b.id = k.obra_id
         left join empresa e on e.id = k.empresa_id
        where k.obra_id = any($1::uuid[]) order by p.data, m.numero`, [ids])).rows as (PagamentoImovel & { obraId: string })[];
    const medicoes = (await c.query(
      `select to_char(m.aprovada_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as data, m.valor_bruto::float8 as valor, k.obra_id as "obraId"
         from medicao m join contrato k on k.id = m.contrato_id where k.obra_id = any($1::uuid[]) and m.situacao = 'aprovada'`, [ids])).rows as { data: string; valor: number; obraId: string }[];
    const aPagar = (await c.query(
      `select k.obra_id as id, coalesce(sum(m.valor_liquido - coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0)), 0)::float8 as "aPagar"
         from medicao m join contrato k on k.id = m.contrato_id where m.situacao = 'aprovada' and k.regime <> 'direta' and k.obra_id = any($1::uuid[]) group by k.obra_id`,
      [ids])).rows as { id: string; aPagar: number }[];
    // Início dos contratos assinados (ordem de serviço ou assinatura): o custo do imóvel começa a correr ali.
    const inicios = (await c.query(
      `select to_char(min(coalesce(k.data_ordem_servico, k.data_assinatura)), 'YYYY-MM-DD') as inicio
         from contrato k where k.obra_id = any($1::uuid[]) and k.situacao <> 'rascunho'`, [ids])).rows[0]?.inicio as string | null;
    return { pagamentos, medicoes, inicio: inicios, aPagar: new Map(aPagar.map((x) => [x.id, Math.max(0, x.aPagar)])) };
  }) : { pagamentos: [], medicoes: [], inicio: null as string | null, aPagar: new Map<string, number>() };

  const hoje = hojeLocal();
  const { de: deInformado, ate } = lerPeriodo(pedido, hoje);
  const datas = [...lancamentos.pagamentos.map((p) => p.data), ...lancamentos.medicoes.map((m) => m.data)].filter(Boolean).sort();
  // Sem data escolhida: do início do primeiro contrato (ou do primeiro lançamento, se vier antes) até hoje.
  const primeiro = datas.length ? [datas[0], lancamentos.inicio].filter((d): d is string => !!d).sort()[0] : null;
  const de = deInformado ?? (primeiro && primeiro <= ate ? primeiro : null);
  const dentro = (d: string) => !!de && d >= de && d <= ate;
  const pagos = lancamentos.pagamentos.filter((p) => dentro(p.data));
  const medidos = lancamentos.medicoes.filter((m) => dentro(m.data));

  const porObra: FinanceiroObraImovel[] = obras.map((o) => {
    const ks = contratos.filter((k) => k.obraId === o.id && k.situacao !== "rascunho");
    return {
      id: o.id, codigo: o.codigo, nome: o.nome, situacao: o.situacao, intervencao: o.intervencao ?? null, contratos: ks.length,
      medidoNoPeriodo: medidos.filter((m) => m.obraId === o.id).reduce((s, m) => s + m.valor, 0),
      pagoNoPeriodo: pagos.filter((p) => p.obraId === o.id).reduce((s, p) => s + p.valor, 0),
      contratado: ks.reduce((s, k) => s + n(k.valorAtual), 0),
      medido: ks.reduce((s, k) => s + n(k.medido), 0),
      pago: ks.reduce((s, k) => s + n(k.pago), 0),
      saldo: ks.reduce((s, k) => s + n(k.saldo), 0),
      aPagar: lancamentos.aPagar.get(o.id) ?? 0,
      orcado: orcs.filter((x) => x.obraId === o.id && x.situacao === "aprovado").reduce((s, x) => s + n(x.total), 0),
    };
  });
  const totais = {
    contratado: porObra.reduce((s, o) => s + o.contratado, 0),
    medido: porObra.reduce((s, o) => s + o.medido, 0),
    pago: porObra.reduce((s, o) => s + o.pago, 0),
    aPagar: porObra.reduce((s, o) => s + o.aPagar, 0),
    saldo: porObra.reduce((s, o) => s + o.saldo, 0),
    orcado: doImovel.reduce((s, x) => s + n(x.total), 0),
    orcamentosAprovados: doImovel.length,
  };

  const vazio = { verFinanceiro, obras: porObra, porIntervencao: somarPorIntervencao(porObra), totais, orcamentos, periodo: null, noPeriodo: { pago: 0, medido: 0, pagamentos: 0 }, medias: null, mensal: [], anual: [], pagamentos: [] };
  if (!de) return vazio;

  const dias = diasEntre(de, ate);
  const pagoNoPeriodo = pagos.reduce((s, p) => s + p.valor, 0);
  const mensal = mesesDoPeriodo(de, ate).map((mes) => ({
    mes,
    medido: medidos.filter((m) => m.data.startsWith(mes)).reduce((s, m) => s + m.valor, 0),
    pago: pagos.filter((p) => p.data.startsWith(mes)).reduce((s, p) => s + p.valor, 0),
  }));
  const anos = [...new Set(mensal.map((m) => m.mes.slice(0, 4)))];
  const anual = anos.map((ano) => {
    const inicio = de > `${ano}-01-01` ? de : `${ano}-01-01`;
    const fim = ate < `${ano}-12-31` ? ate : `${ano}-12-31`;
    const d = diasEntre(inicio, fim);
    const pago = mensal.filter((m) => m.mes.startsWith(ano)).reduce((s, m) => s + m.pago, 0);
    return { ano, medido: mensal.filter((m) => m.mes.startsWith(ano)).reduce((s, m) => s + m.medido, 0), pago, dias: d, mediaDia: d > 0 ? pago / d : 0 };
  });
  return {
    ...vazio,
    periodo: { de, ate, dias, informado: !!deInformado || ate !== hoje },
    noPeriodo: { pago: pagoNoPeriodo, medido: medidos.reduce((s, m) => s + m.valor, 0), pagamentos: pagos.length },
    medias: custoMedio(pagoNoPeriodo, dias),
    mensal, anual,
    pagamentos: pagos.map(({ obraId: _x, ...p }) => p),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Imóveis no mapa das obras, com o resumo do que acontece em cada um.
// ---------------------------------------------------------------------------------------------------------------

export type ImovelNoMapa = {
  id: string; nome: string; tipo: TipoImovel; situacao: SituacaoImovel; codigo: string | null;
  endereco: string | null; cep: string | null; municipio: string; uf: string; latitude: number | null; longitude: number | null;
  obras: number; emAndamento: number; manutencoes: number; concluidas: number;
  orcamentos: number; orcamentosSemObra: number; orcadoAprovado: number;
  obrasEmAndamento: { id: string; codigo: string; nome: string; situacao: string; tipo: string }[];
};

const ANDAMENTO = ["contratada", "em_execucao", "paralisada"];
const ENCERRADAS = ["concluida", "recebida_provisoriamente", "recebida_definitivamente"];

/** Imóveis do órgão para o mapa: os localizados viram ponto; os demais aparecem na lista para localizar. */
export async function imoveisNoMapa(a: Ator): Promise<ImovelNoMapa[]> {
  if (!pode(a, "imovel.ver")) return [];
  const verOrc = pode(a, "orcamento.ver");
  const { listarOrcamentos } = await import("./orcamentos");
  const orcs = verOrc ? await listarOrcamentos(a) : [];
  return comContexto(ctx(a), async (c) => {
    const ob = obraVisivel(a, "b", 1);
    const imoveis = (await c.query(`select ${COLUNAS} from imovel i order by i.situacao, i.nome`)).rows as Imovel[];
    const obras = (await c.query(
      `select b.id, b.codigo, b.nome, b.situacao::text, b.tipo::text, b.imovel_id as "imovelId"
         from obra b where b.imovel_id is not null and b.situacao <> 'cancelada' and ${ob.sql} order by b.codigo`, ob.params)).rows as
      { id: string; codigo: string; nome: string; situacao: string; tipo: string; imovelId: string }[];
    return imoveis.map((i) => {
      const doImovel = obras.filter((o) => o.imovelId === i.id);
      const andamento = doImovel.filter((o) => ANDAMENTO.includes(o.situacao));
      const orcDoImovel = orcs.filter((o) => o.imovelId === i.id && o.situacao !== "substituido" && o.situacao !== "cancelado");
      return {
        id: i.id, nome: i.nome, tipo: i.tipo, situacao: i.situacao, codigo: i.codigo, endereco: i.endereco, cep: i.cep,
        municipio: i.municipio, uf: i.uf, latitude: i.latitude, longitude: i.longitude,
        obras: doImovel.length,
        emAndamento: andamento.length,
        // Reformas e manutenção predial: obras do tipo "reforma" que ainda não terminaram.
        manutencoes: doImovel.filter((o) => o.tipo === "reforma" && !ENCERRADAS.includes(o.situacao)).length,
        concluidas: doImovel.filter((o) => ENCERRADAS.includes(o.situacao)).length,
        orcamentos: orcDoImovel.length,
        orcamentosSemObra: orcDoImovel.filter((o) => !o.obraId).length,
        orcadoAprovado: orcDoImovel.filter((o) => o.situacao === "aprovado").reduce((s, o) => s + (Number(o.total) || 0), 0),
        obrasEmAndamento: andamento.slice(0, 6).map(({ imovelId: _x, ...o }) => o),
      };
    });
  });
}

/** Coordenadas do imóvel do tipo sede, ativo e localizado, para quando o órgão ainda não marcou a sede. */
export async function sedeEntreImoveis(orgaoId: string, usuarioId: string): Promise<{ latitude: number; longitude: number; nome: string } | null> {
  return comContexto({ usuarioId, orgaoId }, async (c) => {
    const r = (await c.query(
      `select latitude::float8 as latitude, longitude::float8 as longitude, nome from imovel
        where tipo = 'sede' and situacao = 'ativo' and latitude is not null order by criado_em limit 1`)).rows[0];
    return r ?? null;
  });
}
