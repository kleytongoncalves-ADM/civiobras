"use server";

import { consultarCep } from "@/servicos/receita";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { apagarCookieFornecedor, exigirFornecedor, fornecedorAtual, gravarCookieFornecedor, tokenFornecedor } from "@/lib/sessao";
import type { DadosProposta } from "@/servicos/cotacoes";
import {
  adicionarExperiencia, cadastrarFornecedor, dadosPublicosDoCnpj, declinarNaArea, EmpresaJaCadastrada, entrarFornecedor, enviarPropostaNaArea, marcarLidas, removerExperiencia,
  anexarNaArea, sairFornecedor, salvarAvisos, salvarDadosDaEmpresa, salvarRascunhoNaArea, situacaoDoCnpj, trocarSenhaFornecedor,
  alterarUsuarioDaEmpresa, criarNovaSenha, criarUsuarioDaEmpresa, pedirNovaSenha, redefinirSenhaDoUsuario,
} from "@/servicos/fornecedores";
import { abrirConversaDoConvite, enviarMensagemFornecedor } from "@/servicos/comunicacao";
import { anotarEntrada, AVISO_BLOQUEIO, AVISO_MUITAS_TENTATIVAS, entradaTravada, redeDaRequisicao } from "@/lib/protecao-entrada";
import { DadosInvalidos } from "@/servicos/obras";
import { enviarPropostaPeloPortal } from "@/servicos/portal-selecao";
import { moeda } from "@/lib/formato";
import { pedidosDemais, registrarAcesso } from "@/servicos/registro-acesso";

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

const rede = redeDaRequisicao;

/** Só volta para páginas do próprio sistema que o fornecedor usa. */
function destinoSeguro(v: string) {
  return /^\/(cotacao|convite)\/[A-Za-z0-9_-]{40,50}$/.test(v) || /^\/fornecedor(\/[A-Za-z0-9/_-]*)?$/.test(v) ? v : "/fornecedor";
}

export type EstadoEntrada = { erro?: string; email?: string };

export async function acaoEntrarFornecedor(_: EstadoEntrada, f: FormData): Promise<EstadoEntrada> {
  const email = t(f, "email");
  const senha = String(f.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe o e-mail e a senha.", email };
  const { rede: origem, travada } = await entradaTravada("fornecedor");
  if (travada) return { erro: AVISO_MUITAS_TENTATIVAS, email };
  const r = await entrarFornecedor(email, senha);
  const { bloqueio } = await anotarEntrada("fornecedor", email, origem, r.ok ? "ok" : r.motivo);
  if (!r.ok) {
    const m = { credenciais: "E-mail ou senha incorretos.", bloqueado: AVISO_BLOQUEIO, inativo: "Acesso inativo." };
    return { erro: bloqueio ? AVISO_BLOQUEIO : m[r.motivo], email };
  }
  await gravarCookieFornecedor(r.token, r.expiraEm);
  redirect(destinoSeguro(t(f, "voltar")));
}

export type EstadoCadastro = { erros?: Record<string, string>; erro?: string; jaTem?: string; valores?: Record<string, string> };

export async function acaoCadastrarFornecedor(_: EstadoCadastro, f: FormData): Promise<EstadoCadastro> {
  const campos = ["tipo", "documento", "nome", "razaoSocial", "cpf", "telefone", "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "email"] as const;
  const valores = Object.fromEntries(campos.map((k) => [k, t(f, k)])) as Record<(typeof campos)[number], string>;
  let sessao;
  const origem = await rede();
  if (await pedidosDemais("fornecedor", origem)) return { erro: AVISO_MUITAS_TENTATIVAS, valores };
  try {
    sessao = await cadastrarFornecedor({
      ...valores, tipo: valores.tipo === "fisica" ? "fisica" : "juridica",
      senha: String(f.get("senha") ?? ""), repetirSenha: String(f.get("repetirSenha") ?? ""),
    }, origem);
    await registrarAcesso("fornecedor", "cadastro", { email: valores.email, rede: origem });
  } catch (e) {
    if (e instanceof DadosInvalidos) return { erros: e.erros, valores };
    if (e instanceof EmpresaJaCadastrada) return { jaTem: "", valores };
    if (e instanceof ErroDeRegra) return { erro: e.message, valores };
    throw e;
  }
  await gravarCookieFornecedor(sessao.token, sessao.expiraEm);
  redirect(destinoSeguro(t(f, "voltar")));
}

/**
 * Diz se o CPF ou CNPJ está livre e, no CNPJ, traz os dados públicos da Receita para preencher o formulário.
 * O e-mail de quem já tem cadastro não é mostrado a quem não entrou.
 */
export async function acaoConferirCnpj(documento: string): Promise<{ livre: boolean; receita?: Awaited<ReturnType<typeof dadosPublicosDoCnpj>> }> {
  const d = documento.replace(/\D/g, "");
  if (d.length !== 14 && d.length !== 11) return { livre: true };
  if (await pedidosDemais("fornecedor", await rede())) return { livre: true };
  const s = await situacaoDoCnpj(d);
  if (!s.livre || d.length !== 14) return { livre: s.livre };
  return { livre: true, receita: await dadosPublicosDoCnpj(d) };
}

/** Endereço pelo CEP (logradouro, bairro, cidade e UF). */
export async function acaoBuscarCep(cep: string) {
  return consultarCep(cep);
}

export async function acaoSairFornecedor() {
  const atual = await fornecedorAtual();
  if (atual) await registrarAcesso("fornecedor", "saida", { email: atual.email, rede: await rede() });
  await sairFornecedor(await tokenFornecedor());
  await apagarCookieFornecedor();
  redirect("/login?perfil=fornecedor");
}

// ---------------------------------------------------------------------------
// Resposta da cotação dentro da área
// ---------------------------------------------------------------------------
type Retorno = { erro?: string; ok?: string };

async function executar(fn: () => Promise<unknown>, caminho?: string): Promise<Retorno> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    if (e instanceof DadosInvalidos) return { erro: Object.values(e.erros)[0] };
    throw e;
  }
  if (caminho) revalidatePath(caminho);
  return {};
}

export async function acaoSalvarNaArea(conviteId: string, d: DadosProposta): Promise<Retorno> {
  const f = await exigirFornecedor();
  return executar(() => salvarRascunhoNaArea(f, conviteId, d));
}

export async function acaoEnviarNaArea(conviteId: string, d: DadosProposta): Promise<Retorno> {
  const f = await exigirFornecedor();
  const r = await rede();
  return executar(() => enviarPropostaNaArea(f, conviteId, d, r), "/fornecedor");
}

export async function acaoAnexarNaArea(conviteId: string, _: { erro?: string; ok?: string }, form: FormData): Promise<{ erro?: string; ok?: string }> {
  const f = await exigirFornecedor();
  const a = form.get("arquivo");
  const arquivo = a instanceof File && a.size ? { nome: a.name, conteudo: Buffer.from(await a.arrayBuffer()) } : { nome: "", conteudo: Buffer.alloc(0) };
  try {
    const r = await anexarNaArea(f, conviteId, arquivo, t(form, "descricao") || null);
    revalidatePath(`/fornecedor/cotacoes/${conviteId}`);
    return { ok: `${r.nome} anexado à sua proposta. A equipe que pediu a cotação já vê o arquivo.` };
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
}

export async function acaoDeclinarNaArea(conviteId: string, motivo: string): Promise<Retorno> {
  const f = await exigirFornecedor();
  const r = await rede();
  return executar(() => declinarNaArea(f, conviteId, motivo, r), "/fornecedor");
}

// ---------------------------------------------------------------------------
// Mensagens e Minha empresa
// ---------------------------------------------------------------------------
export async function acaoMarcarLidas(): Promise<void> {
  const f = await exigirFornecedor();
  await marcarLidas(f);
  revalidatePath("/fornecedor", "layout");
}

export type Estado = { erro?: string; ok?: string; erros?: Record<string, string> };

async function formulario(fn: () => Promise<unknown>, ok: string): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof DadosInvalidos) return { erros: e.erros, erro: Object.values(e.erros)[0] };
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
  revalidatePath("/fornecedor", "layout");
  return { ok };
}

export async function acaoSalvarEmpresa(_: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => salvarDadosDaEmpresa(forn, {
    razaoSocial: t(f, "razaoSocial"), nomeFantasia: t(f, "nomeFantasia"), telefone: t(f, "telefone"), cidade: t(f, "cidade"), uf: t(f, "uf"), nome: t(f, "nome"), email: t(f, "email"),
  }), "Dados salvos.");
}

export async function acaoSalvarAvisos(_: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => salvarAvisos(forn, {
    avisosEmail: f.get("avisosEmail") === "on", avisosWhatsapp: f.get("avisosWhatsapp") === "on", whatsapp: t(f, "whatsapp"), autorizo: f.get("autorizo") === "on",
  }), "Avisos salvos.");
}

export async function acaoTrocarSenhaFornecedor(_: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  if (String(f.get("nova") ?? "") !== String(f.get("confirmar") ?? "")) return { erro: "A confirmação não confere com a nova senha." };
  const r = await formulario(() => trocarSenhaFornecedor(forn, String(f.get("atual") ?? ""), String(f.get("nova") ?? "")), "Senha alterada.");
  if (r.ok) await registrarAcesso("fornecedor", "senha_trocada", { email: forn.email, rede: await rede() });
  return r;
}

export async function acaoAdicionarExperiencia(_: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => adicionarExperiencia(forn, {
    cliente: t(f, "cliente"), cidade: t(f, "cidade"), uf: t(f, "uf"), servico: t(f, "servico"), ano: t(f, "ano"), quantidade: t(f, "quantidade"),
  }), "Experiência incluída.");
}

export async function acaoRemoverExperiencia(id: string): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => removerExperiencia(forn, id), "");
}

// ---------------------------------------------------------------------------
// Usuários da empresa
// ---------------------------------------------------------------------------
export async function acaoCriarUsuario(_: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => criarUsuarioDaEmpresa(forn, {
    nome: t(f, "nome"), email: t(f, "email"), cargo: t(f, "cargo"), papel: t(f, "papel"), senha: String(f.get("senha") ?? ""),
  }), "Usuário criado. Passe o e-mail e a senha para a pessoa; ela pode trocar a senha depois de entrar.");
}

export async function acaoAlterarUsuario(id: string, _: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => alterarUsuarioDaEmpresa(forn, id, { cargo: t(f, "cargo"), papel: t(f, "papel"), ativo: f.get("ativo") === "on" }), "Usuário atualizado.");
}

export async function acaoSenhaDoUsuario(id: string, _: Estado, f: FormData): Promise<Estado> {
  const forn = await exigirFornecedor();
  return formulario(() => redefinirSenhaDoUsuario(forn, id, String(f.get("senha") ?? "")), "Senha definida.");
}

// ---------------------------------------------------------------------------
// Esqueci minha senha
// ---------------------------------------------------------------------------
export async function acaoPedirNovaSenha(_: Estado, f: FormData): Promise<Estado> {
  const email = t(f, "email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erro: "Informe o e-mail de acesso." };
  const origem = await rede();
  if (await pedidosDemais("fornecedor", origem)) return { erro: AVISO_MUITAS_TENTATIVAS };
  await registrarAcesso("fornecedor", "senha_pedida", { email, rede: origem });
  try {
    await pedirNovaSenha(email, origem);
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
  return { ok: "Se o e-mail tiver acesso, enviamos o link para criar uma nova senha. Ele vale por 1 hora." };
}

export async function acaoCriarNovaSenha(token: string, _: Estado, f: FormData): Promise<Estado> {
  const nova = String(f.get("nova") ?? "");
  if (nova !== String(f.get("confirmar") ?? "")) return { erro: "A confirmação não confere com a nova senha." };
  try {
    await criarNovaSenha(token, nova);
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
  await registrarAcesso("fornecedor", "senha_redefinida", { rede: await rede() });
  redirect("/login?perfil=fornecedor&senha=nova");
}

// ---------------------------------------------------------------------------
// Conversas
// ---------------------------------------------------------------------------
export async function acaoMensagemFornecedor(conversaId: string, texto: string): Promise<Retorno> {
  const f = await exigirFornecedor();
  return executar(() => enviarMensagemFornecedor(f, conversaId, texto), `/fornecedor/conversas/${conversaId}`);
}

export async function acaoConversarComOrgao(conviteId: string): Promise<Retorno> {
  const f = await exigirFornecedor();
  let id: string;
  try {
    id = await abrirConversaDoConvite(f, conviteId);
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
  redirect(`/fornecedor/conversas/${id}`);
}

// ---------------------------------------------------------------------------
// Seleção de obra: proposta da própria empresa
// ---------------------------------------------------------------------------
export async function acaoEnviarPropostaDaSelecao(conviteId: string, _: Estado, f: FormData): Promise<Estado> {
  const quem = await exigirFornecedor();
  const precos: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("p_")) precos[k.slice(2)] = String(v);
  try {
    const r = await enviarPropostaPeloPortal(quem, conviteId, {
      forma: t(f, "forma"), desconto: t(f, "desconto"), precos, prazoDias: t(f, "prazoDias"), validade: t(f, "validade"), observacao: t(f, "observacao"),
    });
    revalidatePath("/fornecedor", "layout");
    return { ok: `Proposta enviada: ${moeda(r.valor)}.` };
  } catch (e) {
    if (e instanceof ErroDeRegra) return { erro: e.message };
    throw e;
  }
}
