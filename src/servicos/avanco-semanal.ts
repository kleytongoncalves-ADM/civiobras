/**
 * Regras do acompanhamento semanal da obra: semana de referência, percentual sugerido pela quantidade,
 * checagens do registro, status de cada atividade e análise da semana. Tudo puro, para a tela e para o teste.
 * O registro em si é uma linha de serviço no diário de obra; o avanço só vale no cronograma quando o diário é assinado.
 */
import { diaDeTrabalho, isoParaData, somarDias, type Calendario } from "./cpm";

// ---------------------------------------------------------------------------
// Semana
// ---------------------------------------------------------------------------
export type Semana = {
  /** Segunda-feira e domingo da semana. */
  inicio: string; fim: string;
  /** Data em que o previsto e o executado são lidos: o domingo da semana ou hoje, o que vier primeiro. */
  referencia: string;
  anterior: string; proxima: string | null;
  atual: boolean;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Semana de segunda a domingo que contém a data. Semana futura não existe aqui: a data passa a ser hoje. */
export function semanaDe(data: string | null | undefined, hoje: string): Semana {
  const dia = data && ISO.test(data) && !Number.isNaN(isoParaData(data).getTime()) && data <= hoje ? data : hoje;
  const dow = isoParaData(dia).getUTCDay();
  const inicio = somarDias(dia, dow === 0 ? -6 : 1 - dow);
  const fim = somarDias(inicio, 6);
  const atual = hoje >= inicio && hoje <= fim;
  return { inicio, fim, referencia: atual ? hoje : fim, anterior: somarDias(inicio, -7), proxima: atual ? null : somarDias(inicio, 7), atual };
}

/**
 * Dia do diário que recebe o registro da semana: o último dia de trabalho da semana (hoje, na semana em curso)
 * que ainda não tem diário assinado. Sem dia de trabalho livre, vale o último dia livre. Sem nenhum, não há onde registrar.
 * Quando a atividade já tem registro em diário assinado na semana, o novo registro só cabe em dia posterior a ele
 * (`depoisDe`): o que foi assinado não se corrige com data anterior.
 */
export function diaDoRegistro(semana: Pick<Semana, "inicio" | "referencia">, assinados: Set<string>, cal: Calendario, inicioDoCronograma: string, depoisDe?: string | null): string | null {
  const livres: string[] = [];
  const piso = [semana.inicio, inicioDoCronograma, depoisDe ? somarDias(depoisDe, 1) : semana.inicio].sort().at(-1)!;
  for (let d = semana.referencia; d >= piso; d = somarDias(d, -1)) if (!assinados.has(d)) livres.push(d);
  if (!livres.length) return null;
  // Na semana em curso, o registro é do dia em que é feito.
  if (livres[0] === semana.referencia && diaDeTrabalho(livres[0], { ...cal, tipo: "uteis" })) return livres[0];
  return livres.find((d) => diaDeTrabalho(d, { ...cal, tipo: "uteis" })) ?? livres[0];
}

// ---------------------------------------------------------------------------
// Percentual sugerido
// ---------------------------------------------------------------------------
const duasCasas = (v: number) => Math.round(v * 100) / 100;

/**
 * Percentual acumulado sugerido: quantidade executada acumulada dividida pela quantidade prevista da atividade.
 * O acumulado é o avanço anterior mais a quantidade da semana. Sem item do contrato ou sem quantidade, não há sugestão.
 */
export function sugerirAvanco(x: { anterior: number; quantidade: number | null | undefined; prevista: number | null | undefined }): number | null {
  if (!(x.prevista && x.prevista > 0) || !(x.quantidade && x.quantidade > 0)) return null;
  return duasCasas(Math.min(100, x.anterior + (x.quantidade / x.prevista) * 100));
}

/** A quantidade da semana, somada ao que já foi executado, cabe na quantidade prevista da atividade? */
export function quantidadeCabe(x: { anterior: number; quantidade: number; prevista: number }): boolean {
  return x.anterior + (x.quantidade / x.prevista) * 100 <= 100.005;
}

// ---------------------------------------------------------------------------
// Avanço calculado pela quantidade (atividade com item do contrato)
// ---------------------------------------------------------------------------
/**
 * Quantidades de uma atividade com item do contrato. `base` é o último avanço informado (%), ponto de partida da conta;
 * `acumulada` é a quantidade já lançada em diário assinado depois dele; `prevista` é a quantidade da atividade no contrato vigente.
 */
export type ContaDaAtividade = { base: number; acumulada: number; prevista: number };

/** Avanço acumulado: ponto de partida + quantidade executada ÷ quantidade prevista, com duas casas e teto de 100%. A mesma conta do banco. */
export function avancoCalculado(x: ContaDaAtividade & { quantidade?: number }): number {
  const v = x.base + duasCasas(((x.acumulada + (x.quantidade ?? 0)) / x.prevista) * 100);
  return Math.min(100, Math.round(v * 10000) / 10000);
}

/** Quantidade que ainda cabe na atividade, na unidade do item. */
export function saldoDaAtividade(x: ContaDaAtividade): number {
  return Math.max(0, Math.round(((x.prevista * (100 - x.base)) / 100 - x.acumulada) * 10000) / 10000);
}

/** A quantidade cabe no saldo? A folga é a mesma do percentual: meio centésimo de ponto. */
export function cabeNoSaldo(x: ContaDaAtividade, quantidade: number): boolean {
  return x.base + ((x.acumulada + quantidade) / x.prevista) * 100 <= 100.005;
}

/** Como o executado da atividade foi obtido. */
export type ModoDoAvanco = "calculado" | "informado" | "medicao";
export const ROTULO_MODO: Record<ModoDoAvanco, string> = { calculado: "Calculado", informado: "Informado", medicao: "Medição" };
export const AJUDA_MODO: Record<ModoDoAvanco, string> = {
  calculado: "Quantidade lançada no diário dividida pela quantidade prevista do item.",
  informado: "Percentual informado à mão, com justificativa.",
  medicao: "Percentual levado pela medição aprovada.",
};

/**
 * Modo da atividade pelo último avanço que vale. Sem avanço nenhum, a atividade com item do contrato já nasce
 * calculada (vai receber quantidade) e a sem item, informada.
 */
export function modoDoAvanco(ultimo: { calculado: boolean; origem: string } | null | undefined, temItem: boolean): ModoDoAvanco {
  if (!ultimo) return temItem ? "calculado" : "informado";
  if (ultimo.calculado) return "calculado";
  return ultimo.origem === "medicao" ? "medicao" : "informado";
}

/** O percentual informado é o sugerido? (diferença de até um centésimo de ponto) */
export const igualAoSugerido = (informado: number, sugerido: number) => Math.abs(informado - sugerido) < 0.01;

// ---------------------------------------------------------------------------
// Checagens do registro (bloco "Sugestão de avanço")
// ---------------------------------------------------------------------------
export const DESCRICAO_MINIMA = { caracteres: 20, palavras: 3 } as const;

export function descricaoSuficiente(t: string | null | undefined): boolean {
  const v = (t ?? "").trim();
  return v.length >= DESCRICAO_MINIMA.caracteres && v.split(/\s+/).filter(Boolean).length >= DESCRICAO_MINIMA.palavras;
}

export type Checagem = { chave: "descricao" | "evidencia" | "quantidade" | "etapa"; rotulo: string; ok: boolean; detalhe: string | null };

export type DadosDaChecagem = {
  descricao: string | null; evidencias: number;
  quantidade: number | null; prevista: number | null; anterior: number;
  semana: { inicio: string; fim: string };
  atividade: { inicio: string | null; fim: string | null; pendentes: string[] } | null;
};

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Atividade prevista para a semana e com as predecessoras concluídas. */
export function coerenteComAEtapa(a: DadosDaChecagem["atividade"], semana: { inicio: string; fim: string }): { ok: boolean; detalhe: string | null } {
  if (!a) return { ok: false, detalhe: "Escolha a atividade." };
  if (a.pendentes.length) return { ok: false, detalhe: `Predecessora sem concluir: ${a.pendentes.slice(0, 3).join(", ")}${a.pendentes.length > 3 ? "…" : ""}.` };
  if (a.inicio && a.inicio > semana.fim) return { ok: false, detalhe: `Atividade prevista para começar em ${dm(a.inicio)}.` };
  return { ok: true, detalhe: a.fim && a.fim < semana.inicio ? `O prazo previsto terminou em ${dm(a.fim)}.` : null };
}

export function checagensDoRegistro(x: DadosDaChecagem): Checagem[] {
  const desc = descricaoSuficiente(x.descricao);
  const semItem = !(x.prevista && x.prevista > 0);
  const temQtd = !!x.quantidade && x.quantidade > 0;
  const cabe = !semItem && temQtd && quantidadeCabe({ anterior: x.anterior, quantidade: x.quantidade!, prevista: x.prevista! });
  const etapa = coerenteComAEtapa(x.atividade, x.semana);
  return [
    { chave: "descricao", rotulo: "Descrição suficiente", ok: desc, detalhe: desc ? null : `Descreva o serviço com pelo menos ${DESCRICAO_MINIMA.caracteres} caracteres.` },
    { chave: "evidencia", rotulo: "Evidência anexada", ok: x.evidencias > 0, detalhe: x.evidencias > 0 ? null : "Anexe foto, boletim ou planilha." },
    { chave: "quantidade", rotulo: "Quantidade compatível", ok: cabe,
      detalhe: cabe ? null : semItem ? "Atividade sem item do contrato: informe o percentual." : !temQtd ? "Informe a quantidade executada." : "A quantidade passa do previsto para a atividade." },
    { chave: "etapa", rotulo: "Coerente com a etapa da obra", ok: etapa.ok, detalhe: etapa.detalhe },
  ];
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------
export type StatusPrazo = "no_prazo" | "atencao" | "atrasado";
export const ROTULO_STATUS: Record<StatusPrazo, string> = { no_prazo: "No prazo", atencao: "Atenção", atrasado: "Atrasado" };
/** Desvio (real menos planejado, em pontos percentuais) a partir do qual a atividade muda de status. */
export const DESVIO = { atencao: 2, atrasado: 10 } as const;
/** Mesmos limites do semáforo do painel gerencial. */
export const IDP = { atencao: 0.95, atrasado: 0.85 } as const;

/**
 * No prazo: até 2 pontos abaixo do planejado. Atenção: de 2 a 10 pontos abaixo.
 * Atrasado: mais de 10 pontos abaixo, ou fim previsto vencido sem chegar a 100%.
 */
export function statusDaAtividade(x: { planejado: number; real: number; fim: string | null; referencia: string }): StatusPrazo {
  const desvio = x.real - x.planejado;
  if (x.real < 100 - 0.0001 && x.fim && x.fim < x.referencia) return "atrasado";
  if (desvio < -DESVIO.atrasado - 0.0001) return "atrasado";
  if (desvio < -DESVIO.atencao - 0.0001) return "atencao";
  return "no_prazo";
}

/** Status geral pelo índice de desempenho de prazo (IDP). Obra não iniciada não tem status. */
export function statusGeral(idp: number | null): StatusPrazo | null {
  if (idp == null) return null;
  return idp < IDP.atrasado ? "atrasado" : idp < IDP.atencao ? "atencao" : "no_prazo";
}

export function fraseDoStatus(s: StatusPrazo | null): string {
  if (s == null) return "A obra ainda não tem avanço previsto até esta semana.";
  if (s === "no_prazo") return "Obra no ritmo do planejado. Mantenha os registros semanais em dia.";
  if (s === "atencao") return "Obra com pequeno desvio em relação ao planejado. Acompanhe as atividades em atenção.";
  return "Obra atrasada em relação ao planejado. Veja as atividades em atraso e registre os impedimentos no diário.";
}

// ---------------------------------------------------------------------------
// Linhas da tabela e resumo
// ---------------------------------------------------------------------------
export type LinhaSemana = {
  id: string; codigo: string; nome: string; inicio: string | null; fim: string | null; marco: boolean; critica: boolean;
  /** Participação no valor do cronograma, em %. */
  peso: number; planejado: number; real: number; status: StatusPrazo;
};

/** Planejado e realizado da obra pela soma das atividades, ponderada pelo peso de cada uma. */
export function resumoDasLinhas(linhas: Pick<LinhaSemana, "peso" | "planejado" | "real">[]) {
  const planejado = linhas.reduce((s, l) => s + (l.peso * l.planejado) / 100, 0);
  const realizado = linhas.reduce((s, l) => s + (l.peso * l.real) / 100, 0);
  return { planejado, realizado, desvio: realizado - planejado };
}

/** Atividades que interessam na semana: previstas para ela, em andamento, fora do prazo ou registradas nela. */
export function emFoco(l: LinhaSemana, semana: { inicio: string; fim: string }, registradas: Set<string>): boolean {
  if (registradas.has(l.id)) return true;
  const naSemana = !!l.inicio && !!l.fim && l.inicio <= semana.fim && l.fim >= semana.inicio;
  if (l.marco) return naSemana || (l.status !== "no_prazo");
  return naSemana || (l.real > 0 && l.real < 100) || (l.status !== "no_prazo" && l.real < 100);
}

// ---------------------------------------------------------------------------
// Análise técnica da semana (bloco 4)
// ---------------------------------------------------------------------------
export type Nivel = "ok" | "sugestao" | "atencao" | "vazio";
export type ItemAnalise = { chave: "etapa" | "descricao" | "medicao" | "evidencias" | "complemento" | "prazo"; rotulo: string; nivel: Nivel; detalhe: string };

/** Diferença, em pontos percentuais, entre o executado e o medido a partir da qual o item pede atenção. */
export const DIFERENCA_MEDICAO = 10;

export type DadosDaAnalise = {
  registros: { codigo: string; descricao: string | null; coerente: boolean; evidencias: number; diarioNumero: number; assinado: boolean }[];
  /** Por item do contrato com atividade em andamento: executado no cronograma e medido, em %. Nulo quando o perfil não vê medição. */
  itens: { numero: string; executado: number; medido: number }[] | null;
  /** Atividades do caminho crítico abaixo do planejado. */
  criticas: { codigo: string; desvio: number }[];
};

const lista = (v: string[], n = 3) => `${v.slice(0, n).join(", ")}${v.length > n ? ` e mais ${v.length - n}` : ""}`;
const pontos = (n: number) => { const v = Math.round(Math.abs(n) * 10) / 10; return `${String(v).replace(".", ",")} ${v === 1 ? "ponto" : "pontos"}`; };

export function analiseDaSemana(x: DadosDaAnalise): ItemAnalise[] {
  const r = x.registros;
  const sem = r.length === 0;
  const foraDaEtapa = [...new Set(r.filter((i) => !i.coerente).map((i) => i.codigo))];
  const curtas = [...new Set(r.filter((i) => !descricaoSuficiente(i.descricao)).map((i) => i.codigo))];
  const semEvidencia = [...new Set(r.filter((i) => i.evidencias === 0).map((i) => i.codigo))];
  const abertos = [...new Set(r.filter((i) => !i.assinado).map((i) => i.diarioNumero))].sort((a, b) => a - b);
  const divergentes = (x.itens ?? []).filter((i) => Math.abs(i.executado - i.medido) > DIFERENCA_MEDICAO + 0.0001);
  const complemento = [
    ...(abertos.length ? [`Assine o diário nº ${lista(abertos.map(String))} para o avanço valer no cronograma`] : []),
    ...(curtas.length ? [`complete a descrição de ${lista(curtas)}`] : []),
    ...(semEvidencia.length ? [`anexe evidência a ${lista(semEvidencia)}`] : []),
  ];
  const frase = (v: string[]) => { const t = v.join("; "); return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`; };
  return [
    { chave: "etapa", rotulo: "Serviço compatível com a etapa atual", nivel: sem ? "vazio" : foraDaEtapa.length ? "atencao" : "ok",
      detalhe: sem ? "Sem registro nesta semana." : foraDaEtapa.length ? `Fora do período previsto ou com predecessora aberta: ${lista(foraDaEtapa)}.` : "Os registros são de atividades previstas para o período." },
    { chave: "descricao", rotulo: "Descrição clara e objetiva", nivel: sem ? "vazio" : curtas.length ? "sugestao" : "ok",
      detalhe: sem ? "Sem registro nesta semana." : curtas.length ? `Descrição curta em ${lista(curtas)}.` : "Todos os registros descrevem o serviço." },
    { chave: "medicao", rotulo: "Percentual coerente com a medição", nivel: x.itens == null || x.itens.length === 0 ? "vazio" : divergentes.length ? "atencao" : "ok",
      detalhe: x.itens == null ? "Seu perfil não consulta medições." : x.itens.length === 0 ? "Nenhum item com avanço ou medição até esta semana."
        : divergentes.length ? `Diferença acima de ${DIFERENCA_MEDICAO} pontos entre executado e medido: ${lista(divergentes.map((i) => `item ${i.numero} (${pontos(i.executado - i.medido)})`))}.`
        : `Executado e medido com até ${DIFERENCA_MEDICAO} pontos de diferença em todos os itens.` },
    { chave: "evidencias", rotulo: "Evidências suficientes", nivel: sem ? "vazio" : semEvidencia.length ? "sugestao" : "ok",
      detalhe: sem ? "Sem registro nesta semana." : semEvidencia.length ? `Sem foto nem arquivo: ${lista(semEvidencia)}.` : "Todo registro tem foto ou arquivo." },
    { chave: "complemento", rotulo: "Necessidade de complemento", nivel: complemento.length ? "sugestao" : sem ? "vazio" : "ok",
      detalhe: complemento.length ? frase(complemento) : sem ? "Sem registro nesta semana." : "Nada a complementar." },
    { chave: "prazo", rotulo: "Risco de atraso no prazo", nivel: x.criticas.length ? "atencao" : "ok",
      detalhe: x.criticas.length ? `Caminho crítico abaixo do planejado: ${lista(x.criticas.map((c) => `${c.codigo} (${pontos(c.desvio)})`))}.` : "Nenhuma atividade crítica abaixo do planejado." },
  ];
}
