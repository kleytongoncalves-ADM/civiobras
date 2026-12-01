import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { contratoNaTransacao } from "./contratos";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export type PendenciaDaReuniao = { id: string; descricao: string; responsavel: string | null; prazo: string | null; resolvidaEm: Date | null; resolvidaPor: string | null };
export type Reuniao = {
  id: string; data: string; local: string | null; participantes: string; pauta: string | null; ata: string | null;
  registradaPor: string | null; pendencias: PendenciaDaReuniao[];
};

/** Reuniões de formalização do contrato, da mais recente para a mais antiga, com as pendências de cada uma. */
export async function reunioesDoContrato(a: Ator, contratoId: string): Promise<Reuniao[]> {
  return comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    const r = (await c.query(
      `select r.id, to_char(r.data, 'YYYY-MM-DD') as data, r.local, r.participantes, r.pauta, r.ata, u.nome as "registradaPor"
         from reuniao_formalizacao r left join usuario u on u.id = r.criado_por where r.contrato_id = $1 order by r.data desc, r.criado_em desc`, [contratoId])).rows as Omit<Reuniao, "pendencias">[];
    const p = (await c.query(
      `select p.id, p.reuniao_id as "reuniaoId", p.descricao, p.responsavel, to_char(p.prazo, 'YYYY-MM-DD') as prazo, p.resolvida_em as "resolvidaEm", u.nome as "resolvidaPor"
         from reuniao_pendencia p join reuniao_formalizacao r on r.id = p.reuniao_id left join usuario u on u.id = p.resolvida_por
        where r.contrato_id = $1 order by p.resolvida_em is not null, p.prazo nulls last, p.criado_em`, [contratoId])).rows as (PendenciaDaReuniao & { reuniaoId: string })[];
    return r.map((x) => ({ ...x, pendencias: p.filter((y) => y.reuniaoId === x.id) }));
  });
}

export type DadosReuniao = { data: string; local?: string | null; participantes: string; pauta?: string | null; ata?: string | null };

export async function registrarReuniao(a: Ator, contratoId: string, d: DadosReuniao, reuniaoId?: string): Promise<string> {
  exigir(a, "contrato.editar");
  if (!dataValida(d.data)) throw new ErroDeRegra("Informe a data da reunião.");
  if (!limpo(d.participantes)) throw new ErroDeRegra("Informe os participantes.");
  return comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    const campos = [d.data, limpo(d.local), limpo(d.participantes), limpo(d.pauta), limpo(d.ata)];
    if (reuniaoId) {
      const r = await c.query("update reuniao_formalizacao set data = $3, local = $4, participantes = $5, pauta = $6, ata = $7 where id = $2 and contrato_id = $1",
        [contratoId, reuniaoId, ...campos]);
      if (!r.rowCount) throw new ErroDeRegra("Reunião não encontrada.");
      return reuniaoId;
    }
    return (await c.query(
      "insert into reuniao_formalizacao (orgao_id, contrato_id, data, local, participantes, pauta, ata) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [a.orgaoId, contratoId, ...campos])).rows[0].id as string;
  });
}

export async function adicionarPendenciaDaReuniao(a: Ator, contratoId: string, reuniaoId: string, d: { descricao: string; responsavel?: string | null; prazo?: string | null }) {
  exigir(a, "contrato.editar");
  if (!limpo(d.descricao)) throw new ErroDeRegra("Descreva a pendência.");
  if (limpo(d.prazo) && !dataValida(d.prazo)) throw new ErroDeRegra("Prazo inválido.");
  await comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    if (!uuid(reuniaoId) || !(await c.query("select 1 from reuniao_formalizacao where id = $1 and contrato_id = $2", [reuniaoId, contratoId])).rowCount) {
      throw new ErroDeRegra("Reunião não encontrada.");
    }
    await c.query("insert into reuniao_pendencia (orgao_id, reuniao_id, descricao, responsavel, prazo) values ($1,$2,$3,$4,$5)",
      [a.orgaoId, reuniaoId, limpo(d.descricao), limpo(d.responsavel), limpo(d.prazo)]);
  });
}

/** Marca a pendência como resolvida, ou reabre. */
export async function resolverPendenciaDaReuniao(a: Ator, contratoId: string, pendenciaId: string, resolvida: boolean) {
  exigir(a, "contrato.editar");
  await comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    const r = await c.query(
      `update reuniao_pendencia p set resolvida_em = case when $3 then now() end, resolvida_por = case when $3 then $4::uuid end
        from reuniao_formalizacao r where r.id = p.reuniao_id and r.contrato_id = $1 and p.id = $2`, [contratoId, pendenciaId, resolvida, a.id]);
    if (!r.rowCount) throw new ErroDeRegra("Pendência não encontrada.");
  });
}
