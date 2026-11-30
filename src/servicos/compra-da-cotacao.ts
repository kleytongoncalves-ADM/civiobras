import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra } from "../lib/db";
import { ctxCampo, dataValida, hoje, obraNoAcesso, uuid } from "./campo";
import type { Apuracao } from "./cotacao-calculo";
import type { Ator } from "./obras";
import { exigir, pode } from "./permissoes";

/**
 * Liga a cotação de materiais homologada às compras da obra, sem pular etapa: a cotação vira uma
 * requisição com os materiais e as quantidades; quando outra pessoa a aprova, os preços dos
 * vencedores entram como cotações da requisição, prontos para emitir o pedido.
 */

export type CompraDaCotacao = {
  requisicao: { id: string; numero: number; situacao: string; pedidos: number } | null;
  podeGerar: boolean;
};

type ItemApurado = Apuracao["itens"][number];

async function apuracaoVigente(c: PoolClient, solicitacaoId: string) {
  const s = (await c.query(
    `select s.id, s.obra_id as "obraId", s.numero, s.situacao,
            (select ap.resultado from apuracao ap where ap.solicitacao_id = s.id order by ap.numero desc limit 1) as resultado
       from solicitacao_cotacao s where s.id = $1`, [solicitacaoId])).rows[0];
  if (!s) throw new ErroDeRegra("Cotação não encontrada.");
  const itens = ((s.resultado as Apuracao | null)?.itens ?? []).filter((i) => i.conviteId && i.preco);
  return { ...s, itens } as { id: string; obraId: string; numero: number | null; situacao: string; itens: ItemApurado[] };
}

export async function compraDaCotacao(a: Ator, solicitacaoId: string): Promise<CompraDaCotacao> {
  if (!pode(a, "suprimentos.ver") || !uuid(solicitacaoId)) return { requisicao: null, podeGerar: false };
  return comContexto(ctxCampo(a), async (c) => {
    const r = (await c.query(
      `select r.id, r.numero, r.situacao, (select count(*)::int from pedido p where p.requisicao_id = r.id and p.situacao <> 'cancelado') as pedidos
         from requisicao r where r.solicitacao_id = $1 and r.situacao not in ('recusada', 'cancelada') limit 1`, [solicitacaoId])).rows[0];
    return { requisicao: r ?? null, podeGerar: !r && pode(a, "suprimentos.requisitar") };
  });
}

/** Cria a requisição de compra com os materiais vencedores da cotação homologada. */
export async function requisitarDaCotacao(a: Ator, solicitacaoId: string, necessidade: string): Promise<string> {
  exigir(a, "suprimentos.requisitar");
  exigir(a, "cotacao.ver");
  if (!uuid(solicitacaoId)) throw new ErroDeRegra("Cotação não encontrada.");
  if (!dataValida(necessidade) || necessidade < hoje()) throw new ErroDeRegra("Informe a data em que o material é necessário.");
  return comContexto(ctxCampo(a), async (c) => {
    const s = await apuracaoVigente(c, solicitacaoId);
    await obraNoAcesso(c, a, s.obraId);
    if (s.situacao !== "apurada" || !s.itens.length) throw new ErroDeRegra("A requisição é gerada depois da apuração homologada.");
    const ja = await c.query("select 1 from requisicao where solicitacao_id = $1 and situacao not in ('recusada', 'cancelada')", [solicitacaoId]);
    if (ja.rowCount) throw new ErroDeRegra("Esta cotação já tem requisição de compra.");
    const nome = `cotação nº ${s.numero ?? "sem número"}`;
    const id = (await c.query(
      "insert into requisicao (orgao_id, obra_id, necessidade, observacao, solicitacao_id) values ($1,$2,$3,$4,$5) returning id",
      [a.orgaoId, s.obraId, necessidade, `Materiais da ${nome}, com apuração homologada.`, solicitacaoId])).rows[0].id as string;
    for (const i of s.itens) {
      let m = (await c.query("select id from material where codigo = $1", [i.codigo])).rows[0];
      if (!m) {
        m = (await c.query(
          "insert into material (orgao_id, codigo, descricao, unidade) values ($1,$2,$3,$4) on conflict do nothing returning id",
          [a.orgaoId, i.codigo, i.descricao, i.unidade])).rows[0]
          ?? (await c.query("select id from material where codigo = $1", [i.codigo])).rows[0];
      }
      if (!m) throw new ErroDeRegra(`Não foi possível levar o material ${i.descricao} para o catálogo.`);
      await c.query(
        `insert into requisicao_item (orgao_id, requisicao_id, material_id, quantidade, justificativa) values ($1,$2,$3,$4,$5)
         on conflict (requisicao_id, material_id) do update set quantidade = requisicao_item.quantidade + excluded.quantidade`,
        [a.orgaoId, id, m.id, i.quantidade, `Quantidade da ${nome}.`]);
    }
    return id;
  });
}

/**
 * Chamada quando a requisição é aprovada: registra, para cada fornecedor vencedor, a cotação da
 * requisição com os preços homologados e as condições da proposta. Devolve quantas entraram.
 */
export async function levarPrecosDaCotacao(c: PoolClient, orgaoId: string, requisicaoId: string): Promise<number> {
  const r = (await c.query("select solicitacao_id from requisicao where id = $1", [requisicaoId])).rows[0];
  if (!r?.solicitacao_id) return 0;
  const s = await apuracaoVigente(c, r.solicitacao_id);
  if (s.situacao !== "apurada" || !s.itens.length) return 0;
  const itensReq = new Map<string, string>((await c.query(
    "select ri.id, m.codigo from requisicao_item ri join material m on m.id = ri.material_id where ri.requisicao_id = $1", [requisicaoId])).rows.map((x) => [x.codigo, x.id]));
  const convites = (await c.query(
    `select cv.id, cv.empresa_id as "empresaId", e.ativa, p.prazo_entrega as prazo, p.condicao_pagamento as condicao, p.pagamento_dias as dias, p.frete::text as frete,
            case when (p.enviada_em at time zone 'America/Sao_Paulo')::date + p.validade_dias >= hoje_local()
                 then to_char((p.enviada_em at time zone 'America/Sao_Paulo')::date + p.validade_dias, 'YYYY-MM-DD') end as validade
       from convite_cotacao cv join empresa e on e.id = cv.empresa_id
       left join lateral (select * from proposta x where x.convite_id = cv.id order by x.versao desc limit 1) p on true
      where cv.id = any($1::uuid[])`, [[...new Set(s.itens.map((i) => i.conviteId))]])).rows;
  let n = 0;
  for (const cv of convites) {
    if (!cv.ativa) continue;
    const meus = s.itens.filter((i) => i.conviteId === cv.id && itensReq.has(i.codigo));
    if (!meus.length) continue;
    const ja = await c.query("select 1 from cotacao_compra where requisicao_id = $1 and empresa_id = $2", [requisicaoId, cv.empresaId]);
    if (ja.rowCount) continue;
    const condicao = cv.condicao ?? (cv.dias != null ? (cv.dias === 0 ? "À vista" : `${cv.dias} dias`) : null);
    const id = (await c.query(
      `insert into cotacao_compra (orgao_id, requisicao_id, empresa_id, validade, prazo_entrega, condicao_pagamento, frete, observacao)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [orgaoId, requisicaoId, cv.empresaId, cv.validade, cv.prazo, condicao, cv.frete ?? "0", `Preços da cotação nº ${s.numero ?? "sem número"}, apuração homologada.`])).rows[0].id;
    for (const i of meus) {
      await c.query(
        "insert into cotacao_compra_item (orgao_id, cotacao_id, requisicao_item_id, preco_unitario) values ($1,$2,$3,$4) on conflict do nothing",
        [orgaoId, id, itensReq.get(i.codigo), i.preco]);
    }
    n++;
  }
  return n;
}
