"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { incluirServico, lerTrechos, removerServico, resolverConflito, salvarTrechos, type NovoServico } from "@/servicos/roteiro-orcamento";

type Estado = { erro?: string; ok?: string };
const ator = async () => comoAtor(await exigirUsuario());
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function falha(e: unknown): Estado {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}

export async function acaoSalvarTrechos(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ids = f.getAll("trecho_id").map(String), nomes = f.getAll("trecho_nome").map(String);
  const comps = f.getAll("trecho_comprimento").map(String), largs = f.getAll("trecho_largura").map(String);
  try {
    const trechos = lerTrechos(nomes.map((nome, i) => ({ id: ids[i], nome, comprimento: comps[i], largura: largs[i] })));
    await salvarTrechos(await ator(), id, trechos);
  } catch (e) { return falha(e); }
  revalidatePath(`/orcamentos/${id}`, "layout");
  return { ok: "Trechos salvos." };
}

export async function acaoIncluirServicoTrecho(id: string, _: Estado, f: FormData): Promise<Estado> {
  let r: { servicoId: string };
  try {
    const dados = JSON.parse(t(f, "dados") || "{}") as NovoServico;
    if (!dados || typeof dados.item !== "string" || !Array.isArray(dados.linhas)) throw new ErroDeRegra("Escolha o serviço e informe as medidas.");
    r = await incluirServico(await ator(), id, dados);
  } catch (e) {
    if (e instanceof SyntaxError) return { erro: "Não foi possível ler as medidas. Recarregue a página." };
    return falha(e);
  }
  revalidatePath(`/orcamentos/${id}`, "layout");
  const volta = t(f, "voltar");
  redirect(`${volta.startsWith(`/orcamentos/${id}/montar`) ? volta : `/orcamentos/${id}/montar`}${volta.includes("?") ? "&" : "?"}incluido=${r.servicoId}#incluidos`);
}

export async function acaoRemoverServicoTrecho(id: string, servicoId: string, _: Estado, f: FormData): Promise<Estado> {
  void f;
  try { await removerServico(await ator(), id, servicoId); } catch (e) { return falha(e); }
  revalidatePath(`/orcamentos/${id}`, "layout");
  return { ok: "Serviço retirado do orçamento." };
}

export async function acaoConflitoTrecho(id: string, chave: string, _: Estado, f: FormData): Promise<Estado> {
  const manter = t(f, "manter") === "planilha" ? "planilha" : "calculada";
  try { await resolverConflito(await ator(), id, chave, manter); } catch (e) { return falha(e); }
  revalidatePath(`/orcamentos/${id}`, "layout");
  return { ok: manter === "planilha" ? "Mantida a quantidade da planilha." : "Aplicada a conta por trecho." };
}
