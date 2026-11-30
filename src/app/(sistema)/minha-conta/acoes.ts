"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { redeDaRequisicao } from "@/lib/protecao-entrada";
import { exigirUsuario, tokenAtual } from "@/lib/sessao";
import { registrarAcesso } from "@/servicos/registro-acesso";
import { ativarSegundoFator, desativarSegundoFator, trocarMinhaSenha } from "@/servicos/segundo-fator";

export type EstadoConta = { erro?: string; ok?: string };

async function tentar(fn: () => Promise<unknown>): Promise<EstadoConta | null> {
  try {
    await fn();
    return null;
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
}

export async function acaoTrocarMinhaSenha(_: EstadoConta, f: FormData): Promise<EstadoConta> {
  const u = await exigirUsuario();
  const nova = String(f.get("nova") ?? "");
  if (nova !== String(f.get("confirmar") ?? "")) return { erro: "A confirmação não confere com a nova senha." };
  const falha = await tentar(async () => trocarMinhaSenha(u, String(f.get("atual") ?? ""), nova, await tokenAtual()));
  if (falha) return falha;
  await registrarAcesso("sistema", "senha_trocada", { email: u.email, rede: await redeDaRequisicao() });
  return { ok: "Senha alterada. Os outros aparelhos em que você estava conectado foram desconectados." };
}

export async function acaoAtivarSegundaEtapa(_: EstadoConta, f: FormData): Promise<EstadoConta> {
  const u = await exigirUsuario();
  const falha = await tentar(() => ativarSegundoFator(u.id, String(f.get("codigo") ?? "")));
  if (falha) return falha;
  await registrarAcesso("sistema", "segunda_etapa_ativada", { email: u.email, rede: await redeDaRequisicao() });
  revalidatePath("/minha-conta");
  return { ok: "Verificação em duas etapas ligada. Na próxima entrada o sistema pede o código do aplicativo." };
}

export async function acaoDesativarSegundaEtapa(_: EstadoConta, f: FormData): Promise<EstadoConta> {
  const u = await exigirUsuario();
  const falha = await tentar(() => desativarSegundoFator(u.id, String(f.get("senha") ?? ""), String(f.get("codigo") ?? "")));
  if (falha) return falha;
  await registrarAcesso("sistema", "segunda_etapa_desativada", { email: u.email, rede: await redeDaRequisicao() });
  revalidatePath("/minha-conta");
  return { ok: "Verificação em duas etapas desligada." };
}
