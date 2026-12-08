"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { definirLocal } from "@/servicos/mapa";
import { definirSede, enderecosParaSede, postosDaObra, rotaDaObra, type Local, type PostoAnp, type Rota } from "@/servicos/deslocamento";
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

/** Sede marcada com um clique no mapa (ou no ponto achado pelo endereço). */
export async function acaoSedeNoPonto(latitude: number, longitude: number): Promise<{ erro?: string }> {
  const a = comoAtor(await exigirUsuario());
  try {
    await definirSede(a, { latitude: Math.round(Number(latitude) * 1e6) / 1e6, longitude: Math.round(Number(longitude) * 1e6) / 1e6 });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/mapa");
  return {};
}

/** Endereços que combinam com o texto, para levar o mapa até a sede. Só para quem pode marcar a sede. */
export async function acaoEnderecoDaSede(termo: string): Promise<{ erro?: string; lista?: { nome: string; lat: number; lon: number }[] }> {
  const a = comoAtor(await exigirUsuario());
  try {
    return { lista: (await enderecosParaSede(a, termo)).map((x) => ({ nome: x.nome, lat: x.latitude, lon: x.longitude })) };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
}

export async function acaoRota(obraId: string) {
  const a = comoAtor(await exigirUsuario());
  let erro: string | undefined;
  let rota: Rota | undefined;
  let corredor: Local[] = [];
  try {
    const { corredor: c, ...r } = await rotaDaObra(a, obraId);
    rota = r; corredor = c ?? [];
  } catch (e) {
    if (e instanceof SemPermissao) return { erro: e.message };
    if (!(e instanceof ErroDeRegra)) throw e;
    erro = e.message;
  }
  // Sem rota, os postos ainda servem para o preço: vêm pelos municípios da sede e da obra.
  try {
    const postos = await postosDaObra(a, obraId, corredor);
    return rota ? { rota, postos } : { erro, postos };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: erro ?? e.message };
    throw e;
  }
}

export async function acaoPostos(obraId: string) {
  const a = comoAtor(await exigirUsuario());
  try {
    return { postos: await postosDaObra(a, obraId) };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { postos: [] as PostoAnp[] };
    throw e;
  }
}
