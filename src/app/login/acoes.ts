"use server";

import { redirect } from "next/navigation";
import { entrar, sair } from "@/servicos/auth";
import { apagarCookieSessao, gravarCookieSessao, tokenAtual, usuarioAtual } from "@/lib/sessao";
import { anotarEntrada, AVISO_BLOQUEIO, AVISO_MUITAS_TENTATIVAS, entradaTravada, redeDaRequisicao } from "@/lib/protecao-entrada";
import { registrarAcesso } from "@/servicos/registro-acesso";

export type EstadoLogin = { erro?: string; email?: string };

export async function acaoEntrar(_anterior: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const email = String(form.get("email") ?? "");
  const senha = String(form.get("senha") ?? "");
  if (!email.trim() || !senha) return { erro: "Informe o e-mail e a senha.", email };
  const { rede, travada } = await entradaTravada("sistema");
  if (travada) return { erro: AVISO_MUITAS_TENTATIVAS, email };
  const r = await entrar(email, senha);
  const { bloqueio } = await anotarEntrada("sistema", email, rede, r.ok ? "ok" : r.motivo);
  if (!r.ok) {
    const mensagens = {
      credenciais: "E-mail ou senha incorretos.",
      bloqueado: AVISO_BLOQUEIO,
      inativo: "Acesso inativo. Fale com o administrador.",
    };
    return { erro: bloqueio ? AVISO_BLOQUEIO : mensagens[r.motivo], email };
  }
  await gravarCookieSessao(r.token, r.expiraEm);
  redirect("/inicio");
}

export async function acaoSair() {
  const u = await usuarioAtual();
  if (u) await registrarAcesso("sistema", "saida", { email: u.email, rede: await redeDaRequisicao() });
  await sair(await tokenAtual());
  await apagarCookieSessao();
  redirect("/login");
}
