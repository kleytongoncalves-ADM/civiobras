import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { ajustar, dec, lerNumeroBr, lerValorBr, mul, texto, UM, ZERO, type Dec } from "../lib/decimal";
import { contratoNaTransacao } from "./contratos";
import type { Ator } from "./obras";
import { exigir, pode, SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};
const moedaBr = (v: Dec) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(texto(v)));

function lerPct(v: string | number | null | undefined, nome: string): Dec | null {
  if (v == null || String(v).trim() === "") return null;
  const n = lerNumeroBr(String(v).replace("%", ""));
  if (n == null || n < ZERO || n > dec(100)) throw new ErroDeRegra(`${nome}: informe um percentual entre 0 e 100.`);
  return n;
}

// ---------------------------------------------------------------------------
// Obra em andamento
// ---------------------------------------------------------------------------
/**
 * A obra que já estava sendo executada entra direto em execução, com a data de corte e o percentual físico
 * já feito. Orçamento, contratação, ordem de serviço e ART aconteceram fora do sistema e não são refeitos.
 */
export async function registrarObraEmAndamento(a: Ator, obraId: string, d: { dataCorte: string; executadoPct?: string | null; documento: string }) {
  exigir(a, "obra.mudar_situacao");
  if (!uuid(obraId)) throw new ErroDeRegra("Obra não encontrada.");
  if (!dataValida(d.dataCorte)) throw new ErroDeRegra("Informe a data de corte.");
  const pct = lerPct(d.executadoPct, "Executado");
  if (!limpo(d.documento)) throw new ErroDeRegra("Informe o documento que comprova a execução em andamento (ordem de serviço, contrato ou relatório).");
  await comContexto(ctx(a), async (c) => {
    if (!pode(a, "obra.ver_todas") && !(await c.query(
      "select 1 from vinculo_obra where obra_id = $1 and usuario_id = $2 and (fim is null or fim >= hoje_local())", [obraId, a.id])).rowCount) {
      throw new ErroDeRegra("Obra fora do seu acesso.");
    }
    await c.query("select registrar_obra_em_andamento($1, $2, $3, $4)", [obraId, d.dataCorte, pct == null ? null : texto(pct, 4), limpo(d.documento)]);
  });
}

// ---------------------------------------------------------------------------
// Saldo inicial do contrato
// ---------------------------------------------------------------------------
export type DadosSaldoInicial = { dataCorte: string; executadoPct?: string | null; medidoValor?: string | null; pagoValor?: string | null; observacao?: string | null };

export type SaldoInicial = {
  dataCorte: string; executadoPct: string | null; medidoValor: string; pagoValor: string; medicaoId: string | null; observacao: string | null;
  criadoPor: string | null; criadoEm: Date;
};

export async function saldoInicialDoContrato(a: Ator, contratoId: string): Promise<SaldoInicial | null> {
  if (!pode(a, "contrato.ver")) throw new SemPermissao();
  return comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    return ((await c.query(
      `select to_char(s.data_corte, 'YYYY-MM-DD') as "dataCorte", s.executado_pct::text as "executadoPct", s.medido_valor::text as "medidoValor",
              s.pago_valor::text as "pagoValor", s.medicao_id as "medicaoId", s.observacao, u.nome as "criadoPor", s.criado_em as "criadoEm"
         from contrato_saldo_inicial s left join usuario u on u.id = s.criado_por where s.contrato_id = $1`, [contratoId])).rows[0] ?? null) as SaldoInicial | null;
  });
}

/**
 * Registra o que já tinha acontecido no contrato antes da data de corte:
 * - o medido e aprovado vira a "medição inicial", aprovada, com a mesma fração em todos os itens
 *   (assim o saldo de cada item continua certo para as próximas medições);
 * - o pago entra como pagamento inicial, ligado à medição inicial até o líquido dela; o que passar
 *   fica como pagamento sem medição (adiantamento);
 * - o executado é só o percentual físico informado, usado enquanto não houver avanço registrado.
 * Uma vez por contrato, antes de qualquer medição ou pagamento.
 */
export async function registrarSaldoInicial(a: Ator, contratoId: string, d: DadosSaldoInicial) {
  exigir(a, "contrato.editar");
  if (!dataValida(d.dataCorte)) throw new ErroDeRegra("Informe a data de corte.");
  const executado = lerPct(d.executadoPct, "Executado");
  const medido = limpo(d.medidoValor) ? lerValorBr(d.medidoValor!) : ZERO;
  const pago = limpo(d.pagoValor) ? lerValorBr(d.pagoValor!) : ZERO;
  if (medido == null || medido < ZERO) throw new ErroDeRegra("Valor medido e aprovado inválido.");
  if (pago == null || pago < ZERO) throw new ErroDeRegra("Valor pago inválido.");
  if (medido === ZERO && pago === ZERO && executado == null) throw new ErroDeRegra("Informe ao menos o executado, o medido ou o pago até a data de corte.");

  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId, true);
    if (k.situacao !== "vigente") throw new ErroDeRegra("O saldo inicial é registrado em contrato vigente.");
    if ((await c.query("select 1 from contrato_saldo_inicial where contrato_id = $1", [contratoId])).rowCount) throw new ErroDeRegra("Este contrato já tem saldo inicial.");
    if (k.regime === "direta" && pago > ZERO) throw new ErroDeRegra("Execução direta não tem pagamento à contratada.");
    const contratual = dec(k.valorContratual);
    if (medido > contratual) throw new ErroDeRegra(`O medido passa do valor do contrato (${moedaBr(contratual)}).`);
    if (pago > dec(k.valorAtual)) throw new ErroDeRegra(`O pago passa do valor atual do contrato (${moedaBr(dec(k.valorAtual))}).`);

    let medicaoId: string | null = null;
    let liquido = ZERO;
    if (medido > ZERO) {
      ({ medicaoId, liquido } = await medicaoInicial(c, a, k.id, k.dataOrdemServico ?? k.dataAssinatura ?? d.dataCorte, d.dataCorte, medido, contratual, k.arredondamento));
    }
    if (pago > ZERO) {
      const naMedicao = medicaoId ? (pago < liquido ? pago : liquido) : ZERO;
      const resto = pago - naMedicao;
      const ref = d.dataCorte.slice(0, 7);
      const insere = (valor: Dec, med: string | null, obs: string) => c.query(
        `insert into pagamento (orgao_id, contrato_id, medicao_id, data, valor, referencia, observacao, inicial)
         values ($1,$2,$3,$4,$5,$6,$7,true)`, [a.orgaoId, k.id, med, d.dataCorte, texto(valor), ref, obs]);
      if (naMedicao > ZERO) await insere(naMedicao, medicaoId, "Pagamentos anteriores à entrada no sistema.");
      if (resto > ZERO) await insere(resto, null, "Pagamentos anteriores à entrada no sistema, além do medido.");
    }
    await c.query(
      `insert into contrato_saldo_inicial (orgao_id, contrato_id, data_corte, executado_pct, medido_valor, pago_valor, medicao_id, observacao)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [a.orgaoId, k.id, d.dataCorte, executado == null ? null : texto(executado, 4), texto(medido), texto(pago), medicaoId, limpo(d.observacao)]);
    return { medicaoId, medidoLancado: texto(liquido) };
  });
}

/** Medição inicial, já aprovada: a fração medido ÷ contratado aplicada à quantidade vigente de cada item. */
async function medicaoInicial(c: PoolClient, a: Ator, contratoId: string, inicio: string, fim: string, medido: Dec, contratual: Dec, regra: "arredondar" | "truncar") {
  if (inicio > fim) inicio = fim;
  const fracao = medido * UM / contratual; // fração com a escala do decimal
  const itens = (await c.query(
    `select i.id, i.numero, i.preco_unitario::text as preco, quantidade_vigente_em(i.id, $2)::text as qtd
       from item_servico i where i.contrato_id = $1 and item_vigente_em(i.id, $2) order by i.ordem`, [contratoId, fim])).rows as { id: string; numero: string; preco: string; qtd: string }[];
  const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from medicao where contrato_id = $1", [contratoId])).rows[0].n as number;
  const id = (await c.query(
    `insert into medicao (orgao_id, contrato_id, numero, periodo_inicio, periodo_fim, observacao, inicial)
     values ($1,$2,$3,$4,$5,$6,true) returning id`,
    [a.orgaoId, contratoId, numero, inicio, fim, "Medição inicial: serviços medidos e aprovados antes da entrada no sistema."])).rows[0].id as string;
  const pctTexto = texto(fracao * 100n, 2).replace(".", ",");
  const linhas = itens.map((i) => {
    const q = ajustar(mul(dec(i.qtd), fracao), 4, "arredondar");
    return { ...i, q, valor: ajustar(mul(q, dec(i.preco)), 2, regra) };
  }).filter((l) => l.q > ZERO);
  // Itens medidos em reais (preço R$ 1,00) absorvem a diferença de arredondamento: o total fecha ao centavo.
  const diferenca = medido - linhas.reduce((s, l) => s + l.valor, ZERO);
  const emReais = [...linhas].reverse().find((l) => dec(l.preco) === UM && l.q + diferenca >= ZERO && l.q + diferenca <= dec(l.qtd));
  if (emReais && diferenca !== ZERO) { emReais.q += diferenca; emReais.valor += diferenca; }
  let bruto = ZERO;
  for (const l of linhas) {
    if (l.q <= ZERO) continue;
    bruto += l.valor;
    await c.query(
      `insert into item_medido (orgao_id, medicao_id, item_servico_id, quantidade, preco_unitario, valor, memoria) values ($1,$2,$3,$4,$5,$6,$7)`,
      [a.orgaoId, id, l.id, texto(l.q, 4), l.preco, texto(l.valor), `Saldo inicial: ${pctTexto}% do contratado, medido antes da entrada no sistema.`]);
  }
  if (bruto === ZERO) throw new ErroDeRegra("O medido é pequeno demais para lançar nos itens do contrato.");
  await c.query("update medicao set situacao = 'atestada', atestada_por = $2, atestada_em = now() where id = $1", [id, a.id]);
  await c.query(
    `update medicao set situacao = 'aprovada', aprovada_por = $2, aprovada_em = now(), valor_bruto = $3, valor_glosa = 0, valor_retencao = 0,
            valor_liquido = $3, reajuste_pct = 0, valor_reajuste = 0 where id = $1`, [id, a.id, texto(bruto)]);
  for (const acao of ["elaborada", "atestada", "aprovada"]) {
    await c.query("insert into medicao_tramite (orgao_id, medicao_id, acao, observacao, usuario_id) values ($1,$2,$3,$4,$5)",
      [a.orgaoId, id, acao, "Saldo inicial do contrato.", a.id]);
  }
  return { medicaoId: id, liquido: bruto };
}

/** Data de corte e percentual executado informados quando a obra entrou já em andamento. */
export async function corteDaObra(a: Ator, obraId: string): Promise<{ inicioNoSistema: string | null; executadoInicialPct: string | null } | null> {
  if (!uuid(obraId)) return null;
  return comContexto(ctx(a), async (c) => (await c.query(
    `select to_char(inicio_no_sistema, 'YYYY-MM-DD') as "inicioNoSistema", executado_inicial_pct::text as "executadoInicialPct" from obra where id = $1`, [obraId])).rows[0] ?? null);
}
