"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { salvarPerfilDaEmpresa } from "@/servicos/empresa";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string };

export async function acaoPerfilDaEmpresa(_: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  try {
    await salvarPerfilDaEmpresa(a, { setor: String(f.get("setor") ?? ""), papel: String(f.get("papel") ?? "") });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: "Perfil da empresa salvo." };
}
