import { comContexto } from "../lib/db";
import { dec, div, texto, ZERO } from "../lib/decimal";
import { cprbDoAno, encargosDaBase, type Bdi } from "./calculo";
import { contratoNaTransacao } from "./contratos";
import type { Ator } from "./obras";

/**
 * Dados para calcular o efeito da reoneração da folha (Lei 14.973/2024) sobre o saldo do contrato.
 * É um caso de alteração de encargo legal após a proposta (Lei 14.133/2021, art. 134), formalizado como reequilíbrio no termo aditivo.
 *
 * O cálculo combina dois efeitos que andam em sentidos opostos:
 * - a contribuição sobre a folha volta aos poucos e aumenta os encargos sociais da mão de obra;
 * - a CPRB, que entra no BDI, diminui na mesma proporção.
 * Percentual = [1 + s × (Ev − Ep) ÷ (1 + Ep)] × (1 + BDIv) ÷ (1 + BDIp) − 1,
 * com s = participação da mão de obra no custo direto do saldo, E = encargos sociais e BDI com a CPRB de cada ano.
 */
export type BaseReoneracao = {
  aplicavel: boolean;
  motivo: string | null;
  anoProposta: number;
  bdi: Bdi;
  cprbPorAno: Record<number, string>;
  encargosProposta: string | null;
  origemEncargosProposta: string;
  encargosPorAno: Record<number, { valor: string; origem: string }>;
  participacaoMaoDeObra: string | null;
  saldo: string;
  orcamento: string;
};

export async function baseReoneracao(a: Ator, contratoId: string): Promise<BaseReoneracao | null> {
  return comContexto({ usuarioId: a.id, orgaoId: a.orgaoId }, async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId);
    const o = (await c.query(
      `select o.regime, o.fonte, o.uf, extract(year from o.mes)::int as ano, o.bdi_obra as bdi, o.encargos_horista::text as encargos,
              lpad(o.numero::text, 3, '0') || ' v' || o.versao as rotulo
         from orcamento o where o.id = $1`, [k.orcamentoId])).rows[0];
    if (!o) return null;
    const mo = (await c.query(
      `select coalesce(sum(s.saldo * coalesce(oi.custo_mao_obra, 0)), 0)::text as mo, coalesce(sum(s.saldo * coalesce(oi.custo_unitario, 0)), 0)::text as custo
         from item_servico i join orcamento_item oi on oi.id = i.orcamento_item_id
         cross join lateral (select greatest(quantidade_vigente(i.id) - coalesce((select sum(m.quantidade) from item_medido m join medicao y on y.id = m.medicao_id
                                                                                where m.item_servico_id = i.id and y.situacao <> 'cancelada'), 0), 0) as saldo) s
        where i.contrato_id = $1`, [contratoId])).rows[0];
    const custo = dec(mo.custo);
    const participacao = custo > ZERO ? texto(div(dec(mo.mo) * 100n, custo), 2) : null;
    const anos = [0, 1, 2, 3, 4].map((x) => o.ano + x);
    const encargosPorAno: BaseReoneracao["encargosPorAno"] = {};
    for (const ano of anos) {
      const e = encargosDaBase(o.fonte, o.uf, ano, o.regime);
      if (e) encargosPorAno[ano] = { valor: e.horista, origem: e.origem };
    }
    const desonerado = o.regime === "desonerado";
    return {
      aplicavel: desonerado,
      motivo: desonerado ? null : "O orçamento do contrato não é desonerado: a reoneração não altera estes preços.",
      anoProposta: o.ano,
      bdi: o.bdi as Bdi,
      cprbPorAno: Object.fromEntries(anos.map((ano) => [ano, cprbDoAno(ano)])),
      encargosProposta: o.encargos,
      origemEncargosProposta: `orçamento ${o.rotulo}, ${o.fonte.toUpperCase()} ${o.uf} ${o.ano} desonerado`,
      encargosPorAno,
      participacaoMaoDeObra: participacao,
      saldo: k.saldo,
      orcamento: o.rotulo,
    };
  });
}

/** Mesmo cálculo da tela, para conferência nos testes. Valores em %. */
export function percentualReoneracao(p: { participacao: number; encargosProposta: number; encargosVigentes: number; bdiProposta: number; bdiVigente: number }) {
  const s = p.participacao / 100, ep = p.encargosProposta / 100, ev = p.encargosVigentes / 100;
  const fatorMo = 1 + (s * (ev - ep)) / (1 + ep);
  const fatorBdi = (1 + p.bdiVigente / 100) / (1 + p.bdiProposta / 100);
  return { fatorMo, fatorBdi, percentual: Math.round((fatorMo * fatorBdi - 1) * 1e6) / 1e4 };
}

