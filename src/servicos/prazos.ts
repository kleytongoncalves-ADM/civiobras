import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { criarAditivo } from "./aditivos";
import { contratoNaTransacao, fimDaExecucao } from "./contratos";
import { calcularCpm, datasDasAtividades, diasEntre, type Calendario, type DependenciaCpm } from "./cpm";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);

export type SituacaoPedido = "em_analise" | "deferido" | "indeferido";
export const ROTULO_PEDIDO: Record<SituacaoPedido, string> = { em_analise: "Em análise", deferido: "Deferido", indeferido: "Indeferido" };

export type AtividadeDoPrazo = { id: string; codigo: string; nome: string; duracao: number; inicio: string | null; fim: string | null; folga: number; critica: boolean };

export type Impacto = {
  atividade: AtividadeDoPrazo; dias: number;
  terminoAntes: string; terminoDepois: string;
  /** Dias de trabalho que a entrega atrasa (no calendário do cronograma) e os mesmos dias em corridos. */
  atrasoDias: number; atrasoCorridos: number;
  folgaAntes: number; folgaConsumida: number;
  afetadas: { codigo: string; nome: string; fimAntes: string; fimDepois: string }[];
};

async function cronogramaDoContrato(c: PoolClient, contratoId: string) {
  return (await c.query(
    `select id, to_char(inicio, 'YYYY-MM-DD') as inicio, calendario, situacao from cronograma
      where contrato_id = $1 and situacao in ('linha_base', 'rascunho') order by situacao = 'linha_base' desc, criado_em desc limit 1`, [contratoId])).rows[0] as
    { id: string; inicio: string; calendario: "corridos" | "uteis"; situacao: string } | undefined;
}

async function carregar(c: PoolClient, contratoId: string) {
  const k = await cronogramaDoContrato(c, contratoId);
  if (!k) return null;
  const ats = (await c.query(
    `select a.id, a.codigo, a.nome, a.duracao, to_char(a.inicio, 'YYYY-MM-DD') as inicio, to_char(a.fim, 'YYYY-MM-DD') as fim, coalesce(a.folga, 0) as folga, coalesce(a.critica, false) as critica,
            exists (select 1 from atividade f where f.cronograma_id = a.cronograma_id and f.codigo like a.codigo || '.%') as resumo
       from atividade a where a.cronograma_id = $1 order by a.ordem`, [k.id])).rows as (AtividadeDoPrazo & { resumo: boolean })[];
  const deps = (await c.query(
    `select d.atividade_id as "atividadeId", d.predecessora_id as "predecessoraId", d.tipo, d.defasagem
       from dependencia d join atividade a on a.id = d.atividade_id where a.cronograma_id = $1`, [k.id])).rows as DependenciaCpm[];
  const fer = (await c.query("select to_char(data, 'YYYY-MM-DD') as d from feriado")).rows.map((l) => l.d as string);
  const cal: Calendario = { tipo: k.calendario, feriados: new Set(fer) };
  return { k, ats, deps, cal };
}

/** Recalcula o caminho crítico com a atividade mais longa, sem gravar nada. */
export function calcularImpacto(
  ats: AtividadeDoPrazo[], deps: DependenciaCpm[], inicio: string, cal: Calendario, atividadeId: string, dias: number,
): Impacto {
  const alvo = ats.find((x) => x.id === atividadeId);
  if (!alvo) throw new ErroDeRegra("Atividade não encontrada no cronograma.");
  if (!Number.isInteger(dias) || dias <= 0 || dias > 3650) throw new ErroDeRegra("Informe os dias parados.");
  const antes = calcularCpm(ats, deps);
  const depois = calcularCpm(ats.map((x) => (x.id === atividadeId ? { ...x, duracao: x.duracao + dias } : x)), deps);
  const da = datasDasAtividades(antes, inicio, cal), dd = datasDasAtividades(depois, inicio, cal);
  const folgaAntes = Math.max(0, antes.atividades.get(atividadeId)!.folga);
  const atrasoDias = depois.prazo - antes.prazo;
  return {
    atividade: alvo, dias, terminoAntes: da.termino, terminoDepois: dd.termino,
    atrasoDias, atrasoCorridos: diasEntre(da.termino, dd.termino), folgaAntes, folgaConsumida: Math.min(dias, folgaAntes),
    afetadas: ats.filter((x) => x.id !== atividadeId && da.atividades.get(x.id)!.fim !== dd.atividades.get(x.id)!.fim)
      .map((x) => ({ codigo: x.codigo, nome: x.nome, fimAntes: da.atividades.get(x.id)!.fim, fimDepois: dd.atividades.get(x.id)!.fim })),
  };
}

export type PedidoPrazo = {
  id: string; numero: number; atividadeCodigo: string | null; atividadeNome: string | null; diasParados: number | null;
  diasSolicitados: number; justificativa: string; situacao: SituacaoPedido; diasConcedidos: number | null; parecer: string | null;
  solicitante: string | null; criadoEm: Date; decididoPor: string | null; decididoEm: Date | null;
  aditivoId: string | null; aditivoNumero: number | null; aditivoSituacao: string | null;
};

export type QuadroDePrazo = {
  /** Prazo do contrato na assinatura, prazo vigente (só muda com aditivo assinado) e previsão do cronograma. */
  prazoOriginalDias: number | null; prazoVigenteDias: number | null; fimContratual: string | null; previsaoAtual: string | null;
  cronograma: { id: string; situacao: string } | null;
  atividades: AtividadeDoPrazo[];
  /** Dias com paralisação registrada no diário da obra, por motivo. */
  paradas: { motivo: string; dias: number; horas: number }[];
  pedidos: PedidoPrazo[];
  impacto: Impacto | null;
};

export async function quadroDePrazo(a: Ator, contratoId: string, sim?: { atividadeId?: string | null; dias?: number | null }): Promise<QuadroDePrazo> {
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId);
    const d = await carregar(c, contratoId);
    const cpm = d && d.ats.length ? calcularCpm(d.ats, d.deps) : null;
    // Folga e criticidade saem do mesmo cálculo da simulação, para a lista e o resultado baterem.
    const folhas = d && cpm ? d.ats.filter((x) => !x.resumo && x.duracao > 0).map((x) => {
      const r = cpm.atividades.get(x.id)!;
      return { ...x, folga: Math.max(0, r.folga), critica: r.critica };
    }) : [];
    const previsaoAtual = d && cpm ? datasDasAtividades(cpm, d.k.inicio, d.cal).termino : null;
    const paradas = (await c.query(
      `select o.motivo::text as motivo, count(distinct d.data)::int as dias, sum(o.horas)::float8 as horas
         from diario_ocorrencia o join diario d on d.id = o.diario_id
        where d.obra_id = $1 and o.tipo = 'paralisacao' group by 1 order by 2 desc`, [k.obraId])).rows;
    const pedidos = (await c.query(
      `select p.id, p.numero, t.codigo as "atividadeCodigo", t.nome as "atividadeNome", p.dias_parados as "diasParados", p.dias_solicitados as "diasSolicitados",
              p.justificativa, p.situacao, p.dias_concedidos as "diasConcedidos", p.parecer, s.nome as solicitante, p.criado_em as "criadoEm",
              u.nome as "decididoPor", p.decidido_em as "decididoEm", p.aditivo_id as "aditivoId", x.numero as "aditivoNumero", x.situacao::text as "aditivoSituacao"
         from pedido_prazo p left join atividade t on t.id = p.atividade_id left join usuario s on s.id = p.criado_por
         left join usuario u on u.id = p.decidido_por left join aditivo x on x.id = p.aditivo_id
        where p.contrato_id = $1 order by p.numero desc`, [contratoId])).rows as PedidoPrazo[];
    const impacto = d && sim?.atividadeId && uuid(sim.atividadeId) && sim.dias
      ? calcularImpacto(d.ats, d.deps, d.k.inicio, d.cal, sim.atividadeId, sim.dias) : null;
    return {
      prazoOriginalDias: k.prazoInicialDias, prazoVigenteDias: k.prazoExecucaoDias, fimContratual: fimDaExecucao(k), previsaoAtual,
      cronograma: d ? { id: d.k.id, situacao: d.k.situacao } : null, atividades: folhas, paradas, pedidos, impacto,
    };
  });
}

export async function solicitarPrazo(a: Ator, contratoId: string, d: { diasSolicitados: number; justificativa: string; atividadeId?: string | null; diasParados?: number | null }): Promise<string> {
  exigir(a, "aditivo.elaborar");
  if (!Number.isInteger(d.diasSolicitados) || d.diasSolicitados <= 0 || d.diasSolicitados > 3650) throw new ErroDeRegra("Informe os dias solicitados.");
  if (!d.justificativa.trim()) throw new ErroDeRegra("Informe a justificativa do pedido.");
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId, true);
    if (k.situacao !== "vigente") throw new ErroDeRegra("Só contrato vigente recebe pedido de prazo.");
    const atividade = uuid(d.atividadeId) ? d.atividadeId! : null;
    if (atividade && !(await c.query(
      "select 1 from atividade t join cronograma g on g.id = t.cronograma_id where t.id = $1 and g.contrato_id = $2", [atividade, contratoId])).rowCount) {
      throw new ErroDeRegra("Atividade não encontrada no cronograma do contrato.");
    }
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from pedido_prazo where contrato_id = $1", [contratoId])).rows[0].n as number;
    const parados = atividade && d.diasParados && d.diasParados > 0 ? d.diasParados : null;
    return (await c.query(
      `insert into pedido_prazo (orgao_id, contrato_id, numero, atividade_id, dias_parados, dias_solicitados, justificativa) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [a.orgaoId, contratoId, numero, atividade, parados, d.diasSolicitados, d.justificativa.trim()])).rows[0].id as string;
  });
}

export async function decidirPrazo(a: Ator, pedidoId: string, d: { deferir: boolean; diasConcedidos?: number | null; parecer: string }) {
  exigir(a, "aditivo.assinar");
  if (!d.parecer.trim()) throw new ErroDeRegra("Informe o parecer da decisão.");
  await comContexto(ctx(a), async (c) => {
    const p = (await c.query("select contrato_id, situacao, dias_solicitados, criado_por from pedido_prazo where id = $1 for update", [uuid(pedidoId) ? pedidoId : null])).rows[0];
    if (!p) throw new ErroDeRegra("Pedido não encontrado.");
    await contratoNaTransacao(c, a, p.contrato_id);
    if (p.situacao !== "em_analise") throw new ErroDeRegra("Este pedido já foi decidido.");
    if (p.criado_por === a.id) throw new ErroDeRegra("Quem fez o pedido não decide sobre ele.");
    const dias = d.deferir ? Number(d.diasConcedidos) : null;
    if (d.deferir && (!Number.isInteger(dias) || dias! <= 0 || dias! > p.dias_solicitados)) throw new ErroDeRegra("Os dias concedidos vão de 1 até o total solicitado.");
    await c.query(
      "update pedido_prazo set situacao = $2, dias_concedidos = $3, parecer = $4, decidido_por = $5, decidido_em = now() where id = $1",
      [pedidoId, d.deferir ? "deferido" : "indeferido", dias, d.parecer.trim(), a.id]);
  });
}

/** Abre o aditivo de prazo já preenchido com o que foi deferido. O prazo do contrato só muda quando ele for assinado. */
export async function prepararAditivoDePrazo(a: Ator, pedidoId: string): Promise<string> {
  exigir(a, "aditivo.elaborar");
  const p = await comContexto(ctx(a), async (c) => {
    const r = (await c.query(
      `select p.contrato_id as "contratoId", p.numero, p.situacao, p.dias_concedidos as dias, p.justificativa, p.parecer, p.aditivo_id as "aditivoId", x.situacao::text as "aditivoSituacao"
         from pedido_prazo p left join aditivo x on x.id = p.aditivo_id where p.id = $1`, [uuid(pedidoId) ? pedidoId : null])).rows[0];
    if (!r) throw new ErroDeRegra("Pedido não encontrado.");
    await contratoNaTransacao(c, a, r.contratoId);
    return r;
  });
  if (p.situacao !== "deferido") throw new ErroDeRegra("Só pedido deferido vira aditivo.");
  if (p.aditivoId && p.aditivoSituacao !== "cancelado") return p.aditivoId as string;
  const aditivoId = await criarAditivo(a, p.contratoId, {
    objeto: `Prorrogação do prazo de execução em ${p.dias} ${p.dias === 1 ? "dia" : "dias"}`,
    justificativa: `${p.justificativa}\n\nPedido de prazo nº ${String(p.numero).padStart(2, "0")} deferido: ${p.parecer}`,
    prazoDias: p.dias,
    ocorrencias: ["atraso"],
  });
  await comContexto(ctx(a), (c) => c.query("update pedido_prazo set aditivo_id = $2 where id = $1", [pedidoId, aditivoId]));
  return aditivoId;
}
