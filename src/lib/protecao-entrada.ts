import "server-only";
import { headers } from "next/headers";
import { naCloudflare } from "@/lib/db";
import { emailComMuitasRecusas, redeTravada, registrarAcesso, type AreaDeAcesso } from "@/servicos/registro-acesso";

export const AVISO_MUITAS_TENTATIVAS = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
export const AVISO_BLOQUEIO = "Acesso bloqueado por 15 minutos após várias tentativas.";

/**
 * Endereço de rede de quem fez a requisição. Na Vercel, x-real-ip e x-forwarded-for são reescritos pela
 * própria plataforma; cabeçalhos de outra hospedagem (como x-nf-client-connection-ip) chegam como o
 * visitante mandou e por isso não são lidos.
 */
export async function redeDaRequisicao(): Promise<string | null> {
  return redeDosCabecalhos(await headers());
}

export function redeDosCabecalhos(h: Pick<Headers, "get">, cloudflare = naCloudflare()): string | null {
  // Na Cloudflare, só cf-connecting-ip é preenchido pela plataforma; os outros chegam como o visitante mandou.
  if (cloudflare) return (h.get("cf-connecting-ip") ?? "").trim() || null;
  return (h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || null;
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
