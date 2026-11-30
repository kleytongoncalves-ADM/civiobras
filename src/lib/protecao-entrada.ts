import "server-only";
import { headers } from "next/headers";
import { emailComMuitasRecusas, redeTravada, registrarAcesso, type AreaDeAcesso } from "@/servicos/registro-acesso";

export const AVISO_MUITAS_TENTATIVAS = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
export const AVISO_BLOQUEIO = "Acesso bloqueado por 15 minutos após várias tentativas.";

/** Endereço de rede de quem fez a requisição, como o Netlify informa. */
export async function redeDaRequisicao(): Promise<string | null> {
  const h = await headers();
  return (h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || null;
}

/** Antes de conferir a senha: a rede já passou do limite de recusas? */
export async function entradaTravada(area: AreaDeAcesso): Promise<{ rede: string | null; travada: boolean }> {
  const rede = await redeDaRequisicao();
  return { rede, travada: await redeTravada(area, rede) };
}

/**
 * Depois de conferir a senha: anota o resultado e diz se o aviso deve ser o de bloqueio.
 * O aviso de bloqueio aparece igual para e-mail com e sem cadastro.
 */
export async function anotarEntrada(area: AreaDeAcesso, email: string, rede: string | null, motivo: "ok" | "credenciais" | "bloqueado" | "inativo"): Promise<{ bloqueio: boolean }> {
  if (motivo === "ok") {
    await registrarAcesso(area, "entrada", { email, rede });
    return { bloqueio: false };
  }
  await registrarAcesso(area, "entrada_recusada", { email, rede });
  if (motivo === "bloqueado") return { bloqueio: true };
  return { bloqueio: motivo === "credenciais" && (await emailComMuitasRecusas(area, email)) };
}
