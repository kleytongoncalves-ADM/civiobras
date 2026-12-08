"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { lancarMuro, sugerirMuro, type LinhaMuro, type ParametrosMuro } from "@/servicos/assistente-muro";
import { lancarEquipe, salvarEquipeMensal } from "@/servicos/equipe-tecnica-orcamento";
import { FUNCOES, FUNCOES_MENSAIS } from "@/servicos/equipe-tecnica";
import type { TipoObraBdi } from "@/servicos/calculo";
import {
  adicionarComposicao, adicionarCotacao, adicionarEtapa, adicionarInsumo, adicionarItemCotado, aprovarOrcamento,
  cancelarOrcamento, criarOrcamento, vincularOrcamentoAObra, editarItem, novaVersao, removerCotacao, removerEtapa, removerItem, renomearEtapa, salvarMedidas,
  salvarCronograma, salvarDadosGerais, trocarBase, type CriterioCotacao, obterOrcamento,
  configurarMontagem, etapaPeloNome, moverEtapa, moverItem, alterarQuantidade, salvarMedidasDaObra,
} from "@/servicos/orcamentos";
import { ehMedidaDaObra } from "@/servicos/pacotes";
import { obterObra, editarObra, DadosInvalidos } from "@/servicos/obras";
import { vincularOrcamentoAoImovel } from "@/servicos/imoveis";
import { redistribuir, sugestaoDaObra } from "@/servicos/cronograma-orcamento";
import { dataCurta } from "@/lib/formato";
import { lerNumeroBr, texto, numeroDigitado } from "@/lib/decimal";
import { SemPermissao } from "@/servicos/permissoes";
import { aplicarSequenciaUsual, salvarDependenciasDasEtapas, salvarPremissasDePrazo, type PremissaPrazo } from "@/servicos/prazo-estimado";
import type { TipoInsumo } from "@/servicos/precos";
import type { Regra } from "@/lib/decimal";
import { lerTrechos, salvarTrechos } from "@/servicos/roteiro-orcamento";
import { temRoteiro } from "@/servicos/planta/roteiro-tipo";

export type Estado = { erro?: string; ok?: string; dados?: unknown };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ator = async () => comoAtor(await exigirUsuario());

function falha(e: unknown): Estado {
  if (e instanceof DadosInvalidos) return { erro: Object.values(e.erros)[0] ?? "Confira os dados." };
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}

/** Executa, atualiza as telas do orçamento e devolve o estado para o formulário. */
async function executar(id: string, fn: () => Promise<unknown>, ok?: string): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${id}`, "layout");
  return ok ? { ok } : {};
}

export async function acaoCriarOrcamento(_: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let id: string;
  try {
    id = await criarOrcamento(a, {
      obraId: t(f, "obraId") === "livre" ? null : t(f, "obraId"), imovelId: t(f, "imovelId") || null, modo: t(f, "modo") === "livre" ? "livre" : "assunto", nome: t(f, "nome"), tabelaId: t(f, "tabelaId"),
      tipoConstrucao: t(f, "tipoConstrucao"), arredondamento: (t(f, "arredondamento") || null) as Regra | null, tipoObraBdi: t(f, "tipoObraBdi") as TipoObraBdi,
    });
  } catch (e) {
    return falha(e);
  }
  // Trechos vindos do mapa: o orçamento já existe; se as medidas não passarem, ele abre sem elas e a pessoa digita.
  const doMapa = t(f, "trechosMapa");
  let abrirTrechos = false;
  if (doMapa && temRoteiro(t(f, "tipoConstrucao"))) {
    try { await salvarTrechos(a, id, lerTrechos(JSON.parse(doMapa))); } catch { abrirTrechos = true; }
  }
  revalidatePath("/orcamentos");
  redirect(`/orcamentos/${id}/montar${abrirTrechos ? "?trechos=1" : ""}`);
}

export async function acaoVincularOrcamento(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const obraId = t(f, "obraId");
  const levarObra = f.get("levarObra") === "1";
  const estado = await executar(id, async () => {
    // Opção de levar a obra (sem imóvel) para o imóvel do orçamento, antes de vincular: assim o orçamento continua no mesmo imóvel.
    if (levarObra) {
      const o = await obterOrcamento(a, id);
      const obra = await obterObra(a, obraId);
      // Só mexe na obra quando o vínculo vai valer; se não, o vínculo abaixo recusa e a obra fica como estava.
      const vaiVincular = o.situacao === "rascunho" && !o.obraId && !["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(obra.situacao);
      if (vaiVincular && o.imovelDireto && !obra.imovelId) await editarObra(a, obraId, { ...obra, imovelId: o.imovelDireto });
    }
    await vincularOrcamentoAObra(a, id, obraId, { confirmarImovel: f.get("confirmarImovel") === "1" || levarObra });
  }, "Orçamento vinculado.");
  if (estado.ok) { revalidatePath("/orcamentos"); revalidatePath("/imoveis", "layout"); }
  return estado;
}

export async function acaoImovelDoOrcamento(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const imovelId = t(f, "imovelId") || null;
  const estado = await executar(id, () => vincularOrcamentoAoImovel(a, id, imovelId), imovelId ? "Imóvel vinculado." : "Imóvel retirado.");
  if (estado.ok) { revalidatePath("/orcamentos"); revalidatePath("/imoveis", "layout"); }
  return estado;
}

export async function acaoEtapa(id: string, etapaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  if (t(f, "acao") === "remover") return executar(id, () => removerEtapa(a, id, etapaId));
  return executar(id, () => renomearEtapa(a, id, etapaId, t(f, "nome")));
}

export async function acaoNovaEtapa(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => adicionarEtapa(a, id, t(f, "nome")));
}

export async function acaoAdicionarItem(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const base = { etapaId: t(f, "etapaId"), quantidade: t(f, "quantidade"), memoria: t(f, "memoria"), tipoBdi: (t(f, "tipoBdi") || "obra") as "obra" | "fornecimento" };
  const tipo = t(f, "tipo");
  return executar(id, async () => {
    if (tipo === "composicao") await adicionarComposicao(a, id, t(f, "refId"), base);
    else if (tipo === "insumo") await adicionarInsumo(a, id, t(f, "refId"), base);
    else await adicionarItemCotado(a, id, {
      ...base, descricao: t(f, "descricao"), unidade: t(f, "unidade"), tipo: (t(f, "tipoInsumo") || "material") as TipoInsumo,
      criterio: (t(f, "criterio") || "mediana") as CriterioCotacao, justificativa: t(f, "justificativa"),
    });
  }, "Item incluído.");
}

export async function acaoEditarItem(id: string, itemId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  if (t(f, "acao") === "remover") return executar(id, () => removerItem(a, id, itemId));
  return executar(id, () => editarItem(a, id, itemId, {
    quantidade: t(f, "quantidade"), memoria: t(f, "memoria"), tipoBdi: (t(f, "tipoBdi") || undefined) as "obra" | "fornecimento" | undefined,
  }), "Item atualizado.");
}

export async function acaoRemoverItem(id: string, itemId: string): Promise<Estado> {
  const a = await ator();
  try {
    await removerItem(a, id, itemId);
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${id}`, "layout");
  redirect(`/orcamentos/${id}`);
}

export async function acaoCotacao(id: string, itemId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  if (t(f, "acao") === "remover") return executar(id, () => removerCotacao(a, id, itemId, t(f, "cotacaoId")));
  return executar(id, () => adicionarCotacao(a, id, itemId, {
    fornecedor: t(f, "fornecedor"), cnpj: t(f, "cnpj"), data: t(f, "data"), valor: t(f, "valor"), validade: t(f, "validade"),
  }), "Cotação registrada.");
}

export async function acaoDadosGerais(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => salvarDadosGerais(a, id, {
    nome: t(f, "nome"), arredondamento: t(f, "arredondamento") as Regra, tipoObraBdi: t(f, "tipoObraBdi") as TipoObraBdi,
    responsavelTecnico: t(f, "responsavelTecnico"), registroProfissional: t(f, "registroProfissional"), art: t(f, "art"),
  }), "Dados salvos.");
}

export async function acaoTrocarBase(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => trocarBase(a, id, t(f, "tabelaId")), "Preços atualizados para a nova base.");
}

export async function acaoCronograma(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const percentuais: Record<string, Record<number, string>> = {};
  for (const [k, v] of f.entries()) {
    const m = /^p_([0-9a-f-]{36})_(\d+)$/.exec(k);
    if (!m) continue;
    (percentuais[m[1]] ??= {})[Number(m[2])] = String(v);
  }
  return executar(id, () => salvarCronograma(a, id, {
    periodos: Number(t(f, "periodos")), unidadePeriodo: t(f, "unidadePeriodo") as "semana" | "mes", inicio: t(f, "inicio"), percentuais,
  }), "Cronograma salvo.");
}

/** Aplica o prazo do cadastro da obra: redistribui os percentuais de cada etapa mantendo a curva. */
export async function acaoAplicarSugestaoPrazo(id: string): Promise<Estado> {
  const a = await ator();
  let msg = "";
  return executar(id, async () => {
    const o = await obterOrcamento(a, id);
    if (!o.obraId) throw new ErroDeRegra("Vincule uma obra para usar suas datas no cronograma.");
    const s = sugestaoDaObra(await obterObra(a, o.obraId));
    if (!s) throw new ErroDeRegra("A obra não tem início e término previstos no cadastro.");
    const de = o.periodos;
    const percentuais = Object.fromEntries(o.etapas.map((e) => [e.id, o.unidadePeriodo === "mes" ? redistribuir(e.percentuais, de, s.periodos) : {}]));
    await salvarCronograma(a, id, { periodos: s.periodos, unidadePeriodo: "mes", inicio: s.inicio, percentuais });
    msg = o.unidadePeriodo === "mes"
      ? `Cronograma ajustado para ${s.periodos} meses a partir de ${dataCurta(s.inicio)}. Cada etapa manteve o mesmo formato de curva e a mesma soma.`
      : `Cronograma ajustado para ${s.periodos} meses a partir de ${dataCurta(s.inicio)}. Distribua as etapas na nova grade.`;
  }).then((r) => (r.erro ? r : { ok: msg }));
}

/** Aplica ao cronograma do orçamento o prazo recomendado (ou o digitado), mantendo a curva de cada etapa. */
export async function acaoAplicarPrazo(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let msg = "";
  return executar(id, async () => {
    const periodos = Number(t(f, "periodos"));
    if (!Number.isInteger(periodos) || periodos < 1 || periodos > 60) throw new ErroDeRegra("Informe o prazo em períodos inteiros, de 1 a 60.");
    const o = await obterOrcamento(a, id);
    const percentuais = Object.fromEntries(o.etapas.map((e) => [e.id, redistribuir(e.percentuais, o.periodos, periodos)]));
    await salvarCronograma(a, id, { periodos, unidadePeriodo: o.unidadePeriodo, inicio: o.inicio, percentuais });
    msg = `Cronograma ajustado para ${periodos} ${o.unidadePeriodo === "mes" ? (periodos === 1 ? "mês" : "meses") : periodos === 1 ? "semana" : "semanas"}. Cada etapa manteve a mesma curva e a mesma soma.`;
  }).then((r) => (r.erro ? r : { ok: msg }));
}

export async function acaoPrazoEstimado(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const porItem = new Map<string, PremissaPrazo>();
  for (const [k, v] of f.entries()) {
    const m = /^(equipe|espera|informada)_([0-9a-f-]{36})$/.exec(k);
    if (!m) continue;
    const p = porItem.get(m[2]) ?? { itemId: m[2], equipe: "", esperaDias: "", duracaoInformada: "" };
    p[m[1] === "equipe" ? "equipe" : m[1] === "espera" ? "esperaDias" : "duracaoInformada"] = String(v);
    porItem.set(m[2], p);
  }
  const dependencias: Record<string, string> = {};
  for (const [k, v] of f.entries()) {
    const m = /^depende_([0-9a-f-]{36})$/.exec(k);
    if (m) dependencias[m[1]] = String(v);
  }
  return executar(id, async () => {
    await salvarPremissasDePrazo(a, id, [...porItem.values()]);
    if (Object.keys(dependencias).length) await salvarDependenciasDasEtapas(a, id, dependencias);
  }, "Prazo estimado salvo.");
}

/** Etapas sem dependência recebem a sequência usual da obra; as já informadas não mudam. */
export async function acaoSequenciaUsual(id: string): Promise<Estado> {
  const a = await ator();
  let n = 0;
  const r = await executar(id, async () => { n = await aplicarSequenciaUsual(a, id); }, "Sequência aplicada.");
  if (r.erro) return r;
  return { ...r, ok: n ? `Sequência usual aplicada em ${n} ${n === 1 ? "etapa" : "etapas"}.` : "Todas as etapas com regra já têm dependências." };
}

export async function acaoAprovar(id: string): Promise<Estado> {
  const a = await ator();
  try {
    await aprovarOrcamento(a, id);
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/", "layout");
  // Fica na tela de resultado, com as ações de conferir, baixar e seguir; a nota abre pelo aviso.
  redirect(`/orcamentos/${id}?aprovado=1`);
}

export async function acaoCancelar(id: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => cancelarOrcamento(a, id), "Orçamento cancelado.");
}

export async function acaoNovaVersao(id: string): Promise<Estado> {
  const a = await ator();
  let novo: string;
  try {
    novo = await novaVersao(a, id);
  } catch (e) {
    return falha(e);
  }
  revalidatePath("/orcamentos");
  redirect(`/orcamentos/${novo}`);
}

export async function acaoSugerirMuro(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const p: ParametrosMuro = {
    comprimento: t(f, "comprimento"), altura: t(f, "altura"), vaoPilaretes: t(f, "vaoPilaretes"), larguraSapata: t(f, "larguraSapata"),
    alturaSapata: t(f, "alturaSapata"), profundidadeVala: t(f, "profundidadeVala"), larguraVala: t(f, "larguraVala"), faces: t(f, "faces") === "1" ? "1" : "2",
  };
  try {
    const linhas: LinhaMuro[] = await sugerirMuro(a, id, p);
    return { dados: { parametros: p, linhas } };
  } catch (e) {
    return falha(e);
  }
}

export async function acaoLancarMuro(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const chaves = f.getAll("chave").map(String);
  const linhas = chaves.filter((k) => f.get(`usar_${k}`)).map((k) => ({
    composicaoId: t(f, `comp_${k}`), quantidade: t(f, `qtd_${k}`), memoria: t(f, `mem_${k}`),
  }));
  try {
    await lancarMuro(a, id, { nomeEtapa: t(f, "nomeEtapa"), modo: t(f, "modo") === "material" ? "material" : "servico", linhas });
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${id}`, "layout");
  redirect(`/orcamentos/${id}`);
}

/** Equipe técnica e administração local: uma linha por função, pessoas × meses (× horas, nos horistas). */
export async function acaoLancarEquipe(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const n = (v: string) => { const x = numeroDigitado(v); return Number.isFinite(x) ? x : 0; };
  const linhas = FUNCOES.map((x) => ({ chave: x.chave, pessoas: n(t(f, `pessoas_${x.chave}`)), meses: n(t(f, `meses_${x.chave}`)) }));
  try {
    const o = await obterOrcamento(a, id);
    await lancarEquipe(a, id, { nomeEtapa: t(f, "nomeEtapa"), horasMes: n(t(f, "horasMes")), linhas, regra: o.arredondamento });
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${id}`, "layout");
  redirect(`/orcamentos/${id}`);
}

/** Bloco "Equipe técnica mensal" de Dados do orçamento: grava nos mesmos itens da tela Equipe técnica. */
export async function acaoEquipeMensal(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const n = (v: string) => { const x = numeroDigitado(v); return Number.isFinite(x) ? x : 0; };
  const linhas = FUNCOES_MENSAIS.map((x) => ({
    chave: x.chave, pessoas: n(t(f, `pessoas_${x.chave}`)), meses: n(t(f, `meses_${x.chave}`)), salario: t(f, `salario_${x.chave}`),
    alimentacao: t(f, `alimentacao_${x.chave}`), transporte: t(f, `transporte_${x.chave}`), epi: t(f, `epi_${x.chave}`), justificativa: t(f, `justificativa_${x.chave}`),
  }));
  let r: { gravadas: number; retiradas: number };
  try {
    r = await salvarEquipeMensal(a, id, linhas);
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${id}`, "layout");
  if (!r.gravadas && !r.retiradas) return { ok: "A equipe técnica já estava gravada assim." };
  const partes = [
    r.gravadas ? `${r.gravadas} ${r.gravadas === 1 ? "função gravada" : "funções gravadas"} na etapa Administração local` : "",
    r.retiradas ? `${r.retiradas} ${r.retiradas === 1 ? "função retirada" : "funções retiradas"} do orçamento` : "",
  ].filter(Boolean);
  return { ok: `${partes.join(" e ")}.` };
}

const metros = (v: string) => { if (!v) return null; const n = numeroDigitado(v); return Number.isFinite(n) ? n : NaN; };

export async function acaoMedidas3d(id: string, itemId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => salvarMedidas(a, id, itemId, { local: t(f, "local"), altura: metros(t(f, "altura")), comprimento: metros(t(f, "comprimento")), etapaInteira: f.get("etapaInteira") === "on" }));
}

/** Forma de montar (por assunto ou livre) e bases de preços extras. */
export async function acaoMontagem(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const modo = t(f, "modo") as "assunto" | "livre";
  const r = await executar(id, () => configurarMontagem(a, id, { modo, tabelasExtras: f.getAll("base").map(String) }));
  if (r.erro) return r;
  redirect(`/orcamentos/${id}/montar`);
}

/**
 * Inclusão pelo assistente. A etapa pode ser uma existente ou uma nova pelo nome
 * (por padrão, o nome do assunto).
 */
export async function acaoIncluirDoAssistente(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, async () => {
    const escolha = t(f, "etapaId");
    const etapaId = escolha === "nova" ? await etapaPeloNome(a, id, t(f, "novaEtapa")) : escolha;
    const base = {
      etapaId, quantidade: t(f, "quantidade"), memoria: t(f, "memoria"), tipoBdi: (t(f, "tipoBdi") || "obra") as "obra" | "fornecimento",
      tabelaId: t(f, "tabelaId") || null, assuntoId: t(f, "assuntoId") || null,
    };
    if (t(f, "tipo") === "insumo") await adicionarInsumo(a, id, t(f, "refId"), base);
    else await adicionarComposicao(a, id, t(f, "refId"), base);
  }, "Incluído no orçamento.");
}

/** Lê campos `<prefixo><chave>` como medidas (vírgula decimal); vazio = retirar a medida. */
function lerMedidasDoForm(f: FormData, prefixo: string): Record<string, number | null> {
  const m: Record<string, number | null> = {};
  for (const [k, v] of f.entries()) {
    if (!k.startsWith(prefixo)) continue;
    const chave = k.slice(prefixo.length);
    if (!ehMedidaDaObra(chave)) continue;
    const bruto = String(v).trim();
    if (!bruto) { m[chave] = null; continue; }
    const d = lerNumeroBr(bruto);
    if (d == null) throw new ErroDeRegra("Use apenas números nas medidas.");
    m[chave] = Number(texto(d, 6));
  }
  return m;
}

/** Medidas da obra: informadas uma vez e usadas em todos os assuntos. */
export async function acaoMedidasDaObra(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => salvarMedidasDaObra(a, id, lerMedidasDoForm(f, "obra_")), "Medidas da obra salvas.");
}

/** Inclui de uma vez os serviços pré-selecionados pelo tamanho (pacote do assunto). */
export async function acaoIncluirPacote(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const total = Number(t(f, "linhas")) || 0;
  let incluidos = 0;
  const r = await executar(id, async () => {
    const escolha = t(f, "etapaId");
    const etapaId = escolha === "nova" ? await etapaPeloNome(a, id, t(f, "novaEtapa")) : escolha;
    for (let i = 0; i < total; i++) {
      if (!f.get(`usar_${i}`)) continue;
      const [refId, tabelaId] = t(f, `ref_${i}`).split("|");
      if (!refId) continue;
      await adicionarComposicao(a, id, refId, {
        etapaId, quantidade: t(f, `qtd_${i}`), memoria: t(f, `mem_${i}`), tabelaId: tabelaId || null, assuntoId: t(f, "assuntoId") || null,
      });
      incluidos++;
    }
    if (!incluidos) throw new ErroDeRegra("Marque ao menos um serviço com composição escolhida.");
    // As medidas usadas viram medidas da obra: os próximos assuntos já começam com elas.
    const usadas = lerMedidasDoForm(f, "obra_");
    if (Object.keys(usadas).length) await salvarMedidasDaObra(a, id, usadas);
  });
  if (r.erro) return r;
  return { ok: incluidos === 1 ? "1 serviço incluído." : `${incluidos} serviços incluídos.` };
}

export async function acaoMoverEtapa(id: string, etapaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => moverEtapa(a, id, etapaId, t(f, "sentido") === "subir" ? "subir" : "descer"));
}

export async function acaoMoverItem(id: string, itemId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const sentido = t(f, "sentido");
  return executar(id, () => moverItem(a, id, itemId, {
    etapaId: t(f, "etapaId") || undefined, sentido: sentido === "subir" || sentido === "descer" ? sentido : undefined,
  }));
}

/** Revisão: quantidade alterada na própria linha; o botão de lixeira do mesmo formulário remove o item. */
export async function acaoLinhaItem(id: string, itemId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  if (t(f, "acao") === "remover") return executar(id, () => removerItem(a, id, itemId));
  return executar(id, () => alterarQuantidade(a, id, itemId, t(f, "quantidade")));
}
