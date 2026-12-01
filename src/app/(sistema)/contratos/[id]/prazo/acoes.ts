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
  const dias = inteiro(f, "diasSolicitados") ?? 0;
  return executar(contratoId, () => solicitarPrazo(a, contratoId, {
    diasSolicitados: dias, justificativa: t(f, "justificativa"), atividadeId: t(f, "atividadeId") || null, diasParados: inteiro(f, "diasParados"),
    ocorrencias: t(f, "ocorrencias").split(",").filter(Boolean),
  }), `Pedido de ${dias} ${dias === 1 ? "dia" : "dias"} registrado e encaminhado para análise de quem assina aditivos.`);
}

export async function acaoDecidirPrazo(contratoId: string, pedidoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  const deferir = t(f, "decisao") === "deferir";
  return executar(contratoId, () => decidirPrazo(a, pedidoId, { deferir, diasConcedidos: inteiro(f, "diasConcedidos"), parecer: t(f, "parecer"), documento: t(f, "documento") || null }),
    deferir ? "Pedido deferido. O prazo do contrato muda quando o aditivo de prazo for assinado." : "Pedido indeferido. O prazo do contrato continua o mesmo.");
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
