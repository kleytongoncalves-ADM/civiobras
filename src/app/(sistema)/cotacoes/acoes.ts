"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { FATORES, type Criterio, type Pesos } from "@/servicos/cotacao-calculo";
import {
  adicionarConvite, avaliarItem, convidarPorEmail, gerarLinkAberto, reenviarEmail, type LinhaConvite, cancelar, escolherComparadas, criarSolicitacao, encerrarAntes, enviarSolicitacao, excluirRascunho, homologar, lancarProposta, novoLink,
  prorrogar, reabrir, removerAvaliacao, removerConvite, type DadosProposta,
} from "@/servicos/cotacoes";
import { requisitarDaCotacao } from "@/servicos/compra-da-cotacao";
import { SemPermissao } from "@/servicos/permissoes";
import { abrirConversa, registrarAberturaManual } from "@/servicos/comunicacao";
import { abrirRodada, anexarNaCotacao, removerAnexoDaCotacao } from "@/servicos/cotacao-negociacao";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ator = async () => comoAtor(await exigirUsuario());

function falha(e: unknown): Estado {
  if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
  throw e;
}

async function executar(id: string, fn: () => Promise<unknown>, ok?: string): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/cotacoes/${id}`, "layout");
  revalidatePath("/cotacoes");
  return ok ? { ok } : {};
}

export async function acaoCriarSolicitacao(orcamentoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let id: string;
  try {
    id = await criarSolicitacao(a, orcamentoId, {
      titulo: t(f, "titulo"), prazo: t(f, "prazo"), localEntrega: t(f, "localEntrega"), freteIncluso: f.get("freteIncluso") === "on",
      validadeMinima: t(f, "validadeMinima"), observacao: t(f, "observacao"), criterio: t(f, "criterio") as Criterio,
      pesos: Object.fromEntries(FATORES.map((k) => [k, Number(t(f, `peso_${k}`) || 0)])) as Pesos,
      sigilo: f.get("sigilo") === "on", chaves: f.getAll("chave").map(String),
    });
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${orcamentoId}`, "layout");
  redirect(`/cotacoes/${id}/fornecedores`);
}

export async function acaoConvidar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => adicionarConvite(a, id, {
    empresaId: t(f, "empresaId") || null, razaoSocial: t(f, "razaoSocial"), cnpj: t(f, "cnpj"), contato: t(f, "contato"), email: t(f, "email"),
    telefone: t(f, "telefone"), motivo: t(f, "motivo"),
  }));
}

export async function acaoConvidarPorEmail(id: string, linhas: LinhaConvite[]): Promise<Estado & { errosLinha?: Record<number, string> }> {
  const a = await ator();
  let r;
  try {
    r = await convidarPorEmail(a, id, linhas);
  } catch (e) {
    return falha(e);
  }
  if (Object.keys(r.erros).length) return { erro: "Corrija as linhas marcadas.", errosLinha: r.erros };
  revalidatePath(`/cotacoes/${id}`, "layout");
  const n = r.criados === 1 ? "1 fornecedor incluído" : `${r.criados} fornecedores incluídos`;
  if (r.emails.semServico) return { ok: `${n}. Envie o convite pelos botões E-mail ou WhatsApp de cada fornecedor na lista.` };
  if (!r.aberta) return { ok: `${n}. Os e-mails saem quando a solicitação for enviada.` };
  if (r.emails.falharam) return { ok: `${n}. ${r.emails.enviados} e-mails enviados, ${r.emails.falharam} não entregues. Confira a lista.` };
  return { ok: `${n}. Convites enviados por e-mail.` };
}

export async function acaoGerarLinkAberto(id: string, trocar: boolean): Promise<Estado> {
  const a = await ator();
  return executar(id, () => gerarLinkAberto(a, id, trocar));
}

export async function acaoReenviarEmail(id: string, conviteId: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => reenviarEmail(a, id, conviteId), "E-mail reenviado.");
}

export async function acaoRemoverConvite(id: string, conviteId: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => removerConvite(a, id, conviteId));
}

export async function acaoEnviar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => enviarSolicitacao(a, id, t(f, "justificativa")), "Solicitação enviada.");
}

export async function acaoExcluir(id: string, orcamentoId: string): Promise<Estado> {
  const a = await ator();
  try {
    await excluirRascunho(a, id);
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/orcamentos/${orcamentoId}`, "layout");
  redirect(`/orcamentos/${orcamentoId}/cotacoes`);
}

export async function acaoNovoLink(id: string, conviteId: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => novoLink(a, id, conviteId));
}

export async function acaoProrrogar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => prorrogar(a, id, t(f, "prazo"), t(f, "justificativa")), "Prazo prorrogado.");
}

export async function acaoReabrir(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => reabrir(a, id, t(f, "prazo"), t(f, "justificativa")), "Solicitação reaberta.");
}

export async function acaoCancelar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => cancelar(a, id, t(f, "justificativa")));
}

export async function acaoEncerrar(id: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => encerrarAntes(a, id));
}

export async function acaoAvaliar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const [conviteId, materialId] = t(f, "oferta").split("|");
  return executar(id, () => avaliarItem(a, id, { conviteId, materialId, tipo: t(f, "tipo"), justificativa: t(f, "justificativa") }));
}

export async function acaoRemoverAvaliacao(id: string, conviteId: string, materialId: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => removerAvaliacao(a, id, conviteId, materialId));
}

export async function acaoEscolherComparadas(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => escolherComparadas(a, id, f.getAll("convite").map(String)), "Comparação atualizada.");
}

export async function acaoHomologar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  return executar(id, () => homologar(a, id, { escolhidoConviteId: t(f, "escolhido") || null, justificativa: t(f, "justificativa") }), "Resultado homologado.");
}

/** Proposta recebida por outro meio, digitada pela equipe. */
export async function acaoLancarProposta(id: string, conviteId: string, dados: DadosProposta): Promise<Estado & { protocolo?: string }> {
  const a = await ator();
  try {
    const r = await lancarProposta(a, id, conviteId, dados);
    revalidatePath(`/cotacoes/${id}`, "layout");
    return { ok: "Proposta lançada.", protocolo: r.protocolo };
  } catch (e) {
    return falha(e);
  }
}

/** Registra no histórico que a pessoa abriu o próprio e-mail ou WhatsApp com a mensagem pronta. */
export async function acaoRegistrarAbertura(conviteId: string, canal: "email" | "whatsapp", destino: string, assunto: string): Promise<void> {
  const a = await ator();
  await registrarAberturaManual(a, { conviteId, canal, destino, assunto }).catch(() => {});
}

/** E-mail para vários fornecedores de uma vez (cópia oculta): uma linha no histórico para cada um. */
export async function acaoRegistrarAberturaEmGrupo(destinos: { conviteId: string; email: string }[], assunto: string): Promise<void> {
  const a = await ator();
  for (const d of destinos.slice(0, 100)) await registrarAberturaManual(a, { conviteId: d.conviteId, canal: "email", destino: d.email, assunto }).catch(() => {});
}

export async function acaoConversarComConvidado(id: string, empresaId: string): Promise<Estado> {
  const a = await ator();
  let conversa: string;
  try {
    conversa = await abrirConversa(a, { empresaId, solicitacaoId: id });
  } catch (e) {
    return falha(e);
  }
  redirect(`/comunicacoes/conversas/${conversa}`);
}

/** Leva os materiais da cotação homologada para uma requisição de compra da obra. */
export async function acaoRequisitarDaCotacao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let requisicao: string;
  try {
    requisicao = await requisitarDaCotacao(a, id, t(f, "necessidade"));
  } catch (e) {
    return falha(e);
  }
  revalidatePath(`/cotacoes/${id}`, "layout");
  redirect(`/requisicoes/${requisicao}`);
}

// ---------------------------------------------------------------------------
// Anexos e rodada de negociação
// ---------------------------------------------------------------------------
async function arquivoDo(f: FormData) {
  const a = f.get("arquivo");
  if (!(a instanceof File) || !a.size) return { nome: "", conteudo: Buffer.alloc(0) };
  return { nome: a.name, conteudo: Buffer.from(await a.arrayBuffer()) };
}

export async function acaoAnexar(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  let nome = "";
  const r = await executar(id, async () => { nome = (await anexarNaCotacao(a, id, await arquivoDo(f), t(f, "descricao"))).nome; });
  return r.erro ? r : { ok: `${nome} anexado. Os fornecedores convidados veem o arquivo na página da cotação.` };
}

export async function acaoRemoverAnexo(id: string, anexoId: string): Promise<Estado> {
  const a = await ator();
  return executar(id, () => removerAnexoDaCotacao(a, id, anexoId), "Anexo retirado.");
}

export async function acaoAbrirRodada(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await ator();
  const caixa: { r?: Awaited<ReturnType<typeof abrirRodada>> } = {};
  const e = await executar(id, async () => { caixa.r = await abrirRodada(a, id, { conviteIds: f.getAll("convite").map(String), prazo: t(f, "prazo"), mensagem: t(f, "mensagem") }); });
  const x = caixa.r;
  if (e.erro || !x) return e;
  return { ok: `Rodada de negociação ${x.numero} aberta com ${x.fornecedores.join(", ")}. ${x.fornecedores.length === 1 ? "A empresa recebeu" : "As empresas receberam"} o aviso e ${x.fornecedores.length === 1 ? "pode" : "podem"} enviar nova oferta até o prazo.` };
}
