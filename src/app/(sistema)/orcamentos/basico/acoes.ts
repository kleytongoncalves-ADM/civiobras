"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { criarOrcamentoBasico, type LinhaBasica } from "@/servicos/orcamentos";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string };

export async function acaoCriarBasico(_: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const t = (k: string) => String(f.get(k) ?? "").trim();
  let linhas: LinhaBasica[] = [];
  try {
    const bruto = JSON.parse(t("linhas") || "[]") as Partial<LinhaBasica>[];
    linhas = bruto.map((l) => ({ descricao: String(l.descricao ?? ""), unidade: String(l.unidade ?? ""), quantidade: String(l.quantidade ?? ""), preco: String(l.preco ?? ""), referencia: String(l.referencia ?? "") }));
  } catch { return { erro: "Não foi possível ler as linhas. Recarregue a página." }; }
  let id: string;
  try {
    id = await criarOrcamentoBasico(ator, {
      obraId: t("obraId") || null, imovelId: t("imovelId") || null, objeto: t("objeto"), precoComBdi: t("precoComBdi") === "1", linhas,
    });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/orcamentos");
  revalidatePath("/imoveis", "layout");
  redirect(`/orcamentos/${id}`);
}
