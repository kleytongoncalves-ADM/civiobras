import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import type { Ator } from "./obras";
import { obterOrcamento } from "./orcamentos";
import { exigir } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
export const JORNADA = 8;

/**
 * Dias de um serviço a partir das horas do ofício que mais trabalha nele:
 * horas ÷ (pessoas × jornada), arredondado para cima, mais a espera técnica.
 * A duração informada à mão vale no lugar da conta.
 */
export function estimarDias(p: { horas: number; equipe: number; esperaDias?: number; informada?: number | null; jornada?: number }): number | null {
  if (p.informada != null) return p.informada;
  if (!(p.horas > 0)) return null;
  return Math.max(1, Math.ceil(p.horas / (Math.max(1, p.equipe) * (p.jornada ?? JORNADA)) - 1e-9)) + (p.esperaDias ?? 0);
}

/** Equipe sugerida: a menor que termina o serviço em até dez dias de trabalho, entre 1 e 8 pessoas. */
export function equipeSugerida(horas: number, jornada = JORNADA): number {
  return Math.min(8, Math.max(1, Math.ceil(horas / (10 * jornada) - 1e-9)));
}

export type LinhaPrazo = {
  itemId: string; numero: string; descricao: string; unidade: string; quantidade: string; fonte: string; codigo: string | null;
  oficio: string | null; coeficiente: number | null; horas: number; horasTodas: number;
  equipe: number; equipeSalva: boolean; esperaDias: number; duracaoInformada: number | null;
  dias: number | null; origem: "calculada" | "informada" | "sem_mao_de_obra";
  /** O serviço termina dentro do período que o cronograma do orçamento reserva para a etapa. */
  cabe: boolean | null;
  /** Pessoas necessárias para caber no período da etapa, quando a equipe atual não basta. */
  equipeParaCaber: number | null;
};
/** Período da etapa no cronograma do orçamento: do primeiro ao último período com percentual. */
export type JanelaEtapa = { de: number; ate: number; dias: number; definida: boolean };
export type EtapaPrazo = { id: string; ordem: number; nome: string; linhas: LinhaPrazo[]; janela: JanelaEtapa; fora: number; semDuracao: number };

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
  oficio: string | null; coeficiente: string | null; horasTodas: string | null; equipe: number | null; esperaDias: number | null; duracaoInformada: number | null;
};

async function linhasBrutas(c: PoolClient, orcamentoId: string): Promise<Bruta[]> {
  return (await c.query(
    `select i.id as "itemId", i.etapa_id as "etapaId", i.ordem, i.descricao, i.unidade, i.quantidade::text, i.fonte, i.codigo,
            m.descricao as oficio, m.coeficiente::text, t.horas::text as "horasTodas",
            p.equipe, p.espera_dias as "esperaDias", p.duracao_informada as "duracaoInformada"
       from orcamento_item i
       left join lateral (select n.descricao, n.coeficiente from orcamento_item_insumo n
                           where n.item_id = i.id and n.tipo = 'mao_de_obra' and upper(n.unidade) = 'H' order by n.coeficiente desc, n.ordem limit 1) m on true
       left join lateral (select sum(n.coeficiente) as horas from orcamento_item_insumo n
                           where n.item_id = i.id and n.tipo = 'mao_de_obra' and upper(n.unidade) = 'H') t on true
       left join orcamento_item_prazo p on p.item_id = i.id
      where i.orcamento_id = $1 order by i.ordem`, [orcamentoId])).rows;
}

function montarLinha(b: Bruta, numero: string, janelaDias?: number): LinhaPrazo {
  const q = Number(b.quantidade);
  const coef = b.coeficiente != null ? Number(b.coeficiente) : null;
  const horas = coef != null ? coef * q : 0;
  const equipe = b.equipe ?? equipeSugerida(horas);
  const dias = estimarDias({ horas, equipe, esperaDias: b.esperaDias ?? 0, informada: b.duracaoInformada });
  const cabe = dias == null || janelaDias == null ? null : dias <= janelaDias;
  const uteis = janelaDias != null ? janelaDias - (b.esperaDias ?? 0) : 0;
  const equipeParaCaber = cabe === false && b.duracaoInformada == null && horas > 0 && uteis > 0 ? Math.ceil(horas / (uteis * JORNADA) - 1e-9) : null;
  return {
    cabe, equipeParaCaber,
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
}> {
  const o = await obterOrcamento(a, orcamentoId);
  const brutas = await comContexto(ctx(a), (c) => linhasBrutas(c, orcamentoId));
  const etapas: EtapaPrazo[] = o.etapas.map((e) => {
    const janela = janelaDaEtapa(e.percentuais, o.periodos, o.unidadePeriodo);
    const linhas = brutas.filter((b) => b.etapaId === e.id).map((b, n) => montarLinha(b, `${e.ordem}.${n + 1}`, janela.dias));
    return { id: e.id, ordem: e.ordem, nome: e.nome, linhas, janela, fora: linhas.filter((l) => l.cabe === false).length, semDuracao: linhas.filter((l) => l.dias == null).length };
  });
  return {
    etapas, periodos: o.periodos, unidade: o.unidadePeriodo, diasDoPrazo: o.periodos * DIAS_POR_PERIODO[o.unidadePeriodo],
    horas: Math.round(etapas.reduce((s, e) => s + e.linhas.reduce((t, l) => t + l.horasTodas, 0), 0)),
    fora: etapas.reduce((s, e) => s + e.fora, 0), semDuracao: etapas.reduce((s, e) => s + e.semDuracao, 0),
  };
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
