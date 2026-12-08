"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { dec, lerValorBr } from "@/lib/decimal";
import { moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import {
  autorizarContratacao, cancelarContratacao, iniciarContratacao, julgarProposta, lancarProposta, obterContratacao, removerProposta, salvarContratacao,
  salvarPrecosDaProposta, type Caminho, type DadosContratacao,
} from "@/servicos/contratacoes";
import { SemPermissao } from "@/servicos/permissoes";
import { convidarParaASelecao, retirarConviteDaSelecao } from "@/servicos/portal-selecao";
import { cancelarReuniao, concluirReuniao, marcarReuniao, registrarAvisoManual, ReuniaoInvalida } from "@/servicos/reuniao-selecao";

export type Estado = { erro?: string; ok?: string };

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function executar(orcamentoId: string, fn: () => Promise<unknown>, ok?: string): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath(`/orcamentos/${orcamentoId}/contratacao`, "layout");
  revalidatePath("/", "layout");
  return ok ? { ok } : {};
}

const lerDados = (f: FormData): DadosContratacao => ({
  objeto: t(f, "objeto"), criterio: t(f, "criterio"), julgamento: t(f, "julgamento"), prazoPropostas: t(f, "prazoPropostas"), hipotese: t(f, "hipotese"), fundamento: t(f, "fundamento"),
  justificativaPreco: t(f, "justificativaPreco"), razaoEscolha: t(f, "razaoEscolha"), processoExterno: t(f, "processoExterno"),
  modalidadeExterna: t(f, "modalidadeExterna"), dataResultado: t(f, "dataResultado"), documento: t(f, "documento"),
});

export async function acaoIniciar(orcamentoId: string, caminho: Caminho): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => iniciarContratacao(a, orcamentoId, caminho));
}

export async function acaoSalvarDados(orcamentoId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => salvarContratacao(a, id, lerDados(f)), "Dados salvos.");
}

export async function acaoLancarProposta(orcamentoId: string, id: string, propostaId: string | null, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  const informado = t(f, "valorTotal");
  let gravada = "";
  const r = await executar(orcamentoId, async () => {
    gravada = await lancarProposta(a, id, {
      empresaId: t(f, "empresaId"), desconto: informado ? null : t(f, "desconto"), valorTotal: informado || null,
      prazoDias: t(f, "prazoDias"), validade: t(f, "validade"), recebidaEm: t(f, "recebidaEm"), observacao: t(f, "observacao"),
    }, propostaId ?? undefined);
  }, propostaId ? "Proposta corrigida." : "Proposta lançada.");
  if (r.erro || !informado) return r;
  // O total é a soma dos itens com o desconto, e pode ficar a centavos do valor digitado.
  const total = (await obterContratacao(a, id)).propostas.find((p) => p.id === gravada)?.valorTotal;
  const digitado = lerValorBr(informado);
  if (!total || digitado == null || dec(total) === digitado) return r;
  return { ok: `${r.ok} Com o desconto aplicado item a item, o total fica em ${moeda(total)}. Para o valor exato, informe os preços por item.` };
}

export async function acaoSalvarPrecos(orcamentoId: string, id: string, propostaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  const precos: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("p_")) precos[k.slice(2)] = String(v);
  const r = await executar(orcamentoId, () => salvarPrecosDaProposta(a, id, propostaId, precos));
  if (r.erro) return r;
  redirect(`/orcamentos/${orcamentoId}/contratacao`);
}

export async function acaoRemoverProposta(orcamentoId: string, id: string, propostaId: string): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => removerProposta(a, id, propostaId));
}

export async function acaoJulgar(orcamentoId: string, id: string, propostaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => julgarProposta(a, id, propostaId, t(f, "situacao"), t(f, "motivo")));
}

export async function acaoAutorizar(orcamentoId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => autorizarContratacao(a, id, { vencedoraId: t(f, "vencedoraId") || null, justificativa: t(f, "justificativa") }), "Resultado autorizado.");
}

export async function acaoCancelar(orcamentoId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => cancelarContratacao(a, id, t(f, "motivo")), "Registro cancelado.");
}

export async function acaoConvidar(orcamentoId: string, id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  let temConta = false;
  const r = await executar(orcamentoId, async () => { temConta = (await convidarParaASelecao(a, id, t(f, "empresaId"))).temConta; });
  if (r.erro) return r;
  return { ok: temConta
    ? "Empresa convidada. O convite já aparece na área do fornecedor dela."
    : "Empresa convidada. O convite aparece na área do fornecedor quando ela entrar com este CNPJ e o e-mail cadastrado para a empresa." };
}

export async function acaoRetirarConvite(orcamentoId: string, id: string, conviteId: string): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => retirarConviteDaSelecao(a, id, conviteId));
}

/** Marca a reunião com o fornecedor selecionado, ou remarca a que está em aberto. */
export async function acaoMarcarReuniao(orcamentoId: string, contratacaoId: string, propostaId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  let texto = "Reunião marcada.";
  try {
    return await executar(orcamentoId, async () => {
      const r = await marcarReuniao(a, contratacaoId, propostaId, { data: t(f, "data"), hora: t(f, "hora"), local: t(f, "local"), link: t(f, "link"), observacao: t(f, "observacao") });
      const feito = r.remarcada ? "Reunião remarcada." : "Reunião marcada.";
      texto = r.email === "enviado" ? `${feito} O aviso foi enviado por e-mail.`
        : r.email === "falhou" ? `${feito} O e-mail automático falhou: envie a mensagem pronta.` : `${feito} Envie a mensagem pronta ao fornecedor.`;
    }).then((e) => (e.erro ? e : { ok: texto }));
  } catch (e) {
    if (e instanceof ReuniaoInvalida) return { erro: Object.values(e.erros)[0] };
    throw e;
  }
}

export async function acaoConcluirReuniao(orcamentoId: string, reuniaoId: string): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => concluirReuniao(a, reuniaoId), "Reunião registrada como realizada.");
}

export async function acaoCancelarReuniao(orcamentoId: string, reuniaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(orcamentoId, () => cancelarReuniao(a, reuniaoId, t(f, "motivo")), "Reunião cancelada.");
}

/** A equipe abriu o e-mail ou o WhatsApp com a mensagem pronta. */
export async function acaoRegistrarAvisoDaReuniao(reuniaoId: string, canal: "email" | "whatsapp"): Promise<void> {
  const a = comoAtor(await exigirUsuario());
  await registrarAvisoManual(a, reuniaoId, canal === "whatsapp" ? "whatsapp" : "email");
}
