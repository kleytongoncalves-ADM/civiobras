import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { dec, texto, ZERO, type Dec } from "../lib/decimal";
import { hoje, type TipoRetencao } from "./medicoes";
import type { Regime } from "./contratos";
import type { Ator } from "./obras";
import { exigir, pode, SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const mesValido = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}$/.test(v);

export type FiltroPagamentos = { competencia?: string; obraId?: string; empresaId?: string };

export type MedicaoFinanceira = {
  id: string; numero: number; ajuste: boolean; competencia: string; periodoFim: string; aprovadaEm: Date;
  contratoNumero: string; regime: Regime; obraId: string; obraCodigo: string; obraNome: string; empresaId: string | null; empresaNome: string | null;
  liquido: string; pago: string; falta: string; retido: string; notaFiscal: string | null;
};
export type RetencaoFinanceira = {
  id: string; medicaoId: string; numero: number; ajuste: boolean; obraCodigo: string; contratoNumero: string; empresaNome: string | null;
  tipo: TipoRetencao; descricao: string | null; valor: string; recolhidaEm: string | null; documento: string | null;
};
export type PagamentoRegistrado = {
  id: string; data: string; valor: string; empenho: string | null; ordemBancaria: string | null; medicaoId: string; numero: number; ajuste: boolean;
  contratoNumero: string; obraCodigo: string; empresaNome: string | null;
};
export type PainelPagamentos = {
  medicoes: MedicaoFinanceira[]; retencoes: RetencaoFinanceira[]; pagamentos: PagamentoRegistrado[];
  totais: { liquido: string; pago: string; aPagar: string; medicoesAPagar: number; retido: string; recolhido: string; aRecolher: string; caucaoEmGarantia: string };
  opcoes: { competencias: string[]; obras: { id: string; rotulo: string }[]; empresas: { id: string; rotulo: string }[] };
};

/**
 * Tudo o que a tela de Pagamentos mostra, com os mesmos filtros valendo para os quadros e para as listas.
 *
 * Competência é o mês em que termina o período da medição. Entram as medições aprovadas de contratos com
 * contratada (execução direta não gera pagamento). Para cada número:
 * - A pagar: líquido das medições menos o que já foi pago.
 * - Retido: soma das retenções das medições (tributos e caução). Já está fora do líquido.
 * - A recolher: tributos retidos (ISS, INSS, IR e outros) ainda sem recolhimento registrado.
 * - Caução em garantia: caução retida e ainda não devolvida.
 */
export async function painelPagamentos(a: Ator, f: FiltroPagamentos = {}): Promise<PainelPagamentos> {
  if (!pode(a, "medicao.ver")) throw new SemPermissao();
  return comContexto(ctx(a), async (c) => {
    const todas = pode(a, "obra.ver_todas");
    const params: unknown[] = todas ? [] : [a.id];
    const acesso = todas ? "true"
      : "exists (select 1 from vinculo_obra v where v.obra_id = k.obra_id and v.usuario_id = $1 and (v.fim is null or v.fim >= hoje_local()))";
    const base = `from medicao m join contrato k on k.id = m.contrato_id join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
                 where m.situacao = 'aprovada' and k.regime <> 'direta' and ${acesso}`;

    const op = (await c.query(
      `select distinct to_char(m.periodo_fim, 'YYYY-MM') as competencia, b.id as "obraId", b.codigo || ' · ' || b.nome as obra,
              e.id as "empresaId", e.razao_social as empresa ${base}`, params)).rows;
    const unicos = <T,>(l: T[], chave: (x: T) => string) => [...new Map(l.map((x) => [chave(x), x])).values()];
    const opcoes = {
      competencias: [...new Set(op.map((o) => o.competencia as string))].sort().reverse(),
      obras: unicos(op.map((o) => ({ id: o.obraId as string, rotulo: o.obra as string })), (x) => x.id).sort((x, y) => x.rotulo.localeCompare(y.rotulo)),
      empresas: unicos(op.filter((o) => o.empresaId).map((o) => ({ id: o.empresaId as string, rotulo: o.empresa as string })), (x) => x.id)
        .sort((x, y) => x.rotulo.localeCompare(y.rotulo)),
    };

    const cond: string[] = [];
    if (mesValido(f.competencia)) { params.push(f.competencia); cond.push(`to_char(m.periodo_fim, 'YYYY-MM') = $${params.length}`); }
    if (uuid(f.obraId)) { params.push(f.obraId); cond.push(`b.id = $${params.length}`); }
    if (uuid(f.empresaId)) { params.push(f.empresaId); cond.push(`e.id = $${params.length}`); }
    const filtro = cond.length ? ` and ${cond.join(" and ")}` : "";

    const med = (await c.query(
      `select m.id, m.numero, m.ajuste, to_char(m.periodo_fim, 'YYYY-MM') as competencia, to_char(m.periodo_fim, 'YYYY-MM-DD') as "periodoFim",
              m.aprovada_em as "aprovadaEm", k.numero as "contratoNumero", k.regime, b.id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome",
              e.id as "empresaId", e.razao_social as "empresaNome", m.valor_liquido::text as liquido, m.valor_retencao::text as retido,
              coalesce((select sum(valor) from pagamento where medicao_id = m.id), 0)::text as pago,
              (select numero from nota_fiscal where medicao_id = m.id limit 1) as "notaFiscal"
         ${base}${filtro} order by m.periodo_fim desc, m.aprovada_em desc`, params)).rows;
    const medicoes = med.map((l) => ({ ...l, falta: texto(dec(l.liquido) - dec(l.pago)) })) as MedicaoFinanceira[];

    const retencoes = (await c.query(
      `select r.id, m.id as "medicaoId", m.numero, m.ajuste, b.codigo as "obraCodigo", k.numero as "contratoNumero", e.razao_social as "empresaNome",
              r.tipo, r.descricao, r.valor::text, to_char(x.data, 'YYYY-MM-DD') as "recolhidaEm", x.documento
         from retencao r join medicao m on m.id = r.medicao_id join contrato k on k.id = m.contrato_id join obra b on b.id = k.obra_id
         left join empresa e on e.id = k.empresa_id left join recolhimento x on x.retencao_id = r.id
        where m.situacao = 'aprovada' and k.regime <> 'direta' and ${acesso}${filtro}
        order by (x.id is null) desc, m.periodo_fim desc, r.criado_em`, params)).rows as RetencaoFinanceira[];

    const pagamentos = (await c.query(
      `select p.id, to_char(p.data, 'YYYY-MM-DD') as data, p.valor::text, p.empenho, p.ordem_bancaria as "ordemBancaria",
              m.id as "medicaoId", m.numero, m.ajuste, k.numero as "contratoNumero", b.codigo as "obraCodigo", e.razao_social as "empresaNome"
         from pagamento p join medicao m on m.id = p.medicao_id join contrato k on k.id = m.contrato_id join obra b on b.id = k.obra_id
         left join empresa e on e.id = k.empresa_id
        where m.situacao = 'aprovada' and k.regime <> 'direta' and ${acesso}${filtro}
        order by p.data desc, p.criado_em desc limit 200`, params)).rows as PagamentoRegistrado[];

    const soma = <T,>(l: T[], v: (x: T) => string) => l.reduce((s, x) => s + dec(v(x)), ZERO as Dec);
    const tributo = (r: RetencaoFinanceira) => r.tipo !== "caucao";
    return {
      medicoes, retencoes, pagamentos, opcoes,
      totais: {
        liquido: texto(soma(medicoes, (m) => m.liquido)),
        pago: texto(soma(medicoes, (m) => m.pago)),
        aPagar: texto(soma(medicoes, (m) => m.falta)),
        medicoesAPagar: medicoes.filter((m) => dec(m.falta) > ZERO).length,
        retido: texto(soma(retencoes, (r) => r.valor)),
        recolhido: texto(soma(retencoes.filter((r) => tributo(r) && r.recolhidaEm), (r) => r.valor)),
        aRecolher: texto(soma(retencoes.filter((r) => tributo(r) && !r.recolhidaEm), (r) => r.valor)),
        caucaoEmGarantia: texto(soma(retencoes.filter((r) => !tributo(r) && !r.recolhidaEm), (r) => r.valor)),
      },
    };
  });
}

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
