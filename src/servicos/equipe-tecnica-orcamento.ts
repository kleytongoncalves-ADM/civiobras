import "server-only";
import { ErroDeRegra } from "../lib/db";
import { buscarServicos } from "./assistente";
import { calcularEquipe, FUNCOES, type ChaveFuncao, type LinhaEquipe } from "./equipe-tecnica";
import type { Ator } from "./obras";
import { adicionarComposicao, basesDisponiveis, etapaPeloNome } from "./orcamentos";
import type { Regra } from "../lib/decimal";

export type PrecoDaFuncao = { composicaoId: string; tabelaId: string; custo: number | null; descricao: string };

/** Composições das funções na base SINAPI escolhida no orçamento, com o custo na data-base. */
export async function precosDaEquipe(a: Ator, orcamentoId: string, regra: Regra): Promise<{ tabelaId: string | null; precos: Partial<Record<ChaveFuncao, PrecoDaFuncao>> }> {
  const sinapi = (await basesDisponiveis(a, orcamentoId)).find((b) => b.escolhida && b.fonte === "sinapi");
  if (!sinapi) return { tabelaId: null, precos: {} };
  const achados = await buscarServicos(a, { tabelaIds: [sinapi.tabelaId], codigos: FUNCOES.map((f) => f.codigo), limite: 40, regra });
  const precos: Partial<Record<ChaveFuncao, PrecoDaFuncao>> = {};
  for (const f of FUNCOES) {
    const k = achados.find((x) => x.codigo === f.codigo && x.unidade.toUpperCase() === f.unidade);
    if (k) precos[f.chave] = { composicaoId: k.id, tabelaId: k.tabelaId, custo: k.custo == null ? null : Number(k.custo), descricao: k.descricao };
  }
  return { tabelaId: sinapi.tabelaId, precos };
}

/** Lança a equipe na etapa escolhida: uma linha por função, com a conta na memória de cálculo. */
export async function lancarEquipe(a: Ator, orcamentoId: string, d: { nomeEtapa: string; horasMes: number; linhas: LinhaEquipe[]; regra: Regra }): Promise<number> {
  if (!(d.horasMes > 0 && d.horasMes <= 300)) throw new ErroDeRegra("Informe as horas por mês dos horistas (até 300).");
  const { precos } = await precosDaEquipe(a, orcamentoId, d.regra);
  const linhas = calcularEquipe(d.linhas, d.horasMes, {});
  if (!linhas.length) throw new ErroDeRegra("Informe ao menos uma função com pessoas e meses.");
  const faltando = linhas.filter((l) => !precos[l.chave]).map((l) => l.funcao.nome);
  if (faltando.length) throw new ErroDeRegra(`A base SINAPI escolhida não tem: ${faltando.join(", ")}.`);
  const etapaId = await etapaPeloNome(a, orcamentoId, d.nomeEtapa || "Administração local");
  for (const l of linhas) {
    const p = precos[l.chave]!;
    await adicionarComposicao(a, orcamentoId, p.composicaoId, {
      etapaId, quantidade: String(l.quantidade).replace(".", ","), memoria: l.memoria, tipoBdi: "obra", tabelaId: p.tabelaId, assuntoId: "administracao",
    });
  }
  return linhas.length;
}
