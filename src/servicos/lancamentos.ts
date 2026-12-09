import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { armazenamento, caminhoDoArquivo } from "../lib/armazenamento";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { ajustar, dec, lerValorBr, mul, texto, ZERO, type Dec } from "../lib/decimal";
import { lerGuardado } from "./campo";
import { contratoNaTransacao } from "./contratos";
import { conferirArquivo, type Arquivo } from "./documentos";
import { hoje } from "./medicoes";
import type { Ator } from "./obras";
import { exigir, pode, SemPermissao } from "./permissoes";

/**
 * Lançamentos financeiros do contrato: notas fiscais e pagamentos feitos pela empresa nos próprios sistemas.
 * O CiviObras registra e acompanha; ele não transfere dinheiro. A medição é um vínculo opcional.
 */

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const limpo = (v: string | null | undefined) => {
  const s = (v ?? "").trim();
  return s ? s.slice(0, 500) : null;
};
const moedaBr = (v: Dec) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(texto(v)));

export const COMPROVANTES_ACEITOS = ".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls";
const COMPROVANTES = new Set(["pdf", "jpg", "jpeg", "png", "webp", "xlsx", "xls"]);
export const MAXIMO_DE_COMPROVANTES = 4;

export type NovoPagamento = {
  contratoId: string;
  data: string; valor: string;
  /** Mês de referência (AAAA-MM). */
  referencia?: string | null;
  medicaoId?: string | null;
  notaFiscalId?: string | null;
  /** Nota fiscal nova, registrada junto com o pagamento. */
  nota?: { numero: string; data: string; valor: string } | null;
  empenho?: string | null; liquidacao?: string | null; ordemBancaria?: string | null;
  observacao?: string | null;
  anexos?: Arquivo[];
};

async function contratoParaLancar(c: PoolClient, a: Ator, contratoId: string) {
  exigir(a, "pagamento.registrar");
  if (!uuid(contratoId)) throw new ErroDeRegra("Escolha o contrato.");
  const k = await contratoNaTransacao(c, a, contratoId, true).catch((e) => {
    if (e instanceof SemPermissao) throw e;
    throw new ErroDeRegra("Contrato não encontrado ou fora do seu acesso.");
  });
  if (k.regime === "direta") throw new ErroDeRegra("Execução direta não tem pagamento à contratada.");
  if (k.situacao === "rascunho") throw new ErroDeRegra("Contrato em rascunho ainda não recebe nota fiscal nem pagamento.");
  return k;
}

async function gravarNota(c: PoolClient, a: Ator, contratoId: string, medicaoId: string | null, d: { numero: string; data: string; valor: string; observacao?: string | null }) {
  const numero = (d.numero ?? "").trim();
  const valor = lerValorBr(d.valor);
  if (!numero) throw new ErroDeRegra("Informe o número da nota fiscal.");
  if (!dataValida(d.data)) throw new ErroDeRegra("Informe a data da nota fiscal.");
  if (d.data > hoje()) throw new ErroDeRegra("A data da nota fiscal não pode ser futura.");
  if (valor == null || valor <= ZERO) throw new ErroDeRegra("Informe o valor da nota fiscal.");
  if (medicaoId) {
    const m = (await c.query("select (valor_bruto + valor_reajuste - valor_glosa)::text as esperado, situacao from medicao where id = $1 and contrato_id = $2", [medicaoId, contratoId])).rows[0];
    if (!m) throw new ErroDeRegra("A medição escolhida não é deste contrato.");
    if (m.situacao !== "aprovada") throw new ErroDeRegra("Só medição aprovada recebe nota fiscal.");
    if (valor !== dec(m.esperado)) throw new ErroDeRegra(`A nota fiscal de uma medição tem o valor aprovado nela (medido com reajuste, sem glosas): R$ ${moedaBr(dec(m.esperado))}.`);
    if ((await c.query("select 1 from nota_fiscal where medicao_id = $1", [medicaoId])).rowCount) throw new ErroDeRegra("Esta medição já tem nota fiscal registrada.");
  }
  if ((await c.query("select 1 from nota_fiscal where contrato_id = $1 and upper(btrim(numero)) = upper($2)", [contratoId, numero])).rowCount) {
    throw new ErroDeRegra(`A nota fiscal ${numero} já está registrada neste contrato.`);
  }
  return (await c.query(
    "insert into nota_fiscal (orgao_id, contrato_id, medicao_id, numero, data, valor, observacao) values ($1,$2,$3,$4,$5,$6,$7) returning id",
    [a.orgaoId, contratoId, medicaoId, numero, d.data, texto(valor), limpo(d.observacao)])).rows[0].id as string;
}

/** Registra uma nota fiscal no contrato, ligada ou não a uma medição aprovada. */
export async function registrarNotaFiscalNoContrato(a: Ator, d: { contratoId: string; medicaoId?: string | null; numero: string; data: string; valor: string; observacao?: string | null }) {
  return comContexto(ctx(a), async (c) => {
    await contratoParaLancar(c, a, d.contratoId);
    return gravarNota(c, a, d.contratoId, uuid(d.medicaoId) ? d.medicaoId! : null, d);
  });
}

/**
 * Registra um pagamento feito fora do CiviObras. Medição, nota fiscal, empenho e comprovantes são opcionais.
 * O total pago no contrato não passa do valor atual (inicial com aditivos e reajuste): acima disso, falta registrar o aditivo.
 */
export async function registrarPagamentoNoContrato(a: Ator, d: NovoPagamento): Promise<{ id: string; pagoNoContrato: string; valorAtual: string }> {
  const valor = lerValorBr(d.valor);
  if (!dataValida(d.data)) throw new ErroDeRegra("Informe a data do pagamento.");
  if (d.data > hoje()) throw new ErroDeRegra("A data do pagamento não pode ser futura.");
  if (valor == null || valor <= ZERO) throw new ErroDeRegra("Informe o valor pago.");
  const referencia = limpo(d.referencia);
  if (referencia && !/^\d{4}-(0[1-9]|1[0-2])$/.test(referencia)) throw new ErroDeRegra("Mês de referência inválido.");
  const anexos = d.anexos ?? [];
  if (anexos.length > MAXIMO_DE_COMPROVANTES) throw new ErroDeRegra(`Envie até ${MAXIMO_DE_COMPROVANTES} arquivos por pagamento.`);
  const conferidos = anexos.map((f) => {
    const ok = conferirArquivo(f);
    if (!COMPROVANTES.has(ok.ext)) throw new ErroDeRegra("Comprovante não aceito. Envie PDF, imagem ou planilha.");
    return { ...ok, conteudo: f.conteudo };
  });
  const arm = armazenamento();
  const enviados: string[] = [];
  try {
    return await comContexto(ctx(a), async (c) => {
      const k = await contratoParaLancar(c, a, d.contratoId);
      const medicaoId = uuid(d.medicaoId) ? d.medicaoId! : null;
      if (medicaoId) {
        const m = (await c.query("select situacao, (aprovada_em at time zone 'America/Sao_Paulo')::date::text as aprovada from medicao where id = $1 and contrato_id = $2",
          [medicaoId, k.id])).rows[0];
        if (!m) throw new ErroDeRegra("A medição escolhida não é deste contrato.");
        if (m.situacao !== "aprovada") throw new ErroDeRegra("Só medição aprovada recebe pagamento.");
        if (m.aprovada && d.data < m.aprovada) throw new ErroDeRegra("O pagamento não pode ser anterior à aprovação da medição.");
      }
      let notaId = uuid(d.notaFiscalId) ? d.notaFiscalId! : null;
      if (!notaId && d.nota && (d.nota.numero ?? "").trim()) notaId = await gravarNota(c, a, k.id, medicaoId, d.nota);

      const ob = limpo(d.ordemBancaria);
      if (ob && (await c.query("select 1 from pagamento where contrato_id = $1 and upper(btrim(ordem_bancaria)) = upper($2) and estorno_de is null", [k.id, ob])).rowCount) {
        throw new ErroDeRegra(`A ordem bancária ${ob} já está registrada neste contrato.`);
      }
      if ((await c.query(
        `select 1 from pagamento where contrato_id = $1 and data = $2 and valor = $3 and estorno_de is null and criado_em > now() - interval '10 minutes'`,
        [k.id, d.data, texto(valor)])).rowCount) {
        throw new ErroDeRegra("Um pagamento igual (mesma data e valor) acabou de ser registrado neste contrato. Confira a lista antes de lançar de novo.");
      }
      const pago = dec((await c.query("select coalesce(sum(valor), 0)::text as v from pagamento where contrato_id = $1", [k.id])).rows[0].v);
      const limite = dec(k.valorAtual);
      if (pago + valor > limite) {
        throw new ErroDeRegra(`Com este pagamento, o total pago (R$ ${moedaBr(pago + valor)}) passa do valor atual do contrato (R$ ${moedaBr(limite)}). Se houve acréscimo, registre o aditivo antes.`);
      }

      const id = randomUUID();
      await c.query(
        `insert into pagamento (id, orgao_id, contrato_id, medicao_id, nota_fiscal_id, data, valor, referencia, empenho, liquidacao, ordem_bancaria, observacao)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, a.orgaoId, k.id, medicaoId, notaId, d.data, texto(valor), referencia, limpo(d.empenho), limpo(d.liquidacao), ob, limpo(d.observacao)]);
      for (const f of conferidos) {
        const anexoId = randomUUID();
        let arquivo: string | null = null;
        if (arm) {
          arquivo = caminhoDoArquivo(a.orgaoId, "pagamentos", k.id, `${anexoId}.${f.ext}`);
          enviados.push(arquivo);
          await arm.guardar(arquivo, f.conteudo, f.mime);
        }
        await c.query(
          `insert into pagamento_anexo (id, orgao_id, pagamento_id, nome_arquivo, mime, tamanho, sha256, conteudo, arquivo, enviado_por)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [anexoId, a.orgaoId, id, f.nome, f.mime, f.conteudo.length, createHash("sha256").update(f.conteudo).digest("hex"), arm ? null : f.conteudo, arquivo, a.id]);
      }
      return { id, pagoNoContrato: texto(pago + valor), valorAtual: k.valorAtual };
    });
  } catch (e) {
    if (arm && enviados.length) await arm.remover(enviados).catch(() => {});
    throw e;
  }
}

/** Estorna um pagamento registrado por engano: lançamento negativo ligado ao original, com motivo. O original fica no histórico. */
export async function estornarPagamento(a: Ator, pagamentoId: string, d: { data: string; motivo: string }) {
  exigir(a, "pagamento.registrar");
  if (!uuid(pagamentoId)) throw new ErroDeRegra("Pagamento não encontrado.");
  const motivo = (d.motivo ?? "").trim();
  if (!motivo) throw new ErroDeRegra("Informe o motivo do estorno.");
  if (!dataValida(d.data)) throw new ErroDeRegra("Informe a data do estorno.");
  if (d.data > hoje()) throw new ErroDeRegra("A data do estorno não pode ser futura.");
  await comContexto(ctx(a), async (c) => {
    const p = (await c.query("select id, contrato_id, medicao_id, nota_fiscal_id, valor::text, data::text, estorno_de from pagamento where id = $1 for update", [pagamentoId])).rows[0];
    if (!p) throw new ErroDeRegra("Pagamento não encontrado.");
    await contratoNaTransacao(c, a, p.contrato_id).catch(() => { throw new ErroDeRegra("Pagamento não encontrado ou fora do seu acesso."); });
    if (p.estorno_de) throw new ErroDeRegra("Este lançamento já é um estorno.");
    if ((await c.query("select 1 from pagamento where estorno_de = $1", [pagamentoId])).rowCount) throw new ErroDeRegra("Este pagamento já foi estornado.");
    if (d.data < p.data) throw new ErroDeRegra("O estorno não pode ser anterior ao pagamento.");
    await c.query(
      `insert into pagamento (orgao_id, contrato_id, medicao_id, nota_fiscal_id, data, valor, estorno_de, estorno_motivo)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [a.orgaoId, p.contrato_id, p.medicao_id, p.nota_fiscal_id, d.data, texto(-dec(p.valor)), pagamentoId, motivo.slice(0, 500)]);
  });
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------
export type MedicaoParaPagar = { id: string; numero: number; ajuste: boolean; competencia: string; aprovado: string; liquido: string; pago: string; falta: string };
/** aQuitar: valor da nota menos as retenções da medição (o que de fato é pago à empresa). */
export type NotaDoContrato = { id: string; numero: string; data: string; valor: string; medicaoId: string | null; medicaoNumero: number | null; pago: string; aQuitar: string };
export type LancamentoPagamento = {
  id: string; data: string; valor: string; referencia: string | null; empenho: string | null; liquidacao: string | null; ordemBancaria: string | null;
  observacao: string | null; medicaoId: string | null; medicaoNumero: number | null; medicaoAjuste: boolean;
  notaFiscal: string | null; empresa: string | null; estornoDe: string | null; estornoMotivo: string | null; estornado: boolean;
  anexos: { id: string; nome: string }[]; por: string | null;
};

/** O que a janela de registrar pagamento precisa saber do contrato. */
export async function dadosParaPagar(a: Ator, contratoId: string) {
  exigir(a, "pagamento.registrar");
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId);
    const medicoes = (await c.query(
      `select m.id, m.numero, m.ajuste, to_char(m.periodo_fim, 'YYYY-MM') as competencia, (m.valor_bruto + m.valor_reajuste - m.valor_glosa)::text as aprovado, m.valor_liquido::text as liquido,
              coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0)::text as pago
         from medicao m where m.contrato_id = $1 and m.situacao = 'aprovada' order by m.numero`, [contratoId])).rows
      .map((m) => ({ ...m, falta: texto(dec(m.liquido) - dec(m.pago)) }) as MedicaoParaPagar)
      .filter((m) => dec(m.falta) > ZERO);
    const notas = await notasDoContrato(c, contratoId);
    const empenho = (await c.query("select empenho from pagamento where contrato_id = $1 and empenho is not null and estorno_de is null order by data desc, criado_em desc limit 1",
      [contratoId])).rows[0]?.empenho as string | undefined;
    const pago = dec((await c.query("select coalesce(sum(valor), 0)::text as v from pagamento where contrato_id = $1", [contratoId])).rows[0].v);
    const perfil = (await c.query("select setor, papel from orgao where id = $1", [a.orgaoId])).rows[0];
    return {
      publico: perfil?.setor !== "privado", executora: perfil?.papel === "executora",
      contrato: { id: k.id, numero: k.numero, empresa: k.empresaNome, obra: k.obraId ? `${k.obraCodigo} · ${k.obraNome}` : "Sem obra", valorAtual: k.valorAtual },
      medicoes, notas: notas.filter((n) => dec(n.pago) < dec(n.aQuitar)), empenho: empenho ?? "",
      pago: texto(pago), disponivel: texto(dec(k.valorAtual) - pago),
    };
  });
}

async function notasDoContrato(c: PoolClient, contratoId: string): Promise<NotaDoContrato[]> {
  return (await c.query(
    `select n.id, n.numero, to_char(n.data, 'YYYY-MM-DD') as data, n.valor::text, n.medicao_id as "medicaoId", m.numero as "medicaoNumero",
            (n.valor - case when n.medicao_id is not null then coalesce(m.valor_retencao, 0) else 0 end)::text as "aQuitar",
            coalesce((select sum(p.valor) from pagamento p where p.nota_fiscal_id = n.id
                       or (p.nota_fiscal_id is null and n.medicao_id is not null and p.medicao_id = n.medicao_id)), 0)::text as pago
       from nota_fiscal n left join medicao m on m.id = n.medicao_id where n.contrato_id = $1 order by n.data, n.numero`, [contratoId])).rows;
}

/** Todos os pagamentos e estornos do contrato, com medição, nota e comprovantes. */
export async function pagamentosDoContrato(a: Ator, contratoId: string): Promise<{ lancamentos: LancamentoPagamento[]; notas: NotaDoContrato[] }> {
  if (!pode(a, "medicao.ver")) throw new SemPermissao();
  return comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    const lancamentos = (await c.query(
      `select p.id, to_char(p.data, 'YYYY-MM-DD') as data, p.valor::text, p.referencia, p.empenho, p.liquidacao, p.ordem_bancaria as "ordemBancaria",
              p.observacao, p.medicao_id as "medicaoId", m.numero as "medicaoNumero", coalesce(m.ajuste, false) as "medicaoAjuste",
              coalesce(n.numero, (select string_agg(x.numero, ', ') from nota_fiscal x where p.nota_fiscal_id is null and p.medicao_id is not null and x.medicao_id = p.medicao_id)) as "notaFiscal",
              e.razao_social as empresa, p.estorno_de as "estornoDe", p.estorno_motivo as "estornoMotivo",
              exists (select 1 from pagamento z where z.estorno_de = p.id) as estornado,
              coalesce((select json_agg(json_build_object('id', x.id, 'nome', x.nome_arquivo) order by x.enviado_em) from pagamento_anexo x where x.pagamento_id = p.id), '[]') as anexos,
              u.nome as por
         from pagamento p left join medicao m on m.id = p.medicao_id left join nota_fiscal n on n.id = p.nota_fiscal_id
         left join empresa e on e.id = p.empresa_id left join usuario u on u.id = p.criado_por
        where p.contrato_id = $1 order by p.data desc, p.criado_em desc`, [contratoId])).rows as LancamentoPagamento[];
    return { lancamentos, notas: await notasDoContrato(c, contratoId) };
  });
}

/** Comprovante de um pagamento, para quem vê as medições do contrato. */
export async function lerAnexoDoPagamento(a: Ator, id: string): Promise<{ nome: string; mime: string; bytes: Buffer } | null> {
  if (!uuid(id) || !pode(a, "medicao.ver")) return null;
  const r = await comContexto(ctx(a), async (c) => {
    const x = (await c.query(
      `select x.nome_arquivo as nome, x.mime, x.conteudo as bytes, x.arquivo, p.contrato_id from pagamento_anexo x join pagamento p on p.id = x.pagamento_id where x.id = $1`,
      [id])).rows[0] as { nome: string; mime: string; bytes: Buffer | null; arquivo: string | null; contrato_id: string } | undefined;
    if (!x) return null;
    try { await contratoNaTransacao(c, a, x.contrato_id); } catch { return null; }
    return x;
  });
  if (!r) return null;
  const f = await lerGuardado(r);
  return f ? { nome: r.nome, mime: f.mime, bytes: f.bytes } : null;
}

// ---------------------------------------------------------------------------
// As cinco situações
// ---------------------------------------------------------------------------
export type CincoSituacoes = {
  /** Valor atual do contrato (inicial, aditivos e reajuste). */
  valorAtual: string;
  /** Executado: avanço físico registrado (diário e acompanhamento) × valor de cada item do contrato. Null sem cronograma ligado aos itens. */
  executado: string | null;
  /** De onde vem o executado: avanço registrado ou o percentual informado no saldo inicial (obra que já estava em andamento). */
  executadoOrigem: "registros" | "saldo_inicial" | null;
  /** Medido: boletins de medição aprovados (bruto). */
  medido: string;
  /** Aprovado: medido com reajuste e sem glosas. */
  aprovado: string;
  /** Faturado: notas fiscais registradas. */
  faturado: string;
  /** Pago: pagamentos registrados, já descontados os estornos. */
  pago: string;
  /** Devido e não pago: líquido das medições aprovadas menos o pago nelas. */
  devido: string;
  /** Pagamentos sem medição (adiantamento, parcela, fornecimento). */
  pagoSemMedicao: string;
  /** Saldo a executar: valor do contrato (a preços do contrato) que ainda não foi medido. */
  saldoAExecutar: string;
};

/**
 * Os cinco números do contrato lado a lado, cada um da sua origem. Nenhum muda o outro: executado não vira medido,
 * medição aprovada não vira nota fiscal e nota fiscal não vira pagamento.
 */
export async function cincoSituacoes(a: Ator, contratoId: string): Promise<CincoSituacoes> {
  if (!pode(a, "contrato.ver")) throw new SemPermissao();
  return comContexto(ctx(a), (c) => cincoSituacoesNaTransacao(c, a, contratoId));
}

export async function cincoSituacoesNaTransacao(c: PoolClient, a: Ator, contratoId: string): Promise<CincoSituacoes> {
  const k = await contratoNaTransacao(c, a, contratoId);
  const v = (await c.query(
    `select (select sum(case when f.pct is null then null else round(total_vigente(i.id) * least(f.pct, 100) / 100, 2) end)
               from item_servico i
               left join lateral (
                 select sum(t.parcela * coalesce((select av.percentual from avanco av where av.atividade_id = t.id order by av.data desc, av.criado_em desc limit 1), 0)) / 100 as pct
                   from atividade t join cronograma g on g.id = t.cronograma_id
                  where g.situacao = 'linha_base' and g.contrato_id = i.contrato_id and t.item_servico_id = i.id) f on true
              where i.contrato_id = $1 and item_vigente_em(i.id, hoje_local()))::text as executado,
            coalesce((select sum(valor_bruto) from medicao where contrato_id = $1 and situacao = 'aprovada'), 0)::text as medido,
            coalesce((select sum(valor_bruto + valor_reajuste - valor_glosa) from medicao where contrato_id = $1 and situacao = 'aprovada'), 0)::text as aprovado,
            coalesce((select sum(valor) from nota_fiscal where contrato_id = $1), 0)::text as faturado,
            coalesce((select sum(valor) from pagamento where contrato_id = $1), 0)::text as pago,
            coalesce((select sum(valor) from pagamento where contrato_id = $1 and medicao_id is null), 0)::text as "pagoSemMedicao",
            coalesce((select sum(greatest(m.valor_liquido - coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0), 0))
                        from medicao m where m.contrato_id = $1 and m.situacao = 'aprovada'), 0)::text as devido,
            (select executado_pct::text from contrato_saldo_inicial where contrato_id = $1) as "executadoInicial",
            -- O percentual do saldo inicial vale sobre o valor do contrato na data de corte: aditivos posteriores não o aumentam.
            (select (k.valor_inicial + coalesce(sum(coalesce(ad.valor_acrescimo, 0) - coalesce(ad.valor_supressao, 0)), 0))::text
               from contrato k join contrato_saldo_inicial si on si.contrato_id = k.id
               left join aditivo ad on ad.contrato_id = k.id and ad.situacao = 'assinado' and ad.data_assinatura <= si.data_corte
              where k.id = $1 group by k.valor_inicial) as "valorNoCorte"`, [contratoId])).rows[0];
  const executadoInicial = v.executado == null && v.executadoInicial != null
    ? ajustar(mul(dec(v.valorNoCorte ?? k.valorContratual), dec(v.executadoInicial)) / 100n, 2, "arredondar") : null;
  const regime = k.regime;
  return {
    valorAtual: k.valorAtual,
    executado: v.executado != null ? texto(dec(v.executado)) : executadoInicial != null ? texto(executadoInicial) : null,
    executadoOrigem: v.executado != null ? "registros" : executadoInicial != null ? "saldo_inicial" : null,
    medido: texto(dec(v.medido)), aprovado: texto(dec(v.aprovado)), faturado: texto(dec(v.faturado)),
    pago: regime === "direta" ? "0.00" : texto(dec(v.pago)), devido: regime === "direta" ? "0.00" : texto(dec(v.devido)),
    pagoSemMedicao: texto(dec(v.pagoSemMedicao)),
    saldoAExecutar: texto(dec(k.valorContratual) - dec(v.medido)),
  };
}
