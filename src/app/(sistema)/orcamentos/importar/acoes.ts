"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { COLUNAS, type Ajustes, type MapaColunas, type TipoAba } from "@/lib/importar-orcamento/tipos";
import {
  anexarPlanilhas, concluirImportacao, descartarImportacao, enviarPlanilhas, ImportacaoRepetida, obterImportacao, salvarAjustes, type ArquivoEnviado,
} from "@/servicos/importacao-orcamento";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string; repetida?: { id: string; orcamentoId: string | null; situacao: string } };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
function falha(e: unknown): Estado {
  if (e instanceof ImportacaoRepetida) return { erro: e.message, repetida: { id: e.anterior.id, orcamentoId: e.anterior.orcamentoId, situacao: e.anterior.situacao } };
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}
async function arquivos(f: FormData): Promise<ArquivoEnviado[]> {
  const lista = f.getAll("arquivos").filter((x): x is File => typeof x === "object" && "arrayBuffer" in x && x.size > 0);
  return Promise.all(lista.map(async (x) => ({ nome: x.name, conteudo: Buffer.from(await x.arrayBuffer()) })));
}

export async function acaoEnviarPlanilhas(_: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  let id: string;
  try {
    id = await enviarPlanilhas(ator, {
      arquivos: await arquivos(f), imovelId: t(f, "imovelId") || null, obraId: t(f, "obraId") || null,
      orcamentoBaseId: t(f, "orcamentoBaseId") || null, repetir: t(f, "repetir") === "1",
    });
  } catch (e) { return falha(e); }
  revalidatePath("/imoveis", "layout");
  redirect(`/orcamentos/importar/${id}`);
}

/** Correções da leitura: tipo e colunas de cada aba, BDI, regra de arredondamento e aceite de diferença. */
export async function acaoAjustarImportacao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try {
    const m = await obterImportacao(ator, id);
    const tipos: Record<string, TipoAba> = { ...(m.ajustes.tipos ?? {}) };
    const colunas: Record<string, MapaColunas> = { ...(m.ajustes.colunas ?? {}) };
    const unitarioComBdi: Record<string, boolean> = { ...(m.ajustes.unitarioComBdi ?? {}) };
    for (const a of m.leitura.abas) {
      const tipo = t(f, `tipo:${a.chave}`) as TipoAba;
      if (["sintetica", "analitica", "ignorada"].includes(tipo)) {
        if (tipo === a.tipoDetectado) delete tipos[a.chave]; else tipos[a.chave] = tipo;
      }
      if (f.has(`col:${a.chave}:descricao`)) {
        const mapa: MapaColunas = { ...a.colunas };
        for (const c of COLUNAS) {
          if (!f.has(`col:${a.chave}:${c}`)) continue;
          const v = t(f, `col:${a.chave}:${c}`);
          if (v !== "" && Number.isInteger(Number(v))) mapa[c] = Number(v); else delete mapa[c];
        }
        if (JSON.stringify(mapa) !== JSON.stringify(a.colunas) || colunas[a.chave]) colunas[a.chave] = mapa;
      }
      const u = t(f, `unitario:${a.chave}`);
      if (u === "com") unitarioComBdi[a.chave] = true;
      else if (u === "sem") unitarioComBdi[a.chave] = false;
      else if (u === "auto") delete unitarioComBdi[a.chave];
    }
    const regra = t(f, "arredondamento");
    const novos: Ajustes = {
      tipos, colunas, unitarioComBdi,
      bdi: f.has("bdi") ? t(f, "bdi") || null : m.ajustes.bdi,
      bdiFornecimento: f.has("bdiFornecimento") ? t(f, "bdiFornecimento") || null : m.ajustes.bdiFornecimento,
      arredondamento: regra === "arredondar" || regra === "truncar" ? regra : null,
      aceiteDiferenca: f.has("aceiteDiferenca") ? t(f, "aceiteDiferenca") || null : m.ajustes.aceiteDiferenca,
    };
    await salvarAjustes(ator, id, novos);
  } catch (e) { return falha(e); }
  revalidatePath(`/orcamentos/importar/${id}`);
  return { ok: "Conferência atualizada." };
}

/** Decisão sobre um item: valor da sintética, da analítica, outra composição candidata, deixar de fora ou trazer de volta. */
export async function acaoItemImportacao(id: string, indice: number, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  const uso = t(f, "uso");
  try {
    const m = await obterImportacao(ator, id);
    const escolhas = { ...(m.ajustes.escolhas ?? {}) };
    let excluidos = [...(m.ajustes.excluidos ?? [])].filter((n) => n !== indice);
    delete escolhas[String(indice)];
    if (uso === "excluir") excluidos.push(indice);
    else if (uso === "sintetica" || uso === "analitica") escolhas[String(indice)] = uso;
    else if (/^c:\d+$/.test(uso)) escolhas[String(indice)] = Number(uso.slice(2));
    excluidos = [...new Set(excluidos)].sort((a, b) => a - b);
    await salvarAjustes(ator, id, { escolhas, excluidos });
  } catch (e) { return falha(e); }
  revalidatePath(`/orcamentos/importar/${id}`);
  return {};
}

export async function acaoAnexarPlanilhas(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  try { await anexarPlanilhas(ator, id, await arquivos(f)); } catch (e) { return falha(e); }
  revalidatePath(`/orcamentos/importar/${id}`);
  return { ok: "Planilha anexada e lida." };
}

export async function acaoDescartarImportacao(id: string, _: Estado): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  let volta = "/orcamentos";
  try {
    const m = await obterImportacao(ator, id);
    volta = m.imovelId ? `/imoveis/${m.imovelId}?aba=orcamentos` : m.obraId ? `/obras/${m.obraId}/orcamento` : "/orcamentos";
    await descartarImportacao(ator, id);
  } catch (e) { return falha(e); }
  revalidatePath("/imoveis", "layout");
  redirect(volta);
}

export async function acaoConcluirImportacao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const ator = comoAtor(await exigirUsuario());
  let orc: string;
  try {
    orc = await concluirImportacao(ator, id, { nome: t(f, "nome"), tabelaId: t(f, "tabelaId"), tipoObraBdi: t(f, "tipoObraBdi") || null });
  } catch (e) { return falha(e); }
  revalidatePath("/orcamentos");
  revalidatePath("/imoveis", "layout");
  redirect(`/orcamentos/${orc}`);
}
