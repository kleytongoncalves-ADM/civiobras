import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { obterContrato } from "./contratos";
import { fisicoDoContratoEm, obterCronograma } from "./cronogramas";
import { hoje } from "./medicoes";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const dataValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/**
 * Retrato do contrato numa data de corte. Tudo aqui vem de registros com data até o corte:
 * - Contratado: valor inicial mais os aditivos que já valiam no corte (eficácia ou, sem ela, assinatura).
 * - Medido: medições aprovadas até o corte (valor bruto). Líquido já desconta glosas e retenções.
 * - Pago: pagamentos com data até o corte, só dessas medições.
 * - A recolher: tributos retidos nessas medições, sem recolhimento com data até o corte.
 * - Físico: previsto pela linha de base e realizado pelos avanços lançados até o corte.
 */
export type RetratoPosicao = {
  corte: string;
  contrato: { numero: string; empresa: string | null; obraCodigo: string; obraNome: string };
  valorInicial: string; aditivos: string; contratado: string;
  medido: string; glosado: string; retido: string; liquido: string; pago: string; aPagar: string;
  saldoAMedir: string; percentualMedido: number;
  recolhido: string; aRecolher: string; caucaoEmGarantia: string;
  fisico: { previsto: number; realizado: number } | null;
  medicoes: { numero: number; ajuste: boolean; periodoFim: string; aprovadaEm: string; bruto: string; liquido: string; pago: string }[];
  aditivosConsiderados: { numero: number; data: string; valor: string }[];
};

export type Posicao = { id: string; contratoId: string; numero: number; versao: number; dataCorte: string; emitidaEm: Date; emitidaPor: string | null; retrato: RetratoPosicao };

async function calcular(c: PoolClient, contratoId: string, corte: string): Promise<RetratoPosicao> {
  const k = (await c.query(
    `select k.numero, k.valor_inicial::text as "valorInicial", e.razao_social as empresa, o.codigo as "obraCodigo", o.nome as "obraNome"
       from contrato k join obra o on o.id = k.obra_id left join empresa e on e.id = k.empresa_id where k.id = $1`, [contratoId])).rows[0];
  const ads = (await c.query(
    `select numero, to_char(coalesce(data_eficacia, data_assinatura), 'YYYY-MM-DD') as data,
            (coalesce(valor_acrescimo, 0) - coalesce(valor_supressao, 0))::text as valor
       from aditivo where contrato_id = $1 and situacao = 'assinado' and coalesce(data_eficacia, data_assinatura) <= $2 order by numero`, [contratoId, corte])).rows;
  const meds = (await c.query(
    `select m.numero, m.ajuste, to_char(m.periodo_fim, 'YYYY-MM-DD') as "periodoFim",
            to_char((m.aprovada_em at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as "aprovadaEm",
            m.valor_bruto::text as bruto, m.valor_glosa::text as glosa, m.valor_retencao::text as retencao, m.valor_liquido::text as liquido,
            coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id and p.data <= $2), 0)::text as pago,
            coalesce((select sum(r.valor) from retencao r join recolhimento x on x.retencao_id = r.id where r.medicao_id = m.id and x.data <= $2), 0)::text as recolhido,
            coalesce((select sum(r.valor) from retencao r where r.medicao_id = m.id and r.tipo <> 'caucao'
                        and not exists (select 1 from recolhimento x where x.retencao_id = r.id and x.data <= $2)), 0)::text as "aRecolher",
            coalesce((select sum(r.valor) from retencao r where r.medicao_id = m.id and r.tipo = 'caucao'
                        and not exists (select 1 from recolhimento x where x.retencao_id = r.id and x.data <= $2)), 0)::text as caucao
       from medicao m
      where m.contrato_id = $1 and m.situacao = 'aprovada' and (m.aprovada_em at time zone 'America/Sao_Paulo')::date <= $2
      order by m.numero`, [contratoId, corte])).rows;
  const cent = (v: string | number) => Math.round(Number(v) * 100);
  const soma = (campo: string) => meds.reduce((s, m) => s + cent(m[campo]), 0);
  const reais = (c: number) => (c / 100).toFixed(2);
  const aditivos = ads.reduce((s, a) => s + cent(a.valor), 0);
  const contratado = cent(k.valorInicial) + aditivos;
  const medido = soma("bruto");
  const liquido = soma("liquido");
  const pago = soma("pago");
  return {
    corte,
    contrato: { numero: k.numero, empresa: k.empresa, obraCodigo: k.obraCodigo, obraNome: k.obraNome },
    valorInicial: reais(cent(k.valorInicial)), aditivos: reais(aditivos), contratado: reais(contratado),
    medido: reais(medido), glosado: reais(soma("glosa")), retido: reais(soma("retencao")), liquido: reais(liquido), pago: reais(pago), aPagar: reais(liquido - pago),
    saldoAMedir: reais(contratado - medido), percentualMedido: contratado > 0 ? Math.round((medido / contratado) * 10000) / 100 : 0,
    recolhido: reais(soma("recolhido")), aRecolher: reais(soma("aRecolher")), caucaoEmGarantia: reais(soma("caucao")),
    fisico: await fisicoDoContratoEm(c, contratoId, corte),
    medicoes: meds.map((m) => ({ numero: m.numero, ajuste: m.ajuste, periodoFim: m.periodoFim, aprovadaEm: m.aprovadaEm, bruto: m.bruto, liquido: m.liquido, pago: m.pago })),
    aditivosConsiderados: ads.map((a) => ({ numero: a.numero, data: a.data, valor: a.valor })),
  };
}

const COLUNAS = `p.id, p.contrato_id as "contratoId", p.numero, p.versao, to_char(p.data_corte, 'YYYY-MM-DD') as "dataCorte",
                 p.criado_em as "emitidaEm", u.nome as "emitidaPor", p.retrato`;

/** Mostra os números do corte sem gravar nada. */
export async function simularPosicao(a: Ator, contratoId: string, corte: string): Promise<RetratoPosicao> {
  exigir(a, "medicao.ver");
  if (!dataValida(corte)) throw new ErroDeRegra("Informe a data de corte.");
  await obterContrato(a, contratoId);
  return comContexto(ctx(a), (c) => calcular(c, contratoId, corte));
}

/**
 * Emite a posição do contrato na data de corte. A primeira emissão de uma data recebe o próximo número;
 * emitir de novo a mesma data só grava se algum número mudou, e entra como nova versão do mesmo número.
 */
export async function emitirPosicao(a: Ator, contratoId: string, corte: string): Promise<{ id: string; nova: boolean }> {
  exigir(a, "medicao.aprovar");
  if (!dataValida(corte)) throw new ErroDeRegra("Informe a data de corte.");
  if (corte > hoje()) throw new ErroDeRegra("A data de corte não pode ser futura.");
  const k = await obterContrato(a, contratoId);
  if (k.situacao === "rascunho") throw new ErroDeRegra("O contrato ainda não foi assinado.");
  return comContexto(ctx(a), async (c) => {
    await c.query("select 1 from contrato where id = $1 for update", [contratoId]);
    const retrato = await calcular(c, contratoId, corte);
    const anterior = (await c.query(
      `select id, numero, versao, retrato = $3::jsonb as igual from posicao_mensal where contrato_id = $1 and data_corte = $2 order by versao desc limit 1`,
      [contratoId, corte, JSON.stringify(retrato)])).rows[0];
    if (anterior?.igual) return { id: anterior.id as string, nova: false };
    const numero = anterior?.numero ?? (await c.query("select coalesce(max(numero), 0) + 1 as n from posicao_mensal where contrato_id = $1", [contratoId])).rows[0].n;
    const r = await c.query(
      "insert into posicao_mensal (orgao_id, contrato_id, numero, versao, data_corte, retrato) values ($1,$2,$3,$4,$5,$6::jsonb) returning id",
      [a.orgaoId, contratoId, numero, (anterior?.versao ?? 0) + 1, corte, JSON.stringify(retrato)]);
    return { id: r.rows[0].id as string, nova: true };
  });
}

export async function listarPosicoes(a: Ator, contratoId: string): Promise<Posicao[]> {
  exigir(a, "medicao.ver");
  await obterContrato(a, contratoId);
  return comContexto(ctx(a), async (c) => (await c.query(
    `select ${COLUNAS} from posicao_mensal p left join usuario u on u.id = p.criado_por where p.contrato_id = $1 order by p.data_corte desc, p.versao desc`, [contratoId])).rows);
}

export async function obterPosicao(a: Ator, id: string): Promise<Posicao & { ultimaVersao: number }> {
  exigir(a, "medicao.ver");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroDeRegra("Posição não encontrada.");
  const p = await comContexto(ctx(a), async (c) => (await c.query(
    `select ${COLUNAS}, (select max(x.versao) from posicao_mensal x where x.contrato_id = p.contrato_id and x.numero = p.numero) as "ultimaVersao"
       from posicao_mensal p left join usuario u on u.id = p.criado_por where p.id = $1`, [id])).rows[0]);
  if (!p) throw new ErroDeRegra("Posição não encontrada.");
  await obterContrato(a, p.contratoId);
  return p;
}

export type PrevisaoMensal = { mes: string; peloCronograma: string; mediaLinear: string; medido: string | null };

/**
 * Previsão de medições por mês, de duas formas: pelo cronograma do contrato (valor das atividades em cada mês)
 * e pela média linear (total ÷ meses, com o último mês fechando a conta). Ao lado, o que já foi medido
 * em cada competência (mês em que termina o período da medição).
 */
export async function previsaoDeMedicoes(a: Ator, contratoId: string): Promise<{ meses: PrevisaoMensal[]; total: string; cronogramaVersao: number; linhaBase: boolean } | null> {
  exigir(a, "medicao.ver");
  await obterContrato(a, contratoId);
  const base = await comContexto(ctx(a), async (c) => {
    const k = (await c.query(
      `select id, versao, situacao = 'linha_base' as "linhaBase" from cronograma where contrato_id = $1 and situacao <> 'substituido'
        order by situacao = 'linha_base' desc, versao desc limit 1`, [contratoId])).rows[0];
    const medido = (await c.query(
      `select to_char(periodo_fim, 'YYYY-MM') as mes, sum(valor_bruto)::text as valor from medicao
        where contrato_id = $1 and situacao = 'aprovada' group by 1`, [contratoId])).rows as { mes: string; valor: string }[];
    return { k, medido };
  });
  if (!base.k) return null;
  const crono = await obterCronograma(a, base.k.id);
  const cent = new Map<string, number>();
  for (const p of crono.curva) cent.set(p.fim.slice(0, 7), (cent.get(p.fim.slice(0, 7)) ?? 0) + p.previsto * 100);
  const meses = [...cent.keys()].sort();
  if (!meses.length) return null;
  // Arredonda mês a mês e joga a diferença de centavos no último, para a soma fechar com o total.
  const total = Math.round([...cent.values()].reduce((s, v) => s + v, 0));
  const porMes = meses.map((m) => Math.round(cent.get(m)!));
  porMes[porMes.length - 1] += total - porMes.reduce((s, v) => s + v, 0);
  const media = Math.round(total / meses.length);
  const medido = new Map(base.medido.map((m) => [m.mes, m.valor]));
  const reais = (c: number) => (c / 100).toFixed(2);
  return {
    meses: meses.map((mes, i) => ({
      mes, peloCronograma: reais(porMes[i]), mediaLinear: reais(i === meses.length - 1 ? total - media * (meses.length - 1) : media), medido: medido.get(mes) ?? null,
    })),
    total: reais(total), cronogramaVersao: base.k.versao, linhaBase: base.k.linhaBase,
  };
}
