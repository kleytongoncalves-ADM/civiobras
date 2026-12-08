"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { criarEstudo, excluirEstudo, gerarOrcamento, obterEstudo, planoDeGeracao, precosDoEstudo, renomearEstudo, salvarGeometria, type PlanoGeracao, type ResultadoGeracao } from "@/servicos/estudos-planta";
import { SemPermissao } from "@/servicos/permissoes";
import { numeroDigitado } from "@/lib/decimal";
import { basesDisponiveis, basesParaEstudo, buscarNoCatalogo, conferirDuplicidade, fichaDoRegistro, listaDeCompras, type BaseUsada, type ItemParaCompra, type FiltroCatalogo } from "@/servicos/catalogo-bases";
import { mesmaUnidade, refValida } from "@/servicos/planta/referencias";
import type { BasesDoEstudo } from "@/servicos/planta/quantitativos";
import type { Inicio } from "@/servicos/planta/tipos-obra";
import { buscarEndereco, viasNaCaixa } from "@/servicos/mapa-ruas";
import { pode } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string) => numeroDigitado(t(f, k));
const ator = async () => comoAtor(await exigirUsuario());
function falha(e: unknown): { erro: string } {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}

/** Novo estudo: nome, tipo de obra, base e terreno. Abre direto no modo construção. */
export async function acaoCriarEstudo(_: Estado, f: FormData): Promise<Estado> {
  let id: string;
  try {
    let referencia;
    try { referencia = t(f, "referencia") ? JSON.parse(t(f, "referencia")) : undefined; } catch { throw new ErroDeRegra("Área do mapa inválida. Selecione de novo."); }
    id = await criarEstudo(await ator(), {
      nome: t(f, "nome"), tipo: t(f, "tipo"), tabelaId: t(f, "tabelaId"),
      largura: n(f, "largura"), profundidade: n(f, "profundidade"), obraId: t(f, "obraId") || null,
      tipoObra: t(f, "tipoObra") || undefined, inicio: (t(f, "inicio") || undefined) as Inicio | undefined,
      origemId: t(f, "origemId") || null, referencia, baseUnica: t(f, "baseModo") === "unica",
    });
  } catch (e) { return falha(e); }
  redirect(`/estudos/${id}${t(f, "inicio") === "pdf" ? "?anexar=1" : ""}`);
}

/** Abre um dos estudos de exemplo; na primeira vez ele é criado com o desenho pronto. */
export async function acaoAbrirExemplo(_: Estado, f: FormData): Promise<Estado> {
  let id: string;
  try {
    id = await criarEstudo(await ator(), { exemplo: t(f, "exemplo"), nome: "", tipo: "", tabelaId: t(f, "tabelaId"), largura: 0, profundidade: 0 });
  } catch (e) { return falha(e); }
  redirect(`/estudos/${id}`);
}

export async function acaoSalvarGeometria(id: string, geometria: unknown, revisao: number): Promise<{ revisao?: number; erro?: string }> {
  try { return { revisao: await salvarGeometria(await ator(), id, geometria, revisao) }; } catch (e) { return falha(e); }
}

export async function acaoRenomearEstudo(id: string, nome: string): Promise<{ erro?: string }> {
  try { await renomearEstudo(await ator(), id, nome); revalidatePath("/estudos"); return {}; } catch (e) { return falha(e); }
}

export async function acaoExcluirEstudo(_: Estado, f: FormData): Promise<Estado> {
  try { await excluirEstudo(await ator(), t(f, "id")); } catch (e) { return falha(e); }
  revalidatePath("/estudos");
  return { ok: "Estudo excluído." };
}

export async function acaoPlanoDeGeracao(id: string): Promise<{ plano?: PlanoGeracao; erro?: string }> {
  try { return { plano: await planoDeGeracao(await ator(), id) }; } catch (e) { return falha(e); }
}

export async function acaoGerarOrcamento(id: string, obraId: string | null, revisao?: number): Promise<{ resultado?: ResultadoGeracao; erro?: string }> {
  try {
    const resultado = await gerarOrcamento(await ator(), id, { obraId, revisao });
    revalidatePath(`/estudos/${id}`);
    revalidatePath(`/orcamentos/${resultado.orcamentoId}`, "layout");
    revalidatePath(`/obras/${resultado.obraId}`, "layout");
    return { resultado };
  } catch (e) { return falha(e); }
}

/** Bases do estudo: a principal e uma de cada outra fonte (a escolhida na tela vale antes de salvar). */
async function basesDoEstudo(id: string, escolhidas?: BasesDoEstudo) {
  const a = await ator();
  const estudo = await obterEstudo(a, id);
  const sel = { ...(estudo.geometria.bases ?? {}), ...(escolhidas ?? {}) };
  return { a, estudo, sel, bases: await basesParaEstudo(a, estudo.tabelaId, sel) };
}
const refOk = (ref: string) => { if (!refValida(ref)) throw new ErroDeRegra("Referência inválida."); };

export type FiltroTela = Omit<FiltroCatalogo, "bases">;
export async function acaoBuscarCatalogo(id: string, filtro: FiltroTela, escolhidas?: BasesDoEstudo) {
  try {
    const { a, bases } = await basesDoEstudo(id, escolhidas);
    const termo = String(filtro.termo ?? "").slice(0, 120);
    return { resultado: await buscarNoCatalogo(a, { ...filtro, termo, bases }), bases };
  } catch (e) { return falha(e); }
}

/** Versões disponíveis de cada fonte (competência e regime) para a escolha no painel. */
export async function acaoBasesDisponiveis(id: string) {
  try { const { a, estudo, bases } = await basesDoEstudo(id); return { bases, disponiveis: await basesDisponiveis(a, estudo.tabelaId) }; } catch (e) { return falha(e); }
}

export async function acaoFichaReferencia(id: string, ref: string, escolhidas?: BasesDoEstudo) {
  try {
    refOk(ref);
    const { a, estudo, sel, bases } = await basesDoEstudo(id, escolhidas);
    const ficha = await fichaDoRegistro(a, ref, bases);
    const { precos } = await precosDoEstudo(a, { ...estudo, geometria: { ...estudo.geometria, bases: sel } }, [ref], { apenasExtras: true });
    return { ficha, comBdi: precos[ref]?.unitario ?? null };
  } catch (e) { return falha(e); }
}

export async function acaoConferirDuplicidade(id: string, ref: string, existentes: { ref: string; rotulo: string }[], escolhidas?: BasesDoEstudo) {
  try {
    refOk(ref);
    const lista = existentes.filter((x) => refValida(x.ref)).slice(0, 60);
    const { a, bases } = await basesDoEstudo(id, escolhidas);
    return { duplicidades: await conferirDuplicidade(a, ref, lista, bases) };
  } catch (e) { return falha(e); }
}

/**
 * Preço com BDI de uma referência para usar num serviço do desenho ou num item avulso.
 * Sem `unidade`, aceita qualquer unidade (item avulso escolhe a medida pela unidade da referência).
 */
export async function acaoConsultarPreco(id: string, codigo: string, unidade: string | null, escolhidas?: BasesDoEstudo): Promise<{ preco?: import("@/servicos/planta/quantitativos").Preco; bases?: BaseUsada[]; erro?: string }> {
  try {
    refOk(codigo);
    const { a, estudo, sel } = await basesDoEstudo(id, escolhidas);
    const { precos, bases } = await precosDoEstudo(a, { ...estudo, geometria: { ...estudo.geometria, bases: sel } }, [codigo], { apenasExtras: true });
    const p = precos[codigo];
    if (!p) throw new ErroDeRegra("Nenhuma referência compatível encontrada nas bases carregadas.");
    if (p.unitario == null || p.unitario <= 0) throw new ErroDeRegra(`Encontrada sem preço válido nesta competência${p.motivo ? `: ${p.motivo.toLowerCase()}` : ""}.`);
    if (unidade && !mesmaUnidade(p.unidade, unidade)) throw new ErroDeRegra(`A referência está em ${p.unidade} e o serviço é medido em ${unidade}.`);
    return { preco: p, bases };
  } catch (e) { return falha(e); }
}

/** Preços de várias referências depois de trocar a competência de uma fonte (antes de salvar). */
export async function acaoPrecosDasRefs(id: string, refs: string[], escolhidas?: BasesDoEstudo) {
  try {
    const { a, estudo, sel } = await basesDoEstudo(id, escolhidas);
    const lista = refs.filter(refValida).slice(0, 600);
    return await precosDoEstudo(a, { ...estudo, geometria: { ...estudo.geometria, bases: sel } }, lista);
  } catch (e) { return falha(e); }
}

/** Lista de compras do desenho atual (antes de salvar): materiais dos serviços e avulsos, sem custo duplicado. */
export async function acaoListaDeCompras(id: string, itens: ItemParaCompra[], escolhidas?: BasesDoEstudo) {
  try {
    const lista = itens.filter((x) => refValida(x.ref) && Number.isFinite(Number(x.quantidade)))
      .slice(0, 600).map((x) => ({ ref: x.ref, quantidade: Number(x.quantidade), nome: String(x.nome ?? "").slice(0, 160), unidade: x.unidade ? String(x.unidade).slice(0, 12) : undefined }));
    const { a, bases } = await basesDoEstudo(id, escolhidas);
    return { lista: await listaDeCompras(a, lista, bases) };
  } catch (e) { return falha(e); }
}

/** Busca de endereço para a importação da rua (uma por vez, sem busca automática). */
export async function acaoBuscarEndereco(termo: string) {
  try { const a = await ator(); if (!pode(a, "orcamento.editar")) throw new ErroDeRegra("Seu perfil não cria estudos."); return { lista: await buscarEndereco(String(termo ?? "")) }; } catch (e) { return falha(e); }
}

/** Vias do OpenStreetMap no retângulo da seleção (sul, oeste, norte, leste). */
export async function acaoViasDaArea(caixa: [number, number, number, number]) {
  try { const a = await ator(); if (!pode(a, "orcamento.editar")) throw new ErroDeRegra("Seu perfil não cria estudos."); return await viasNaCaixa(caixa); } catch (e) { return falha(e); }
}
