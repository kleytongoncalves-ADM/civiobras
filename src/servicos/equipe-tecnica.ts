/**
 * Equipe técnica e administração local do orçamento: engenheiro, mestre, encarregado, técnicos, almoxarife, vigia.
 *
 * O preço é o das composições do SINAPI "com encargos complementares" (alimentação, transporte, EPI, exames e seguro).
 * Os encargos sociais já vêm no preço da base, no regime do orçamento (desonerado ou não). Mensalistas entram em mês;
 * horistas (técnico em segurança, servente) em horas, pelas horas trabalhadas no mês.
 */

import { ajustar, arred, dec, div, mul, soma, texto, ZERO, type Dec, type Regra } from "../lib/decimal";

export type ChaveFuncao = "eng-senior" | "eng-pleno" | "eng-junior" | "mestre" | "encarregado" | "tec-edif" | "tec-seg" | "almoxarife" | "vigia" | "servente";
export type Funcao = { chave: ChaveFuncao; nome: string; codigo: string; unidade: "MES" | "H"; papel: string };

export const FUNCOES: Funcao[] = [
  { chave: "eng-senior", nome: "Engenheiro civil sênior", codigo: "93568", unidade: "MES", papel: "Coordena obras grandes ou com várias frentes" },
  { chave: "eng-pleno", nome: "Engenheiro civil pleno", codigo: "93567", unidade: "MES", papel: "Responsável técnico da obra" },
  { chave: "eng-junior", nome: "Engenheiro civil júnior", codigo: "93565", unidade: "MES", papel: "Acompanha a execução e as medições" },
  { chave: "mestre", nome: "Mestre de obras", codigo: "94295", unidade: "MES", papel: "Comanda as equipes no canteiro" },
  { chave: "encarregado", nome: "Encarregado geral de obras", codigo: "93572", unidade: "MES", papel: "Organiza o dia a dia em obras menores" },
  { chave: "tec-edif", nome: "Técnico de edificações", codigo: "100534", unidade: "MES", papel: "Controle de qualidade, apontamentos e projetos" },
  { chave: "tec-seg", nome: "Técnico em segurança do trabalho", codigo: "100309", unidade: "H", papel: "NR-4 e NR-18: segurança do canteiro" },
  { chave: "almoxarife", nome: "Almoxarife", codigo: "93563", unidade: "MES", papel: "Recebe e controla materiais e ferramentas" },
  { chave: "vigia", nome: "Vigia diurno", codigo: "101460", unidade: "MES", papel: "Guarda do canteiro" },
  { chave: "servente", nome: "Servente de apoio e limpeza", codigo: "88316", unidade: "H", papel: "Limpeza do canteiro e apoio geral" },
];

/** 22 dias úteis de 8 horas. Os encargos sociais da base já cobrem descanso remunerado, férias e feriados. */
export const HORAS_MES = 176;

export type Porte = "pequena" | "media" | "grande";
export type Conjunto = { porte: Porte; nome: string; resumo: string; quantidades: Partial<Record<ChaveFuncao, number>> };

/** Equipes de referência. Quantidade é a dedicação: 0,5 = meio período na obra. */
export const CONJUNTOS: Conjunto[] = [
  { porte: "pequena", nome: "Obra pequena", resumo: "Reformas e serviços pontuais, até cerca de R$ 1,5 milhão",
    quantidades: { "eng-junior": 0.25, encarregado: 1 } },
  { porte: "media", nome: "Obra média", resumo: "Edificações e reformas completas, até cerca de R$ 10 milhões",
    quantidades: { "eng-pleno": 0.5, mestre: 1, "tec-seg": 0.5, almoxarife: 1, vigia: 1 } },
  { porte: "grande", nome: "Obra grande", resumo: "Várias frentes ou acima de R$ 10 milhões",
    quantidades: { "eng-senior": 1, "eng-junior": 1, mestre: 1, encarregado: 2, "tec-edif": 1, "tec-seg": 1, almoxarife: 1, vigia: 2 } },
];

export function porteSugerido(totalDoOrcamento: number): Porte {
  if (totalDoOrcamento <= 1_500_000) return "pequena";
  if (totalDoOrcamento <= 10_000_000) return "media";
  return "grande";
}

/** Meses do prazo do cronograma do orçamento (semanas viram meses de 4,345 semanas, arredondados para cima). */
export function mesesDoPrazo(periodos: number, unidade: "semana" | "mes"): number {
  if (!periodos || periodos < 1) return 1;
  return unidade === "mes" ? periodos : Math.max(1, Math.ceil(periodos / 4.345));
}

const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export type LinhaEquipe = { chave: ChaveFuncao; pessoas: number; meses: number };
export type LinhaCalculada = LinhaEquipe & { funcao: Funcao; quantidade: number; memoria: string; custoUnitario: number | null; total: number | null };

/** Quantidade de cada função no orçamento: pessoas × meses (mensalista) ou pessoas × meses × horas por mês (horista). */
export function calcularEquipe(linhas: LinhaEquipe[], horasMes: number, custos: Partial<Record<ChaveFuncao, number | null>>): LinhaCalculada[] {
  const out: LinhaCalculada[] = [];
  for (const l of linhas) {
    const funcao = FUNCOES.find((f) => f.chave === l.chave);
    if (!funcao || !(l.pessoas > 0) || !(l.meses > 0)) continue;
    const horista = funcao.unidade === "H";
    const quantidade = Math.round(l.pessoas * l.meses * (horista ? horasMes : 1) * 100) / 100;
    const pessoas = l.pessoas === 1 ? "1 pessoa" : l.pessoas < 1 ? `dedicação ${fmt(l.pessoas)}` : `${fmt(l.pessoas)} pessoas`;
    const memoria = `${pessoas} × ${fmt(l.meses)} ${l.meses === 1 ? "mês" : "meses"}${horista ? ` × ${fmt(horasMes)} h/mês` : ""}`;
    const custoUnitario = custos[l.chave] ?? null;
    out.push({ ...l, funcao, quantidade, memoria, custoUnitario, total: custoUnitario == null ? null : Math.round(custoUnitario * quantidade * 100) / 100 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Equipe técnica mensal com salário informado (bloco de Dados do orçamento)
// ---------------------------------------------------------------------------

/** Funções de mensalista: as que entram no bloco "Equipe técnica mensal". */
export const FUNCOES_MENSAIS = FUNCOES.filter((f) => f.unidade === "MES");

/** Código do item com salário informado: continua ligado à composição do SINAPI da função. */
export const codigoComSalario = (f: Funcao) => `EQ-${f.codigo}`;

/** Função da equipe técnica a que um item do orçamento pertence, e se o salário foi informado. */
export function funcaoDoItem(i: { fonte: string; codigo: string | null; composicaoId?: string | null }): { funcao: Funcao; salarioInformado: boolean } | null {
  if (!i.codigo) return null;
  if (i.fonte === "sinapi") {
    const funcao = FUNCOES.find((f) => f.codigo === i.codigo);
    return funcao ? { funcao, salarioInformado: false } : null;
  }
  if (i.fonte === "propria" && !i.composicaoId) {
    const funcao = FUNCOES_MENSAIS.find((f) => codigoComSalario(f) === i.codigo);
    return funcao ? { funcao, salarioInformado: true } : null;
  }
  return null;
}

export type Beneficios = { alimentacao: Dec; transporte: Dec; epi: Dec };
export type LinhaDoSalario = { codigo: "SAL" | "ENC" | "ALI" | "TRA" | "EPI"; descricao: string; unidade: "MES"; tipo: "mao_de_obra"; coeficiente: string; preco: string };

const pctBr = (v: string) => `${Number(v).toFixed(2).replace(".", ",")}%`;

/** Descrição da linha de encargos: traz o percentual de mensalista que o orçamento carrega. */
export const descricaoDosEncargos = (encargosPct: string) => `ENCARGOS SOCIAIS DE MENSALISTA (${pctBr(encargosPct)})`;

/**
 * Analítica do item com salário informado, por pessoa e por mês: salário, encargos de mensalista e benefícios.
 * O 13º e as férias já estão dentro do percentual de encargos e não entram de novo.
 */
export function linhasDoSalario(d: { funcao: Funcao; salario: Dec; encargosPct: string; beneficios: Beneficios }): LinhaDoSalario[] {
  const linha = (codigo: LinhaDoSalario["codigo"], descricao: string, valor: Dec): LinhaDoSalario =>
    ({ codigo, descricao, unidade: "MES", tipo: "mao_de_obra", coeficiente: "1.0000000", preco: texto(arred(valor, 4), 4) });
  const linhas = [
    linha("SAL", `SALÁRIO MENSAL: ${d.funcao.nome.toUpperCase()}`, d.salario),
    linha("ENC", descricaoDosEncargos(d.encargosPct), mul(d.salario, div(dec(d.encargosPct), dec(100)))),
  ];
  if (d.beneficios.alimentacao > ZERO) linhas.push(linha("ALI", "ALIMENTAÇÃO (BENEFÍCIO MENSAL)", d.beneficios.alimentacao));
  if (d.beneficios.transporte > ZERO) linhas.push(linha("TRA", "TRANSPORTE (BENEFÍCIO MENSAL)", d.beneficios.transporte));
  if (d.beneficios.epi > ZERO) linhas.push(linha("EPI", "EPI E UNIFORME (BENEFÍCIO MENSAL)", d.beneficios.epi));
  return linhas;
}

export type CustoMensal = {
  salario: Dec; encargos: Dec; beneficios: Dec;
  /** Custo mensal de uma pessoa, com as casas decimais do orçamento. */
  total: Dec;
  /** Só demonstração: já estão dentro dos encargos de mensalista. */
  decimoTerceiro: Dec; ferias: Dec;
};

/** Custo mensal de uma pessoa = salário × (1 + encargos de mensalista) + benefícios mensais. */
export function custoMensalInformado(d: { funcao: Funcao; salario: Dec; encargosPct: string; beneficios: Beneficios }, regra: Regra): CustoMensal {
  const linhas = linhasDoSalario(d);
  const valor = (codigo: string) => dec(linhas.find((l) => l.codigo === codigo)?.preco ?? "0");
  const beneficios = soma(valor("ALI"), valor("TRA"), valor("EPI"));
  const total = ajustar(soma(valor("SAL"), valor("ENC"), beneficios), 2, regra);
  const doze = dec(12);
  return {
    salario: d.salario, encargos: valor("ENC"), beneficios, total,
    decimoTerceiro: arred(div(d.salario, doze)),
    ferias: arred(div(mul(d.salario, dec(4)), dec(36))),
  };
}

/** Salário e benefícios de volta, a partir da analítica congelada do item. */
export function salarioDasLinhas(linhas: { codigo: string; preco: string | null }[]): { salario: Dec; beneficios: Beneficios } | null {
  const valor = (codigo: string) => dec(linhas.find((l) => l.codigo === codigo)?.preco ?? "0");
  const salario = valor("SAL");
  if (salario <= ZERO) return null;
  return { salario, beneficios: { alimentacao: valor("ALI"), transporte: valor("TRA"), epi: valor("EPI") } };
}

const duasCasas = (v: number) => Math.round(v * 100) / 100;

/** Memória de cálculo do item de mensalista: "1 pessoa × 6 meses", "dedicação 0,5 × 6 meses". */
export function memoriaDaEquipe(pessoas: number, meses: number): string {
  const p = pessoas === 1 ? "1 pessoa" : pessoas < 1 ? `dedicação ${fmt(pessoas)}` : `${fmt(pessoas)} pessoas`;
  return `${p} × ${fmt(meses)} ${meses === 1 ? "mês" : "meses"}`;
}

/** Pessoas e meses de volta, a partir da memória; se ela foi reescrita, a quantidade inteira vira os meses de uma pessoa. */
export function pessoasEMeses(memoria: string | null, quantidade: number): { pessoas: number; meses: number } {
  const n = (v: string) => Number(v.replace(/\./g, "").replace(",", "."));
  const m = /^(?:dedicação ([\d.,]+)|([\d.,]+) pessoas?) × ([\d.,]+) (?:mês|meses)/.exec(memoria?.trim() ?? "");
  if (m) {
    const pessoas = n(m[1] ?? m[2]), meses = n(m[3]);
    if (pessoas > 0 && meses > 0 && Math.abs(duasCasas(pessoas * meses) - quantidade) < 0.005) return { pessoas, meses };
  }
  return { pessoas: 1, meses: quantidade };
}
