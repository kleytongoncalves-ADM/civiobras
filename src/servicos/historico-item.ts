import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { dec, texto, ZERO } from "../lib/decimal";
import { contratoNaTransacao } from "./contratos";
import type { Ator } from "./obras";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/**
 * Histórico de um item do contrato: quantidade na assinatura, cada aditivo que a mudou (com a data de
 * eficácia e o documento) e cada medição, com o contratado em vigor e o saldo naquela data.
 * Responde "qual era o saldo deste item na data da medição 03 e qual documento o alterou depois?".
 */
export type EventoItem = {
  data: string; tipo: "contrato" | "aditivo" | "medicao";
  titulo: string; href: string | null; situacao: string | null;
  /** Aditivo: variação de quantidade. Medição: quantidade medida e glosada. */
  variacao: string | null; medido: string | null; glosado: string | null;
  /** Contratado em vigor e acumulado aprovado na data, e o saldo que sobra. */
  vigente: string; acumulado: string; saldo: string;
};

export type HistoricoItem = {
  contrato: { id: string; numero: string; obraCodigo: string | null };
  item: { id: string; numero: string; descricao: string; unidade: string; precoUnitario: string; inicial: string; vigente: string; incluidoPor: number | null };
  eventos: EventoItem[];
  naData: {
    data: string; vigente: string; acumulado: string; saldo: string;
    medicoes: number[];
    depois: { numero: number; data: string; variacao: string; aditivoId: string }[];
  } | null;
};

export async function historicoDoItem(a: Ator, contratoId: string, itemId: string, data?: string | null): Promise<HistoricoItem> {
  if (!uuid(itemId)) throw new ErroDeRegra("Item não encontrado.");
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId);
    const i = (await c.query(
      `select i.id, i.numero, i.descricao, i.unidade, i.preco_unitario::text as "precoUnitario", i.quantidade::text as inicial,
              quantidade_vigente(i.id)::text as vigente, x.numero as "incluidoPor", to_char(k.data_assinatura, 'YYYY-MM-DD') as assinatura
         from item_servico i join contrato k on k.id = i.contrato_id left join aditivo x on x.id = i.aditivo_id
        where i.id = $1 and i.contrato_id = $2`, [itemId, contratoId])).rows[0];
    if (!i) throw new ErroDeRegra("Item não encontrado neste contrato.");
    const ads = (await c.query(
      `select x.id, x.numero, x.situacao::text as situacao, to_char(coalesce(x.data_eficacia, x.data_assinatura), 'YYYY-MM-DD') as data,
              to_char(x.data_eficacia, 'YYYY-MM-DD') as eficacia, ai.quantidade::text as variacao
         from aditivo_item ai join aditivo x on x.id = ai.aditivo_id
        where ai.item_servico_id = $1 and x.situacao = 'assinado' order by coalesce(x.data_eficacia, x.data_assinatura), x.numero`, [itemId])).rows as
      { id: string; numero: number; situacao: string; data: string; eficacia: string | null; variacao: string }[];
    const meds = (await c.query(
      `select m.id, m.numero, m.ajuste, m.situacao::text as situacao, to_char(m.periodo_fim, 'YYYY-MM-DD') as data, n.quantidade::text as medido,
              coalesce((select sum(g.quantidade) from glosa g where g.medicao_id = m.id and g.item_servico_id = n.item_servico_id), 0)::text as glosado,
              quantidade_vigente_em($1, m.periodo_fim)::text as vigente
         from item_medido n join medicao m on m.id = n.medicao_id
        where n.item_servico_id = $1 and m.situacao <> 'cancelada' order by m.periodo_fim, m.numero`, [itemId])).rows as
      { id: string; numero: number; ajuste: boolean; situacao: string; data: string; medido: string; glosado: string; vigente: string }[];

    // Vigente numa data, pela mesma regra do banco: aditivo assinado com eficácia (ou, sem ela, assinatura) até a data.
    const vigenteEm = (dia: string) => ads.reduce((s, x) => (x.data <= dia ? s + dec(x.variacao) : s), dec(i.inicial));
    const eventos: EventoItem[] = [];
    let acumulado = ZERO;
    const linhas = [
      ...ads.map((x) => ({ data: x.data, ordem: 0, ad: x, md: null as (typeof meds)[number] | null })),
      ...meds.map((m) => ({ data: m.data, ordem: 1, ad: null as (typeof ads)[number] | null, md: m })),
    ].sort((x, y) => (x.data === y.data ? x.ordem - y.ordem : x.data < y.data ? -1 : 1));
    if (!i.incluidoPor) {
      eventos.push({
        data: i.assinatura ?? "", tipo: "contrato", titulo: `Contrato ${k.numero} assinado`, href: `/contratos/${contratoId}`, situacao: null,
        variacao: null, medido: null, glosado: null, vigente: texto(dec(i.inicial), 4), acumulado: "0", saldo: texto(dec(i.inicial), 4),
      });
    }
    for (const l of linhas) {
      if (l.ad) {
        const vig = vigenteEm(l.ad.data);
        eventos.push({
          data: l.ad.data, tipo: "aditivo", titulo: `${l.ad.numero}º termo aditivo${l.ad.eficacia ? " (eficácia)" : ""}`, href: `/aditivos/${l.ad.id}`, situacao: l.ad.situacao,
          variacao: texto(dec(l.ad.variacao), 4), medido: null, glosado: null, vigente: texto(vig, 4), acumulado: texto(acumulado, 4), saldo: texto(vig - acumulado, 4),
        });
      } else if (l.md) {
        // Só medição aprovada entra no acumulado; as demais aparecem com o que propõem.
        if (l.md.situacao === "aprovada") acumulado += dec(l.md.medido);
        const vig = dec(l.md.vigente);
        const acum = l.md.situacao === "aprovada" ? acumulado : acumulado + dec(l.md.medido);
        eventos.push({
          data: l.md.data, tipo: "medicao", titulo: `Medição ${String(l.md.numero).padStart(2, "0")}${l.md.ajuste ? " (ajuste)" : ""}`, href: `/medicoes/${l.md.id}`,
          situacao: l.md.situacao, variacao: null, medido: texto(dec(l.md.medido), 4), glosado: dec(l.md.glosado) > ZERO ? texto(dec(l.md.glosado), 4) : null,
          vigente: texto(vig, 4), acumulado: texto(acum, 4), saldo: texto(vig - acum, 4),
        });
      }
    }

    let naData: HistoricoItem["naData"] = null;
    if (dataValida(data)) {
      const dia = data!;
      const vig = vigenteEm(dia);
      const ate = meds.filter((m) => m.situacao === "aprovada" && m.data <= dia);
      const acum = ate.reduce((s, m) => s + dec(m.medido), ZERO);
      naData = {
        data: dia, vigente: texto(vig, 4), acumulado: texto(acum, 4), saldo: texto(vig - acum, 4), medicoes: ate.map((m) => m.numero),
        depois: ads.filter((x) => x.data > dia).map((x) => ({ numero: x.numero, data: x.data, variacao: texto(dec(x.variacao), 4), aditivoId: x.id })),
      };
    }
    return {
      contrato: { id: contratoId, numero: k.numero, obraCodigo: k.obraCodigo },
      item: { id: i.id, numero: i.numero, descricao: i.descricao, unidade: i.unidade, precoUnitario: i.precoUnitario, inicial: i.inicial, vigente: i.vigente, incluidoPor: i.incluidoPor },
      eventos, naData,
    };
  });
}
