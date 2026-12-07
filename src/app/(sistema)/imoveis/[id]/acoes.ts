"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { DadosInvalidos, editarObra, obterObra } from "@/servicos/obras";
import { obterImovel } from "@/servicos/imoveis";
import { SemPermissao } from "@/servicos/permissoes";

type Estado = { erro?: string; ok?: string };

/** Vincula uma obra livre ao imóvel (o mesmo que trocar o imóvel em Editar obra). */
export async function acaoVincularObraAoImovel(imovelId: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const obraId = String(f.get("obraId") ?? "");
  try {
    await obterImovel(ator, imovelId);
    const obra = await obterObra(ator, obraId);
    if (obra.imovelId) throw new ErroDeRegra("Esta obra já está em outro imóvel. Troque o imóvel em Editar obra.");
    await editarObra(ator, obraId, { ...obra, imovelId });
  } catch (e) {
    if (e instanceof DadosInvalidos) return { erro: Object.values(e.erros)[0] ?? "Confira os dados." };
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/imoveis", "layout");
  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: "Obra vinculada ao imóvel." };
}
