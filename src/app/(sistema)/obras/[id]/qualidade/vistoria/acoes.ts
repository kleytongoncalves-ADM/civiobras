"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { ErroDeArmazenamento } from "@/lib/armazenamento";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import {
  concluirResposta, concluirVistoria, iniciarVistoria, marcarApresentacao, marcarPonto, responderPonto, retirarPonto, type PlantaEscolhida,
} from "@/servicos/vistoria";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ator = async () => comoAtor(await exigirUsuario());

function falha(e: unknown): Estado {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  if (e instanceof ErroDeArmazenamento) return { erro: "Não foi possível guardar o arquivo agora. Tente de novo em instantes." };
  throw e;
}

function revalidar(obraId: string) {
  revalidatePath(`/obras/${obraId}/qualidade`, "layout");
  revalidatePath(`/obras/${obraId}`);
  revalidatePath("/qualidade");
  revalidatePath("/", "layout");
}

/** Abre a vistoria. A planta vem do estudo ligado à obra ou, já convertida em imagem no navegador, de um PDF ou imagem. */
export async function acaoIniciarVistoria(obraId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let id: string;
  try {
    let planta: PlantaEscolhida;
    if (t(f, "origem") === "estudo") {
      const [estudoId, pavimentoId] = t(f, "pavimento").split("|");
      planta = { origem: "estudo", estudoId: estudoId ?? "", pavimentoId: pavimentoId ?? "" };
    } else {
      const imagem = f.get("imagem");
      if (!(imagem instanceof Blob) || !imagem.size) return { erro: "Escolha o arquivo da planta." };
      planta = { origem: "arquivo", nome: t(f, "nomeDaPlanta"), imagem: Buffer.from(await imagem.arrayBuffer()), largura: Number(t(f, "largura")), altura: Number(t(f, "altura")) };
    }
    id = await iniciarVistoria(a, obraId, { data: t(f, "data") || null, colunas: Number(t(f, "colunas")), linhas: Number(t(f, "linhas")), observacao: t(f, "observacao"), planta });
  } catch (e) {
    return falha(e);
  }
  revalidar(obraId);
  redirect(`/obras/${obraId}/qualidade/vistoria/${id}`);
}

export async function acaoMarcarPonto(obraId: string, vistoriaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  try {
    const p = await marcarPonto(a, vistoriaId, {
      coluna: Number(t(f, "coluna")), linha: Number(t(f, "linha")), descricao: t(f, "descricao"), gravidade: t(f, "gravidade"), responsavel: t(f, "responsavel"),
    });
    revalidar(obraId);
    return { ok: `Ponto ${p.numero} marcado. A não conformidade foi aberta. Anexe a foto no ponto.` };
  } catch (e) {
    return falha(e);
  }
}

export async function acaoRetirarPonto(obraId: string, pontoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  try {
    await retirarPonto(a, pontoId, t(f, "motivo"));
  } catch (e) {
    return falha(e);
  }
  revalidar(obraId);
  return { ok: "Ponto retirado." };
}

export async function acaoConcluirVistoria(obraId: string, vistoriaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  try {
    const r = await concluirVistoria(a, vistoriaId, t(f, "parecer"));
    revalidar(obraId);
    return { ok: r.pontos ? "Vistoria concluída. A resposta da contratada está aberta." : "Vistoria concluída sem pontos com problema." };
  } catch (e) {
    return falha(e);
  }
}

export async function acaoResponderPonto(obraId: string, pontoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  try {
    const arquivo = f.get("arquivo");
    const previa = f.get("previa");
    await responderPonto(a, pontoId, { causa: t(f, "causa"), solucao: t(f, "solucao") }, arquivo instanceof File && arquivo.size ? {
      nome: arquivo.name, conteudo: Buffer.from(await arquivo.arrayBuffer()), previa: previa instanceof Blob && previa.size ? Buffer.from(await previa.arrayBuffer()) : null,
    } : null);
  } catch (e) {
    return falha(e);
  }
  revalidar(obraId);
  return { ok: "Resposta salva." };
}

export async function acaoConcluirResposta(obraId: string, vistoriaId: string): Promise<Estado> {
  const a = await ator();
  try {
    await concluirResposta(a, vistoriaId);
  } catch (e) {
    return falha(e);
  }
  revalidar(obraId);
  return { ok: "Resposta concluída. O relatório comparativo está pronto." };
}

export async function acaoMarcarApresentacao(obraId: string, vistoriaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  try {
    await marcarApresentacao(a, vistoriaId, { data: t(f, "data"), hora: t(f, "hora"), local: t(f, "local"), link: t(f, "link") });
  } catch (e) {
    return falha(e);
  }
  revalidar(obraId);
  return { ok: "Reunião de apresentação marcada." };
}
