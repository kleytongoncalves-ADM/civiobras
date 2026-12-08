"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { apagarCookiePlataforma, donoAtual, exigirDono, gravarCookiePlataforma, tokenPlataforma } from "@/lib/sessao";
import { anotarEntrada, AVISO_BLOQUEIO, AVISO_MUITAS_TENTATIVAS, entradaTravada, redeDaRequisicao } from "@/lib/protecao-entrada";
import { DadosInvalidos } from "@/servicos/obras";
import { registrarAcesso } from "@/servicos/registro-acesso";
import {
  alterarEmpresa, alterarFuncionario, criarEmpresa, criarFuncionario, definirEmpresaAtiva, definirFuncionarioAtivo,
  entrarPlataforma, redefinirSenha, sairPlataforma, trocarSenhaDono,
} from "@/servicos/plataforma";
import { prepararDemonstracaoCrea } from "@/servicos/demonstracao-crea";
import { validarGrupo } from "@/servicos/matriz-classificacao";
import { SemPermissao } from "@/servicos/permissoes";
import type { Estado } from "../(sistema)/obras/acoes";

export type EstadoEntrada = { erro?: string; email?: string };

export async function acaoEntrarPlataforma(_anterior: EstadoEntrada, f: FormData): Promise<EstadoEntrada> {
  const email = String(f.get("email") ?? "");
  const senha = String(f.get("senha") ?? "");
  if (!email.trim() || !senha) return { erro: "Informe o e-mail e a senha.", email };
  const { rede, travada } = await entradaTravada("plataforma");
  if (travada) return { erro: AVISO_MUITAS_TENTATIVAS, email };
  const r = await entrarPlataforma(email, senha);
  const { bloqueio } = await anotarEntrada("plataforma", email, rede, r.ok ? "ok" : r.motivo);
  if (!r.ok) return { erro: bloqueio ? AVISO_BLOQUEIO : "E-mail ou senha incorretos.", email };
  await gravarCookiePlataforma(r.token, r.expiraEm);
  redirect("/plataforma");
}

export async function acaoSairPlataforma() {
  const d = await donoAtual();
  if (d) await registrarAcesso("plataforma", "saida", { email: d.email, rede: await redeDaRequisicao() });
  await sairPlataforma(await tokenPlataforma());
  await apagarCookiePlataforma();
  redirect("/plataforma/entrar");
}

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function falha(e: unknown, valores?: Record<string, string>): Estado {
  if (e instanceof DadosInvalidos) return { erros: e.erros, valores };
  if (e instanceof ErroDeRegra) return { erro: e.message, valores };
  throw e;
}

const dadosEmpresa = (f: FormData) => ({ nome: t(f, "nome"), cnpj: t(f, "cnpj"), esfera: t(f, "esfera"), uf: t(f, "uf"), municipio: t(f, "municipio") });

export async function acaoCriarEmpresa(_anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  const d = dadosEmpresa(f);
  let id: string;
  try {
    id = await criarEmpresa(dono, d);
  } catch (e) {
    return falha(e, d);
  }
  revalidatePath("/plataforma");
  redirect(`/plataforma/empresas/${id}`);
}

export async function acaoAlterarEmpresa(id: string, _anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  const d = dadosEmpresa(f);
  try {
    await alterarEmpresa(dono, id, d);
  } catch (e) {
    return falha(e, d);
  }
  revalidatePath("/plataforma", "layout");
  return { ok: "Salvo." };
}

export async function acaoEmpresaAtiva(id: string, ativo: boolean): Promise<Estado> {
  const dono = await exigirDono();
  try {
    await definirEmpresaAtiva(dono, id, ativo);
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/plataforma", "layout");
  return {};
}

const dadosFuncionario = (f: FormData) => ({
  nome: t(f, "nome"), email: t(f, "email"), perfil: t(f, "perfil"), registroProfissional: t(f, "registroProfissional"),
  administrador: f.get("administrador") === "on",
});

export async function acaoCriarFuncionario(orgaoId: string, _anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  const d = dadosFuncionario(f);
  // A senha nunca volta para a tela.
  const valores = { nome: d.nome, email: d.email, perfil: d.perfil, registroProfissional: d.registroProfissional };
  try {
    await criarFuncionario(dono, orgaoId, { ...d, senha: String(f.get("senha") ?? "") });
  } catch (e) {
    return falha(e, valores);
  }
  revalidatePath("/plataforma", "layout");
  return { ok: `${d.nome} cadastrado.` };
}

export async function acaoAlterarFuncionario(orgaoId: string, usuarioId: string, _anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  const d = dadosFuncionario(f);
  try {
    await alterarFuncionario(dono, orgaoId, usuarioId, d);
  } catch (e) {
    return falha(e, { nome: d.nome, email: d.email, perfil: d.perfil, registroProfissional: d.registroProfissional });
  }
  revalidatePath("/plataforma", "layout");
  return { ok: "Salvo." };
}

export async function acaoFuncionarioAtivo(orgaoId: string, usuarioId: string, ativo: boolean): Promise<Estado> {
  const dono = await exigirDono();
  try {
    await definirFuncionarioAtivo(dono, orgaoId, usuarioId, ativo);
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/plataforma", "layout");
  return {};
}

export async function acaoRedefinirSenha(orgaoId: string, usuarioId: string, _anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  try {
    await redefinirSenha(dono, orgaoId, usuarioId, String(f.get("senha") ?? ""));
  } catch (e) {
    return falha(e);
  }
  return { ok: "Senha alterada." };
}

export async function acaoTrocarMinhaSenha(_anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  const nova = String(f.get("nova") ?? "");
  if (nova !== String(f.get("nova2") ?? "")) return { erro: "As senhas não conferem.", erros: { nova2: "As senhas não conferem." } };
  try {
    await trocarSenhaDono(dono, String(f.get("atual") ?? ""), nova, await tokenPlataforma());
  } catch (e) {
    return falha(e);
  }
  await registrarAcesso("plataforma", "senha_trocada", { email: dono.email, rede: await redeDaRequisicao() });
  return { ok: "Senha alterada." };
}

/** Leva a obra de demonstração do CREA até a execução, com dados fictícios. Só o dono da plataforma aciona. */
export async function acaoPrepararDemonstracao(orgaoId: string, _: { erro?: string; ok?: string }): Promise<{ erro?: string; ok?: string }> {
  await exigirDono();
  try {
    const passos = await prepararDemonstracaoCrea(orgaoId);
    const feitos = passos.filter((p) => p.feito).length;
    revalidatePath(`/plataforma/empresas/${orgaoId}`);
    return { ok: feitos ? `Obra de demonstração preparada: ${feitos} ${feitos === 1 ? "passo feito" : "passos feitos"} agora.` : "A obra de demonstração já estava completa." };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof DadosInvalidos || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
}

export async function acaoMarcarErro(f: FormData) {
  await exigirDono();
  const id = Number(f.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  const { marcarErroResolvido } = await import("@/servicos/erros");
  await marcarErroResolvido(id, f.get("resolvido") === "sim");
  revalidatePath("/plataforma/erros");
}

/** Confirma a classe de um grupo publicado no SINAPI, SICRO ou SCO (vazio volta o grupo para revisão). */
export async function acaoValidarGrupo(fonte: string, grupo: string, _anterior: Estado, f: FormData): Promise<Estado> {
  const dono = await exigirDono();
  const classe = String(f.get("classe") ?? "").trim() || null;
  try {
    await validarGrupo(dono, fonte, grupo, classe);
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
  revalidatePath("/plataforma/classificacao");
  revalidatePath("/precos", "layout");
  return { ok: classe ? `Classe ${classe} confirmada.` : "Grupo voltou para revisão." };
}
