"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { criarEstudo, excluirEstudo, gerarOrcamento, obterEstudo, planoDeGeracao, precosDoEstudo, renomearEstudo, salvarGeometria, type PlanoGeracao, type ResultadoGeracao } from "@/servicos/estudos-planta";
import { codigoComposicaoValido } from "@/servicos/planta/quantitativos";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string) => Number(t(f, k).replace(/\./g, "").replace(",", "."));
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

export async function acaoConsultarPreco(id: string, termo: string, unidade: string, porCodigo: boolean) {
  try {
    const a = await ator();
    const consulta = termo.trim();
    if (porCodigo ? !codigoComposicaoValido(consulta) : consulta.length < 3 || consulta.length > 100) {
      throw new ErroDeRegra(porCodigo ? "Informe um código de composição válido." : "Digite entre 3 e 100 caracteres para buscar.");
    }
    if (!["M", "M2", "M3", "UN"].includes(unidade.toUpperCase())) throw new ErroDeRegra("Unidade de serviço inválida.");
    const estudo = await obterEstudo(a, id);
    const { precos } = await precosDoEstudo(a, estudo, {
      unidade, ...(porCodigo ? { codigo: consulta } : { descricao: consulta }),
    });
    return { resultados: Object.values(precos) };
  } catch (e) { return falha(e); }
}
