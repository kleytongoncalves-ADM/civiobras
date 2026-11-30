import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { usuarioDaSessao, type UsuarioLogado } from "@/servicos/auth";
import type { Ator } from "@/servicos/obras";
import { donoDaSessao, type Dono } from "@/servicos/plataforma";
import { fornecedorDaSessao, type Fornecedor } from "@/servicos/fornecedores";

export const COOKIE_SESSAO = "civiobra_sessao";

export async function gravarCookieSessao(token: string, expiraEm: Date) {
  (await cookies()).set(COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiraEm,
  });
}

/** Guarda, por 5 minutos, a entrada que espera o código da segunda etapa. */
export const COOKIE_ETAPA2 = "civiobra_etapa2";

export async function gravarCookieEtapa2(token: string, expiraEm: Date) {
  (await cookies()).set(COOKIE_ETAPA2, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/login", expires: expiraEm });
}

export async function tokenEtapa2() {
  return (await cookies()).get(COOKIE_ETAPA2)?.value;
}

export async function apagarCookieEtapa2() {
  (await cookies()).set(COOKIE_ETAPA2, "", { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/login", maxAge: 0 });
}

export async function apagarCookieSessao() {
  (await cookies()).delete(COOKIE_SESSAO);
}

export async function tokenAtual() {
  return (await cookies()).get(COOKIE_SESSAO)?.value;
}

/** Usuário da requisição, lido uma vez por renderização. */
export const usuarioAtual = cache(async (): Promise<UsuarioLogado | null> => usuarioDaSessao(await tokenAtual()));

/** Garante que há alguém logado. Sem sessão válida, manda para o login. */
export async function exigirUsuario(): Promise<UsuarioLogado> {
  const u = await usuarioAtual();
  if (!u) redirect("/login");
  return u;
}

export function comoAtor(u: UsuarioLogado): Ator {
  return { id: u.id, orgaoId: u.orgaoId, perfil: u.perfil, administrador: u.administrador };
}

// ---------------------------------------------------------------------------
// Sessão da administração da plataforma (/plataforma), separada da do sistema.
// ---------------------------------------------------------------------------

export const COOKIE_PLATAFORMA = "civiobra_plataforma";

export async function gravarCookiePlataforma(token: string, expiraEm: Date) {
  (await cookies()).set(COOKIE_PLATAFORMA, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiraEm,
  });
}

export async function apagarCookiePlataforma() {
  (await cookies()).delete(COOKIE_PLATAFORMA);
}

export async function tokenPlataforma() {
  return (await cookies()).get(COOKIE_PLATAFORMA)?.value;
}

export const donoAtual = cache(async (): Promise<Dono | null> => donoDaSessao(await tokenPlataforma()));

/** Garante que quem está na área da plataforma é o dono. Sem sessão, manda para o login dela. */
export async function exigirDono(): Promise<Dono> {
  const d = await donoAtual();
  if (!d) redirect("/plataforma/entrar");
  return d;
}

// ---------------------------------------------------------------------------
// Sessão da área do fornecedor (/fornecedor), separada da do contratante.
// ---------------------------------------------------------------------------

export const COOKIE_FORNECEDOR = "civiobra_fornecedor";

export async function gravarCookieFornecedor(token: string, expiraEm: Date) {
  // "lax" para a sessão valer quando o fornecedor chega pelo link do e-mail.
  (await cookies()).set(COOKIE_FORNECEDOR, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiraEm,
  });
}

export async function apagarCookieFornecedor() {
  (await cookies()).delete(COOKIE_FORNECEDOR);
}

export async function tokenFornecedor() {
  return (await cookies()).get(COOKIE_FORNECEDOR)?.value;
}

export const fornecedorAtual = cache(async (): Promise<Fornecedor | null> => fornecedorDaSessao(await tokenFornecedor()));

/** Garante que quem está na área do fornecedor entrou. Sem sessão, manda para a entrada do fornecedor. */
export async function exigirFornecedor(): Promise<Fornecedor> {
  const f = await fornecedorAtual();
  if (!f) redirect("/login?perfil=fornecedor");
  return f;
}
