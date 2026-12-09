import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { dec, texto, ZERO, type Dec } from "../lib/decimal";
import { hoje, rotuloMedicao, type TipoRetencao } from "./medicoes";
import type { Regime } from "./contratos";
import type { Ator } from "./obras";
import { exigir, pode, SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const mesValido = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}$/.test(v);

export type Criterio = "competencia" | "pagamento";
export const ROTULO_CRITERIO: Record<Criterio, string> = { competencia: "Competência da medição", pagamento: "Data do pagamento" };

/**
 * Filtros da tela de Pagamentos, do Excel e do relatório impresso.
 * `competencia` (um mês só) continua aceito para os links antigos e vira `de` = `ate`.
 */
export type FiltroPagamentos = {
  criterio?: string | null; de?: string | null; ate?: string | null; competencia?: string | null;
  obraId?: string | null; contratoId?: string | null; empresaId?: string | null;
};
export type RecortePagamentos = {
  criterio: Criterio; de: string | null; ate: string | null; obraId: string | null; contratoId: string | null; empresaId: string | null;
  /** Primeiro e último dia do período (sem limite quando o mês não foi escolhido; o fim nunca passa de hoje). */
  inicio: string | null; fim: string;
};

export type MedicaoFinanceira = {
  id: string; numero: number; ajuste: boolean; competencia: string; periodoFim: string; aprovadaEm: Date;
  contratoId: string; contratoNumero: string; regime: Regime; obraId: string; obraCodigo: string; obraNome: string; empresaId: string | null; empresaNome: string | null;
  /** Medido (bruto), reajuste, glosado, aprovado (medido + reajuste − glosado), retido e líquido (aprovado − retido). */
  medido: string; reajuste: string; glosado: string; aprovado: string; retido: string; liquido: string;
  /** Pago: na competência, tudo o que já foi pago; por data do pagamento, o pago até o fim do período. */
  pago: string; falta: string; notaFiscal: string | null;
};
export type RetencaoFinanceira = {
  id: string; medicaoId: string; numero: number; ajuste: boolean; competencia: string; obraCodigo: string; contratoNumero: string; empresaNome: string | null;
  tipo: TipoRetencao; descricao: string | null; valor: string; recolhidaEm: string | null; documento: string | null;
  /** Por data do pagamento: recolhida dentro do período (as demais aparecem como pendentes no fim dele). */
  noPeriodo: boolean;
};
export type PagamentoRegistrado = {
  id: string; data: string; valor: string; empenho: string | null; ordemBancaria: string | null;
  /** Medição que o pagamento quita; null em adiantamento, parcela ou fornecimento sem medição. */
  medicaoId: string | null; numero: number | null; ajuste: boolean;
  /** Competência da medição ou, sem medição, o mês de referência informado (ou o mês do pagamento). */
  competencia: string; contratoId: string; contratoNumero: string; obraCodigo: string; empresaNome: string | null;
  estornoDe: string | null; estornoMotivo: string | null; estornado: boolean;
};
export type PainelPagamentos = {
  recorte: RecortePagamentos;
  medicoes: MedicaoFinanceira[]; aPagar: MedicaoFinanceira[]; retencoes: RetencaoFinanceira[]; pagamentos: PagamentoRegistrado[];
  totais: {
    medido: string; reajuste: string; glosado: string; aprovado: string; retido: string; liquido: string;
    pago: string; aPagar: string; medicoesAPagar: number;
    /** Pagamentos sem medição no recorte (adiantamento, parcela, fornecimento), já dentro do pago. */
    pagoSemMedicao: string; recolhido: string; aRecolher: string; caucaoEmGarantia: string;
    /** Só por data do pagamento: saldo a pagar no dia anterior ao início do período (a conta fecha com o do fim). */
    aPagarInicio: string | null;
  };
  opcoes: {
    competencias: string[]; meses: string[];
    obras: { id: string; rotulo: string }[]; contratos: { id: string; rotulo: string; obraId: string }[]; empresas: { id: string; rotulo: string }[];
  };
};

const ultimoDia = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10);
const diaAnterior = (dia: string) => new Date(Date.parse(`${dia}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Lê os filtros da URL ou do formulário: critério, meses de/até (em ordem) e os recortes por obra, contrato e contratada. */
export function lerRecorte(f: FiltroPagamentos): RecortePagamentos {
  const criterio: Criterio = f.criterio === "pagamento" ? "pagamento" : "competencia";
  let de = mesValido(f.de) ? f.de! : mesValido(f.competencia) ? f.competencia! : null;
  let ate = mesValido(f.ate) ? f.ate! : mesValido(f.competencia) ? f.competencia! : null;
  if (de && ate && de > ate) [de, ate] = [ate, de];
  const h = hoje();
  const fimMes = ate ? ultimoDia(ate) : h;
  return {
    criterio, de, ate, obraId: uuid(f.obraId) ? f.obraId! : null, contratoId: uuid(f.contratoId) ? f.contratoId! : null, empresaId: uuid(f.empresaId) ? f.empresaId! : null,
    inicio: de ? `${de}-01` : null, fim: fimMes > h ? h : fimMes,
  };
}

/** Parâmetros da URL que reproduzem o recorte (tela, Excel e relatório usam os mesmos). */
export function consultaDoRecorte(r: RecortePagamentos) {
  const q = new URLSearchParams();
  if (r.criterio !== "competencia") q.set("criterio", r.criterio);
  if (r.de) q.set("de", r.de);
  if (r.ate) q.set("ate", r.ate);
  if (r.obraId) q.set("obra", r.obraId);
  if (r.contratoId) q.set("contrato", r.contratoId);
  if (r.empresaId) q.set("contratada", r.empresaId);
  return q.toString();
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMesCurto = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

/** A que o pagamento se refere, em uma linha. */
export function referenciaDoPagamento(x: { medicaoNumero?: number | null; numero?: number | null; medicaoAjuste?: boolean; ajuste?: boolean; referencia?: string | null; competencia?: string }) {
  const numero = x.medicaoNumero ?? x.numero ?? null;
  if (numero != null) return rotuloMedicao({ numero, ajuste: !!(x.medicaoAjuste ?? x.ajuste) });
  const mes = x.referencia ?? x.competencia;
  return mes ? `Sem medição · ref. ${rotuloMesCurto(mes)}` : "Sem medição";
}

/** Período em palavras: "out/2026", "de out/2026 a dez/2026", "a partir de out/2026", "até dez/2026" ou "todo o período". */
export function descreverPeriodo(r: Pick<RecortePagamentos, "de" | "ate">) {
  if (r.de && r.ate) return r.de === r.ate ? rotuloMesCurto(r.de) : `de ${rotuloMesCurto(r.de)} a ${rotuloMesCurto(r.ate)}`;
  if (r.de) return `a partir de ${rotuloMesCurto(r.de)}`;
  if (r.ate) return `até ${rotuloMesCurto(r.ate)}`;
  return "todo o período";
}

/** Recorte completo em uma linha, para o subtítulo do Excel e do relatório. */
export function descreverRecorte(p: Pick<PainelPagamentos, "recorte" | "opcoes">) {
  const r = p.recorte;
  const partes = [r.criterio === "competencia" ? `Competência ${descreverPeriodo(r)}` : `Pagamentos e recolhimentos ${descreverPeriodo(r)}`];
  const achar = (l: { id: string; rotulo: string }[], id: string | null) => (id ? l.find((x) => x.id === id)?.rotulo : null);
  const obra = achar(p.opcoes.obras, r.obraId), contrato = achar(p.opcoes.contratos, r.contratoId), empresa = achar(p.opcoes.empresas, r.empresaId);
  if (obra) partes.push(`obra ${obra}`);
  if (contrato) partes.push(`contrato ${contrato}`);
  if (empresa) partes.push(empresa);
  return partes.join(" · ");
}

/**
 * Tudo o que a tela de Pagamentos mostra, com os mesmos filtros valendo para os quadros, as listas, o Excel e o relatório.
 * Entram só medições aprovadas de contratos com contratada (execução direta não gera pagamento).
 *
 * Por competência (mês em que termina o período da medição), responde "quanto foi pago pelos serviços medidos em novembro":
 * - Medições da competência, com medido, glosado, aprovado, retido, líquido e tudo o que já foi pago por elas.
 * - Pagamentos e retenções dessas medições, em qualquer data.
 * - A pagar = líquido − pago. Aprovado − retido = líquido.
 *
 * Por data do pagamento, responde "quanto foi pago em novembro":
 * - Pagamentos com data no período e recolhimentos com data no período, de qualquer competência.
 * - Medições aprovadas no período (medido, glosado, aprovado e líquido daquele mês).
 * - A pagar no fim do período = líquido aprovado até lá − pago até lá. Fecha com o início:
 *   a pagar no início + líquido aprovado no período − pago no período = a pagar no fim.
 * - A recolher e caução em garantia também na posição do fim do período.
 */
export async function painelPagamentos(a: Ator, f: FiltroPagamentos = {}): Promise<PainelPagamentos> {
  if (!pode(a, "medicao.ver")) throw new SemPermissao();
  const r = lerRecorte(f);
  return comContexto(ctx(a), async (c) => {
    const todas = pode(a, "obra.ver_todas");
    const params: unknown[] = todas ? [] : [a.id];
    const acesso = todas ? "true"
      : "exists (select 1 from vinculo_obra v where v.obra_id = k.obra_id and v.usuario_id = $1 and (v.fim is null or v.fim >= hoje_local()))";
    const juntar = `join contrato k on k.id = m.contrato_id join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id`;
    const aprovadas = `m.situacao = 'aprovada' and k.regime <> 'direta' and ${acesso}`;
    const diaAprov = `(m.aprovada_em at time zone 'America/Sao_Paulo')::date`;

    const op = (await c.query(
      `select distinct to_char(m.periodo_fim, 'YYYY-MM') as competencia, to_char(${diaAprov}, 'YYYY-MM') as aprovacao,
              b.id as "obraId", b.codigo || ' · ' || b.nome as obra, k.id as "contratoId", k.numero || ' · ' || b.codigo as contrato,
              e.id as "empresaId", e.razao_social as empresa
         from medicao m ${juntar} where ${aprovadas}`, params)).rows;
    const eventos = (await c.query(
      `select distinct to_char(p.data, 'YYYY-MM') as mes from pagamento p join contrato k on k.id = p.contrato_id join obra b on b.id = k.obra_id where ${acesso}
       union select distinct to_char(x.data, 'YYYY-MM') from recolhimento x join retencao t on t.id = x.retencao_id join medicao m on m.id = t.medicao_id ${juntar} where ${aprovadas}`,
      params)).rows.map((x) => x.mes as string);
    const unicos = <T,>(l: T[], chave: (x: T) => string) => [...new Map(l.map((x) => [chave(x), x])).values()];
    const porRotulo = (x: { rotulo: string }, y: { rotulo: string }) => x.rotulo.localeCompare(y.rotulo, "pt-BR", { numeric: true });
    const competencias = [...new Set(op.map((o) => o.competencia as string))].sort().reverse();
    const opcoes = {
      competencias,
      // Meses com medição, aprovação, pagamento ou recolhimento, mais o mês atual e os já escolhidos.
      meses: [...new Set([...competencias, ...op.map((o) => o.aprovacao as string), ...eventos, hoje().slice(0, 7), ...[r.de, r.ate].filter((x): x is string => !!x)])].sort().reverse(),
      obras: unicos(op.map((o) => ({ id: o.obraId as string, rotulo: o.obra as string })), (x) => x.id).sort(porRotulo),
      contratos: unicos(op.map((o) => ({ id: o.contratoId as string, rotulo: o.contrato as string, obraId: o.obraId as string })), (x) => x.id).sort(porRotulo),
      empresas: unicos(op.filter((o) => o.empresaId).map((o) => ({ id: o.empresaId as string, rotulo: o.empresa as string })), (x) => x.id).sort(porRotulo),
    };

    // Recorte por obra, contrato e contratada (vale para tudo). Os valores já foram validados em lerRecorte
    // (uuid e AAAA-MM-DD) e entram como literais, para cada consulta usar só os parâmetros que cita.
    const lit = (v: string) => { if (!/^[0-9a-f-]{10,36}$/i.test(v)) throw new ErroDeRegra("Filtro inválido."); return `'${v}'`; };
    const cond: string[] = [];
    if (r.obraId) cond.push(`b.id = ${lit(r.obraId)}`);
    if (r.contratoId) cond.push(`k.id = ${lit(r.contratoId)}`);
    if (r.empresaId) cond.push(`e.id = ${lit(r.empresaId)}`);
    const filtro = cond.length ? ` and ${cond.join(" and ")}` : "";
    const ini = r.inicio ? lit(r.inicio) : null;
    const fim = lit(r.fim);
    const noPeriodo = (col: string) => `${col} <= ${fim}::date${ini ? ` and ${col} >= ${ini}::date` : ""}`;
    const porCompetencia = r.criterio === "competencia";
    // Competência: só o mês do período importa. O fim do filtro é o último dia do mês escolhido, mesmo que seja depois de hoje.
    const fimCompetencia = r.ate ? lit(ultimoDia(r.ate)) : null;
    const naCompetencia = [ini ? `m.periodo_fim >= ${ini}::date` : "", fimCompetencia ? `m.periodo_fim <= ${fimCompetencia}::date` : ""].filter(Boolean).join(" and ") || "true";
    const pagoAte = porCompetencia ? "" : ` and data <= ${fim}::date`;

    const colunas = `m.id, m.numero, m.ajuste, to_char(m.periodo_fim, 'YYYY-MM') as competencia, to_char(m.periodo_fim, 'YYYY-MM-DD') as "periodoFim",
              m.aprovada_em as "aprovadaEm", k.id as "contratoId", k.numero as "contratoNumero", k.regime, b.id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome",
              e.id as "empresaId", e.razao_social as "empresaNome", m.valor_bruto::text as medido, m.valor_reajuste::text as reajuste, m.valor_glosa::text as glosado,
              m.valor_retencao::text as retido, m.valor_liquido::text as liquido,
              coalesce((select sum(valor) from pagamento where medicao_id = m.id${pagoAte}), 0)::text as pago,
              (select numero from nota_fiscal where medicao_id = m.id limit 1) as "notaFiscal"`;
    const montar = (l: Record<string, string>) => ({
      ...l, aprovado: texto(dec(l.medido) + dec(l.reajuste) - dec(l.glosado)), falta: texto(dec(l.liquido) - dec(l.pago)),
    }) as unknown as MedicaoFinanceira;

    const medicoes = (await c.query(
      `select ${colunas} from medicao m ${juntar}
        where ${aprovadas}${filtro} and ${porCompetencia ? naCompetencia : noPeriodo(diaAprov)}
        order by m.periodo_fim desc, m.aprovada_em desc`, params)).rows.map(montar);

    const aPagar = porCompetencia ? medicoes.filter((m) => dec(m.falta) > ZERO) : (await c.query(
      `select ${colunas} from medicao m ${juntar} where ${aprovadas}${filtro} and ${diaAprov} <= ${fim}::date
        order by m.periodo_fim, m.aprovada_em`, params)).rows.map(montar).filter((m) => dec(m.falta) > ZERO);

    const retencoes = (await c.query(
      `select t.id, m.id as "medicaoId", m.numero, m.ajuste, to_char(m.periodo_fim, 'YYYY-MM') as competencia, b.codigo as "obraCodigo", k.numero as "contratoNumero",
              e.razao_social as "empresaNome", t.tipo, t.descricao, t.valor::text, to_char(x.data, 'YYYY-MM-DD') as "recolhidaEm", x.documento,
              coalesce(${noPeriodo("x.data")}, false) as "noPeriodo"
         from retencao t join medicao m on m.id = t.medicao_id ${juntar} left join recolhimento x on x.retencao_id = t.id
        where ${aprovadas}${filtro} and ${porCompetencia ? naCompetencia
          : `${diaAprov} <= ${fim}::date and (x.id is null or x.data > ${fim}::date or (${noPeriodo("x.data")}))`}
        order by (x.id is null) desc, m.periodo_fim desc, t.criado_em`, params)).rows as RetencaoFinanceira[];

    // Pagamentos com e sem medição. Sem medição, a competência é o mês de referência informado (ou o mês do pagamento).
    const competenciaDoPagamento = `coalesce(to_char(m.periodo_fim, 'YYYY-MM'), p.referencia, to_char(p.data, 'YYYY-MM'))`;
    const mesLit = (v: string) => { if (!mesValido(v)) throw new ErroDeRegra("Filtro inválido."); return `'${v}'`; };
    const naCompetenciaDoPagamento = [r.de ? `${competenciaDoPagamento} >= ${mesLit(r.de)}` : "", r.ate ? `${competenciaDoPagamento} <= ${mesLit(r.ate)}` : ""]
      .filter(Boolean).join(" and ") || "true";
    const pagamentos = (await c.query(
      `select p.id, to_char(p.data, 'YYYY-MM-DD') as data, p.valor::text, p.empenho, p.ordem_bancaria as "ordemBancaria",
              m.id as "medicaoId", m.numero, coalesce(m.ajuste, false) as ajuste, ${competenciaDoPagamento} as competencia,
              k.id as "contratoId", k.numero as "contratoNumero", b.codigo as "obraCodigo", coalesce(ep.razao_social, e.razao_social) as "empresaNome",
              p.estorno_de as "estornoDe", p.estorno_motivo as "estornoMotivo", exists (select 1 from pagamento z where z.estorno_de = p.id) as estornado
         from pagamento p join contrato k on k.id = p.contrato_id join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
         left join empresa ep on ep.id = p.empresa_id left join medicao m on m.id = p.medicao_id
        where ${acesso} and k.regime <> 'direta'${filtro} and ${porCompetencia ? naCompetenciaDoPagamento : noPeriodo("p.data")}
        order by p.data desc, p.criado_em desc`, params)).rows as PagamentoRegistrado[];

    let aPagarInicio: string | null = null;
    if (!porCompetencia) {
      if (!ini) aPagarInicio = "0.00";
      else {
        const v = (await c.query(
          `select coalesce(sum(m.valor_liquido - coalesce((select sum(valor) from pagamento where medicao_id = m.id and data < ${ini}::date), 0)), 0)::text as v
             from medicao m ${juntar} where ${aprovadas}${filtro} and ${diaAprov} < ${ini}::date`, params)).rows[0].v as string;
        aPagarInicio = texto(dec(v));
      }
    }

    const soma = <T,>(l: T[], v: (x: T) => string) => l.reduce((s, x) => s + dec(v(x)), ZERO as Dec);
    const tributo = (t: RetencaoFinanceira) => t.tipo !== "caucao";
    // Por data do pagamento, o que foi recolhido depois do fim do período ainda estava pendente naquela data.
    const recolhidaNaPosicao = (t: RetencaoFinanceira) => !!t.recolhidaEm && (porCompetencia || t.recolhidaEm <= r.fim);
    return {
      recorte: r, medicoes, aPagar, retencoes, pagamentos, opcoes,
      totais: {
        medido: texto(soma(medicoes, (m) => m.medido)),
        reajuste: texto(soma(medicoes, (m) => m.reajuste)),
        glosado: texto(soma(medicoes, (m) => m.glosado)),
        aprovado: texto(soma(medicoes, (m) => m.aprovado)),
        retido: texto(soma(medicoes, (m) => m.retido)),
        liquido: texto(soma(medicoes, (m) => m.liquido)),
        pago: texto(porCompetencia ? soma(medicoes, (m) => m.pago) + soma(pagamentos.filter((g) => !g.medicaoId), (g) => g.valor) : soma(pagamentos, (g) => g.valor)),
        pagoSemMedicao: texto(soma(pagamentos.filter((g) => !g.medicaoId), (g) => g.valor)),
        aPagar: texto(soma(aPagar, (m) => m.falta)),
        medicoesAPagar: aPagar.length,
        recolhido: texto(soma(retencoes.filter((t) => tributo(t) && (porCompetencia ? !!t.recolhidaEm : t.noPeriodo)), (t) => t.valor)),
        aRecolher: texto(soma(retencoes.filter((t) => tributo(t) && !recolhidaNaPosicao(t)), (t) => t.valor)),
        caucaoEmGarantia: texto(soma(retencoes.filter((t) => !tributo(t) && !recolhidaNaPosicao(t)), (t) => t.valor)),
        aPagarInicio,
      },
    };
  });
}

/** Dia anterior ao início do período, para o texto da conferência ("a pagar em 31/10"). */
export const vesperaDoInicio = (r: RecortePagamentos) => (r.inicio ? diaAnterior(r.inicio) : null);

/** Registra o recolhimento de um tributo retido (ou a devolução da caução), com a data e o documento. */
export async function registrarRecolhimento(a: Ator, retencaoId: string, d: { data: string; documento: string }) {
  exigir(a, "pagamento.registrar");
  if (!uuid(retencaoId)) throw new ErroDeRegra("Retenção não encontrada.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) throw new ErroDeRegra("Informe a data.");
  if (d.data > hoje()) throw new ErroDeRegra("A data não pode ser futura.");
  if (!d.documento.trim()) throw new ErroDeRegra("Informe o número da guia ou do documento.");
  await comContexto(ctx(a), async (c) => {
    const r = (await c.query(
      "select r.id, k.obra_id from retencao r join medicao m on m.id = r.medicao_id join contrato k on k.id = m.contrato_id where r.id = $1", [retencaoId])).rows[0];
    if (!r) throw new ErroDeRegra("Retenção não encontrada.");
    if (!pode(a, "obra.ver_todas") && !(await c.query(
      "select 1 from vinculo_obra where obra_id = $1 and usuario_id = $2 and (fim is null or fim >= hoje_local())", [r.obra_id, a.id])).rowCount) throw new SemPermissao();
    try {
      await c.query("insert into recolhimento (orgao_id, retencao_id, data, documento) values ($1,$2,$3,$4)", [a.orgaoId, retencaoId, d.data, d.documento.trim()]);
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw new ErroDeRegra("Esta retenção já tem recolhimento registrado.");
      throw e;
    }
  });
}
