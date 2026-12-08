"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { DadosInvalidos, editarObra, obterObra } from "@/servicos/obras";
import { obterImovel } from "@/servicos/imoveis";
import { SemPermissao } from "@/servicos/permissoes";
import { definirMinimoImovel, registrarMovimentoImovel } from "@/servicos/estoque-imovel";
import { lotarVeiculo } from "@/servicos/veiculos";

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

/** Movimento manual no estoque próprio do imóvel. */
export async function acaoMovimentoImovel(imovelId: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const t = (k: string) => String(f.get(k) ?? "").trim();
  try {
    await registrarMovimentoImovel(ator, imovelId, {
      tipo: t("tipo"), materialId: t("materialId"), quantidade: t("quantidade"), data: t("data"),
      destino: t("destino") || null, observacao: t("observacao"), custoUnitario: t("custoUnitario") || null,
    });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath(`/imoveis/${imovelId}`);
  revalidatePath("/suprimentos", "layout");
  return { ok: "Movimento registrado." };
}

/** Estoque mínimo e local de armazenagem de um material no imóvel. */
export async function acaoMinimoImovel(imovelId: string, materialId: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try {
    await definirMinimoImovel(ator, imovelId, materialId, { minimo: String(f.get("minimo") ?? ""), local: String(f.get("local") ?? "") });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath(`/imoveis/${imovelId}`);
  return { ok: "Salvo." };
}

/** Lota neste imóvel um veículo já cadastrado (sem lotação ou vindo de outro imóvel). */
export async function acaoLotarAqui(imovelId: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const t = (k: string) => String(f.get(k) ?? "").trim();
  try {
    await lotarVeiculo(ator, t("veiculoId"), { imovelId, inicio: t("inicio"), responsavel: t("responsavel"), motivo: t("motivo") });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath(`/imoveis`, "layout");
  revalidatePath("/veiculos", "layout");
  return { ok: "Veículo lotado neste imóvel." };
}
