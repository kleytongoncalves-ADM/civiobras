"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { criarVeiculo, editarVeiculo, encerrarLotacao, lotarVeiculo, VeiculoInvalido, type DadosVeiculo } from "@/servicos/veiculos";

export type Estado = { erro?: string; ok?: string; erros?: Record<string, string> };

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const dados = (f: FormData): DadosVeiculo => ({
  placa: texto(f, "placa"), tipo: texto(f, "tipo"), marca: texto(f, "marca"), modelo: texto(f, "modelo"),
  anoFabricacao: texto(f, "anoFabricacao"), anoModelo: texto(f, "anoModelo"), renavam: texto(f, "renavam"),
  patrimonio: texto(f, "patrimonio"), situacao: texto(f, "situacao") || null, observacao: texto(f, "observacao"),
});

function falha(e: unknown): Estado {
  if (e instanceof VeiculoInvalido) return { erro: e.message, erros: e.erros };
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}
const revalidar = (id?: string) => {
  revalidatePath("/veiculos", "layout");
  revalidatePath("/imoveis", "layout");
  if (id) revalidatePath(`/veiculos/${id}`);
};

export async function acaoCriarVeiculo(_: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  let id: string;
  const imovelId = texto(f, "imovelId") || null;
  try {
    id = await criarVeiculo(ator, { ...dados(f), imovelId, inicio: texto(f, "inicio"), responsavel: texto(f, "responsavel") });
  } catch (e) { return falha(e); }
  revalidar(id);
  const volta = texto(f, "voltar");
  redirect(volta.startsWith("/imoveis/") ? volta : `/veiculos?veiculo=${id}`);
}

export async function acaoEditarVeiculo(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try { await editarVeiculo(ator, id, dados(f)); } catch (e) { return falha(e); }
  revalidar(id);
  return { ok: "Veículo atualizado." };
}

export async function acaoLotarVeiculo(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try {
    await lotarVeiculo(ator, id, { imovelId: texto(f, "imovelId"), inicio: texto(f, "inicio"), responsavel: texto(f, "responsavel"), motivo: texto(f, "motivo") });
  } catch (e) { return falha(e); }
  revalidar(id);
  return { ok: "Lotação registrada." };
}

export async function acaoEncerrarLotacao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try { await encerrarLotacao(ator, id, texto(f, "fim")); } catch (e) { return falha(e); }
  revalidar(id);
  return { ok: "Lotação encerrada." };
}
