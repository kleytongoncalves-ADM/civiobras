/**
 * Orçamento por trechos (vias públicas e estruturas especiais): guarda os trechos e os serviços escolhidos
 * no próprio orçamento e mantém a planilha em dia com eles.
 *
 * A quantidade é sempre recalculada aqui, no servidor, pelo mesmo motor do modo construção (roteiro-tipo.ts).
 * Cada composição vira um item só na planilha, somando os trechos e os serviços que a usam; a conta de
 * cada trecho fica na memória. Preço só de composição ou insumo publicado (SINAPI, SICRO ou SCO-Rio):
 * o que não existe na base fica pendente e o orçamento continua em elaboração; nada entra com preço zero
 * nem com uma composição parecida no lugar.
 */
import { randomUUID } from "node:crypto";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { basesParaEstudo, registrosDasRefs, type BaseUsada, type Registro } from "./catalogo-bases";
import { itemDoCatalogo } from "./planta/catalogo";
import { calcularServico, linhaValida, medicaoDoItem, memoriaDoServico, valoresEfetivos, type LinhaTrecho, type ValoresDoItem } from "./planta/roteiro-tipo";
import { adicionarComposicao, adicionarInsumo, editarItem, etapaPeloNome, obterOrcamento, removerItem } from "./orcamentos";
import { exigir } from "./permissoes";
import type { Ator } from "./obras";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export type Trecho = { id: string; nome: string; comprimento: number; largura: number | null };
/** Composição que o serviço gerou: quantidade e memória de cada trecho. */
export type Contribuicao = { chave: string; ref: string; nome: string; unidade: string; etapa: string; quantidade: number; memoria: string };
/** Composição do serviço que não pôde entrar (não existe na base ou sem preço publicado). */
export type Pendente = { ref: string | null; nome: string; unidade: string; quantidade: number; motivo: string };
export type ServicoDoRoteiro = {
  id: string; item: string; nome: string; valores: ValoresDoItem; linhas: LinhaTrecho[]; diretas?: Record<string, number>;
  contribuicoes: Contribuicao[]; pendentes: Pendente[]; alteradoEm: string;
};
export type EstadoRoteiro = {
  trechos: Trecho[]; servicos: ServicoDoRoteiro[];
  /** Item da planilha de cada composição e a quantidade que o roteiro gravou (para saber se alguém mexeu à mão). */
  itens: Record<string, { itemId: string; gerada: number }>;
  /** Itens que a pessoa alterou na planilha depois de gerados: o roteiro não sobrescreve. */
  conflitos?: { chave: string; nome: string; noOrcamento: number; calculada: number }[];
};

const VAZIO: EstadoRoteiro = { trechos: [], servicos: [], itens: {} };

function normalizar(bruto: unknown): EstadoRoteiro {
  const e = (bruto && typeof bruto === "object" ? bruto : {}) as Partial<EstadoRoteiro>;
  return { trechos: Array.isArray(e.trechos) ? e.trechos : [], servicos: Array.isArray(e.servicos) ? e.servicos : [], itens: e.itens && typeof e.itens === "object" ? e.itens : {}, conflitos: e.conflitos ?? [] };
}

export async function obterRoteiro(a: Ator, orcamentoId: string): Promise<EstadoRoteiro> {
  await obterOrcamento(a, orcamentoId); // confere acesso
  return comContexto(ctx(a), async (c) => normalizar((await c.query("select roteiro from orcamento where id = $1", [orcamentoId])).rows[0]?.roteiro ?? VAZIO));
}

async function gravar(a: Ator, orcamentoId: string, e: EstadoRoteiro) {
  await comContexto(ctx(a), (c) => c.query("update orcamento set roteiro = $2 where id = $1", [orcamentoId, JSON.stringify(e)]));
}

/** Uma alteração por vez em cada orçamento: dois cliques seguidos não criam o mesmo item duas vezes. */
async function comTrava<T>(a: Ator, orcamentoId: string, fn: () => Promise<T>): Promise<T> {
  return comContexto(ctx(a), async (c) => {
    await c.query("select pg_advisory_xact_lock(hashtext('roteiro:' || $1))", [orcamentoId]);
    return fn();
  });
}

async function emElaboracao(a: Ator, orcamentoId: string) {
  exigir(a, "orcamento.editar");
  const o = await obterOrcamento(a, orcamentoId);
  if (o.situacao !== "rascunho") throw new ErroDeRegra("Orçamento aprovado não pode ser alterado. Crie uma nova versão.");
  return o;
}

const texto = (v: unknown, max = 80) => String(v ?? "").trim().slice(0, max);
const medida = (v: unknown) => { const x = Number(String(v ?? "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(x) && x > 0 ? Math.min(x, 1e6) : 0; };
/** Aceita número já convertido (do navegador) ou texto com vírgula (do formulário). */
const medidaNum = (v: unknown) => (typeof v === "number" ? (v > 0 ? Math.min(v, 1e6) : 0) : medida(v));

// ---------------------------------------------------------------------------
// Trechos
// ---------------------------------------------------------------------------
export function lerTrechos(lista: { id?: string; nome: unknown; comprimento: unknown; largura?: unknown }[]): Trecho[] {
  const out: Trecho[] = [];
  for (const t of lista) {
    const nome = texto(t.nome);
    const comprimento = medidaNum(t.comprimento);
    if (!nome && !comprimento) continue;
    if (!nome) throw new ErroDeRegra("Dê um nome a cada trecho (ex.: Rua das Flores, do nº 10 ao 200).");
    if (!comprimento) throw new ErroDeRegra(`Informe o comprimento do trecho ${nome}.`);
    if (out.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) throw new ErroDeRegra(`Há dois trechos chamados ${nome}. Use nomes diferentes.`);
    out.push({ id: uuid(t.id) ? t.id : randomUUID(), nome, comprimento, largura: medidaNum(t.largura) || null });
  }
  if (out.length > 60) throw new ErroDeRegra("Até 60 trechos por orçamento.");
  return out;
}

export async function salvarTrechos(a: Ator, orcamentoId: string, trechos: Trecho[]) {
  await emElaboracao(a, orcamentoId);
  await comTrava(a, orcamentoId, async () => {
    const e = await obterRoteiro(a, orcamentoId);
    // Renomear um trecho acompanha nos serviços que já usam o nome antigo.
    const antes = new Map(e.trechos.map((t) => [t.id, t.nome]));
    for (const t of trechos) {
      const velho = antes.get(t.id);
      if (velho && velho !== t.nome) for (const s of e.servicos) for (const l of s.linhas) if (l.trecho === velho) l.trecho = t.nome;
    }
    e.trechos = trechos;
    await gravar(a, orcamentoId, e);
    // A memória de cálculo mostra o nome do trecho: refaz a conta com o nome novo.
    if (e.servicos.length) await recalcularTudo(a, orcamentoId, e);
  });
}

// ---------------------------------------------------------------------------
// Serviços
// ---------------------------------------------------------------------------
/** `diretas`: quantidade informada direto para uma composição (pela regra), no lugar da conta pelos trechos. */
export type NovoServico = { id?: string | null; item: string; valores: ValoresDoItem; linhas: LinhaTrecho[]; diretas?: Record<string, number | string> };

function lerLinhas(itemId: string, linhas: LinhaTrecho[], semConta = false): LinhaTrecho[] {
  const item = itemDoCatalogo(itemId)!;
  const m = medicaoDoItem(item);
  const out = linhas.slice(0, 60).map((l) => ({
    trecho: texto(l.trecho) || "Trecho",
    comprimento: medidaNum(l.comprimento),
    largura: m.largura ? medidaNum(l.largura) : undefined,
    quantidade: m.forma === "peca" ? Math.round(medidaNum(l.quantidade)) : undefined,
    lados: m.lados ? Math.min(2, Math.max(1, Math.round(medidaNum(l.lados) || 1))) : undefined,
  })).filter((l) => linhaValida(m, l));
  if (!out.length && !semConta) {
    throw new ErroDeRegra(m.forma === "peca" ? "Informe a quantidade em pelo menos um trecho."
      : m.forma === "area" || m.largura ? "Informe comprimento e largura em pelo menos um trecho." : "Informe o comprimento em pelo menos um trecho.");
  }
  return out;
}

/** Conta o serviço e separa o que entra na planilha do que fica pendente. */
async function montarServico(a: Ator, bases: BaseUsada[], d: NovoServico, id: string): Promise<ServicoDoRoteiro> {
  const item = itemDoCatalogo(d.item);
  if (!item || item.conjunto) throw new ErroDeRegra("Serviço não encontrado no catálogo.");
  const diretas: Record<string, number> = {};
  for (const [k, v] of Object.entries(d.diretas ?? {})) { const x = medidaNum(v); if (x > 0 && item.regras.some((r) => r.chave === k)) diretas[k] = Math.round(x * 100) / 100; }
  const temDiretas = Object.keys(diretas).length > 0;
  const linhas = lerLinhas(item.id, d.linhas ?? [], temDiretas);
  const valores = valoresEfetivos(item, d.valores ?? {});
  // Sem trecho medido, um trecho unitário só para saber quais composições valem com as opções escolhidas.
  const base = linhas.length ? linhas : [{ trecho: "Informado", comprimento: 1, largura: 1, quantidade: 1, lados: 1 }];
  const calc = calcularServico(item.id, valores, base);
  if (temDiretas || !linhas.length) {
    calc.servicos = calc.servicos.filter((s) => linhas.length || diretas[s.regra] != null).map((s) => diretas[s.regra] != null
      ? { ...s, quantidade: diretas[s.regra], memorias: [`quantidade informada: ${String(diretas[s.regra]).replace(".", ",")} ${s.unidade.toLowerCase().replace("m2", "m²").replace("m3", "m³")}`] }
      : s);
  }
  if (!calc.servicos.length) throw new ErroDeRegra("As medidas informadas não geram quantidade para este serviço.");
  const refs = calc.servicos.map((s) => s.ref).filter(Boolean) as string[];
  const registros = refs.length ? await registrosDasRefs(a, refs, bases) : new Map<string, Registro>();
  const contribuicoes: Contribuicao[] = [];
  const pendentes: Pendente[] = [];
  for (const s of calc.servicos) {
    const r = s.ref ? registros.get(s.ref) : undefined;
    const memoria = memoriaDoServico(item.nome, calc.parametros, s.memorias);
    if (!s.ref || !r) { pendentes.push({ ref: s.ref, nome: s.nome, unidade: s.unidade, quantidade: s.quantidade, motivo: s.ref ? "Composição não encontrada nas bases liberadas" : "Serviço sem composição definida" }); continue; }
    if (!r.custo) { pendentes.push({ ref: s.ref, nome: r.descricao, unidade: r.unidade, quantidade: s.quantidade, motivo: r.motivo ?? "Sem preço publicado nesta data-base" }); continue; }
    contribuicoes.push({ chave: `${s.etapa}|${s.ref}`, ref: s.ref, nome: r.descricao, unidade: r.unidade, etapa: s.etapa, quantidade: s.quantidade, memoria });
  }
  return { id, item: item.id, nome: item.nome, valores, linhas, diretas: temDiretas ? diretas : undefined, contribuicoes, pendentes, alteradoEm: new Date().toISOString() };
}

export async function incluirServico(a: Ator, orcamentoId: string, d: NovoServico): Promise<{ servicoId: string; incluidos: number; pendentes: number }> {
  const o = await emElaboracao(a, orcamentoId);
  const bases = await basesParaEstudo(a, o.tabelaId);
  return comTrava(a, orcamentoId, async () => {
    const e = await obterRoteiro(a, orcamentoId);
    const id = uuid(d.id) ? d.id : randomUUID();
    const s = await montarServico(a, bases, d, id);
    const i = e.servicos.findIndex((x) => x.id === id);
    if (i >= 0) e.servicos[i] = s; else e.servicos.push(s);
    // Trecho novo digitado na conta passa a constar na lista de trechos do orçamento.
    for (const l of s.linhas) {
      if (!e.trechos.some((t) => t.nome.toLowerCase() === l.trecho.toLowerCase()) && l.comprimento > 0) {
        e.trechos.push({ id: randomUUID(), nome: l.trecho, comprimento: l.comprimento, largura: l.largura ?? null });
      }
    }
    await sincronizar(a, orcamentoId, e);
    return { servicoId: id, incluidos: s.contribuicoes.length, pendentes: s.pendentes.length };
  });
}

export async function removerServico(a: Ator, orcamentoId: string, servicoId: string) {
  await emElaboracao(a, orcamentoId);
  await comTrava(a, orcamentoId, async () => {
    const e = await obterRoteiro(a, orcamentoId);
    e.servicos = e.servicos.filter((s) => s.id !== servicoId);
    await sincronizar(a, orcamentoId, e);
  });
}

async function recalcularTudo(a: Ator, orcamentoId: string, e: EstadoRoteiro) {
  const o = await obterOrcamento(a, orcamentoId);
  const bases = await basesParaEstudo(a, o.tabelaId);
  e.servicos = await Promise.all(e.servicos.map((s) => montarServico(a, bases, { id: s.id, item: s.item, valores: s.valores, linhas: s.linhas, diretas: s.diretas }, s.id).catch(() => s)));
  await sincronizar(a, orcamentoId, e);
}

const fmtQtd = (v: number) => (Math.round(v * 100) / 100).toFixed(2).replace(".", ",");
const igual = (x: number, y: number) => Math.abs(x - y) < 0.005;

/**
 * Leva o roteiro à planilha. Cada composição vira um item (soma dos serviços e trechos que a usam).
 * Item gerado e depois alterado à mão na planilha não é sobrescrito: vira um aviso para a pessoa decidir.
 * Itens lançados por outros caminhos (busca, assunto, modo construção) não são tocados.
 */
async function sincronizar(a: Ator, orcamentoId: string, e: EstadoRoteiro) {
  const o = await obterOrcamento(a, orcamentoId);
  const bases = await basesParaEstudo(a, o.tabelaId);
  const noOrcamento = new Map(o.etapas.flatMap((et) => et.itens.map((i) => [i.id, i] as const)));
  const alvo = new Map<string, { ref: string; etapa: string; nome: string; quantidade: number; memorias: string[] }>();
  for (const s of e.servicos) for (const c of s.contribuicoes) {
    const t = alvo.get(c.chave) ?? { ref: c.ref, etapa: c.etapa, nome: c.nome, quantidade: 0, memorias: [] };
    t.quantidade += c.quantidade;
    t.memorias.push(c.memoria);
    alvo.set(c.chave, t);
  }
  const conflitos: NonNullable<EstadoRoteiro["conflitos"]> = [];
  const precisaRegistro = [...alvo.entries()].filter(([k]) => !e.itens[k] || !noOrcamento.has(e.itens[k].itemId)).map(([, t]) => t.ref);
  const registros = precisaRegistro.length ? await registrosDasRefs(a, precisaRegistro, bases) : new Map<string, Registro>();

  for (const [chave, t] of alvo) {
    const q = Math.round(t.quantidade * 100) / 100;
    const memoria = t.memorias.join(" | ").slice(0, 4000);
    const v = e.itens[chave];
    const atual = v ? noOrcamento.get(v.itemId) : undefined;
    if (v && atual) {
      const naPlanilha = Number(atual.quantidade);
      if (!igual(naPlanilha, v.gerada)) { conflitos.push({ chave, nome: t.nome, noOrcamento: naPlanilha, calculada: q }); continue; }
      if (!igual(naPlanilha, q) || (atual.memoria ?? "") !== memoria) await editarItem(a, orcamentoId, v.itemId, { quantidade: fmtQtd(q), memoria });
      e.itens[chave] = { itemId: v.itemId, gerada: q };
      continue;
    }
    const r = registros.get(t.ref);
    if (!r || !r.custo) continue; // já listado como pendente no serviço
    const etapaId = await etapaPeloNome(a, orcamentoId, t.etapa);
    const itemId = r.tipo === "insumo"
      ? await adicionarInsumo(a, orcamentoId, r.id, { etapaId, quantidade: fmtQtd(q), memoria, tabelaId: r.tabelaId })
      : await adicionarComposicao(a, orcamentoId, r.id, { etapaId, quantidade: fmtQtd(q), memoria, tabelaId: r.tabelaId });
    e.itens[chave] = { itemId, gerada: q };
  }
  // Composição que nenhum serviço usa mais: sai da planilha, se ninguém mexeu nela.
  for (const [chave, v] of Object.entries(e.itens)) {
    if (alvo.has(chave)) continue;
    const atual = noOrcamento.get(v.itemId);
    if (atual && !igual(Number(atual.quantidade), v.gerada)) { conflitos.push({ chave, nome: atual.descricao, noOrcamento: Number(atual.quantidade), calculada: 0 }); continue; }
    if (atual) await removerItem(a, orcamentoId, v.itemId);
    delete e.itens[chave];
  }
  e.conflitos = conflitos;
  await gravar(a, orcamentoId, e);
}

/** Aceita a quantidade calculada no lugar da que foi alterada à mão (ou mantém a da planilha e deixa de avisar). */
export async function resolverConflito(a: Ator, orcamentoId: string, chave: string, manter: "calculada" | "planilha") {
  await emElaboracao(a, orcamentoId);
  await comTrava(a, orcamentoId, async () => {
    const e = await obterRoteiro(a, orcamentoId);
    const v = e.itens[chave];
    if (!v) return;
    const o = await obterOrcamento(a, orcamentoId);
    const atual = o.etapas.flatMap((et) => et.itens).find((i) => i.id === v.itemId);
    if (!atual) { delete e.itens[chave]; await sincronizar(a, orcamentoId, e); return; }
    if (manter === "planilha") {
      // A planilha passa a valer: o item deixa de ser acompanhado pelo roteiro.
      delete e.itens[chave];
      for (const s of e.servicos) s.contribuicoes = s.contribuicoes.filter((c) => c.chave !== chave);
    } else {
      e.itens[chave] = { itemId: v.itemId, gerada: Number(atual.quantidade) };
    }
    await sincronizar(a, orcamentoId, e);
  });
}
