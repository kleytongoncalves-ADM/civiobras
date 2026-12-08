"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { abrirOrdemServico, andamentoOrdemServico, editarOrdemServico, type DadosOS } from "@/servicos/ordens-servico";

export type Estado = { erro?: string; ok?: string };

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const dados = (f: FormData): DadosOS => ({
  tipo: texto(f, "tipo"), titulo: texto(f, "titulo"), descricao: texto(f, "descricao"), solicitante: texto(f, "solicitante"),
  imovelId: texto(f, "imovelId") || null, obraId: texto(f, "obraId") || null, contratoId: texto(f, "contratoId") || null,
  veiculoId: texto(f, "veiculoId") || null, responsavelId: texto(f, "responsavelId") || null, prazo: texto(f, "prazo"), prioridade: texto(f, "prioridade"),
});
function falha(e: unknown): Estado {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}
const revalidar = () => {
  revalidatePath("/ordens-servico", "layout");
  revalidatePath("/imoveis", "layout");
};

export async function acaoAbrirOS(_: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  let id: string;
  try { id = await abrirOrdemServico(ator, dados(f)); } catch (e) { return falha(e); }
  revalidar();
  redirect(`/ordens-servico/${id}`);
}

export async function acaoEditarOS(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try { await editarOrdemServico(ator, id, dados(f)); } catch (e) { return falha(e); }
  revalidar();
  return { ok: "Ordem de serviço atualizada." };
}

export async function acaoAndamentoOS(id: string, acao: "iniciar" | "concluir" | "cancelar" | "reabrir", _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try { await andamentoOrdemServico(ator, id, acao, texto(f, "texto")); } catch (e) { return falha(e); }
  revalidar();
  const ok = { iniciar: "Ordem de serviço em andamento.", concluir: "Ordem de serviço concluída.", cancelar: "Ordem de serviço cancelada.", reabrir: "Ordem de serviço reaberta." };
  return { ok: ok[acao] };
}
