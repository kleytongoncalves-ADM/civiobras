"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { definirLocal } from "@/servicos/mapa";
import { definirSede, postosDaObra, rotaDaObra } from "@/servicos/deslocamento";
import { SemPermissao } from "@/servicos/permissoes";

export async function acaoDefinirLocal(obraId: string, latitude: number, longitude: number): Promise<{ erro?: string }> {
  const a = comoAtor(await exigirUsuario());
  try {
    await definirLocal(a, obraId, latitude, longitude);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/mapa");
  revalidatePath(`/obras/${obraId}`);
  return {};
}

export async function acaoSede(_: { erro?: string; ok?: string }, f: FormData) {
  const a = comoAtor(await exigirUsuario());
  const ler = (nome: string) => {
    const valor = String(f.get(nome) ?? "").trim();
    return valor ? Number(valor.replace(",", ".")) : Number.NaN;
  };
  try {
    await definirSede(a, { latitude: ler("latitude"), longitude: ler("longitude") });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/mapa");
  return { ok: "Sede salva." };
}

export async function acaoRota(obraId: string) {
  const a = comoAtor(await exigirUsuario());
  try {
    const { corredor, ...rota } = await rotaDaObra(a, obraId);
    const postos = await postosDaObra(a, obraId, corredor);
    return { rota, postos };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
}
