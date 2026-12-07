import { comContexto, type Contexto } from "../lib/db";
import { diasEntre, somarDias } from "./cpm";
import { fimDaExecucao, listarContratos, type ResumoContrato } from "./contratos";
import { fisicoDoContratoEm } from "./cronogramas";
import type { Ator } from "./obras";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const hojeLocal = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Janela usada para medir o ritmo de pagamento (dias). */
export const JANELA_RITMO = 180;
/** Ritmo só vale com pelo menos este histórico (dias). */
export const MINIMO_RITMO = 30;

export type NivelRisco = "alto" | "medio" | "baixo" | "fora";
export type Alerta = { texto: string; nivel: "alto" | "medio" };

export type LinhaContrato = {
  contrato: ResumoContrato;
  valor: number; pago: number; pctPago: number; gastoAno: number; saldoHoje: number;
  /** Saldo esperado no término; null quando não há base para projetar. */
  previsto: number | null;
  origemPrevisto: "ritmo" | "cronograma" | null;
  /** Ritmo médio de pagamento (R$ por dia) na janela usada. */
  ritmoDia: number | null;
  /** Mês em que o saldo acaba, quando acaba antes do término (AAAA-MM-DD). */
  acabaEm: string | null;
  termino: string | null; diasTermino: number | null;
  renovacao: boolean;
  fisico: { previsto: number; realizado: number } | null;
  aditivoPct: number; limiteAditivo: number;
  risco: NivelRisco; alertas: Alerta[];
};

export type EntradaRisco = {
  situacao: ResumoContrato["situacao"];
  valor: number; pago: number; pagoJanela: number; inicio: string | null;
  termino: string | null; hoje: string;
  fisico: { previsto: number; realizado: number } | null;
  acrescimos: number; valorInicial: number; reforma: boolean;
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeDoMes = (iso: string, hoje: string) => {
  const nome = MESES[Number(iso.slice(5, 7)) - 1];
  return iso.slice(0, 4) === hoje.slice(0, 4) ? nome : `${nome} de ${iso.slice(0, 4)}`;
};
const r2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Projeção do saldo e classificação de risco de um contrato. Regra pura, sem banco.
 * Saldo hoje = valor com aditivos − pago. Ritmo = pago nos últimos 180 dias (ou desde o início, se mais recente) ÷ dias.
 * Saldo previsto no término = saldo hoje − ritmo × dias até o término. Sem 30 dias de histórico, usa o cronograma.
 */
export function projetarContrato(e: EntradaRisco) {
  const saldoHoje = r2(e.valor - e.pago);
  const diasTermino = e.termino ? diasEntre(e.hoje, e.termino) : null;
  const aditivoPct = e.valorInicial > 0 ? r2((e.acrescimos / e.valorInicial) * 100) : 0;
  const limiteAditivo = e.reforma ? 50 : 25;
  let previsto: number | null = null; let origem: LinhaContrato["origemPrevisto"] = null; let ritmoDia: number | null = null; let acabaEm: string | null = null;

  if (e.situacao === "vigente") {
    const inicioJanela = e.inicio && diasEntre(e.inicio, e.hoje) < JANELA_RITMO ? e.inicio : somarDias(e.hoje, -JANELA_RITMO);
    const diasJanela = diasEntre(inicioJanela, e.hoje);
    const restantes = Math.max(0, diasTermino ?? 0);
    if (diasJanela >= MINIMO_RITMO && e.pagoJanela > 0) {
      ritmoDia = e.pagoJanela / diasJanela;
      previsto = r2(saldoHoje - ritmoDia * restantes);
      origem = "ritmo";
      if (previsto < 0 && saldoHoje > 0) acabaEm = somarDias(e.hoje, Math.floor(saldoHoje / ritmoDia));
      else if (saldoHoje <= 0) acabaEm = e.hoje;
    } else if (e.fisico) {
      // Sem histórico de pagamento: o que falta executar pelo cronograma até o término.
      const falta = e.valor * Math.max(0, 100 - e.fisico.previsto) / 100;
      previsto = r2(Math.max(0, saldoHoje - falta));
      origem = "cronograma";
    }
  } else if (e.situacao === "encerrado" || e.situacao === "rescindido") {
    previsto = saldoHoje;
  }

  const alertas: Alerta[] = [];
  let risco: NivelRisco = "fora";
  if (e.situacao === "vigente") {
    if (diasTermino != null && diasTermino < 0) alertas.push({ texto: "Vigência vencida", nivel: "alto" });
    if (acabaEm) alertas.push({ texto: `Dinheiro pode acabar em ${nomeDoMes(acabaEm, e.hoje)}`, nivel: "alto" });
    if (diasTermino != null && diasTermino >= 0 && diasTermino <= 60) alertas.push({ texto: "Perto do vencimento", nivel: "medio" });
    if (e.fisico && e.fisico.previsto > 0) {
      const atraso = e.fisico.previsto - e.fisico.realizado;
      if (atraso >= 10) alertas.push({ texto: `Obra atrasada: ${Math.round(e.fisico.realizado)}% feito de ${Math.round(e.fisico.previsto)}%`, nivel: atraso >= 20 ? "alto" : "medio" });
    }
    if (aditivoPct > limiteAditivo) alertas.push({ texto: `Aditivos acima do limite de ${limiteAditivo}%`, nivel: "alto" });
    else if (aditivoPct >= limiteAditivo * 0.8) alertas.push({ texto: `Aditivos em ${Math.round(aditivoPct)}% (limite ${limiteAditivo}%)`, nivel: "medio" });
    risco = alertas.some((a) => a.nivel === "alto") ? "alto" : alertas.length ? "medio" : "baixo";
  }
  return { saldoHoje, diasTermino, aditivoPct, limiteAditivo, previsto, origemPrevisto: origem, ritmoDia, acabaEm, alertas, risco };
}

/** Todos os contratos visíveis ao ator, com pagamentos do ano, saldo, projeção e risco. */
export async function painelDeContratos(a: Ator): Promise<LinhaContrato[]> {
  const contratos = await listarContratos(a);
  if (!contratos.length) return [];
  const hoje = hojeLocal();
  const ids = contratos.map((k) => k.id);
  const extra = await comContexto(ctx(a), async (c) => {
    const pag = (await c.query(
      `select mm.contrato_id as id,
              coalesce(sum(p.valor) filter (where extract(year from p.data) = extract(year from $2::date)), 0)::float8 as ano,
              coalesce(sum(p.valor) filter (where p.data > $2::date - $3::int), 0)::float8 as janela
         from pagamento p join medicao mm on mm.id = p.medicao_id
        where mm.contrato_id = any($1::uuid[]) group by 1`, [ids, hoje, JANELA_RITMO])).rows as { id: string; ano: number; janela: number }[];
    const ren = (await c.query(
      `select distinct contrato_id as id from aditivo
        where contrato_id = any($1::uuid[]) and situacao = 'rascunho' and (prazo_dias > 0 or nova_vigencia is not null)`, [ids])).rows as { id: string }[];
    const tipos = (await c.query(`select k.id, b.tipo from contrato k join obra b on b.id = k.obra_id where k.id = any($1::uuid[])`, [ids])).rows as { id: string; tipo: string }[];
    const fisico = new Map<string, { previsto: number; realizado: number } | null>();
    for (const k of contratos) if (k.situacao === "vigente") fisico.set(k.id, await fisicoDoContratoEm(c, k.id, hoje));
    return { pag: new Map(pag.map((p) => [p.id, p])), ren: new Set(ren.map((r) => r.id)), tipo: new Map(tipos.map((t) => [t.id, t.tipo])), fisico };
  });

  return contratos.map((k) => {
    const valor = Number(k.valorAtual);
    const pago = Number(k.pago);
    const p = extra.pag.get(k.id);
    const termino = k.vigenciaFim ?? fimDaExecucao(k);
    const fisico = extra.fisico.get(k.id) ?? null;
    const proj = projetarContrato({
      situacao: k.situacao, valor, pago, pagoJanela: p?.janela ?? 0, inicio: k.dataOrdemServico ?? k.dataAssinatura,
      termino, hoje, fisico, acrescimos: Number(k.acrescimos), valorInicial: Number(k.valorInicial), reforma: extra.tipo.get(k.id) === "reforma",
    });
    return {
      contrato: k, valor, pago, pctPago: valor > 0 ? Math.min(100, (pago / valor) * 100) : 0, gastoAno: p?.ano ?? 0,
      termino, renovacao: extra.ren.has(k.id), fisico, ...proj,
    };
  });
}

export type Vigencia = { de: string; ate: string; rotulo: string; atual: boolean; aditivo: number | null };
export type DetalheContrato = {
  linha: LinhaContrato;
  medicoes: { numero: number; inicio: string; fim: string; situacao: string; bruto: number; glosa: number; retencao: number; liquido: number; pago: number; notas: string | null; aprovadaEm: string | null }[];
  pagamentos: { data: string; valor: number; medicao: number; empenho: string | null; liquidacao: string | null; ordemBancaria: string | null }[];
  aditivos: { numero: number; objeto: string; justificativa: string; situacao: string; dataAssinatura: string | null; prazoDias: number; novaVigencia: string | null; acrescimo: number; supressao: number }[];
  porAno: { ano: string; valor: number; pagamentos: number }[];
  porAssunto: { assunto: string; total: number; noAno: number }[];
  mensal: { mes: string; pago: number; medido: number }[];
  vigencias: Vigencia[];
  glosas: number; retencoes: number; aPagar: number; reajuste: number;
};

/** Meses AAAA-MM de `de` até `ate`, inclusive. */
export function mesesEntre(de: string, ate: string): string[] {
  const r: string[] = [];
  let a = Number(de.slice(0, 4)), m = Number(de.slice(5, 7));
  const fa = Number(ate.slice(0, 4)), fm = Number(ate.slice(5, 7));
  while (a < fa || (a === fa && m <= fm)) { r.push(`${a}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; a++; } }
  return r;
}

/** Vigências do contrato: a original e cada prorrogação assinada (aditivo com nova vigência). */
export function vigenciasDoContrato(inicio: string | null, fimOriginal: string | null, aditivos: { numero: number; situacao: string; novaVigencia: string | null }[], hoje: string): Vigencia[] {
  if (!inicio || !fimOriginal) return [];
  const lista: Vigencia[] = [{ de: inicio, ate: fimOriginal, rotulo: "Vigência original", atual: false, aditivo: null }];
  for (const ad of aditivos.filter((x) => x.situacao === "assinado" && x.novaVigencia).sort((x, y) => x.numero - y.numero)) {
    const ultimo = lista[lista.length - 1];
    if (ad.novaVigencia! <= ultimo.ate) continue;
    lista.push({ de: somarDias(ultimo.ate, 1), ate: ad.novaVigencia!, rotulo: `Prorrogação pelo ${ad.numero}º aditivo`, atual: false, aditivo: ad.numero });
  }
  const atual = lista.find((v) => v.de <= hoje && hoje <= v.ate) ?? lista[lista.length - 1];
  atual.atual = true;
  return lista;
}

/** Ficha do contrato: a linha do painel mais medições, pagamentos, aditivos, vigências e gasto por assunto. */
export async function detalheDoContrato(a: Ator, id: string, jaCarregadas?: LinhaContrato[]): Promise<DetalheContrato | null> {
  const linhas = jaCarregadas ?? await painelDeContratos(a);
  const linha = linhas.find((l) => l.contrato.id === id);
  if (!linha) return null;
  const hoje = hojeLocal();
  const ano = hoje.slice(0, 4);
  return comContexto(ctx(a), async (c) => {
    const medicoes = (await c.query(
      `select m.numero, to_char(m.periodo_inicio, 'YYYY-MM-DD') as inicio, to_char(m.periodo_fim, 'YYYY-MM-DD') as fim, m.situacao::text as situacao,
              coalesce(m.valor_bruto, 0)::float8 as bruto, coalesce(m.valor_glosa, 0)::float8 as glosa, coalesce(m.valor_retencao, 0)::float8 as retencao,
              coalesce(m.valor_liquido, 0)::float8 as liquido, to_char(m.aprovada_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as "aprovadaEm",
              (select coalesce(sum(p.valor), 0) from pagamento p where p.medicao_id = m.id)::float8 as pago,
              (select string_agg(n.numero, ', ' order by n.numero) from nota_fiscal n where n.medicao_id = m.id) as notas
         from medicao m where m.contrato_id = $1 and m.situacao <> 'cancelada' order by m.numero`, [id])).rows;
    const pagamentos = (await c.query(
      `select to_char(p.data, 'YYYY-MM-DD') as data, p.valor::float8 as valor, m.numero as medicao, p.empenho, p.liquidacao, p.ordem_bancaria as "ordemBancaria"
         from pagamento p join medicao m on m.id = p.medicao_id where m.contrato_id = $1 order by p.data, p.criado_em`, [id])).rows;
    const aditivos = (await c.query(
      `select numero, objeto, justificativa, situacao::text as situacao, to_char(data_assinatura, 'YYYY-MM-DD') as "dataAssinatura", prazo_dias as "prazoDias",
              to_char(nova_vigencia, 'YYYY-MM-DD') as "novaVigencia", coalesce(valor_acrescimo, 0)::float8 as acrescimo, coalesce(valor_supressao, 0)::float8 as supressao
         from aditivo where contrato_id = $1 and situacao <> 'cancelado' order by numero`, [id])).rows;
    const assuntos = (await c.query(
      `select coalesce(nullif(btrim(i.etapa), ''), 'Sem etapa') as assunto, sum(im.valor)::float8 as total,
              coalesce(sum(im.valor) filter (where extract(year from m.periodo_fim) = $2::int), 0)::float8 as "noAno"
         from item_medido im join medicao m on m.id = im.medicao_id join item_servico i on i.id = im.item_servico_id
        where m.contrato_id = $1 and m.situacao = 'aprovada' group by 1 order by 2 desc`, [id, ano])).rows;
    const k = linha.contrato;
    const porAnoMapa = new Map<string, { valor: number; pagamentos: number }>();
    for (const p of pagamentos) { const x = porAnoMapa.get(p.data.slice(0, 4)) ?? { valor: 0, pagamentos: 0 }; x.valor += p.valor; x.pagamentos++; porAnoMapa.set(p.data.slice(0, 4), x); }
    const inicio = k.dataOrdemServico ?? k.dataAssinatura;
    const primeiro = [inicio, pagamentos[0]?.data].filter(Boolean).sort()[0] as string | undefined;
    const ultimo = [linha.termino, hoje].filter(Boolean).sort().reverse()[0] as string;
    const mensal = primeiro ? mesesEntre(primeiro, ultimo).map((mes) => ({
      mes,
      pago: pagamentos.filter((p) => p.data.startsWith(mes)).reduce((s, p) => s + p.valor, 0),
      medido: medicoes.filter((m) => m.situacao === "aprovada" && m.fim.startsWith(mes)).reduce((s, m) => s + m.bruto, 0),
    })) : [];
    const aprovadas = medicoes.filter((m) => m.situacao === "aprovada");
    return {
      linha, medicoes, pagamentos, aditivos,
      porAno: [...porAnoMapa].map(([a2, v]) => ({ ano: a2, ...v })).sort((x, y) => x.ano.localeCompare(y.ano)),
      porAssunto: assuntos, mensal,
      vigencias: vigenciasDoContrato(k.dataAssinatura, k.vigenciaInicial, aditivos, hoje),
      glosas: aprovadas.reduce((s, m) => s + m.glosa, 0), retencoes: aprovadas.reduce((s, m) => s + m.retencao, 0),
      aPagar: Math.max(0, aprovadas.reduce((s, m) => s + m.liquido - m.pago, 0)),
      reajuste: Number(k.reajusteMedido) + Number(k.reajusteSaldo),
    };
  });
}
