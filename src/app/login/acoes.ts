"use server";

import { redirect } from "next/navigation";
import { entrar, sair } from "@/servicos/auth";
<<<<<<< HEAD
import { apagarCookieEtapa2, apagarCookieSessao, gravarCookieEtapa2, gravarCookieSessao, tokenAtual, tokenEtapa2, usuarioAtual } from "@/lib/sessao";
import { abrirEntradaPendente, concluirEntradaComCodigo } from "@/servicos/segundo-fator";
=======
import { apagarCookieSessao, gravarCookieSessao, tokenAtual, usuarioAtual } from "@/lib/sessao";
>>>>>>> origin/claude/project-thread-yp1zxs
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
<<<<<<< HEAD
  if (!r.ok && r.motivo === "codigo") {
    // Senha certa em conta com duas etapas: a entrada só é anotada depois do código.
    const pendente = await abrirEntradaPendente(r.usuarioId);
    await gravarCookieEtapa2(pendente.token, pendente.expiraEm);
    redirect("/login/codigo");
  }
=======
>>>>>>> origin/claude/project-thread-yp1zxs
  const { bloqueio } = await anotarEntrada("sistema", email, rede, r.ok ? "ok" : r.motivo);
  if (!r.ok) {
    const mensagens = {
      credenciais: "E-mail ou senha incorretos.",
      bloqueado: AVISO_BLOQUEIO,
      inativo: "Acesso inativo. Fale com o administrador.",
    };
<<<<<<< HEAD
    return { erro: bloqueio ? AVISO_BLOQUEIO : mensagens[r.motivo as keyof typeof mensagens], email };
=======
    return { erro: bloqueio ? AVISO_BLOQUEIO : mensagens[r.motivo], email };
>>>>>>> origin/claude/project-thread-yp1zxs
  }
  await gravarCookieSessao(r.token, r.expiraEm);
  redirect("/inicio");
}

export type EstadoCodigo = { erro?: string };

/** Segunda etapa: confere o código do aplicativo autenticador. */
export async function acaoConferirCodigo(_anterior: EstadoCodigo, form: FormData): Promise<EstadoCodigo> {
  const { rede, travada } = await entradaTravada("sistema");
  if (travada) return { erro: AVISO_MUITAS_TENTATIVAS };
  const r = await concluirEntradaComCodigo(await tokenEtapa2(), String(form.get("codigo") ?? ""));
  if (!r.ok) {
    if (r.email) await anotarEntrada("sistema", r.email, rede, "credenciais");
    if (r.motivo === "expirada") {
      await apagarCookieEtapa2();
      redirect("/login?perfil=contratante&codigo=expirado");
    }
    return { erro: "Código incorreto. Confira o código que aparece agora no aplicativo." };
  }
  await anotarEntrada("sistema", r.email, rede, "ok");
  await apagarCookieEtapa2();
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
