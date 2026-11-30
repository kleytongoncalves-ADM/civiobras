"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { decidirPrazo, prepararAditivoDePrazo, solicitarPrazo } from "@/servicos/prazos";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const inteiro = (f: FormData, k: string) => (t(f, k) === "" ? null : Number(t(f, k)));

async function executar(contratoId: string, fn: () => Promise<unknown>, ok: string): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath(`/contratos/${contratoId}/prazo`);
  return { ok };
}

export async function acaoSolicitarPrazo(contratoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(contratoId, () => solicitarPrazo(a, contratoId, {
    diasSolicitados: inteiro(f, "diasSolicitados") ?? 0, justificativa: t(f, "justificativa"), atividadeId: t(f, "atividadeId") || null, diasParados: inteiro(f, "diasParados"),
  }), "Pedido registrado.");
}

export async function acaoDecidirPrazo(contratoId: string, pedidoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  const deferir = t(f, "decisao") === "deferir";
  return executar(contratoId, () => decidirPrazo(a, pedidoId, { deferir, diasConcedidos: inteiro(f, "diasConcedidos"), parecer: t(f, "parecer") }),
    deferir ? "Pedido deferido." : "Pedido indeferido.");
}

export async function acaoPrepararAditivo(contratoId: string, pedidoId: string): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  let id: string;
  try {
    id = await prepararAditivoDePrazo(a, pedidoId);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath(`/contratos/${contratoId}`, "layout");
  redirect(`/aditivos/${id}`);
}
