import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { ajustar, dec, div, lerNumeroBr, lerValorBr, mul, texto, UM, ZERO, type Dec, type Regra } from "../lib/decimal";
import { precoComDesconto } from "./contratos";
import type { Ator } from "./obras";
import { obterOrcamento } from "./orcamentos";
import { exigir, pode, SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const dataValida = (v: string | null | undefined) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v);

export type Caminho = "selecao" | "direta" | "externo";
export type Criterio = "menor_preco" | "maior_desconto";
export type SituacaoContratacao = "em_analise" | "autorizada" | "cancelada";
export type FormaProposta = "desconto" | "itens";
export type Julgamento = "global" | "lote" | "item";
export const JULGAMENTOS: Julgamento[] = ["global", "lote", "item"];
export const ROTULO_JULGAMENTO: Record<Julgamento, string> = { global: "Global (uma contratada)", lote: "Por lote (etapa do orçamento)", item: "Por item" };

export const CAMINHOS: Caminho[] = ["selecao", "direta", "externo"];
export const ROTULO_CAMINHO: Record<Caminho, string> = {
  selecao: "Seleção da contratada", direta: "Contratação direta", externo: "Processo externo",
};
export const RESUMO_CAMINHO: Record<Caminho, string> = {
  selecao: "Compare as propostas recebidas, classifique e autorize a vencedora.",
  direta: "Registre a hipótese, o fundamento, a justificativa do preço e a razão da escolha.",
  externo: "Vincule o resultado de um procedimento feito fora do CiviObras.",
};
export const ROTULO_CRITERIO: Record<Criterio, string> = { menor_preco: "Menor preço global", maior_desconto: "Maior desconto sobre o orçamento" };
export const ROTULO_SITUACAO_CONTRATACAO: Record<SituacaoContratacao, string> = {
  em_analise: "Em análise", autorizada: "Autorizada", cancelada: "Cancelada",
};
export const HIPOTESES = [
  "Dispensa em razão do valor", "Dispensa por emergência ou calamidade", "Licitação deserta ou fracassada",
  "Inexigibilidade", "Outra hipótese prevista em lei",
];
export const MODALIDADES_EXTERNAS = ["Concorrência", "Pregão", "Dispensa", "Inexigibilidade", "Adesão a ata de registro de preços", "Outro procedimento"];

// ---------------------------------------------------------------------------
// Cálculo, sem banco
// ---------------------------------------------------------------------------
export type ItemDeReferencia = { id: string; quantidade: string; precoUnitario: string };

/**
 * Preço e total de cada item numa proposta. Com desconto linear, o preço é o do orçamento com o desconto;
 * com preços por item, vale o preço informado. O total é sempre a soma dos itens, na regra de casas do orçamento.
 */
export function calcularProposta(itens: ItemDeReferencia[], regra: Regra, p: { forma: FormaProposta; desconto: Dec; precos?: Map<string, Dec>; parcial?: boolean }) {
  const linhas = new Map<string, { preco: Dec; total: Dec }>();
  let total = ZERO;
  let referencia = ZERO;
  for (const i of itens) {
    const informado = p.forma === "itens" ? p.precos?.get(i.id) : undefined;
    // Proposta parcial (seleção por lote ou item): item sem preço não foi cotado e fica fora da soma.
    if (p.parcial && p.forma === "itens" && informado == null) continue;
    const preco = informado ?? precoComDesconto(dec(i.precoUnitario), p.forma === "itens" ? ZERO : p.desconto, regra);
    const t = ajustar(mul(dec(i.quantidade), preco), 2, regra);
    linhas.set(i.id, { preco, total: t });
    total += t;
    referencia += ajustar(mul(dec(i.quantidade), dec(i.precoUnitario)), 2, regra);
  }
  return { linhas, total, referencia, desconto: descontoEfetivo(total, referencia) };
}

/** Desconto que leva da referência ao total, em percentual com quatro casas. */
export function descontoEfetivo(total: Dec, referencia: Dec): Dec {
  if (referencia <= ZERO) return ZERO;
  return ajustar(mul(UM - div(total, referencia), dec(100)), 4, "arredondar");
}

export type PropostaParaClassificar = { id: string; situacao: "classificada" | "desclassificada"; valorTotal: string; desconto: string; recebidaEm?: string | null };

/** Ordem das propostas: classificadas pelo critério, depois as desclassificadas. Empate fica com a recebida antes. */
export function classificar<T extends PropostaParaClassificar>(propostas: T[], criterio: Criterio): (T & { posicao: number | null })[] {
  const ordem = (x: T, y: T) => {
    const d = criterio === "maior_desconto" ? Number(dec(y.desconto) - dec(x.desconto)) : Number(dec(x.valorTotal) - dec(y.valorTotal));
    return d || (x.recebidaEm ?? "9999").localeCompare(y.recebidaEm ?? "9999");
  };
  const dentro = propostas.filter((p) => p.situacao === "classificada").sort(ordem);
  const fora = propostas.filter((p) => p.situacao === "desclassificada");
  return [...dentro.map((p, i) => ({ ...p, posicao: i + 1 })), ...fora.map((p) => ({ ...p, posicao: null }))];
}

// ---------------------------------------------------------------------------
// Lotes: na seleção por lote, cada etapa do orçamento é um lote; por item, cada item é um.
// ---------------------------------------------------------------------------
export type Lote = { chave: string; tipo: "etapa" | "item"; rotulo: string; etapa: string; itens: ItemDeReferencia[] };
type EtapaDeReferencia = { id: string; ordem: number; nome: string; itens: (ItemDeReferencia & { numero: string; descricao: string })[] };

export function lotesDoOrcamento(etapas: EtapaDeReferencia[], julgamento: Julgamento): Lote[] {
  const comItens = etapas.filter((e) => e.itens.length);
  if (julgamento === "global") return [];
  if (julgamento === "lote") return comItens.map((e) => ({ chave: e.id, tipo: "etapa", rotulo: `${e.ordem}. ${e.nome}`, etapa: `${e.ordem}. ${e.nome}`, itens: e.itens }));
  return comItens.flatMap((e) => e.itens.map((i): Lote => ({ chave: i.id, tipo: "item", rotulo: `${i.numero} ${i.descricao}`, etapa: `${e.ordem}. ${e.nome}`, itens: [i] })));
}

export type PropostaParaApurar = { id: string; situacao: "classificada" | "desclassificada"; forma: FormaProposta; desconto: string; precos?: Map<string, Dec>; recebidaEm?: string | null };
export type LanceNoLote = { propostaId: string; valor: Dec; desconto: Dec };
export type ResultadoDoLote = {
  lote: Lote; referencia: Dec;
  /** Propostas classificadas que cotaram o lote inteiro dentro do orçamento, da melhor para a pior. */
  lances: LanceNoLote[];
  /** Propostas que cotaram o lote acima do orçamento de referência e por isso não concorrem nele. */
  acima: string[];
  vencedora: string | null;
};

/**
 * Apura cada lote: concorre quem está classificado, cotou todos os itens do lote e ficou dentro do orçamento.
 * Vence o menor valor (o maior desconto dá a mesma ordem dentro do lote); empate fica com a proposta recebida antes.
 */
export function apurarLotes(lotes: Lote[], propostas: PropostaParaApurar[], regra: Regra): ResultadoDoLote[] {
  const validas = propostas.filter((p) => p.situacao === "classificada");
  return lotes.map((lote) => {
    let referencia = ZERO;
    const lances: (LanceNoLote & { recebidaEm: string })[] = [];
    const acima: string[] = [];
    for (const p of validas) {
      const calc = calcularProposta(lote.itens, regra, { forma: p.forma, desconto: dec(p.desconto), precos: p.precos, parcial: true });
      referencia = calcularProposta(lote.itens, regra, { forma: "desconto", desconto: ZERO }).referencia;
      if (calc.linhas.size < lote.itens.length) continue;
      if (calc.total > calc.referencia) acima.push(p.id);
      else lances.push({ propostaId: p.id, valor: calc.total, desconto: calc.desconto, recebidaEm: p.recebidaEm ?? "9999" });
    }
    if (!validas.length) referencia = calcularProposta(lote.itens, regra, { forma: "desconto", desconto: ZERO }).referencia;
    lances.sort((x, y) => Number(x.valor - y.valor) || x.recebidaEm.localeCompare(y.recebidaEm));
    return { lote, referencia, lances: lances.map(({ propostaId, valor, desconto }) => ({ propostaId, valor, desconto })), acima, vencedora: lances[0]?.propostaId ?? null };
  });
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------
export type Proposta = {
  id: string; empresaId: string; empresaNome: string; empresaCnpj: string; forma: FormaProposta; desconto: string; valorTotal: string;
  prazoDias: number | null; validade: string | null; recebidaEm: string | null; observacao: string | null;
  situacao: "classificada" | "desclassificada"; motivo: string | null; posicao: number | null; acimaDaReferencia: boolean;
  /** Seleção por lote ou item: quantos lotes a proposta cotou por inteiro, quantos venceu e quanto isso soma. */
  lotesCotados: number; lotesVencidos: number; valorVencido: string;
  /** Proposta enviada pela própria empresa pelo portal. */
  peloPortal: boolean;
};

export type LinhaDoLote = {
  chave: string; rotulo: string; etapa: string; referencia: string;
  lances: { propostaId: string; empresaNome: string; valor: string; desconto: string }[];
  acima: number; vencedoraId: string | null;
};
export type Vencedora = { propostaId: string; empresaId: string; empresaNome: string; lotes: number; valor: string; referencia: string; contratoId: string | null; contratoNumero: string | null };

export type Contratacao = {
  id: string; numero: number; obraId: string; obraNome: string; obraCodigo: string; orcamentoId: string; caminho: Caminho; objeto: string; criterio: Criterio; julgamento: Julgamento; prazoPropostas: string | null;
  hipotese: string | null; fundamento: string | null; justificativaPreco: string | null; razaoEscolha: string | null;
  processoExterno: string | null; modalidadeExterna: string | null; dataResultado: string | null; documento: string | null;
  situacao: SituacaoContratacao; vencedoraId: string | null; justificativa: string | null;
  responsavel: string | null; criadoEm: Date; autorizadoPor: string | null; autorizadoEm: Date | null; motivoCancelamento: string | null;
  contratoId: string | null; contratoNumero: string | null;
};

export type ContratacaoCompleta = Contratacao & {
  propostas: Proposta[]; referencia: string; vencedora: Proposta | null; pendencias: string[];
  /** Seleção por lote ou item: apuração de cada lote e resumo por empresa vencedora. */
  lotes: LinhaDoLote[]; vencedoras: Vencedora[];
};

const COLUNAS = `t.id, t.numero, t.obra_id as "obraId", b.nome as "obraNome", b.codigo as "obraCodigo", t.orcamento_id as "orcamentoId", t.caminho, t.objeto, t.criterio, t.julgamento, to_char(t.prazo_propostas, 'YYYY-MM-DD') as "prazoPropostas",
  t.hipotese, t.fundamento, t.justificativa_preco as "justificativaPreco", t.razao_escolha as "razaoEscolha",
  t.processo_externo as "processoExterno", t.modalidade_externa as "modalidadeExterna", to_char(t.data_resultado, 'YYYY-MM-DD') as "dataResultado", t.documento,
  t.situacao, t.vencedora_id as "vencedoraId", t.justificativa, uc.nome as responsavel, t.criado_em as "criadoEm",
  ua.nome as "autorizadoPor", t.autorizado_em as "autorizadoEm", t.motivo_cancelamento as "motivoCancelamento",
  (select k.id from contrato k where k.contratacao_id = t.id and k.situacao <> 'rescindido' limit 1) as "contratoId",
  (select k.numero from contrato k where k.contratacao_id = t.id and k.situacao <> 'rescindido' limit 1) as "contratoNumero"`;
const DE = `from contratacao t join obra b on b.id = t.obra_id left join usuario uc on uc.id = t.criado_por left join usuario ua on ua.id = t.autorizado_por`;

function visivel(a: Ator, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `exists (select 1 from vinculo_obra v where v.obra_id = t.obra_id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local()))`,
    params: [a.id],
  };
}

async function cabecalho(c: PoolClient, a: Ator, id: string, travar = false): Promise<Contratacao> {
  if (!pode(a, "cotacao.ver")) throw new SemPermissao();
  if (!uuid(id)) throw new ErroDeRegra("Registro não encontrado.");
  if (travar) await c.query("select 1 from contratacao where id = $1 for update", [id]);
  const v = visivel(a, 2);
  const r = await c.query(`select ${COLUNAS} ${DE} where t.id = $1 and ${v.sql}`, [id, ...v.params]);
  if (!r.rows[0]) throw new ErroDeRegra("Registro não encontrado ou fora do seu acesso.");
  return r.rows[0];
}

type PropostaBruta = Omit<Proposta, "posicao" | "acimaDaReferencia" | "lotesCotados" | "lotesVencidos" | "valorVencido">;

async function propostasDe(c: PoolClient, k: Contratacao) {
  const r = await c.query(
    `select p.id, p.empresa_id as "empresaId", e.razao_social as "empresaNome", e.cnpj as "empresaCnpj", p.forma, p.desconto::text, p.valor_total::text as "valorTotal",
            p.prazo_dias as "prazoDias", to_char(p.validade, 'YYYY-MM-DD') as validade, to_char(p.recebida_em, 'YYYY-MM-DD') as "recebidaEm",
            p.observacao, p.situacao, p.motivo, p.enviada_em is not null as "peloPortal"
       from contratacao_proposta p join empresa e on e.id = p.empresa_id where p.contratacao_id = $1 order by p.criado_em`, [k.id]);
  const itens = await c.query(
    `select i.proposta_id as "propostaId", i.orcamento_item_id as id, i.preco_unitario::text as preco
       from contratacao_proposta_item i join contratacao_proposta p on p.id = i.proposta_id where p.contratacao_id = $1`, [k.id]);
  const precos = new Map<string, Map<string, Dec>>();
  for (const x of itens.rows) {
    if (!precos.has(x.propostaId)) precos.set(x.propostaId, new Map());
    precos.get(x.propostaId)!.set(x.id, dec(x.preco));
  }
  const contratos = (await c.query(
    "select proposta_id as \"propostaId\", id, numero from contrato where contratacao_id = $1 and situacao <> 'rescindido'", [k.id])).rows as { propostaId: string; id: string; numero: string }[];
  return { brutas: r.rows as PropostaBruta[], precos, contratos };
}

/** O que falta para autorizar. Lista vazia quer dizer pronto. */
export function pendenciasDaContratacao(k: Contratacao, propostas: Proposta[]): string[] {
  const p: string[] = [];
  const validas = propostas.filter((x) => x.situacao === "classificada");
  if (!propostas.length) p.push(k.caminho === "selecao" ? "Nenhuma proposta lançada." : "Proposta da empresa não lançada.");
  else if (!validas.length) p.push("Todas as propostas estão desclassificadas.");
  else if (k.julgamento !== "global" && !validas.some((x) => x.lotesVencidos > 0)) {
    p.push(k.julgamento === "lote" ? "Nenhum lote tem proposta completa dentro do orçamento." : "Nenhum item tem proposta dentro do orçamento.");
  }
  if (k.caminho === "direta") {
    if (!k.hipotese) p.push("Hipótese não informada.");
    if (!k.fundamento) p.push("Fundamento legal não informado.");
    if (!k.justificativaPreco) p.push("Justificativa do preço não informada.");
    if (!k.razaoEscolha) p.push("Razão da escolha não informada.");
  }
  if (k.caminho === "externo") {
    if (!k.processoExterno) p.push("Número do processo não informado.");
    if (!k.dataResultado) p.push("Data do resultado não informada.");
  }
  return p;
}

export async function obterContratacao(a: Ator, id: string): Promise<ContratacaoCompleta> {
  const k = await comContexto(ctx(a), (c) => cabecalho(c, a, id));
  const o = await obterOrcamento(a, k.orcamentoId);
  const referencia = dec(o.totais.total);
  const { brutas, precos, contratos } = await comContexto(ctx(a), (c) => propostasDe(c, k));
  const porLote = k.julgamento !== "global";
  const apuracao = porLote
    ? apurarLotes(lotesDoOrcamento(o.etapas, k.julgamento), brutas.map((p) => ({ ...p, precos: precos.get(p.id) })), o.arredondamento)
    : [];
  const resumo = new Map<string, { cotados: number; vencidos: number; valor: Dec; referencia: Dec }>();
  const soma = (id: string) => resumo.get(id) ?? resumo.set(id, { cotados: 0, vencidos: 0, valor: ZERO, referencia: ZERO }).get(id)!;
  for (const r of apuracao) {
    for (const l of r.lances) soma(l.propostaId).cotados += 1;
    for (const x of r.acima) soma(x).cotados += 1;
    if (r.vencedora) {
      const s = soma(r.vencedora);
      s.vencidos += 1; s.valor += r.lances[0].valor; s.referencia += r.referencia;
    }
  }
  const propostas: Proposta[] = classificar(brutas, k.criterio).map((p) => ({
    ...p, acimaDaReferencia: !porLote && dec(p.valorTotal) > referencia,
    lotesCotados: resumo.get(p.id)?.cotados ?? 0, lotesVencidos: resumo.get(p.id)?.vencidos ?? 0, valorVencido: texto(resumo.get(p.id)?.valor ?? ZERO),
  }));
  // Por lote ou item não há uma ordem única: a lista segue quem leva o maior valor.
  if (porLote) {
    propostas.sort((x, y) => Number(y.situacao === "classificada") - Number(x.situacao === "classificada") || Number(dec(y.valorVencido) - dec(x.valorVencido)));
    propostas.forEach((p) => { p.posicao = null; });
  }
  const nome = new Map(propostas.map((p) => [p.id, p]));
  const contratoDe = (propostaId: string) => contratos.find((x) => x.propostaId === propostaId) ?? null;
  const vencedoras: Vencedora[] = porLote
    ? propostas.filter((p) => p.lotesVencidos > 0).map((p) => ({
      propostaId: p.id, empresaId: p.empresaId, empresaNome: p.empresaNome, lotes: p.lotesVencidos, valor: p.valorVencido, referencia: texto(resumo.get(p.id)!.referencia),
      contratoId: contratoDe(p.id)?.id ?? null, contratoNumero: contratoDe(p.id)?.numero ?? null,
    }))
    : [];
  const completa: ContratacaoCompleta = {
    ...k, propostas, referencia: texto(referencia), vencedora: propostas.find((p) => p.id === k.vencedoraId) ?? null, pendencias: [],
    lotes: apuracao.map((r) => ({
      chave: r.lote.chave, rotulo: r.lote.rotulo, etapa: r.lote.etapa, referencia: texto(r.referencia), acima: r.acima.length, vencedoraId: r.vencedora,
      lances: r.lances.map((l) => ({ propostaId: l.propostaId, empresaNome: nome.get(l.propostaId)?.empresaNome ?? "", valor: texto(l.valor), desconto: texto(l.desconto, 4) })),
    })),
    vencedoras,
  };
  if (k.situacao === "em_analise") completa.pendencias = pendenciasDaContratacao(k, propostas);
  return completa;
}

/** Contratação em andamento ou autorizada do orçamento (as canceladas ficam só no histórico). */
export async function contratacaoDoOrcamento(a: Ator, orcamentoId: string): Promise<ContratacaoCompleta | null> {
  if (!pode(a, "cotacao.ver") || !uuid(orcamentoId)) return null;
  const id = await comContexto(ctx(a), async (c) =>
    (await c.query("select id from contratacao where orcamento_id = $1 and situacao <> 'cancelada'", [orcamentoId])).rows[0]?.id as string | undefined);
  return id ? obterContratacao(a, id) : null;
}

/** Contrato em elaboração ou vigente do orçamento, para a tela não oferecer uma escolha que não cabe mais. */
export async function contratoDoOrcamento(a: Ator, orcamentoId: string) {
  if (!pode(a, "contrato.ver") || !uuid(orcamentoId)) return null;
  return comContexto(ctx(a), async (c) => (await c.query(
    "select id, numero from contrato where orcamento_id = $1 and situacao in ('rascunho', 'vigente', 'encerrado') limit 1", [orcamentoId])).rows[0] as { id: string; numero: string } | undefined) ?? null;
}

export async function canceladasDoOrcamento(a: Ator, orcamentoId: string) {
  if (!pode(a, "cotacao.ver") || !uuid(orcamentoId)) return [];
  return comContexto(ctx(a), async (c) => (await c.query(
    `select t.numero, t.caminho, t.motivo_cancelamento as motivo, t.alterado_em as em, u.nome as quem
       from contratacao t left join usuario u on u.id = t.alterado_por where t.orcamento_id = $1 and t.situacao = 'cancelada' order by t.numero desc`, [orcamentoId])).rows as
    { numero: number; caminho: Caminho; motivo: string; em: Date | null; quem: string | null }[]);
}

/** Preço unitário de cada item do orçamento numa proposta (para a tela de preços por item e para a conferência). */
export async function precosDaProposta(a: Ator, id: string, propostaId: string) {
  const k = await obterContratacao(a, id);
  const p = k.propostas.find((x) => x.id === propostaId);
  if (!p) throw new ErroDeRegra("Proposta não encontrada.");
  const o = await obterOrcamento(a, k.orcamentoId);
  const informados = await comContexto(ctx(a), (c) => precosInformados(c, propostaId));
  const itens = o.etapas.flatMap((e) => e.itens);
  const calc = calcularProposta(itens, o.arredondamento, { forma: p.forma, desconto: dec(p.desconto), precos: informados, parcial: k.julgamento !== "global" });
  return {
    contratacao: k, proposta: p,
    etapas: o.etapas.filter((e) => e.itens.length).map((e) => ({
      nome: `${e.ordem}. ${e.nome}`,
      itens: e.itens.map((i) => ({
        id: i.id, numero: i.numero, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, precoReferencia: i.precoUnitario,
        preco: calc.linhas.has(i.id) ? texto(calc.linhas.get(i.id)!.preco) : null, total: calc.linhas.has(i.id) ? texto(calc.linhas.get(i.id)!.total) : null,
      })),
    })),
  };
}

async function precosInformados(c: PoolClient, propostaId: string) {
  const r = await c.query(`select orcamento_item_id as id, preco_unitario::text as preco from contratacao_proposta_item where proposta_id = $1`, [propostaId]);
  return new Map<string, Dec>(r.rows.map((x) => [x.id as string, dec(x.preco)]));
}

// ---------------------------------------------------------------------------
// Escrita
// ---------------------------------------------------------------------------
export type DadosContratacao = {
  objeto?: string | null; criterio?: string | null; julgamento?: string | null; prazoPropostas?: string | null;
  hipotese?: string | null; fundamento?: string | null; justificativaPreco?: string | null; razaoEscolha?: string | null;
  processoExterno?: string | null; modalidadeExterna?: string | null; dataResultado?: string | null; documento?: string | null;
};

function validarDados(d: DadosContratacao) {
  if (!dataValida(d.dataResultado)) throw new ErroDeRegra("Data do resultado inválida.");
  if (!dataValida(d.prazoPropostas)) throw new ErroDeRegra("Prazo das propostas inválido.");
  if (d.criterio && d.criterio !== "menor_preco" && d.criterio !== "maior_desconto") throw new ErroDeRegra("Critério inválido.");
  if (d.julgamento && !JULGAMENTOS.includes(d.julgamento as Julgamento)) throw new ErroDeRegra("Forma de julgamento inválida.");
}

export async function iniciarContratacao(a: Ator, orcamentoId: string, caminho: Caminho, d: DadosContratacao = {}): Promise<string> {
  exigir(a, "cotacao.solicitar");
  if (!CAMINHOS.includes(caminho)) throw new ErroDeRegra("Escolha como a contratada será definida.");
  validarDados(d);
  const o = await obterOrcamento(a, orcamentoId);
  if (o.situacao !== "aprovado") throw new ErroDeRegra("Aprove o orçamento antes de escolher a contratada.");
  return comContexto(ctx(a), async (c) => {
    if ((await c.query("select 1 from contrato where orcamento_id = $1 and situacao in ('rascunho', 'vigente')", [o.id])).rowCount) {
      throw new ErroDeRegra("Este orçamento já tem contrato.");
    }
    const obra = (await c.query("select nome from obra where id = $1", [o.obraId])).rows[0];
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from contratacao")).rows[0].n as number;
    try {
      return (await c.query(
        `insert into contratacao (orgao_id, obra_id, orcamento_id, numero, caminho, objeto, criterio, hipotese, fundamento, justificativa_preco, razao_escolha,
                                  processo_externo, modalidade_externa, data_resultado, documento)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
        [a.orgaoId, o.obraId, o.id, numero, caminho, limpo(d.objeto) ?? obra.nome, d.criterio || "menor_preco", limpo(d.hipotese), limpo(d.fundamento),
          limpo(d.justificativaPreco), limpo(d.razaoEscolha), limpo(d.processoExterno), limpo(d.modalidadeExterna), limpo(d.dataResultado), limpo(d.documento)])).rows[0].id as string;
    } catch (e) {
      if ((e as { constraint?: string }).constraint === "contratacao_uma_ativa") throw new ErroDeRegra("Este orçamento já tem uma escolha da contratada em andamento.");
      throw e;
    }
  });
}

export async function salvarContratacao(a: Ator, id: string, d: DadosContratacao) {
  exigir(a, "cotacao.solicitar");
  validarDados(d);
  await comContexto(ctx(a), async (c) => {
    const k = await cabecalho(c, a, id, true);
    if (k.situacao !== "em_analise") throw new ErroDeRegra("Resultado já autorizado ou cancelado não pode ser alterado.");
    if (!limpo(d.objeto)) throw new ErroDeRegra("Informe o objeto.");
    const julgamento = k.caminho === "selecao" && d.julgamento ? d.julgamento : k.julgamento;
    const criterio = d.criterio || k.criterio;
    if ((julgamento !== k.julgamento || criterio !== k.criterio) && (await c.query("select 1 from contratacao_proposta where contratacao_id = $1", [id])).rowCount) {
      throw new ErroDeRegra("O critério e a forma de julgamento são definidos antes das propostas. Remova as propostas para mudar.");
    }
    await c.query(
      `update contratacao set objeto = $2, criterio = $3, hipotese = $4, fundamento = $5, justificativa_preco = $6, razao_escolha = $7,
              processo_externo = $8, modalidade_externa = $9, data_resultado = $10, documento = $11, julgamento = $12, prazo_propostas = $13 where id = $1`,
      [id, limpo(d.objeto), criterio, limpo(d.hipotese), limpo(d.fundamento), limpo(d.justificativaPreco), limpo(d.razaoEscolha),
        limpo(d.processoExterno), limpo(d.modalidadeExterna), limpo(d.dataResultado), limpo(d.documento), julgamento, k.caminho === "selecao" ? limpo(d.prazoPropostas) : null]);
  });
}

/** Proposta que a própria empresa enviou pelo portal não é alterada pelo órgão: a correção é um novo envio dela. */
async function recusarSeDoPortal(c: PoolClient, propostaId: string) {
  if ((await c.query("select 1 from contratacao_proposta where id = $1 and enviada_em is not null", [propostaId])).rowCount) {
    throw new ErroDeRegra("Esta proposta foi enviada pela empresa pelo portal. Para corrigir, a empresa envia de novo; para tirá-la da disputa, desclassifique com o motivo.");
  }
}

export type DadosProposta = {
  empresaId: string; desconto?: string | null; valorTotal?: string | null; prazoDias?: string | number | null;
  validade?: string | null; recebidaEm?: string | null; observacao?: string | null;
};

/**
 * Lança ou corrige a proposta de uma empresa por desconto linear. Aceita o percentual ou o valor total;
 * com o valor total, o desconto é calculado e o total volta a ser a soma dos itens.
 */
export async function lancarProposta(a: Ator, id: string, d: DadosProposta, propostaId?: string): Promise<string> {
  exigir(a, "cotacao.solicitar");
  if (!uuid(d.empresaId)) throw new ErroDeRegra("Escolha a empresa.");
  if (!dataValida(d.validade) || !dataValida(d.recebidaEm)) throw new ErroDeRegra("Data inválida.");
  const prazo = d.prazoDias == null || d.prazoDias === "" ? null : Number(d.prazoDias);
  if (prazo != null && (!Number.isInteger(prazo) || prazo <= 0 || prazo > 3650)) throw new ErroDeRegra("Prazo de execução inválido.");
  const k = await comContexto(ctx(a), (c) => cabecalho(c, a, id));
  if (k.situacao !== "em_analise") throw new ErroDeRegra("Resultado já autorizado ou cancelado não recebe propostas.");
  const o = await obterOrcamento(a, k.orcamentoId);
  const itens = o.etapas.flatMap((e) => e.itens);
  const referencia = dec(o.totais.total);
  let desconto: Dec;
  if (limpo(d.valorTotal)) {
    const total = lerValorBr(d.valorTotal!);
    if (total == null || total <= ZERO) throw new ErroDeRegra("Valor da proposta inválido.");
    desconto = descontoEfetivo(total, referencia);
  } else {
    const lido = lerNumeroBr(limpo(d.desconto) ?? "0");
    if (lido == null) throw new ErroDeRegra("Desconto inválido.");
    desconto = lido;
  }
  if (desconto <= dec(-100) || desconto >= dec(100)) throw new ErroDeRegra("Valor da proposta fora do intervalo aceito.");
  const calc = calcularProposta(itens, o.arredondamento, { forma: "desconto", desconto });
  return comContexto(ctx(a), async (c) => {
    await cabecalho(c, a, id, true);
    if (!propostaId && k.caminho !== "selecao" && (await c.query("select 1 from contratacao_proposta where contratacao_id = $1", [id])).rowCount) {
      throw new ErroDeRegra("Este caminho aceita uma única proposta. Corrija a que já está lançada.");
    }
    const campos = [d.empresaId, texto(desconto, 4), texto(calc.total), prazo, limpo(d.validade), limpo(d.recebidaEm), limpo(d.observacao)];
    try {
      if (propostaId) {
        await recusarSeDoPortal(c, propostaId);
        const r = await c.query(
          `update contratacao_proposta set empresa_id = $3, forma = 'desconto', desconto = $4, valor_total = $5, prazo_dias = $6, validade = $7, recebida_em = $8, observacao = $9
            where id = $2 and contratacao_id = $1`, [id, propostaId, ...campos]);
        if (!r.rowCount) throw new ErroDeRegra("Proposta não encontrada.");
        await c.query("delete from contratacao_proposta_item where proposta_id = $1", [propostaId]);
        return propostaId;
      }
      return (await c.query(
        `insert into contratacao_proposta (orgao_id, contratacao_id, empresa_id, forma, desconto, valor_total, prazo_dias, validade, recebida_em, observacao)
         values ($1,$2,$3,'desconto',$4,$5,$6,$7,$8,$9) returning id`, [a.orgaoId, id, ...campos])).rows[0].id as string;
    } catch (e) {
      if ((e as { constraint?: string }).constraint === "contratacao_proposta_contratacao_id_empresa_id_key") throw new ErroDeRegra("Esta empresa já tem proposta lançada.");
      throw e;
    }
  });
}

/** Grava os preços por item de uma proposta. Todos os itens do orçamento precisam de preço. */
export async function salvarPrecosDaProposta(a: Ator, id: string, propostaId: string, precos: Record<string, string>) {
  exigir(a, "cotacao.solicitar");
  const k = await comContexto(ctx(a), (c) => cabecalho(c, a, id));
  if (k.situacao !== "em_analise") throw new ErroDeRegra("Resultado já autorizado ou cancelado não pode ser alterado.");
  const o = await obterOrcamento(a, k.orcamentoId);
  const itens = o.etapas.flatMap((e) => e.itens);
  const parcial = k.julgamento !== "global";
  const mapa = new Map<string, Dec>();
  for (const i of itens) {
    const digitado = (precos[i.id] ?? "").trim();
    if (parcial && !digitado) continue;
    const v = lerValorBr(digitado);
    if (v == null || v < ZERO) throw new ErroDeRegra(parcial ? `Preço inválido no item ${i.numero}.` : `Informe o preço do item ${i.numero}.`);
    mapa.set(i.id, ajustar(v, 2, "arredondar"));
  }
  if (!mapa.size) throw new ErroDeRegra("Informe o preço de pelo menos um item.");
  const calc = calcularProposta(itens, o.arredondamento, { forma: "itens", desconto: ZERO, precos: mapa, parcial });
  if (calc.desconto <= dec(-100)) throw new ErroDeRegra("Os preços informados passam do dobro do orçamento. Confira os valores.");
  await comContexto(ctx(a), async (c) => {
    await cabecalho(c, a, id, true);
    await recusarSeDoPortal(c, propostaId);
    const r = await c.query("update contratacao_proposta set forma = 'itens', desconto = $3, valor_total = $4 where id = $2 and contratacao_id = $1",
      [id, propostaId, texto(calc.desconto, 4), texto(calc.total)]);
    if (!r.rowCount) throw new ErroDeRegra("Proposta não encontrada.");
    await c.query("delete from contratacao_proposta_item where proposta_id = $1", [propostaId]);
    await c.query(
      `insert into contratacao_proposta_item (orgao_id, proposta_id, orcamento_item_id, preco_unitario)
       select $1, $2, x.id, x.preco from unnest($3::uuid[], $4::numeric[]) as x(id, preco)`,
      [a.orgaoId, propostaId, [...mapa.keys()], [...mapa.values()].map((v) => texto(v))]);
  });
}

export async function removerProposta(a: Ator, id: string, propostaId: string) {
  exigir(a, "cotacao.solicitar");
  await comContexto(ctx(a), async (c) => {
    const k = await cabecalho(c, a, id, true);
    if (k.situacao !== "em_analise") throw new ErroDeRegra("Resultado já autorizado ou cancelado não pode ser alterado.");
    await recusarSeDoPortal(c, propostaId);
    const r = await c.query("delete from contratacao_proposta where id = $2 and contratacao_id = $1", [id, propostaId]);
    if (!r.rowCount) throw new ErroDeRegra("Proposta não encontrada.");
  });
}

/** Classifica ou desclassifica uma proposta. A desclassificação pede o motivo. */
export async function julgarProposta(a: Ator, id: string, propostaId: string, situacao: string, motivo?: string | null) {
  exigir(a, "cotacao.apurar");
  if (situacao !== "classificada" && situacao !== "desclassificada") throw new ErroDeRegra("Situação inválida.");
  if (situacao === "desclassificada" && !limpo(motivo)) throw new ErroDeRegra("Informe o motivo da desclassificação.");
  await comContexto(ctx(a), async (c) => {
    const k = await cabecalho(c, a, id, true);
    if (k.situacao !== "em_analise") throw new ErroDeRegra("Resultado já autorizado ou cancelado não pode ser alterado.");
    const r = await c.query("update contratacao_proposta set situacao = $3, motivo = $4 where id = $2 and contratacao_id = $1",
      [id, propostaId, situacao, situacao === "desclassificada" ? limpo(motivo) : null]);
    if (!r.rowCount) throw new ErroDeRegra("Proposta não encontrada.");
  });
}

/**
 * Autoriza o resultado. Na seleção, a vencedora é a primeira classificada; escolher outra, ou decidir
 * com uma única proposta, pede justificativa. Proposta acima do orçamento de referência não é aceita.
 */
export async function autorizarContratacao(a: Ator, id: string, d: { vencedoraId?: string | null; justificativa?: string | null } = {}) {
  exigir(a, "cotacao.homologar");
  const k = await obterContratacao(a, id);
  if (k.situacao !== "em_analise") throw new ErroDeRegra("Este resultado já foi autorizado ou cancelado.");
  if (k.pendencias.length) throw new ErroDeRegra(`Resolva antes de autorizar: ${k.pendencias.join(" ")}`);
  const validas = k.propostas.filter((p) => p.situacao === "classificada");
  if (k.julgamento !== "global") {
    // Por lote ou item, cada lote fica com a sua primeira colocada; a proposta que leva o maior valor representa o resultado.
    const justificativa = limpo(d.justificativa);
    if (k.propostas.length === 1 && !justificativa) throw new ErroDeRegra("Justifique a decisão com uma única proposta.");
    const ganhos = k.lotes.filter((l) => l.vencedoraId);
    const principal = k.vencedoras[0];
    await comContexto(ctx(a), async (c) => {
      await cabecalho(c, a, id, true);
      await c.query("delete from contratacao_vencedor where contratacao_id = $1", [id]);
      await c.query(
        `insert into contratacao_vencedor (orgao_id, contratacao_id, proposta_id, etapa_id, item_id, valor, referencia)
         select $1, $2, x.proposta, case when $7 then x.chave end, case when not $7 then x.chave end, x.valor, x.referencia
           from unnest($3::uuid[], $4::uuid[], $5::numeric[], $6::numeric[]) as x(proposta, chave, valor, referencia)`,
        [a.orgaoId, id, ganhos.map((l) => l.vencedoraId), ganhos.map((l) => l.chave), ganhos.map((l) => l.lances[0].valor), ganhos.map((l) => l.referencia), k.julgamento === "lote"]);
      await c.query(
        "update contratacao set situacao = 'autorizada', vencedora_id = $2, justificativa = $3, autorizado_por = $4, autorizado_em = now() where id = $1 and situacao = 'em_analise'",
        [id, principal.propostaId, justificativa, a.id]);
    });
    return;
  }
  const escolhida = uuid(d.vencedoraId) ? validas.find((p) => p.id === d.vencedoraId) : validas[0];
  if (!escolhida) throw new ErroDeRegra("Escolha uma proposta classificada.");
  if (escolhida.acimaDaReferencia) throw new ErroDeRegra("A proposta está acima do orçamento de referência. Desclassifique a proposta ou revise o orçamento.");
  const justificativa = limpo(d.justificativa);
  if (k.caminho === "selecao" && !justificativa) {
    if (escolhida.posicao !== 1) throw new ErroDeRegra("Justifique a escolha de uma proposta que não é a primeira classificada.");
    if (k.propostas.length === 1) throw new ErroDeRegra("Justifique a decisão com uma única proposta.");
  }
  await comContexto(ctx(a), async (c) => {
    await cabecalho(c, a, id, true);
    await c.query(
      "update contratacao set situacao = 'autorizada', vencedora_id = $2, justificativa = $3, autorizado_por = $4, autorizado_em = now() where id = $1 and situacao = 'em_analise'",
      [id, escolhida.id, justificativa, a.id]);
  });
}

/** Cancela a escolha em andamento. Depois de autorizada, só enquanto nenhum contrato a usa. */
export async function cancelarContratacao(a: Ator, id: string, motivo: string) {
  exigir(a, "cotacao.homologar");
  if (!limpo(motivo)) throw new ErroDeRegra("Informe o motivo do cancelamento.");
  await comContexto(ctx(a), async (c) => {
    const k = await cabecalho(c, a, id, true);
    if (k.situacao === "cancelada") throw new ErroDeRegra("Este registro já está cancelado.");
    if (k.contratoId) throw new ErroDeRegra(`O contrato ${k.contratoNumero} foi cadastrado a partir deste resultado.`);
    await c.query("update contratacao set situacao = 'cancelada', motivo_cancelamento = $2 where id = $1", [id, limpo(motivo)]);
  });
}

// ---------------------------------------------------------------------------
// Conferência em três colunas: orçamento de referência, proposta aceita e contrato
// ---------------------------------------------------------------------------
export type LinhaConferencia = {
  numero: string; descricao: string; unidade: string; etapa: string;
  quantidadeOrcamento: string; precoOrcamento: string; totalOrcamento: string;
  precoProposta: string | null; totalProposta: string | null;
  quantidadeContrato: string | null; precoContrato: string | null; totalContrato: string | null;
  difere: boolean;
};
export type Conferencia = {
  origem: "orcamento" | Caminho; contratacaoId: string | null; contratacaoNumero: number | null; empresaProposta: string | null;
  linhas: LinhaConferencia[]; totalOrcamento: string; totalProposta: string | null; totalContrato: string;
  prazoObra: number | null; prazoProposta: number | null; prazoContrato: number | null;
  diferencas: string[]; justificativa: string | null;
};

export async function conferenciaDoContrato(a: Ator, contratoId: string): Promise<Conferencia> {
  if (!pode(a, "contrato.ver")) throw new SemPermissao();
  if (!uuid(contratoId)) throw new ErroDeRegra("Contrato não encontrado.");
  const base = await comContexto(ctx(a), async (c) => {
    const k = (await c.query(
      `select k.orcamento_id as "orcamentoId", k.origem, k.contratacao_id as "contratacaoId", k.proposta_id as "propostaId", k.prazo_execucao_dias as prazo,
              k.justificativa_diferencas as justificativa, k.valor_inicial::text as valor,
              case when b.data_inicio_prevista is not null and b.data_fim_prevista is not null then (b.data_fim_prevista - b.data_inicio_prevista) + 1 end as "prazoObra",
              (select t.numero from contratacao t where t.id = k.contratacao_id) as "contratacaoNumero"
         from contrato k join obra b on b.id = k.obra_id where k.id = $1`, [contratoId])).rows[0];
    if (!k) throw new ErroDeRegra("Contrato não encontrado.");
    const itens = (await c.query(
      `select orcamento_item_id as id, quantidade::text, preco_unitario::text as preco, total::text from item_servico where contrato_id = $1 and aditivo_id is null`, [contratoId])).rows;
    const proposta = k.propostaId ? (await c.query(
      `select p.forma, p.desconto::text, p.valor_total::text as total, p.prazo_dias as prazo, e.razao_social as empresa
         from contratacao_proposta p join empresa e on e.id = p.empresa_id where p.id = $1`, [k.propostaId])).rows[0] : null;
    const precos = k.propostaId ? await precosInformados(c, k.propostaId) : undefined;
    // Seleção por lote ou item: o contrato é comparado só com o que a empresa venceu.
    const vencidos = k.propostaId ? (await c.query(
      "select i.id from contratacao_vencedor w join orcamento_item i on i.id = w.item_id or i.etapa_id = w.etapa_id where w.proposta_id = $1", [k.propostaId])).rows.map((x) => x.id as string) : [];
    return { k, itens, proposta, precos, vencidos: vencidos.length ? new Set(vencidos) : null };
  });
  const { k, proposta } = base;
  const o = await obterOrcamento(a, k.orcamentoId);
  const itensOrc = o.etapas.flatMap((e) => e.itens);
  const calc = proposta ? calcularProposta(itensOrc, o.arredondamento, { forma: proposta.forma, desconto: dec(proposta.desconto), precos: base.precos, parcial: !!base.vencidos }) : null;
  let totalOrcamento = ZERO, totalProposta = ZERO;
  const doContrato = new Map<string, { quantidade: string; preco: string; total: string }>(base.itens.map((i) => [i.id as string, i]));
  const linhas: LinhaConferencia[] = [];
  for (const e of o.etapas) for (const i of e.itens) {
    if (base.vencidos && !base.vencidos.has(i.id)) continue;
    const p = calc?.linhas.get(i.id);
    const kI = doContrato.get(i.id);
    const totalOrc = ajustar(mul(dec(i.quantidade), dec(i.precoUnitario)), 2, o.arredondamento);
    const comparado = p ?? { preco: dec(i.precoUnitario), total: totalOrc };
    totalOrcamento += totalOrc; totalProposta += p?.total ?? ZERO;
    linhas.push({
      numero: i.numero, descricao: i.descricao, unidade: i.unidade, etapa: `${e.ordem}. ${e.nome}`,
      quantidadeOrcamento: i.quantidade, precoOrcamento: i.precoUnitario, totalOrcamento: texto(totalOrc),
      precoProposta: p ? texto(p.preco) : null, totalProposta: p ? texto(p.total) : null,
      quantidadeContrato: kI?.quantidade ?? null, precoContrato: kI?.preco ?? null, totalContrato: kI?.total ?? null,
      difere: !kI || dec(kI.quantidade) !== dec(i.quantidade) || (!!p && (dec(kI.preco) !== comparado.preco || dec(kI.total) !== comparado.total)),
    });
  }
  const diferencas: string[] = [];
  const nItens = linhas.filter((l) => l.difere).length;
  if (nItens) diferencas.push(nItens === 1 ? "1 item do contrato difere da proposta ou do orçamento." : `${nItens} itens do contrato diferem da proposta ou do orçamento.`);
  if (proposta?.prazo && k.prazo && proposta.prazo !== k.prazo) diferencas.push(`Prazo de execução: ${proposta.prazo} dias na proposta e ${k.prazo} dias no contrato.`);
  return {
    origem: k.origem, contratacaoId: k.contratacaoId, contratacaoNumero: k.contratacaoNumero, empresaProposta: proposta?.empresa ?? null,
    linhas, totalOrcamento: base.vencidos ? texto(totalOrcamento) : o.totais.total, totalProposta: calc ? texto(base.vencidos ? totalProposta : calc.total) : null, totalContrato: k.valor,
    prazoObra: k.prazoObra, prazoProposta: proposta?.prazo ?? null, prazoContrato: k.prazo,
    diferencas, justificativa: k.justificativa,
  };
}
