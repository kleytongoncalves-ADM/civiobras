import { mesDoPeriodo, mesesConsecutivos, rotuloMes } from "./cronograma-orcamento";
import { obterCronograma, type CabecalhoCronograma, type CronogramaCompleto } from "./cronogramas";
import { cronogramaDo, obterOrcamento, rotuloOrcamento } from "./orcamentos";
import type { Ator } from "./obras";
import { pode } from "./permissoes";

/**
 * Os três cronogramas da obra, mês a mês, guardados separadamente:
 * 1. Estimativa do orçamento (valor orçado, cronograma do orçamento que originou o contrato);
 * 2. Cronograma contratual aprovado (linha de base em vigor, valor contratual e versão);
 * 3. Previsão atualizada da execução: o realizado até hoje e, daqui em diante, o saldo do contrato
 *    distribuído na proporção do que a linha de base ainda prevê.
 * Inclui a referência linear do contrato (valor contratual ÷ meses do cronograma contratual).
 */
export type LinhaMes = { chave: string; rotulo: string; orcamento: number | null; contratual: number | null; previsao: number | null; realizado: number | null; linear: number | null };
export type TresCronogramas = {
  linhas: LinhaMes[];
  orcamento: { rotulo: string; total: number; inicio: string | null; alinhado: boolean } | null;
  contratual: { versao: number; situacao: CabecalhoCronograma["situacao"]; total: number; meses: number; contrato: string } | null;
  previsao: { total: number; realizado: number; temRealizado: boolean } | null;
  hoje: string;
};

export async function tresCronogramas(a: Ator, c: CronogramaCompleto, lista: CabecalhoCronograma[]): Promise<TresCronogramas> {
  // Contratual: a linha de base em vigor do mesmo contrato; sem ela, a versão escolhida (em elaboração).
  const lbCab = lista.find((v) => v.contratoId === c.contratoId && v.situacao === "linha_base");
  const lb = lbCab ? (lbCab.id === c.id ? c : await obterCronograma(a, lbCab.id)) : c;
  const contratoMeses = new Map(lb.curvaMensal.map((p) => [p.inicio.slice(0, 7), p]));

  // Orçamento que originou o contrato.
  let orc: TresCronogramas["orcamento"] = null;
  const orcMeses = new Map<string, number>();
  if (lb.orcamentoId && pode(a, "orcamento.ver")) {
    const o = await obterOrcamento(a, lb.orcamentoId).catch(() => null);
    if (o) {
      const cr = cronogramaDo(o);
      const inicio = o.inicio ?? lb.inicio;
      cr.porPeriodo.forEach((v, i) => {
        const { chave } = mesDoPeriodo(inicio, o.unidadePeriodo, i + 1);
        orcMeses.set(chave, (orcMeses.get(chave) ?? 0) + Number(v));
      });
      orc = { rotulo: rotuloOrcamento(o), total: Number(o.totais.total), inicio: o.inicio, alinhado: !o.inicio };
    }
  }

  // Previsão atualizada: só depois da linha de base.
  const hoje = lb.hoje;
  const mesHoje = hoje.slice(0, 7);
  const base = lb.situacao === "linha_base";
  const previsao = new Map<string, number>();
  let previsaoInfo: TresCronogramas["previsao"] = null;
  if (base) {
    const total = lb.indicadores.total;
    const va = lb.indicadores.va, vp = lb.indicadores.vp;
    const saldo = Math.max(0, total - va);
    const pesos = new Map<string, number>();
    for (const p of lb.curvaMensal) {
      const k = p.inicio.slice(0, 7);
      if (k > mesHoje) pesos.set(k, p.previsto);
      else if (k === mesHoje) pesos.set(k, Math.max(0, p.previstoAcumulado - vp));
    }
    let soma = [...pesos.values()].reduce((s, v) => s + v, 0);
    if (soma <= 0) { pesos.set(mesHoje, 1); soma = 1; }
    for (const p of lb.curvaMensal) {
      const k = p.inicio.slice(0, 7);
      if (k < mesHoje) previsao.set(k, p.realizado ?? 0);
    }
    for (const [k, w] of pesos) previsao.set(k, (k === mesHoje ? (contratoMeses.get(k)?.realizado ?? 0) : 0) + (saldo * w) / soma);
    previsaoInfo = { total, realizado: va, temRealizado: va > 0 };
  }

  const meses = mesesConsecutivos([...contratoMeses.keys(), ...orcMeses.keys(), ...previsao.keys()]);
  const linear = lb.curvaMensal.length ? lb.indicadores.total / lb.curvaMensal.length : 0;
  const linhas: LinhaMes[] = meses.map((k) => {
    const pc = contratoMeses.get(k);
    return {
      chave: k, rotulo: rotuloMes(k),
      orcamento: orc ? (orcMeses.get(k) ?? 0) : null,
      contratual: pc ? pc.previsto : 0,
      previsao: base ? (previsao.get(k) ?? 0) : null,
      realizado: base && k <= mesHoje ? (pc?.realizado ?? 0) : null,
      linear: pc ? linear : null,
    };
  });
  return {
    linhas, orcamento: orc, hoje,
    contratual: { versao: lb.versao, situacao: lb.situacao, total: lb.indicadores.total, meses: lb.curvaMensal.length, contrato: lb.contratoNumero },
    previsao: previsaoInfo,
  };
}
