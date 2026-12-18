"use server";

import type { Movimento } from "@/servicos/reprogramar";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario, usuarioAtual } from "@/lib/sessao";
import {
  adicionarAtividade, criarCronograma, editarAtividade, gravarLinhaBase, novaVersaoCronograma, registrarAvanco, removerAtividade,
  salvarConfiguracao, salvarReprogramacao, type DadosAtividade,
} from "@/servicos/cronogramas";
import { MAXIMO_DE_EVIDENCIAS, registrarAvancoSemanal } from "@/servicos/acompanhamento-semanal";
import { enviarFoto } from "@/servicos/campo";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ator = async () => comoAtor(await exigirUsuario());

function falha(e: unknown): Estado {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}

async function executar(obraId: string, fn: () => Promise<unknown>, ok?: string): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/obras/${obraId}/cronograma`);
  revalidatePath("/cronograma");
  return ok ? { ok } : {};
}

const lerAtividade = (f: FormData): DadosAtividade => ({
  codigo: t(f, "codigo"), nome: t(f, "nome"), duracao: t(f, "duracao"), predecessoras: t(f, "predecessoras"),
  itemServicoId: t(f, "itemServicoId") || null, parcela: t(f, "parcela") || "100",
});

export async function acaoCriarCronograma(obraId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let id: string;
  try {
    id = await criarCronograma(a, t(f, "contratoId"), {
      inicio: t(f, "inicio") || null, calendario: t(f, "calendario") as "corridos" | "uteis", unidadePeriodo: t(f, "unidadePeriodo") as "semana" | "mes",
    });
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/cronograma");
  redirect(`/obras/${obraId}/cronograma?versao=${id}`);
}

export async function acaoConfiguracao(obraId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(obraId, () => salvarConfiguracao(a, id, {
    inicio: t(f, "inicio"), calendario: t(f, "calendario") as "corridos" | "uteis", unidadePeriodo: t(f, "unidadePeriodo") as "semana" | "mes",
  }));
}

export async function acaoNovaAtividade(obraId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(obraId, () => adicionarAtividade(a, id, lerAtividade(f)), "Atividade incluída.");
}

export async function acaoAtividade(obraId: string, id: string, atividadeId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  if (t(f, "acao") === "remover") return executar(obraId, () => removerAtividade(a, id, atividadeId));
  return executar(obraId, () => editarAtividade(a, id, atividadeId, lerAtividade(f)));
}

export async function acaoLinhaBase(obraId: string, id: string): Promise<Estado> {
  const a = await ator();
  return executar(obraId, () => gravarLinhaBase(a, id), "Linha de base gravada.");
}

export async function acaoNovaVersao(obraId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let novo: string;
  try {
    novo = await novaVersaoCronograma(a, id, t(f, "motivo"));
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/obras/${obraId}/cronograma`);
  redirect(`/obras/${obraId}/cronograma?versao=${novo}`);
}

export async function acaoAvanco(obraId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(obraId, () => registrarAvanco(a, id, t(f, "atividadeId"), {
    data: t(f, "data"), percentual: t(f, "percentual"), justificativa: t(f, "justificativa"),
  }), "Avanço registrado.");
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Registro do avanço da semana. Vira um serviço no diário de obra do último dia de trabalho da semana;
 * as fotos entram nas fotos desse diário e os demais arquivos ficam anexados ao serviço.
 */
export async function acaoRegistrarSemana(usuarioId: string, obraId: string, cronogramaId: string, semana: string, _: Estado, f: FormData): Promise<Estado> {
  const usuario = await usuarioAtual();
  if (!usuario || usuario.id !== usuarioId) return { erro: "Sessão expirada ou alterada. Entre novamente com a mesma conta em outra aba e tente de novo aqui." };
  const a = comoAtor(usuario);
  const arquivos = f.getAll("anexo").filter((x): x is File => x instanceof File && x.size > 0);
  const fotos = f.getAll("foto").filter((x): x is File => x instanceof File && x.size > 0);
  const minis = f.getAll("miniatura").filter((x): x is File => x instanceof File && x.size > 0);
  if (fotos.length !== minis.length) return { erro: "Não foi possível ler uma das fotos. Escolha de novo." };
  if (arquivos.length + fotos.length > MAXIMO_DE_EVIDENCIAS) return { erro: `Envie até ${MAXIMO_DE_EVIDENCIAS} evidências por registro.` };
  let r: Awaited<ReturnType<typeof registrarAvancoSemanal>>;
  try {
    r = await registrarAvancoSemanal(a, obraId, {
      cronogramaId, semana, atividadeId: t(f, "atividadeId"), local: t(f, "local"), descricao: t(f, "descricao"),
      quantidade: t(f, "quantidade"), percentual: t(f, "percentual"), justificativa: t(f, "justificativa"), ajuste: t(f, "ajuste") === "1",
      anexos: await Promise.all(arquivos.map(async (x) => ({ nome: x.name, conteudo: Buffer.from(await x.arrayBuffer()) }))),
    });
  } catch (e) {
    return falha(e);
  }
  // O registro já está gravado; foto recusada não o desfaz, só é avisada.
  const larguras = f.getAll("fotoLargura").map(Number), alturas = f.getAll("fotoAltura").map(Number), datas = f.getAll("fotoData").map(String);
  const recusadas: string[] = [];
  for (const [i, foto] of fotos.entries()) {
    try {
      await enviarFoto(a, {
        obraId, alvo: { diarioId: r.diarioId }, legenda: t(f, "legendaFoto").slice(0, 160) || null, tiradaEm: datas[i] || null, mime: "image/jpeg",
        largura: larguras[i], altura: alturas[i], conteudo: Buffer.from(await foto.arrayBuffer()), miniatura: Buffer.from(await minis[i].arrayBuffer()),
      });
    } catch (e) {
      if (e instanceof ErroDeRegra || e instanceof SemPermissao) recusadas.push(e.message);
      else throw e;
    }
  }
  revalidatePath(`/obras/${obraId}/cronograma`);
  revalidatePath(`/obras/${obraId}/diario`);
  revalidatePath(`/diario/${r.diarioId}`);
  revalidatePath("/cronograma");
  const pct = String(r.percentual).replace(".", ",");
  return {
    ok: r.calculado
      ? `Quantidade registrada no diário nº ${r.diarioNumero}, de ${dm(r.data)}. O avanço calculado fica em ${pct}% e passa a valer no cronograma quando o diário for assinado.`
      : `Avanço de ${pct}% registrado no diário nº ${r.diarioNumero}, de ${dm(r.data)}. Ele passa a valer no cronograma quando o diário for assinado.`,
    erro: recusadas.length ? `Foto não enviada: ${recusadas[0]}` : undefined,
  };
}

export async function acaoReprogramar(obraId: string, id: string, assinatura: string, movimentos: Movimento[]) {
  const a = await ator();
  return executar(obraId, () => salvarReprogramacao(a, obraId, id, assinatura, movimentos), "Reprogramação salva no rascunho.");
}
