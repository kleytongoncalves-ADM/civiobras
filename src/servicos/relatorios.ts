import { comContexto, type Contexto } from "../lib/db";
import { dec, texto, ZERO, type Dec } from "../lib/decimal";
import { listarContratos, type ResumoContrato } from "./contratos";
import { cincoSituacoesNaTransacao, type CincoSituacoes } from "./lancamentos";
import { listarObras, type Ator } from "./obras";
import { obterOrcamento } from "./orcamentos";
import { pode, SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

export type FiltrosRelatorio = { obraId?: string | null; empresaId?: string | null; situacao?: string | null };

export type LinhaContrato = ResumoContrato & { s: CincoSituacoes };

export type Valores = {
  contratado: string; executado: string; medido: string; aprovado: string; faturado: string; pago: string; devido: string; saldo: string;
};

export type LinhaObra = Valores & {
  obraId: string | null; codigo: string | null; nome: string; contratos: number;
  /** Total do orçamento aprovado da obra (null quando a obra não tem orçamento aprovado no sistema). */
  orcado: string | null;
};

export type LinhaEmpresa = Valores & { empresaId: string | null; nome: string; cnpj: string | null; contratos: number; vigentes: number };

export type LinhaMes = { mes: string; medido: string; pago: string; medidoAcumulado: string; pagoAcumulado: string };

export type Relatorios = {
  contratos: LinhaContrato[];
  obras: LinhaObra[];
  empresas: LinhaEmpresa[];
  meses: LinhaMes[];
  total: Valores & { orcado: string; contratosVigentes: number; contratos: number; obras: number; aditivos: number; acrescimos: string; supressoes: string; vencendo: number };
};

const VAZIO = (): Record<keyof Valores, Dec> => ({ contratado: ZERO, executado: ZERO, medido: ZERO, aprovado: ZERO, faturado: ZERO, pago: ZERO, devido: ZERO, saldo: ZERO });

function somar(acc: Record<keyof Valores, Dec>, k: LinhaContrato) {
  acc.contratado += dec(k.s.valorAtual);
  acc.executado += dec(k.s.executado ?? "0");
  acc.medido += dec(k.s.medido);
  acc.aprovado += dec(k.s.aprovado);
  acc.faturado += dec(k.s.faturado);
  acc.pago += dec(k.s.pago);
  acc.devido += dec(k.s.devido);
  acc.saldo += dec(k.s.saldoAExecutar);
}
const emTexto = (v: Record<keyof Valores, Dec>): Valores =>
  Object.fromEntries(Object.entries(v).map(([c, x]) => [c, texto(x)])) as Valores;

/**
 * Relatórios gerenciais, todos a partir dos mesmos registros: contratos visíveis ao usuário, com os cinco números
 * de cada um (executado, medido, aprovado, faturado, pago). Somar por obra ou por empresa não conta nada em dobro,
 * porque cada contrato entra uma vez só.
 */
export async function relatorios(a: Ator, f: FiltrosRelatorio = {}): Promise<Relatorios> {
  if (!pode(a, "contrato.ver")) throw new SemPermissao();
  let lista = await listarContratos(a, { obraId: f.obraId ?? undefined, situacao: f.situacao ?? undefined });
  lista = lista.filter((k) => k.situacao !== "rascunho" && (!f.empresaId || k.empresaId === f.empresaId));
  const ids = lista.map((k) => k.id);

  const { contratos, meses } = await comContexto(ctx(a), async (c) => {
    const contratos: LinhaContrato[] = [];
    for (const k of lista) contratos.push({ ...k, s: await cincoSituacoesNaTransacao(c, a, k.id) });
    const r = ids.length ? (await c.query(
      `with m as (select to_char(periodo_fim, 'YYYY-MM') as mes, sum(valor_bruto) as medido, 0::numeric as pago
                    from medicao where contrato_id = any($1) and situacao = 'aprovada' group by 1),
            p as (select to_char(pg.data, 'YYYY-MM') as mes, 0::numeric as medido, sum(pg.valor) as pago
                    from pagamento pg join contrato k on k.id = pg.contrato_id
                   where pg.contrato_id = any($1) and k.regime <> 'direta' group by 1)
       select mes, sum(medido)::text as medido, sum(pago)::text as pago from (select * from m union all select * from p) x group by mes order by mes`,
      [ids])).rows as { mes: string; medido: string; pago: string }[] : [];
    let am = ZERO, ap = ZERO;
    const meses: LinhaMes[] = r.map((x) => {
      am += dec(x.medido); ap += dec(x.pago);
      return { mes: x.mes, medido: texto(dec(x.medido)), pago: texto(dec(x.pago)), medidoAcumulado: texto(am), pagoAcumulado: texto(ap) };
    });
    return { contratos, meses };
  });

  // Por obra: cada contrato soma na sua obra; contratos sem obra ficam numa linha própria.
  const obrasVisiveis = await listarObras(a);
  const porObra = new Map<string, { linha: Omit<LinhaObra, keyof Valores>; v: Record<keyof Valores, Dec> }>();
  for (const k of contratos) {
    const chave = k.obraId ?? "";
    if (!porObra.has(chave)) porObra.set(chave, { linha: { obraId: k.obraId, codigo: k.obraCodigo, nome: k.obraNome ?? "Contratos sem obra", contratos: 0, orcado: null }, v: VAZIO() });
    const o = porObra.get(chave)!;
    o.linha.contratos += 1;
    somar(o.v, k);
  }
  // Obras com orçamento aprovado e ainda sem contrato também entram no comparativo.
  const aprovados = await comContexto(ctx(a), async (c) => (await c.query(
    `select id, obra_id as "obraId" from orcamento where situacao = 'aprovado' and obra_id = any($1)`,
    [obrasVisiveis.filter((o) => !f.obraId || o.id === f.obraId).map((o) => o.id)])).rows as { id: string; obraId: string }[]);
  for (const o of aprovados) {
    const obra = obrasVisiveis.find((x) => x.id === o.obraId)!;
    if (!porObra.has(o.obraId)) {
      if (f.empresaId || f.situacao) continue;
      porObra.set(o.obraId, { linha: { obraId: o.obraId, codigo: obra.codigo, nome: obra.nome, contratos: 0, orcado: null }, v: VAZIO() });
    }
    try { porObra.get(o.obraId)!.linha.orcado = (await obterOrcamento(a, o.id)).totais.total; } catch { /* orçamento fora do acesso */ }
  }
  const obras: LinhaObra[] = [...porObra.values()]
    .map((o) => ({ ...o.linha, ...emTexto(o.v) }))
    .sort((x, y) => (x.obraId ? 0 : 1) - (y.obraId ? 0 : 1) || (x.codigo ?? "").localeCompare(y.codigo ?? ""));

  const porEmpresa = new Map<string, { linha: Omit<LinhaEmpresa, keyof Valores>; v: Record<keyof Valores, Dec> }>();
  for (const k of contratos) {
    const chave = k.empresaId ?? "";
    if (!porEmpresa.has(chave)) porEmpresa.set(chave, { linha: { empresaId: k.empresaId, nome: k.empresaNome ?? (k.regime === "direta" ? "Execução direta" : "Sem empresa"), cnpj: k.empresaCnpj, contratos: 0, vigentes: 0 }, v: VAZIO() });
    const e = porEmpresa.get(chave)!;
    e.linha.contratos += 1;
    if (k.situacao === "vigente") e.linha.vigentes += 1;
    somar(e.v, k);
  }
  const empresas = [...porEmpresa.values()].map((e) => ({ ...e.linha, ...emTexto(e.v) })).sort((x, y) => Number(dec(y.contratado) - dec(x.contratado)));

  const t = VAZIO();
  for (const k of contratos) somar(t, k);
  const orcado = obras.reduce((s, o) => s + dec(o.orcado ?? "0"), ZERO);
  return {
    contratos, obras, empresas, meses,
    total: {
      ...emTexto(t), orcado: texto(orcado),
      contratos: contratos.length, contratosVigentes: contratos.filter((k) => k.situacao === "vigente").length,
      obras: obras.filter((o) => o.obraId).length,
      aditivos: contratos.reduce((s, k) => s + k.aditivosAssinados, 0),
      acrescimos: texto(contratos.reduce((s, k) => s + dec(k.acrescimos), ZERO)),
      supressoes: texto(contratos.reduce((s, k) => s + dec(k.supressoes), ZERO)),
      vencendo: contratos.filter((k) => k.situacao === "vigente" && k.diasParaVencer != null && k.diasParaVencer <= 60).length,
    },
  };
}

/** Percentual de b sobre a, com uma casa (null quando a base é zero). */
export function pct(parte: string | null, base: string | null): number | null {
  if (parte == null || base == null) return null;
  const b = Number(base);
  return b > 0 ? Math.round((Number(parte) / b) * 1000) / 10 : null;
}
