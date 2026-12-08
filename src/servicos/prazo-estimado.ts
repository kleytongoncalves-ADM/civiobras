import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { calcularCpm, CicloNoCronograma, type TipoDependencia } from "./cpm";
import type { Ator } from "./obras";
import { obterOrcamento, rotuloOrcamento } from "./orcamentos";
import { exigir } from "./permissoes";
import { FUNCOES } from "./equipe-tecnica";
import { equipeSugerida, estimarDias, JORNADA } from "./prazo-conta";
import { sugerirSequencia } from "./etapas-obra";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
export { equipeSugerida, estimarDias, JORNADA };

export type LinhaPrazo = {
  itemId: string; numero: string; descricao: string; unidade: string; quantidade: string; fonte: string; codigo: string | null;
  oficio: string | null; coeficiente: number | null; horas: number; horasTodas: number;
  oficios: { nome: string; horas: number; pessoas: number | null }[];
  equipe: number; equipeSalva: boolean; esperaDias: number; duracaoInformada: number | null;
  dias: number | null; origem: "calculada" | "informada" | "sem_mao_de_obra" | "acompanha_prazo";
  /** O serviço termina dentro do período que o cronograma do orçamento reserva para a etapa. */
  cabe: boolean | null;
  /** Pessoas necessárias para caber no período da etapa, quando a equipe atual não basta. */
  equipeParaCaber: number | null;
};
/** Período da etapa no cronograma do orçamento: do primeiro ao último período com percentual. */
export type JanelaEtapa = { de: number; ate: number; dias: number; definida: boolean };
export type DependenciaEtapa = { ordem: number; nome: string; tipo: TipoDependencia; defasagem: number };
export type EtapaPrazo = {
  id: string; ordem: number; nome: string; linhas: LinhaPrazo[]; janela: JanelaEtapa; fora: number; semDuracao: number;
  /** Dias de trabalho da etapa: o serviço mais demorado, já que os serviços da etapa correm juntos. */
  duracao: number;
  dependencias: DependenciaEtapa[];
  /** Texto das dependências como o engenheiro digita: "1; 2II+5". */
  dependeDe: string;
  /** Primeiro e último dia de trabalho pela sequência (dia 1 = primeiro dia da obra). */
  inicioDia: number; terminoDia: number; folga: number; critica: boolean;
  /** Dependências que o cronograma do orçamento não respeita. */
  conflitos: string[];
  /** Predecessoras pela sequência usual da obra, quando a etapa ainda não tem nenhuma (texto como o digitado). */
  sugerida: string;
};

const TIPOS: TipoDependencia[] = ["TI", "II", "TT", "IT"];

/**
 * Lê as dependências digitadas: números das etapas separados por ponto e vírgula ou vírgula,
 * com tipo e defasagem opcionais. "2" é término para início; "3II+5" começa 5 dias depois do início da etapa 3.
 */
export function lerDependencias(textoDigitado: string): { ordem: number; tipo: TipoDependencia; defasagem: number }[] {
  const partes = textoDigitado.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  const lidas = new Map<number, { ordem: number; tipo: TipoDependencia; defasagem: number }>();
  for (const parte of partes) {
    const m = /^(\d{1,3})\s*(TI|II|TT|IT)?\s*([+-]\s*\d{1,3})?$/i.exec(parte);
    if (!m) throw new ErroDeRegra(`Dependência "${parte}" não entendida. Use o número da etapa, como 2 ou 3II+5.`);
    const tipo = (m[2]?.toUpperCase() ?? "TI") as TipoDependencia;
    if (!TIPOS.includes(tipo)) throw new ErroDeRegra(`Tipo de dependência inválido em "${parte}".`);
    lidas.set(Number(m[1]), { ordem: Number(m[1]), tipo, defasagem: m[3] ? Number(m[3].replace(/\s/g, "")) : 0 });
  }
  return [...lidas.values()].sort((x, y) => x.ordem - y.ordem);
}

export const escreverDependencias = (d: { ordem: number; tipo: TipoDependencia; defasagem: number }[]) =>
  d.map((x) => `${x.ordem}${x.tipo === "TI" ? "" : x.tipo}${x.defasagem ? (x.defasagem > 0 ? `+${x.defasagem}` : String(x.defasagem)) : ""}`).join("; ");

/** Confere se o período das duas etapas no cronograma respeita a dependência. Devolve o aviso ou nada. */
export function conflitoNoCronograma(
  etapa: { ordem: number; janela: JanelaEtapa }, pred: { ordem: number; nome: string; janela: JanelaEtapa }, tipo: TipoDependencia, unidade: "semana" | "mes",
): string | null {
  const p = unidade === "mes" ? "mês" : "semana";
  const nome = `${pred.ordem}. ${pred.nome}`;
  if (tipo === "TI" && etapa.janela.de < pred.janela.ate) return `Começa no ${p} ${etapa.janela.de}, antes do término de ${nome} (${p} ${pred.janela.ate}).`;
  if (tipo === "II" && etapa.janela.de < pred.janela.de) return `Começa no ${p} ${etapa.janela.de}, antes do início de ${nome} (${p} ${pred.janela.de}).`;
  if (tipo === "TT" && etapa.janela.ate < pred.janela.ate) return `Termina no ${p} ${etapa.janela.ate}, antes do término de ${nome} (${p} ${pred.janela.ate}).`;
  if (tipo === "IT" && etapa.janela.ate < pred.janela.de) return `Termina no ${p} ${etapa.janela.ate}, antes do início de ${nome} (${p} ${pred.janela.de}).`;
  return null;
}

/** Dias de trabalho por período do cronograma do orçamento. */
export const DIAS_POR_PERIODO = { mes: 22, semana: 5 } as const;

/** Janela da etapa a partir dos percentuais do cronograma; sem distribuição, vale o prazo inteiro. */
export function janelaDaEtapa(percentuais: Record<string, string>, periodos: number, unidade: "semana" | "mes"): JanelaEtapa {
  const usados = Object.entries(percentuais).filter(([, v]) => Number(v) > 0).map(([k]) => Number(k)).filter((k) => k >= 1 && k <= periodos);
  const de = usados.length ? Math.min(...usados) : 1, ate = usados.length ? Math.max(...usados) : periodos;
  return { de, ate, dias: (ate - de + 1) * DIAS_POR_PERIODO[unidade], definida: usados.length > 0 };
}

type Bruta = {
  itemId: string; etapaId: string; ordem: number; descricao: string; unidade: string; quantidade: string; fonte: string; codigo: string | null;
  oficio: string | null; coeficiente: string | null; horasTodas: string | null; oficios: { nome: string; coef: number }[] | null; equipe: number | null; esperaDias: number | null; duracaoInformada: number | null;
};

async function linhasBrutas(c: PoolClient, orcamentoId: string): Promise<Bruta[]> {
  return (await c.query(
    `select i.id as "itemId", i.etapa_id as "etapaId", i.ordem, i.descricao, i.unidade, i.quantidade::text, i.fonte, i.codigo,
            m.descricao as oficio, m.coeficiente::text, t.horas::text as "horasTodas", t.oficios,
            p.equipe, p.espera_dias as "esperaDias", p.duracao_informada as "duracaoInformada"
       from orcamento_item i
       left join lateral (select n.descricao, n.coeficiente from orcamento_item_insumo n
                           where n.item_id = i.id and n.tipo = 'mao_de_obra' and upper(n.unidade) = 'H' order by n.coeficiente desc, n.ordem limit 1) m on true
       left join lateral (
         select sum(coef) as horas, jsonb_agg(jsonb_build_object('nome', nome, 'coef', coef) order by coef desc, nome) as oficios
           from (select n.descricao as nome, sum(n.coeficiente) as coef from orcamento_item_insumo n
                 where n.item_id = i.id and n.tipo = 'mao_de_obra' and upper(n.unidade) = 'H'
                 group by n.descricao) ocupacoes
       ) t on true
       left join orcamento_item_prazo p on p.item_id = i.id
      where i.orcamento_id = $1 order by i.ordem`, [orcamentoId])).rows;
}

/** Itens medidos por tempo (equipe técnica, aluguel mensal): duram o prazo inteiro, não entram na conta da duração. */
const UNIDADES_DE_TEMPO = new Set(["MES", "MÊS", "MESES", "DIA", "DIAS", "SEMANA", "ANO"]);
const CODIGOS_DA_EQUIPE = new Set(FUNCOES.map((f) => f.codigo));
export function acompanhaPrazo(unidade: string, codigo: string | null, fonte: string): boolean {
  return UNIDADES_DE_TEMPO.has(unidade.trim().toUpperCase()) || (fonte === "sinapi" && codigo != null && CODIGOS_DA_EQUIPE.has(codigo));
}

function montarLinha(b: Bruta, numero: string, janelaDias?: number): LinhaPrazo {
  const q = Number(b.quantidade);
  if (acompanhaPrazo(b.unidade, b.codigo, b.fonte) && b.duracaoInformada == null) {
    return {
      cabe: null, equipeParaCaber: null, oficios: [], itemId: b.itemId, numero, descricao: b.descricao, unidade: b.unidade, quantidade: b.quantidade,
      fonte: b.fonte, codigo: b.codigo, oficio: null, coeficiente: null, horas: 0, horasTodas: 0, equipe: 0, equipeSalva: false,
      esperaDias: b.esperaDias ?? 0, duracaoInformada: null, dias: null, origem: "acompanha_prazo",
    };
  }
  const coef = b.coeficiente != null ? Number(b.coeficiente) : null;
  const horas = coef != null ? coef * q : 0;
  const equipe = b.equipe ?? equipeSugerida(horas);
  const dias = estimarDias({ horas, equipe, esperaDias: b.esperaDias ?? 0, informada: b.duracaoInformada });
  const cabe = dias == null || janelaDias == null ? null : dias <= janelaDias;
  const uteis = janelaDias != null ? janelaDias - (b.esperaDias ?? 0) : 0;
  const equipeParaCaber = cabe === false && b.duracaoInformada == null && horas > 0 && uteis > 0 ? Math.ceil(horas / (uteis * JORNADA) - 1e-9) : null;
  return {
    cabe, equipeParaCaber,
    oficios: (b.oficios ?? []).filter(({ coef }) => coef > 0).map(({ nome, coef }) => ({
      nome, horas: coef * q, pessoas: uteis > 0 ? Math.max(1, Math.ceil(coef * q / (uteis * JORNADA) - 1e-9)) : null,
    })),
    itemId: b.itemId, numero, descricao: b.descricao, unidade: b.unidade, quantidade: b.quantidade, fonte: b.fonte, codigo: b.codigo,
    oficio: b.oficio, coeficiente: coef, horas: Math.round(horas * 10) / 10, horasTodas: Math.round(Number(b.horasTodas ?? 0) * q * 10) / 10,
    equipe, equipeSalva: b.equipe != null, esperaDias: b.esperaDias ?? 0, duracaoInformada: b.duracaoInformada,
    dias, origem: b.duracaoInformada != null ? "informada" : horas > 0 ? "calculada" : "sem_mao_de_obra",
  };
}

/**
 * Prazo estimado do orçamento. O prazo da obra é o do cronograma do orçamento; os serviços correm em paralelo
 * dentro do período de cada etapa, então a conta confere se cada um cabe nesse período, sem somar durações.
 */
export async function prazoEstimado(a: Ator, orcamentoId: string): Promise<{
  etapas: EtapaPrazo[]; periodos: number; unidade: "semana" | "mes"; diasDoPrazo: number; horas: number; fora: number; semDuracao: number;
  /** Dias de trabalho que a sequência das etapas pede, pelas dependências. */
  diasDaSequencia: number; temDependencias: boolean; conflitos: number;
  orcamento: { rotulo: string; nome: string; obraNome: string; obraCodigo: string; inicio: string | null };
}> {
  const o = await obterOrcamento(a, orcamentoId);
  const { brutas, deps } = await comContexto(ctx(a), async (c) => ({
    brutas: await linhasBrutas(c, orcamentoId),
    deps: (await c.query(
      `select d.etapa_id as "etapaId", d.predecessora_id as "predecessoraId", d.tipo, d.defasagem
         from orcamento_etapa_dependencia d join orcamento_etapa e on e.id = d.etapa_id where e.orcamento_id = $1`, [orcamentoId])).rows as
      { etapaId: string; predecessoraId: string; tipo: TipoDependencia; defasagem: number }[],
  }));
  const parciais = o.etapas.map((e) => {
    const janela = janelaDaEtapa(e.percentuais, o.periodos, o.unidadePeriodo);
    const linhas = brutas.filter((b) => b.etapaId === e.id).map((b, n) => montarLinha(b, `${e.ordem}.${n + 1}`, janela.dias));
    return {
      id: e.id, ordem: e.ordem, nome: e.nome, linhas, janela, fora: linhas.filter((l) => l.cabe === false).length, semDuracao: linhas.filter((l) => l.dias == null && l.origem !== "acompanha_prazo").length,
      duracao: Math.max(0, ...linhas.map((l) => l.dias ?? 0)),
    };
  });
  const porId = new Map(parciais.map((e) => [e.id, e]));
  const sugestao = sugerirSequencia(parciais.filter((e) => e.linhas.length));
  const cpm = calcularCpm(parciais.map((e) => ({ id: e.id, duracao: e.duracao })), deps.map((d) => ({ atividadeId: d.etapaId, predecessoraId: d.predecessoraId, tipo: d.tipo, defasagem: d.defasagem })));
  const etapas: EtapaPrazo[] = parciais.map((e) => {
    const minhas = deps.filter((d) => d.etapaId === e.id && porId.has(d.predecessoraId))
      .map((d) => ({ ...d, pred: porId.get(d.predecessoraId)! })).sort((x, y) => x.pred.ordem - y.pred.ordem);
    const r = cpm.atividades.get(e.id)!;
    return {
      ...e,
      dependencias: minhas.map((d) => ({ ordem: d.pred.ordem, nome: d.pred.nome, tipo: d.tipo, defasagem: d.defasagem })),
      dependeDe: escreverDependencias(minhas.map((d) => ({ ordem: d.pred.ordem, tipo: d.tipo, defasagem: d.defasagem }))),
      inicioDia: r.es + 1, terminoDia: Math.max(r.es + 1, r.ef), folga: r.folga, critica: deps.length > 0 && r.critica && e.duracao > 0,
      conflitos: minhas.map((d) => conflitoNoCronograma(e, d.pred, d.tipo, o.unidadePeriodo)).filter((x): x is string => !!x),
      sugerida: minhas.length ? "" : escreverDependencias((sugestao.get(e.ordem) ?? []).map((ordem) => ({ ordem, tipo: "TI" as const, defasagem: 0 }))),
    };
  });
  return {
    diasDaSequencia: cpm.prazo, temDependencias: deps.length > 0, conflitos: etapas.reduce((s, e) => s + e.conflitos.length, 0),
    orcamento: { rotulo: rotuloOrcamento(o), nome: o.nome, obraNome: o.obraNome, obraCodigo: o.obraCodigo, inicio: o.inicio ?? null },
    etapas, periodos: o.periodos, unidade: o.unidadePeriodo, diasDoPrazo: o.periodos * DIAS_POR_PERIODO[o.unidadePeriodo],
    horas: Math.round(etapas.reduce((s, e) => s + e.linhas.reduce((t, l) => t + l.horasTodas, 0), 0)),
    fora: etapas.reduce((s, e) => s + e.fora, 0), semDuracao: etapas.reduce((s, e) => s + e.semDuracao, 0),
  };
}

/**
 * Prazo recomendado pelas equipes sugeridas: com dependências, o caminho crítico; sem elas, as etapas uma depois
 * da outra (conta conservadora; informar as dependências permite sobrepor etapas). Em períodos de 22 dias úteis por mês
 * ou 5 por semana, arredondado para cima.
 */
export function prazoRecomendado(etapas: { duracao: number }[], temDependencias: boolean, diasDaSequencia: number, unidade: "semana" | "mes") {
  const dias = temDependencias ? diasDaSequencia : etapas.reduce((s, e) => s + e.duracao, 0);
  return { dias, periodos: Math.min(60, Math.max(1, Math.ceil(dias / DIAS_POR_PERIODO[unidade]))), criterio: temDependencias ? "sequencia" as const : "em_ordem" as const };
}

/** Dias estimados por item do orçamento, para quem monta o cronograma do contrato. */
export async function diasPorItemDoOrcamento(c: PoolClient, orcamentoId: string): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  for (const b of await linhasBrutas(c, orcamentoId)) {
    const l = montarLinha(b, "");
    if (l.dias != null) m.set(l.itemId, l.dias);
  }
  return m;
}

export type PremissaPrazo = { itemId: string; equipe: string; esperaDias: string; duracaoInformada: string };

/** Grava a equipe, a espera técnica e a duração informada de cada serviço. Campo vazio volta à sugestão. */
export async function salvarPremissasDePrazo(a: Ator, orcamentoId: string, premissas: PremissaPrazo[]): Promise<void> {
  exigir(a, "orcamento.editar");
  await obterOrcamento(a, orcamentoId);
  const inteiro = (v: string, min: number, max: number, campo: string): number | null => {
    const t = v.trim();
    if (!t) return null;
    const n = Number(t);
    if (!Number.isInteger(n) || n < min || n > max) throw new ErroDeRegra(`${campo}: use um número inteiro de ${min} a ${max}.`);
    return n;
  };
  await comContexto(ctx(a), async (c) => {
    const validos = new Set((await c.query("select id from orcamento_item where orcamento_id = $1", [orcamentoId])).rows.map((r) => r.id as string));
    for (const p of premissas) {
      if (!validos.has(p.itemId)) continue;
      const equipe = inteiro(p.equipe, 1, 200, "Pessoas");
      const espera = inteiro(p.esperaDias, 0, 365, "Espera") ?? 0;
      const informada = inteiro(p.duracaoInformada, 1, 3650, "Duração informada");
      if (equipe == null && !espera && informada == null) {
        await c.query("delete from orcamento_item_prazo where item_id = $1", [p.itemId]);
        continue;
      }
      await c.query(
        `insert into orcamento_item_prazo (item_id, orgao_id, equipe, espera_dias, duracao_informada, alterado_por) values ($1,$2,$3,$4,$5,$6)
         on conflict (item_id) do update set equipe = excluded.equipe, espera_dias = excluded.espera_dias, duracao_informada = excluded.duracao_informada,
                                             alterado_por = excluded.alterado_por, alterado_em = now()`,
        [p.itemId, a.orgaoId, equipe, espera, informada, a.id]);
    }
  });
}

/**
 * Grava de quais etapas cada etapa depende. O texto de cada etapa segue o que lerDependencias aceita;
 * vazio remove as dependências da etapa. Ciclo entre etapas não é aceito.
 */
export async function salvarDependenciasDasEtapas(a: Ator, orcamentoId: string, porEtapa: Record<string, string>): Promise<void> {
  exigir(a, "orcamento.editar");
  const o = await obterOrcamento(a, orcamentoId);
  const porOrdem = new Map(o.etapas.map((e) => [e.ordem, e]));
  const novas: { etapaId: string; predecessoraId: string; tipo: TipoDependencia; defasagem: number }[] = [];
  for (const e of o.etapas) {
    if (!(e.id in porEtapa)) continue;
    for (const d of lerDependencias(porEtapa[e.id])) {
      const pred = porOrdem.get(d.ordem);
      if (!pred) throw new ErroDeRegra(`Etapa ${e.ordem}: não existe a etapa ${d.ordem}.`);
      if (pred.id === e.id) throw new ErroDeRegra(`Etapa ${e.ordem}: a etapa não pode depender dela mesma.`);
      novas.push({ etapaId: e.id, predecessoraId: pred.id, tipo: d.tipo, defasagem: d.defasagem });
    }
  }
  await comContexto(ctx(a), async (c) => {
    const mantidas = (await c.query(
      `select d.etapa_id as "etapaId", d.predecessora_id as "predecessoraId", d.tipo, d.defasagem
         from orcamento_etapa_dependencia d join orcamento_etapa e on e.id = d.etapa_id where e.orcamento_id = $1 and not (d.etapa_id = any($2::uuid[]))`,
      [orcamentoId, Object.keys(porEtapa)])).rows as typeof novas;
    try {
      calcularCpm(o.etapas.map((e) => ({ id: e.id, duracao: 1 })), [...mantidas, ...novas].map((d) => ({ atividadeId: d.etapaId, predecessoraId: d.predecessoraId, tipo: d.tipo, defasagem: d.defasagem })));
    } catch (e) {
      if (e instanceof CicloNoCronograma) {
        const nomes = e.ids.map((id) => o.etapas.find((x) => x.id === id)?.ordem).filter(Boolean).join(", ");
        throw new ErroDeRegra(`As dependências formam um ciclo entre as etapas ${nomes}. Revise a sequência.`);
      }
      throw e;
    }
    await c.query("delete from orcamento_etapa_dependencia where etapa_id = any($1::uuid[])", [o.etapas.filter((e) => e.id in porEtapa).map((e) => e.id)]);
    for (const d of novas) {
      await c.query("insert into orcamento_etapa_dependencia (etapa_id, predecessora_id, orgao_id, tipo, defasagem) values ($1,$2,$3,$4,$5)",
        [d.etapaId, d.predecessoraId, a.orgaoId, d.tipo, d.defasagem]);
    }
  });
}

/**
 * Preenche as etapas sem dependência com a sequência usual da obra (etapas com serviço). As que já têm
 * dependências ficam como estão. Ciclo é recusado como na digitação. Devolve quantas etapas receberam sugestão.
 */
export async function aplicarSequenciaUsual(a: Ator, orcamentoId: string): Promise<number> {
  exigir(a, "orcamento.editar");
  const p = await prazoEstimado(a, orcamentoId);
  const porEtapa: Record<string, string> = {};
  for (const e of p.etapas) if (e.linhas.length && !e.dependeDe && e.sugerida) porEtapa[e.id] = e.sugerida;
  if (!Object.keys(porEtapa).length) return 0;
  await salvarDependenciasDasEtapas(a, orcamentoId, porEtapa);
  return Object.keys(porEtapa).length;
}
