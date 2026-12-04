/**
 * Portal da seleção: o órgão convida a empresa e ela envia a própria proposta pela área do fornecedor.
 * A proposta cai na mesma tabela das lançadas pelo órgão, marcada como enviada pelo portal.
 */
import { contaRepresentaEmpresa } from "../lib/email-empresa";
import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, pool, type Contexto } from "../lib/db";
import { ajustar, dec, lerNumeroBr, lerValorBr, texto, ZERO, type Dec } from "../lib/decimal";
import {
  apurarLotes, calcularProposta, lotesDoOrcamento, type Criterio, type FormaProposta, type Julgamento, type SituacaoContratacao,
} from "./contratacoes";
import type { Fornecedor } from "./fornecedores";
import type { Ator } from "./obras";
import { orcamentoDoConvite } from "./orcamentos";
import { exigir, pode } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

// ---------------------------------------------------------------------------
// Lado do órgão
// ---------------------------------------------------------------------------
export type ConviteDaSelecao = { id: string; empresaId: string; empresaNome: string; cnpj: string; temConta: boolean; abertoEm: Date | null; enviadaEm: Date | null; convidadaEm: Date };

export async function convitesDaSelecao(a: Ator, contratacaoId: string): Promise<ConviteDaSelecao[]> {
  if (!pode(a, "cotacao.ver") || !uuid(contratacaoId)) return [];
  const linhas = await comContexto(ctx(a), async (c) => (await c.query(
    `select v.id, v.empresa_id as "empresaId", e.razao_social as "empresaNome", e.cnpj, e.email, e.conta_fornecedor_id as "contaId", v.aberto_em as "abertoEm", v.criado_em as "convidadaEm",
            (select p.enviada_em from contratacao_proposta p where p.contratacao_id = v.contratacao_id and p.empresa_id = v.empresa_id) as "enviadaEm"
       from contratacao_convite v join empresa e on e.id = v.empresa_id where v.contratacao_id = $1 order by e.razao_social`, [contratacaoId])).rows);
  const contas = (await pool().query(
    `select c.id, c.cnpj, coalesce(array_agg(x.email) filter (where x.ativo), '{}') as emails
       from conta_fornecedor c left join acesso_fornecedor x on x.conta_id = c.id where c.cnpj = any($1::text[]) and c.ativa group by c.id`,
    [linhas.map((l) => l.cnpj)])).rows as { id: string; cnpj: string; emails: string[] }[];
  // "Tem conta" só quando a conta de fato representa a empresa (mesma regra que libera o portal para ela).
  return linhas.map(({ email, contaId, ...l }) => ({
    ...l, temConta: contas.some((k) => k.cnpj === l.cnpj && contaRepresentaEmpresa(k.id, k.emails, { email, contaId })),
  }));
}

async function selecaoAberta(c: PoolClient, contratacaoId: string) {
  const k = (await c.query(
    `select t.id, t.caminho, t.situacao, t.objeto, t.numero, g.nome as orgao from contratacao t join orgao g on g.id = t.orgao_id where t.id = $1 for update of t`, [contratacaoId])).rows[0];
  if (!k) throw new ErroDeRegra("Registro não encontrado.");
  if (k.caminho !== "selecao") throw new ErroDeRegra("O convite pelo portal vale para a seleção da contratada.");
  if (k.situacao !== "em_analise") throw new ErroDeRegra("Resultado já autorizado ou cancelado não recebe convites.");
  return k as { id: string; objeto: string; numero: number; orgao: string };
}

/** Convida a empresa a enviar a proposta pelo portal. Devolve se ela já tem conta na área do fornecedor. */
export async function convidarParaASelecao(a: Ator, contratacaoId: string, empresaId: string): Promise<{ temConta: boolean }> {
  exigir(a, "cotacao.solicitar");
  if (!uuid(contratacaoId) || !uuid(empresaId)) throw new ErroDeRegra("Escolha a empresa.");
  return comContexto(ctx(a), async (c) => {
    const k = await selecaoAberta(c, contratacaoId);
    const e = (await c.query("select cnpj, ativa, email, conta_fornecedor_id as \"contaId\" from empresa where id = $1", [empresaId])).rows[0];
    if (!e?.ativa) throw new ErroDeRegra("Empresa não encontrada ou inativa.");
    if ((await c.query("select 1 from contratacao_proposta where contratacao_id = $1 and empresa_id = $2", [contratacaoId, empresaId])).rowCount) {
      throw new ErroDeRegra("Esta empresa já tem proposta lançada.");
    }
    let conviteId: string;
    try {
      conviteId = (await c.query("insert into contratacao_convite (orgao_id, contratacao_id, empresa_id) values ($1,$2,$3) returning id", [a.orgaoId, contratacaoId, empresaId])).rows[0].id;
    } catch (err) {
      if ((err as { constraint?: string }).constraint === "contratacao_convite_contratacao_id_empresa_id_key") throw new ErroDeRegra("Esta empresa já foi convidada.");
      throw err;
    }
    await c.query("insert into contratacao_convite_portal (convite_id, orgao_id, cnpj) values ($1,$2,$3)", [conviteId, a.orgaoId, e.cnpj]);
    const achada = (await c.query("select id from conta_fornecedor where cnpj = $1 and ativa", [e.cnpj])).rows[0];
    // Só avisa a conta que de fato representa a empresa (ligação feita ou e-mail que confere).
    const conta = achada && contaRepresentaEmpresa(achada.id, await emailsDaConta(achada.id), e) ? achada : null;
    if (conta) {
      await c.query(
        "insert into mensagem_fornecedor (conta_id, orgao_id, contratacao_convite_id, tipo, titulo, texto) values ($1,$2,$3,'aviso',$4,$5)",
        [conta.id, a.orgaoId, conviteId, `Convite de ${k.orgao} para seleção de obra`, `${k.objeto} · envie a proposta pela área do fornecedor.`]);
    }
    return { temConta: !!conta };
  });
}

/** Retira o convite enquanto a empresa não enviou proposta. */
export async function retirarConviteDaSelecao(a: Ator, contratacaoId: string, conviteId: string) {
  exigir(a, "cotacao.solicitar");
  await comContexto(ctx(a), async (c) => {
    await selecaoAberta(c, contratacaoId);
    const v = (await c.query("select empresa_id from contratacao_convite where id = $1 and contratacao_id = $2", [conviteId, contratacaoId])).rows[0];
    if (!v) throw new ErroDeRegra("Convite não encontrado.");
    if ((await c.query("select 1 from contratacao_proposta where contratacao_id = $1 and empresa_id = $2 and enviada_em is not null", [contratacaoId, v.empresa_id])).rowCount) {
      throw new ErroDeRegra("A empresa já enviou a proposta. Desclassifique a proposta, com o motivo, se ela não deve concorrer.");
    }
    await c.query("delete from contratacao_convite where id = $1", [conviteId]);
  });
}

// ---------------------------------------------------------------------------
// Lado da empresa
// ---------------------------------------------------------------------------
export type EstadoDaSelecao = "aberta" | "enviada" | "encerrada" | "vencedora" | "nao_vencedora" | "cancelada";
export const ROTULO_ESTADO_SELECAO: Record<EstadoDaSelecao, string> = {
  aberta: "Aguardando proposta", enviada: "Proposta enviada", encerrada: "Prazo encerrado", vencedora: "Proposta vencedora", nao_vencedora: "Resultado divulgado", cancelada: "Cancelada",
};
export type SelecaoNaArea = {
  conviteId: string; orgao: string; obra: string; numero: number; objeto: string; prazo: string | null; estado: EstadoDaSelecao; enviadaEm: Date | null; valor: string | null;
};

const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

function estadoDe(l: { situacao: SituacaoContratacao; prazo: string | null; enviadaEm: Date | null; venceu: boolean }): EstadoDaSelecao {
  if (l.situacao === "cancelada") return "cancelada";
  if (l.situacao === "autorizada") return l.venceu ? "vencedora" : "nao_vencedora";
  if (l.enviadaEm) return "enviada";
  return l.prazo && l.prazo < hoje() ? "encerrada" : "aberta";
}

async function emailsDaConta(contaId: string): Promise<string[]> {
  return (await pool().query("select email from acesso_fornecedor where conta_id = $1 and ativo", [contaId])).rows.map((l) => l.email as string);
}

/**
 * Convites de seleção que esta conta pode ver. O CNPJ sozinho não basta (o cadastro não prova que a pessoa
 * é da empresa): vale a ligação já feita com a empresa no órgão, ou o e-mail que o órgão cadastrou para ela.
 */
async function convitesDoCnpj(f: Fornecedor) {
  const r = await pool().query("select convite_id, orgao_id from contratacao_convite_portal where cnpj = $1", [f.cnpj]);
  const porOrgao = new Map<string, string[]>();
  for (const l of r.rows) porOrgao.set(l.orgao_id, [...(porOrgao.get(l.orgao_id) ?? []), l.convite_id]);
  if (!porOrgao.size) return porOrgao;
  const emails = await emailsDaConta(f.contaId);
  for (const [orgaoId, ids] of porOrgao) {
    const ok = await comContexto({ usuarioId: null, orgaoId }, async (c) => (await c.query(
      `select v.id, e.email, e.conta_fornecedor_id as "contaId" from contratacao_convite v join empresa e on e.id = v.empresa_id where v.id = any($1::uuid[])`, [ids])).rows
      .filter((l) => contaRepresentaEmpresa(f.contaId, emails, l)).map((l) => l.id as string));
    if (ok.length) porOrgao.set(orgaoId, ok); else porOrgao.delete(orgaoId);
  }
  return porOrgao;
}

const VENCEU = `(t.vencedora_id = p.id or exists (select 1 from contratacao_vencedor w where w.proposta_id = p.id))`;

export async function selecoesDoFornecedor(f: Fornecedor): Promise<SelecaoNaArea[]> {
  const lista: SelecaoNaArea[] = [];
  for (const [orgaoId, ids] of await convitesDoCnpj(f)) {
    const linhas = await comContexto({ usuarioId: null, orgaoId }, async (c) => (await c.query(
      `select v.id as "conviteId", g.nome as orgao, b.nome as obra, t.numero, t.objeto, to_char(t.prazo_propostas, 'YYYY-MM-DD') as prazo, t.situacao,
              p.enviada_em as "enviadaEm", p.valor_total::text as valor, coalesce(${VENCEU}, false) as venceu
         from contratacao_convite v join contratacao t on t.id = v.contratacao_id join orgao g on g.id = t.orgao_id join obra b on b.id = t.obra_id
         left join contratacao_proposta p on p.contratacao_id = t.id and p.empresa_id = v.empresa_id
        where v.id = any($1::uuid[])`, [ids])).rows);
    for (const l of linhas) lista.push({ ...l, estado: estadoDe(l) });
  }
  const peso = (e: EstadoDaSelecao) => (e === "aberta" ? 0 : e === "enviada" ? 1 : 2);
  return lista.sort((x, y) => peso(x.estado) - peso(y.estado) || (x.prazo ?? "9999").localeCompare(y.prazo ?? "9999"));
}

async function orgaoDoConvite(f: Fornecedor, conviteId: string) {
  if (!uuid(conviteId)) throw new ErroDeRegra("Seleção não encontrada.");
  const r = await pool().query("select orgao_id from contratacao_convite_portal where convite_id = $1 and cnpj = $2", [conviteId, f.cnpj]);
  if (!r.rows[0]) throw new ErroDeRegra("Seleção não encontrada.");
  const orgaoId = r.rows[0].orgao_id as string;
  if (!(await convitesDoCnpj(f)).get(orgaoId)?.includes(conviteId)) throw new ErroDeRegra("Seleção não encontrada.");
  return orgaoId;
}

type Base = {
  contratacaoId: string; empresaId: string; orcamentoId: string; orgao: string; obra: string; municipio: string | null; numero: number; objeto: string;
  criterio: Criterio; julgamento: Julgamento; prazo: string | null; situacao: SituacaoContratacao;
  propostaId: string | null; forma: FormaProposta | null; desconto: string | null; valor: string | null; prazoDias: number | null; validade: string | null;
  observacao: string | null; enviadaEm: Date | null; situacaoProposta: "classificada" | "desclassificada" | null; motivo: string | null; venceu: boolean;
};

async function base(c: PoolClient, conviteId: string, travar = false): Promise<Base> {
  const r = await c.query(
    `select t.id as "contratacaoId", v.empresa_id as "empresaId", t.orcamento_id as "orcamentoId", g.nome as orgao, b.nome as obra, b.municipio, t.numero, t.objeto,
            t.criterio, t.julgamento, to_char(t.prazo_propostas, 'YYYY-MM-DD') as prazo, t.situacao,
            p.id as "propostaId", p.forma, p.desconto::text, p.valor_total::text as valor, p.prazo_dias as "prazoDias", to_char(p.validade, 'YYYY-MM-DD') as validade,
            p.observacao, p.enviada_em as "enviadaEm", p.situacao as "situacaoProposta", p.motivo, coalesce(${VENCEU}, false) as venceu
       from contratacao_convite v join contratacao t on t.id = v.contratacao_id join orgao g on g.id = t.orgao_id join obra b on b.id = t.obra_id
       left join contratacao_proposta p on p.contratacao_id = t.id and p.empresa_id = v.empresa_id
      where v.id = $1 ${travar ? "for update of t" : ""}`, [conviteId]);
  if (!r.rows[0]) throw new ErroDeRegra("Seleção não encontrada.");
  return r.rows[0];
}

/** Tudo o que a empresa precisa para montar a proposta: serviços, quantidades, referência e o que ela já enviou. */
export async function selecaoDoFornecedor(f: Fornecedor, conviteId: string) {
  const orgaoId = await orgaoDoConvite(f, conviteId).catch(() => null);
  if (!orgaoId) return null;
  const { b, precos, ganhos } = await comContexto({ usuarioId: null, orgaoId }, async (c) => {
    const b = await base(c, conviteId);
    await c.query("update contratacao_convite set aberto_em = now() where id = $1 and aberto_em is null", [conviteId]);
    const precos = b.propostaId
      ? new Map<string, Dec>((await c.query("select orcamento_item_id as id, preco_unitario::text as preco from contratacao_proposta_item where proposta_id = $1", [b.propostaId])).rows.map((x) => [x.id as string, dec(x.preco)]))
      : new Map<string, Dec>();
    const ganhos = b.propostaId && b.situacao === "autorizada"
      ? (await c.query("select coalesce(etapa_id, item_id) as chave, valor::text from contratacao_vencedor where proposta_id = $1", [b.propostaId])).rows as { chave: string; valor: string }[]
      : [];
    return { b, precos, ganhos };
  });
  await pool().query("update mensagem_fornecedor set lida_em = now() where conta_id = $1 and contratacao_convite_id = $2 and lida_em is null", [f.contaId, conviteId]);
  const o = await orcamentoDoConvite(orgaoId, b.orcamentoId);
  const itens = o.etapas.flatMap((e) => e.itens);
  const parcial = b.julgamento !== "global";
  const calc = b.forma ? calcularProposta(itens, o.arredondamento, { forma: b.forma, desconto: dec(b.desconto ?? "0"), precos, parcial }) : null;
  const lotes = lotesDoOrcamento(o.etapas, b.julgamento);
  const rotuloDoLote = new Map(lotes.map((l) => [l.chave, l.rotulo]));
  const estado = estadoDe({ situacao: b.situacao, prazo: b.prazo, enviadaEm: b.enviadaEm, venceu: b.venceu });
  return {
    conviteId, orgao: b.orgao, obra: b.obra, municipio: b.municipio, numero: b.numero, objeto: b.objeto, criterio: b.criterio, julgamento: b.julgamento, prazo: b.prazo,
    estado, aceitaEnvio: b.situacao === "em_analise" && !(b.prazo && b.prazo < hoje()),
    referencia: o.totais.total, dataBase: `${o.fonte} ${o.uf} ${o.mes}`, fonte: o.fonte, uf: o.uf, mes: o.mes,
    proposta: b.propostaId ? {
      forma: b.forma!, desconto: b.desconto!, valor: b.valor!, prazoDias: b.prazoDias, validade: b.validade, observacao: b.observacao, enviadaEm: b.enviadaEm,
      situacao: b.situacaoProposta!, motivo: b.motivo, peloPortal: !!b.enviadaEm,
    } : null,
    etapas: o.etapas.filter((e) => e.itens.length).map((e) => ({
      id: e.id, nome: `${e.ordem}. ${e.nome}`,
      itens: e.itens.map((i) => ({
        id: i.id, numero: i.numero, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, precoReferencia: i.precoUnitario,
        preco: b.forma === "itens" && calc?.linhas.has(i.id) ? texto(calc.linhas.get(i.id)!.preco) : null,
      })),
    })),
    resultado: b.situacao === "autorizada" ? {
      venceu: b.venceu,
      lotes: ganhos.map((g) => ({ rotulo: rotuloDoLote.get(g.chave) ?? "", valor: g.valor })).sort((x, y) => x.rotulo.localeCompare(y.rotulo, "pt-BR", { numeric: true })),
    } : null,
  };
}

export type DadosDoEnvio = {
  forma: string; desconto?: string | null; precos?: Record<string, string>; prazoDias?: string | null; validade?: string | null; observacao?: string | null;
};

/**
 * Envia (ou reenvia) a proposta da empresa. Enquanto a seleção está em análise e dentro do prazo,
 * um novo envio substitui o anterior. Proposta acima do orçamento de referência não é aceita na seleção global.
 */
export async function enviarPropostaPeloPortal(f: Fornecedor, conviteId: string, d: DadosDoEnvio): Promise<{ valor: string }> {
  if (f.papel === "consulta") throw new ErroDeRegra("Seu usuário é só de consulta. Peça ao administrador da empresa para mudar a permissão.");
  const orgaoId = await orgaoDoConvite(f, conviteId);
  if (d.forma !== "desconto" && d.forma !== "itens") throw new ErroDeRegra("Escolha como informar o preço.");
  if (limpo(d.validade) && !/^\d{4}-\d{2}-\d{2}$/.test(d.validade!)) throw new ErroDeRegra("Validade inválida.");
  const prazoDias = limpo(d.prazoDias) ? Number(d.prazoDias) : null;
  if (prazoDias == null || !Number.isInteger(prazoDias) || prazoDias <= 0 || prazoDias > 3650) throw new ErroDeRegra("Informe o prazo de execução, em dias.");
  const b0 = await comContexto({ usuarioId: null, orgaoId }, (c) => base(c, conviteId));
  const o = await orcamentoDoConvite(orgaoId, b0.orcamentoId);
  const itens = o.etapas.flatMap((e) => e.itens);
  const parcial = b0.julgamento !== "global";

  let desconto = ZERO;
  const mapa = new Map<string, Dec>();
  if (d.forma === "desconto") {
    const lido = lerNumeroBr(limpo(d.desconto) ?? "");
    if (lido == null || lido < ZERO || lido >= dec(100)) throw new ErroDeRegra("Informe o desconto, de 0 a menos de 100%.");
    desconto = lido;
  } else {
    for (const i of itens) {
      const digitado = (d.precos?.[i.id] ?? "").trim();
      if (!digitado) {
        if (parcial) continue;
        throw new ErroDeRegra(`Informe o preço do item ${i.numero}.`);
      }
      const v = lerValorBr(digitado);
      if (v == null || v < ZERO) throw new ErroDeRegra(`Preço inválido no item ${i.numero}.`);
      mapa.set(i.id, ajustar(v, 2, "arredondar"));
    }
    if (!mapa.size) throw new ErroDeRegra("Informe o preço de pelo menos um item.");
  }
  const calc = calcularProposta(itens, o.arredondamento, { forma: d.forma, desconto, precos: mapa, parcial });
  if (!parcial && calc.total > calc.referencia) throw new ErroDeRegra("A proposta está acima do orçamento de referência e não pode ser aceita.");
  if (parcial && d.forma === "itens") {
    const lotes = apurarLotes(lotesDoOrcamento(o.etapas, b0.julgamento), [{ id: "x", situacao: "classificada", forma: "itens", desconto: "0", precos: mapa }], o.arredondamento);
    if (!lotes.some((l) => l.lances.length)) {
      throw new ErroDeRegra(b0.julgamento === "lote"
        ? "Nenhum lote ficou completo e dentro do orçamento. Para concorrer num lote, informe o preço de todos os itens dele."
        : "Nenhum item ficou dentro do preço de referência.");
    }
  }
  if (calc.desconto <= dec(-100)) throw new ErroDeRegra("Os preços informados passam do dobro do orçamento. Confira os valores.");

  await comContexto({ usuarioId: null, orgaoId }, async (c) => {
    const b = await base(c, conviteId, true);
    if (b.situacao !== "em_analise") throw new ErroDeRegra("Esta seleção já foi encerrada.");
    if (b.prazo && b.prazo < hoje()) throw new ErroDeRegra("O prazo para enviar propostas terminou.");
    if (b.propostaId && !b.enviadaEm) throw new ErroDeRegra("O órgão já lançou a proposta da sua empresa. Fale com quem conduz a seleção para corrigir.");
    const campos = [d.forma, texto(d.forma === "desconto" ? desconto : calc.desconto, 4), texto(calc.total), prazoDias, limpo(d.validade), limpo(d.observacao), f.contaId];
    let propostaId = b.propostaId;
    if (propostaId) {
      await c.query(
        `update contratacao_proposta set forma = $2, desconto = $3, valor_total = $4, prazo_dias = $5, validade = $6, observacao = $7, enviada_pela_conta = $8,
                enviada_em = now(), recebida_em = hoje_local(), situacao = 'classificada', motivo = null where id = $1`, [propostaId, ...campos]);
      await c.query("delete from contratacao_proposta_item where proposta_id = $1", [propostaId]);
    } else {
      propostaId = (await c.query(
        `insert into contratacao_proposta (orgao_id, contratacao_id, empresa_id, forma, desconto, valor_total, prazo_dias, validade, observacao, enviada_pela_conta, enviada_em, recebida_em)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now(), hoje_local()) returning id`, [orgaoId, b.contratacaoId, b.empresaId, ...campos])).rows[0].id as string;
    }
    if (d.forma === "itens") {
      await c.query(
        `insert into contratacao_proposta_item (orgao_id, proposta_id, orcamento_item_id, preco_unitario)
         select $1, $2, x.id, x.preco from unnest($3::uuid[], $4::numeric[]) as x(id, preco)`,
        [orgaoId, propostaId, [...mapa.keys()], [...mapa.values()].map((v) => texto(v))]);
    }
  });
  return { valor: texto(calc.total) };
}
