"use server";

import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { emitirPosicao } from "@/servicos/posicoes";

export type Estado = { erro?: string; ok?: string };

export async function acaoEmitirPosicao(contratoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  let r;
  try {
    r = await emitirPosicao(a, contratoId, String(f.get("corte") ?? "").trim());
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  redirect(`/contratos/${contratoId}/posicoes/${r.id}${r.nova ? "" : "?igual=1"}`);
}
