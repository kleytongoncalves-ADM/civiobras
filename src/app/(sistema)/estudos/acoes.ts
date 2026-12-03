"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { criarEstudo, excluirEstudo, gerarOrcamento, obterEstudo, planoDeGeracao, precosDoEstudo, renomearEstudo, salvarGeometria, type PlanoGeracao, type ResultadoGeracao } from "@/servicos/estudos-planta";
import { SemPermissao } from "@/servicos/permissoes";
import { numeroDigitado } from "@/lib/decimal";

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
    id = await criarEstudo(await ator(), {
      nome: t(f, "nome"), tipo: t(f, "tipo"), tabelaId: t(f, "tabelaId"),
      largura: n(f, "largura"), profundidade: n(f, "profundidade"), obraId: t(f, "obraId") || null,
    });
  } catch (e) { return falha(e); }
  redirect(`/estudos/${id}`);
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

export async function acaoConsultarPreco(id: string, codigo: string, unidade: string) {
  try {
    const a = await ator();
    if (!/^[A-Za-z0-9][A-Za-z0-9.\/-]{0,19}$/.test(codigo)) throw new ErroDeRegra("Informe um código de composição válido.");
    const estudo = await obterEstudo(a, id);
    const { precos } = await precosDoEstudo(a, estudo, [codigo]);
    const p = precos[codigo];
    if (p?.unitario == null || p.unitario <= 0) throw new ErroDeRegra("Esse código não tem preço na base deste estudo.");
    if (p.unidade.toUpperCase() !== unidade.toUpperCase()) throw new ErroDeRegra("A unidade da composição difere da unidade do serviço.");
    return { preco: p };
  } catch (e) { return falha(e); }
}
