"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { criarImovel, editarImovel, ImovelInvalido, mudarSituacaoImovel, type DadosImovel, type TipoImovel } from "@/servicos/imoveis";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { consultarCep } from "@/servicos/receita";

export type Estado = { erro?: string; ok?: string; erros?: Record<string, string>; valores?: Record<string, string> };

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const coord = (f: FormData, k: string) => {
  const t = texto(f, k).replace(",", ".");
  return t === "" ? null : Number(t);
};

function falha(e: unknown, valores?: Record<string, string>): Estado {
  if (e instanceof ImovelInvalido) return { erro: "Confira os campos destacados.", erros: e.erros, valores };
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message, valores };
  throw e;
}

export async function acaoSalvarImovel(id: string | null, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const valores = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v)]));
  const dados: DadosImovel = {
    nome: texto(f, "nome"), tipo: texto(f, "tipo") as TipoImovel, codigo: texto(f, "codigo"),
    municipio: texto(f, "municipio"), uf: texto(f, "uf"), endereco: texto(f, "endereco"), cep: texto(f, "cep"),
    latitude: coord(f, "latitude"), longitude: coord(f, "longitude"), observacao: texto(f, "observacao"),
  };
  let destino = id;
  try {
    if (id) await editarImovel(ator, id, dados);
    else destino = await criarImovel(ator, dados);
  } catch (e) {
    return falha(e, valores);
  }
  revalidatePath("/imoveis", "layout");
  redirect(`/imoveis/${destino}`);
}

export async function acaoSituacaoImovel(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const para = texto(f, "situacao") === "inativo" ? "inativo" : "ativo";
  try {
    await mudarSituacaoImovel(ator, id, para);
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/imoveis", "layout");
  return { ok: para === "inativo" ? "Imóvel inativado. Obras, orçamentos e histórico continuam disponíveis." : "Imóvel reativado." };
}

/** Endereço pelo CEP (Correios, pela BrasilAPI) para preencher o cadastro. */
export async function acaoBuscarCep(cep: string) {
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "imovel.gerenciar")) return null;
  return consultarCep(cep);
}
