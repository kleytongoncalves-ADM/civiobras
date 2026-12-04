"use server";

import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import {
  aplicarImportacao, guardarDecisoes, guardarParteDoPdf, importacaoDoPrefixo, listarImportacoes, obterImportacao, pdfGuardavel, registrarImportacao, substituirLeitura,
  type DadosImportacao,
} from "@/servicos/plantas-importadas";

const ator = async () => comoAtor(await exigirUsuario());
type Ok = { erro?: string };
const ok = (): Ok => ({});
function falha(e: unknown): { erro: string } {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}

export async function acaoListarPlantas(estudoId: string) {
  try { return { lista: await listarImportacoes(await ator(), estudoId) }; } catch (e) { return falha(e); }
}

export async function acaoObterPlanta(id: string) {
  try { return { importacao: await obterImportacao(await ator(), id) }; } catch (e) { return falha(e); }
}

export async function acaoRegistrarPlanta(estudoId: string, dados: DadosImportacao) {
  try { return { ...(await registrarImportacao(await ator(), estudoId, dados)), guardarPdf: pdfGuardavel() }; } catch (e) { return falha(e); }
}

/** Recebe uma parte do PDF original (campo "parte" do formulário). */
export async function acaoGuardarPdf(id: string, parte: number, total: number, f: FormData) {
  const arquivo = f.get("parte");
  if (!(arquivo instanceof Blob)) return { erro: "Arquivo inválido." } as Ok;
  try { await guardarParteDoPdf(await ator(), id, parte, total, Buffer.from(await arquivo.arrayBuffer())); return ok(); } catch (e) { return falha(e); }
}

export async function acaoGuardarDecisoes(id: string, decisoes: unknown) {
  try { await guardarDecisoes(await ator(), id, decisoes); return ok(); } catch (e) { return falha(e); }
}

export async function acaoAplicarPlanta(id: string, revisao: number, decisoes: unknown) {
  try { return await aplicarImportacao(await ator(), id, { revisao, decisoes }); } catch (e) { return falha(e); }
}

export async function acaoOrigemDoElemento(estudoId: string, prefixo: string) {
  try { return { id: await importacaoDoPrefixo(await ator(), estudoId, prefixo) }; } catch (e) { return falha(e); }
}

export async function acaoSubstituirLeitura(id: string, leitura: unknown) {
  try { await substituirLeitura(await ator(), id, leitura); return ok(); } catch (e) { return falha(e); }
}
