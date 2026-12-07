import "server-only";
import { ErroDeRegra } from "../lib/db";
import { dec, lerValorBr, texto, ZERO, type Dec, type Regra } from "../lib/decimal";
import { buscarServicos } from "./assistente";
import {
  calcularEquipe, codigoComSalario, FUNCOES, FUNCOES_MENSAIS, funcaoDoItem, linhasDoSalario, memoriaDaEquipe, pessoasEMeses, salarioDasLinhas,
  type ChaveFuncao, type LinhaEquipe,
} from "./equipe-tecnica";
import type { Ator } from "./obras";
import {
  basesDisponiveis, editarItem, etapaPeloNome, gravarItemDeEquipe, insumosDoOrcamento, obterOrcamento, predefinidos, removerItem,
  type Item, type OrcamentoCompleto,
} from "./orcamentos";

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

/** Percentual de encargos de mensalista que o orçamento carrega, travado pela tabela da Caixa. */
export const encargosDeMensalista = (o: Pick<OrcamentoCompleto, "encargosMensalista" | "tipoObraBdi" | "fonte" | "uf" | "mes" | "regime">): string | null =>
  o.encargosMensalista ?? predefinidos(o.tipoObraBdi, o).encargos?.mensalista ?? null;

export type FuncaoNoOrcamento = {
  chave: ChaveFuncao; itemId: string; numero: string; etapa: string; salarioInformado: boolean;
  pessoas: number; meses: number; quantidade: number;
  /** Em reais, com duas casas; só com salário informado. */
  salario: string | null; alimentacao: string | null; transporte: string | null; epi: string | null; justificativa: string | null;
  custoUnitario: string | null; total: string;
};

/** Funções da equipe técnica já lançadas no orçamento: um item por função (o primeiro, se houver repetição antiga). */
export async function equipeNoOrcamento(a: Ator, o: OrcamentoCompleto): Promise<Partial<Record<ChaveFuncao, FuncaoNoOrcamento>>> {
  const achados: { item: Item; etapa: string; chave: ChaveFuncao; salarioInformado: boolean }[] = [];
  for (const e of o.etapas) for (const i of e.itens) {
    const f = funcaoDoItem(i);
    if (f && !achados.some((x) => x.chave === f.funcao.chave)) achados.push({ item: i, etapa: e.nome, chave: f.funcao.chave, salarioInformado: f.salarioInformado });
  }
  const linhas = achados.some((x) => x.salarioInformado) ? await insumosDoOrcamento(a, o.id) : new Map();
  const out: Partial<Record<ChaveFuncao, FuncaoNoOrcamento>> = {};
  const reais = (v: Dec) => (v > ZERO ? texto(v) : null);
  for (const x of achados) {
    const funcao = FUNCOES.find((f) => f.chave === x.chave)!;
    const quantidade = Number(x.item.quantidade);
    // Horista entra em horas: pessoas e meses só são lidos de volta para os mensalistas.
    const pm = funcao.unidade === "MES" ? pessoasEMeses(x.item.memoria, quantidade) : { pessoas: 0, meses: 0 };
    const s = x.salarioInformado ? salarioDasLinhas(linhas.get(x.item.id) ?? []) : null;
    out[x.chave] = {
      chave: x.chave, itemId: x.item.id, numero: x.item.numero, etapa: x.etapa, salarioInformado: x.salarioInformado && !!s, ...pm, quantidade,
      salario: s ? texto(s.salario) : null, alimentacao: s ? reais(s.beneficios.alimentacao) : null, transporte: s ? reais(s.beneficios.transporte) : null,
      epi: s ? reais(s.beneficios.epi) : null, justificativa: x.salarioInformado ? x.item.justificativa : null,
      custoUnitario: x.item.custoUnitario, total: x.item.total,
    };
  }
  return out;
}

const q = (v: number) => String(v).replace(".", ",");

/**
 * Lança a equipe pela tela Equipe técnica: uma linha por função, com a conta na memória de cálculo.
 * Função que já está no orçamento tem a quantidade atualizada no mesmo item (o salário informado, se houver, continua).
 */
export async function lancarEquipe(a: Ator, orcamentoId: string, d: { nomeEtapa: string; horasMes: number; linhas: LinhaEquipe[]; regra: Regra }): Promise<number> {
  if (!(d.horasMes > 0 && d.horasMes <= 300)) throw new ErroDeRegra("Informe as horas por mês dos horistas (até 300).");
  const { precos } = await precosDaEquipe(a, orcamentoId, d.regra);
  const linhas = calcularEquipe(d.linhas, d.horasMes, {});
  if (!linhas.length) throw new ErroDeRegra("Informe ao menos uma função com pessoas e meses.");
  const atuais = await equipeNoOrcamento(a, await obterOrcamento(a, orcamentoId));
  const faltando = linhas.filter((l) => !precos[l.chave] && !atuais[l.chave]).map((l) => l.funcao.nome);
  if (faltando.length) throw new ErroDeRegra(`A base SINAPI escolhida não tem: ${faltando.join(", ")}.`);
  let etapaId: string | null = null;
  for (const l of linhas) {
    const atual = atuais[l.chave];
    if (atual) { await editarItem(a, orcamentoId, atual.itemId, { quantidade: q(l.quantidade), memoria: l.memoria }); continue; }
    const p = precos[l.chave]!;
    etapaId ??= await etapaPeloNome(a, orcamentoId, d.nomeEtapa || "Administração local");
    await gravarItemDeEquipe(a, orcamentoId, { etapaId, quantidade: q(l.quantidade), memoria: l.memoria, composicaoId: p.composicaoId, tabelaId: p.tabelaId });
  }
  return linhas.length;
}

export type LinhaMensal = {
  chave: ChaveFuncao; pessoas: number; meses: number;
  /** Texto digitado, em reais. Em branco, vale o preço do SINAPI. */
  salario?: string; alimentacao?: string; transporte?: string; epi?: string; justificativa?: string;
};

const duasCasas = (v: number) => Math.round(v * 100) / 100;

function valor(rotulo: string, funcao: string, t: string | undefined): Dec {
  if (!t?.trim()) return ZERO;
  const v = lerValorBr(t);
  if (v == null || v < ZERO) throw new ErroDeRegra(`${rotulo} de ${funcao}: informe um valor em reais.`);
  if (v > dec("999999")) throw new ErroDeRegra(`${rotulo} de ${funcao}: valor alto demais.`);
  return v;
}

/**
 * Bloco "Equipe técnica mensal" de Dados do orçamento. Grava nos mesmos itens da tela Equipe técnica:
 * função preenchida entra ou é atualizada na etapa Administração local; função em branco que estava no orçamento sai.
 * Sem salário, vale a composição do SINAPI. Com salário, o item passa a ter analítica própria
 * (salário, encargos de mensalista do orçamento e benefícios), com justificativa.
 */
export async function salvarEquipeMensal(a: Ator, orcamentoId: string, linhas: LinhaMensal[]): Promise<{ gravadas: number; retiradas: number }> {
  const o = await obterOrcamento(a, orcamentoId);
  if (o.situacao !== "rascunho") throw new ErroDeRegra("Orçamento aprovado não pode ser alterado. Crie uma nova versão.");
  const atuais = await equipeNoOrcamento(a, o);
  const { precos } = await precosDaEquipe(a, orcamentoId, o.arredondamento);
  const encargosPct = encargosDeMensalista(o);

  type Gravar = { chave: ChaveFuncao; itemId: string | null; quantidade: number; memoria: string; composicao: { composicaoId: string; tabelaId: string } | null;
    comSalario: Parameters<typeof gravarItemDeEquipe>[2]["comSalario"] };
  const gravar: Gravar[] = [], retirar: string[] = [];
  for (const f of FUNCOES_MENSAIS) {
    const l = linhas.find((x) => x.chave === f.chave);
    const atual = atuais[f.chave];
    const pessoas = duasCasas(l?.pessoas ?? 0), meses = duasCasas(l?.meses ?? 0);
    if (!(pessoas > 0)) {
      // Linha em branco: sai do orçamento se estava lá. Salário digitado sem pessoas é esquecimento, não retirada.
      if (l?.salario?.trim() && !atual) throw new ErroDeRegra(`${f.nome}: informe quantas pessoas.`);
      if (atual) retirar.push(atual.itemId);
      continue;
    }
    if (!(meses > 0)) throw new ErroDeRegra(`${f.nome}: informe o número de meses.`);
    if (pessoas > 99 || meses > 240) throw new ErroDeRegra(`${f.nome}: confira pessoas e meses.`);
    const salario = valor("Salário", f.nome, l?.salario);
    const quantidade = duasCasas(pessoas * meses), memoria = memoriaDaEquipe(pessoas, meses);
    if (salario > ZERO) {
      if (!encargosPct) throw new ErroDeRegra("Este orçamento não tem o percentual de encargos de mensalista da base. Deixe o salário em branco para usar o preço do SINAPI.");
      const beneficios = { alimentacao: valor("Alimentação", f.nome, l?.alimentacao), transporte: valor("Transporte", f.nome, l?.transporte), epi: valor("EPI", f.nome, l?.epi) };
      const justificativa = l?.justificativa?.trim() ?? "";
      if (justificativa.length < 10) throw new ErroDeRegra(`${f.nome}: informe a justificativa do salário (pelo menos 10 caracteres).`);
      const mesmo = atual?.salarioInformado && atual.quantidade === quantidade && atual.pessoas === pessoas && atual.salario === texto(salario)
        && (atual.alimentacao ?? "0.00") === texto(beneficios.alimentacao) && (atual.transporte ?? "0.00") === texto(beneficios.transporte)
        && (atual.epi ?? "0.00") === texto(beneficios.epi) && (atual.justificativa ?? "") === justificativa;
      if (mesmo) continue;
      gravar.push({ chave: f.chave, itemId: atual?.itemId ?? null, quantidade, memoria, composicao: null, comSalario: {
        codigo: codigoComSalario(f), descricao: `${f.nome.toUpperCase()}, MENSALISTA, COM SALÁRIO INFORMADO`, justificativa,
        linhas: linhasDoSalario({ funcao: f, salario, encargosPct, beneficios }),
      } });
      continue;
    }
    if (l?.alimentacao?.trim() || l?.transporte?.trim() || l?.epi?.trim()) throw new ErroDeRegra(`${f.nome}: os benefícios valem com o salário informado. No preço do SINAPI eles já estão incluídos.`);
    const p = precos[f.chave];
    if (!p) throw new ErroDeRegra(`A base SINAPI escolhida não tem ${f.nome}. Informe o salário mensal.`);
    if (atual && !atual.salarioInformado && atual.quantidade === quantidade && atual.pessoas === pessoas) continue;
    gravar.push({ chave: f.chave, itemId: atual?.itemId ?? null, quantidade, memoria, composicao: { composicaoId: p.composicaoId, tabelaId: p.tabelaId }, comSalario: null });
  }

  let etapaId: string | null = null;
  for (const g of gravar) {
    if (!g.itemId) etapaId ??= await etapaPeloNome(a, orcamentoId, "Administração local");
    await gravarItemDeEquipe(a, orcamentoId, {
      itemId: g.itemId, etapaId: g.itemId ? null : etapaId, quantidade: q(g.quantidade), memoria: g.memoria,
      composicaoId: g.composicao?.composicaoId ?? null, tabelaId: g.composicao?.tabelaId ?? null, comSalario: g.comSalario,
    });
  }
  for (const id of retirar) await removerItem(a, orcamentoId, id);
  return { gravadas: gravar.length, retiradas: retirar.length };
}
