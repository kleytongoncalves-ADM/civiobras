import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { exigir, pode, SemPermissao } from "./permissoes";
import type { Ator } from "./obras";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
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
  latitude?: number | null;
  longitude?: number | null;
  observacao?: string | null;
};

export type Imovel = Required<Omit<DadosImovel, "codigo" | "endereco" | "latitude" | "longitude" | "observacao" | "uf">> & {
  id: string; codigo: string | null; uf: string; endereco: string | null; latitude: number | null; longitude: number | null;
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
  if (limpo(d.codigo) && d.codigo!.trim().length > 30) e.codigo = "A identificação pode ter até 30 caracteres.";
  if (d.latitude != null && (Number.isNaN(d.latitude) || d.latitude < -90 || d.latitude > 90)) e.latitude = "Latitude entre -90 e 90.";
  if (d.longitude != null && (Number.isNaN(d.longitude) || d.longitude < -180 || d.longitude > 180)) e.longitude = "Longitude entre -180 e 180.";
  if ((d.latitude == null) !== (d.longitude == null)) e.latitude = e.latitude ?? "Informe latitude e longitude juntas.";
  return e;
}

const COLUNAS = `i.id, i.nome, i.tipo, i.codigo, i.municipio, i.uf, i.endereco, i.latitude::float8 as latitude, i.longitude::float8 as longitude,
  i.observacao, i.situacao, i.criado_em as "criadoEm", i.alterado_em as "alteradoEm"`;

function exigirVer(a: Ator) {
  if (!pode(a, "imovel.ver")) throw new SemPermissao("Seu perfil não consulta imóveis.");
}

/** Obras que a pessoa enxerga: direção vê todas; os demais, só as obras a que estão vinculados. */
function obraVisivel(a: Ator, alias: string, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `exists (select 1 from vinculo_obra v where v.obra_id = ${alias}.id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local()))`,
    params: [a.id],
  };
}

/** Orçamentos que a pessoa enxerga (mesma regra da página Orçamentos). */
function orcamentoVisivel(a: Ator, n: number) {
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
    limpo(d.endereco), d.latitude ?? null, d.longitude ?? null, limpo(d.observacao),
  ];
}

export async function criarImovel(a: Ator, d: DadosImovel): Promise<string> {
  exigir(a, "imovel.gerenciar");
  const erros = validarImovel(d);
  if (Object.keys(erros).length) throw new ImovelInvalido(erros);
  return comContexto(ctx(a), async (c) => {
    try {
      const r = await c.query(
        `insert into imovel (orgao_id, nome, tipo, codigo, municipio, uf, endereco, latitude, longitude, observacao)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [a.orgaoId, ...valores(d)]);
      return r.rows[0].id as string;
    } catch (e) { traduzirConflito(e); }
  });
}

export async function editarImovel(a: Ator, id: string, d: DadosImovel): Promise<void> {
  exigir(a, "imovel.gerenciar");
  const erros = validarImovel(d);
  if (Object.keys(erros).length) throw new ImovelInvalido(erros);
  await obterImovel(a, id);
  await comContexto(ctx(a), async (c) => {
    try {
      await c.query(
        `update imovel set nome=$2, tipo=$3, codigo=$4, municipio=$5, uf=$6, endereco=$7, latitude=$8, longitude=$9, observacao=$10 where id=$1`,
        [id, ...valores(d)]);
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

export type ObraDoImovel = { id: string; codigo: string; nome: string; situacao: string; municipio: string | null; dataFimPrevista: string | null };
export type OrcamentoDoImovel = {
  id: string; numero: number; versao: number; nome: string; situacao: string; obraId: string | null; obraCodigo: string | null; obraNome: string | null;
  vinculo: "obra" | "direto"; alteradoEm: Date;
};

/** Obras e orçamentos do imóvel, dentro do acesso de quem consulta. O orçamento com obra vem pela obra; sem obra, pelo vínculo direto. */
export async function conteudoDoImovel(a: Ator, id: string) {
  const imovel = await obterImovel(a, id);
  return comContexto(ctx(a), async (c) => {
    const ob = obraVisivel(a, "b", 2);
    const obras = (await c.query(
      `select b.id, b.codigo, b.nome, b.situacao, b.municipio, to_char(b.data_fim_prevista, 'YYYY-MM-DD') as "dataFimPrevista"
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
        where e.imovel_id = $1 order by e.quando desc, e.id limit 200`, [id])).rows as {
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
