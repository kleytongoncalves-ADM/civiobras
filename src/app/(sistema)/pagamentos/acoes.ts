"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { registrarRecolhimento } from "@/servicos/pagamentos";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string };

export async function acaoRecolhimento(retencaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  try {
    await registrarRecolhimento(a, retencaoId, { data: String(f.get("data") ?? "").trim(), documento: String(f.get("documento") ?? "").trim() });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/pagamentos");
  return { ok: "Registrado." };
}
