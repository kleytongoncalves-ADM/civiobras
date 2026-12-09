import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { ajustar, dec, div, lerNumeroBr, lerValorBr, mul, paraNumero, texto, UM, ZERO, type Dec } from "../lib/decimal";
import { versaoParaAditivo } from "./cronogramas";
import { anoDepois, contratoNaTransacao, LIMITE_ADITIVO, type Executor, type ResumoContrato } from "./contratos";
import { somarDias } from "./cpm";
import type { Ator } from "./obras";
import { exigir, pode, SemPermissao } from "./permissoes";
import type { Fonte } from "./precos";
import { aplicacaoDoContrato, CASOS_ALTERACAO, fundamento, seAplica, type Ocorrencia } from "./fundamentos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dataBr = (iso: string) => iso.split("-").reverse().join("/");

export type SituacaoAditivo = "rascunho" | "assinado" | "cancelado";
export type TipoRevisao = "reajuste" | "reequilibrio";

export const ROTULO_SITUACAO_ADITIVO: Record<SituacaoAditivo, string> = { rascunho: "Em elaboração", assinado: "Assinado", cancelado: "Cancelado" };
export const ROTULO_REVISAO: Record<TipoRevisao, string> = { reajuste: "Reajuste", reequilibrio: "Reequilíbrio econômico-financeiro" };
/**
 * Fundamentos que o termo aditivo pode citar, filtrados pela natureza do contrato:
 * obra e reforma são contratos de escopo, então a prorrogação de serviço contínuo (art. 107) não aparece.
 */
export function fundamentosDoAditivo(natureza: string): string[] {
  const ap = aplicacaoDoContrato(natureza);
  return OPCOES_FUNDAMENTO.filter((o) => { const x = fundamento(o.id); return !!x && seAplica(x, ap); }).map((o) => o.texto);
}
const OPCOES_FUNDAMENTO = [
  { id: "art124-I-a", texto: "Lei 14.133/2021, art. 124, I, a (modificação do projeto ou das especificações)" },
  { id: "art124-I-b", texto: "Lei 14.133/2021, art. 124, I, b, e art. 125 (acréscimo ou supressão de quantidades)" },
  { id: "art124-II-d", texto: "Lei 14.133/2021, art. 124, II, d (reequilíbrio econômico-financeiro)" },
  { id: "art130", texto: "Lei 14.133/2021, art. 130 (reequilíbrio no mesmo termo da alteração unilateral)" },
  { id: "art134", texto: "Lei 14.133/2021, art. 134 (criação, alteração ou extinção de tributo ou encargo legal)" },
  { id: "art111", texto: "Lei 14.133/2021, art. 111 (vigência de contrato de escopo não concluído no prazo)" },
  { id: "art107", texto: "Lei 14.133/2021, art. 107 (prorrogação de serviço contínuo)" },
];

export type EventoReequilibrio = "forca_maior" | "caso_fortuito" | "fato_principe" | "tributos" | "fato_administracao" | "imprevisivel" | "alteracao_unilateral";
export const ROTULO_EVENTO: Record<EventoReequilibrio, string> = {
  forca_maior: "Força maior",
  caso_fortuito: "Caso fortuito",
  fato_principe: "Fato do príncipe",
  tributos: "Criação, alteração ou extinção de tributo ou encargo legal",
  fato_administracao: "Fato da Administração (desapropriação, licença, servidão)",
  imprevisivel: "Fato imprevisível ou de consequências incalculáveis",
  alteracao_unilateral: "Alteração unilateral que mudou os encargos do contratado",
};
/** Dispositivo citado no termo para cada evento. */
export const FUNDAMENTO_EVENTO: Record<EventoReequilibrio, string> = {
  forca_maior: "Lei 14.133/2021, art. 124, II, d",
  caso_fortuito: "Lei 14.133/2021, art. 124, II, d",
  fato_principe: "Lei 14.133/2021, art. 124, II, d",
  tributos: "Lei 14.133/2021, art. 134, c/c art. 124, II, d",
  fato_administracao: "Lei 14.133/2021, art. 124, II, d, e § 2º",
  imprevisivel: "Lei 14.133/2021, art. 124, II, d",
  alteracao_unilateral: "Lei 14.133/2021, art. 130",
};
export type RiscoMatriz = "contratante" | "contratado" | "compartilhado" | "sem_matriz";
export const ROTULO_RISCO: Record<RiscoMatriz, string> = {
  contratante: "Atribuído à contratante",
  contratado: "Atribuído ao contratado",
  compartilhado: "Compartilhado",
  sem_matriz: "Contrato sem matriz de riscos",
};
export type OcorrenciaAditivo = Extract<Ocorrencia, "quantidade" | "especificacao" | "atraso" | "evento">;
export const OCORRENCIAS_ADITIVO: OcorrenciaAditivo[] = ["quantidade", "especificacao", "atraso", "evento"];
export const ROTULO_OCORRENCIA: Record<OcorrenciaAditivo, string> = Object.fromEntries(
  CASOS_ALTERACAO.filter((c) => (OCORRENCIAS_ADITIVO as string[]).includes(c.id)).map((c) => [c.id, c.rotulo]),
) as Record<OcorrenciaAditivo, string>;

export const rotuloAditivo = (a: { numero: number }) => `${a.numero}º termo aditivo`;
/** Reajuste: "2º apostilamento · reajuste". Reequilíbrio: "reequilíbrio · 3º termo aditivo". */
export const rotuloRevisao = (r: { ordemApostila: number | null; tipo: TipoRevisao; aditivoNumero: number | null }) =>
  r.aditivoNumero != null
    ? `Reequilíbrio · ${r.aditivoNumero}º termo aditivo`
    : `${r.ordemApostila}º apostilamento · ${r.tipo === "reajuste" ? "reajuste" : "reequilíbrio"}`;

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------
export type Aditivo = {
  id: string; contratoId: string; numero: number; objeto: string; justificativa: string; fundamento: string | null;
  prazoDias: number; novaVigencia: string | null; situacao: SituacaoAditivo; dataAssinatura: string | null; dataEficacia: string | null;
  acrescimo: string; supressao: string; assinadoPorNome: string | null; assinadoEm: Date | null; canceladoMotivo: string | null;
  criadoPorNome: string | null; criadoEm: Date; itens: number;
  ocorrencias: OcorrenciaAditivo[]; reequilibrioPercentual: string | null; reequilibrioInicio: string | null; reequilibrioEvento: EventoReequilibrio | null;
  reequilibrioRisco: RiscoMatriz | null; reequilibrioPedidoEm: string | null; reequilibrioDocumento: string | null; reequilibrioMemoria: string | null;
};

const COLUNAS = `d.id, d.contrato_id as "contratoId", d.numero, d.objeto, d.justificativa, d.fundamento, d.prazo_dias as "prazoDias",
  to_char(d.nova_vigencia, 'YYYY-MM-DD') as "novaVigencia", d.situacao, to_char(d.data_assinatura, 'YYYY-MM-DD') as "dataAssinatura",
  to_char(d.data_eficacia, 'YYYY-MM-DD') as "dataEficacia",
  coalesce(d.valor_acrescimo, (select sum(valor) from aditivo_item where aditivo_id = d.id and valor > 0), 0)::text as acrescimo,
  coalesce(d.valor_supressao, (select -sum(valor) from aditivo_item where aditivo_id = d.id and valor < 0), 0)::text as supressao,
  ua.nome as "assinadoPorNome", d.assinado_em as "assinadoEm", d.cancelado_motivo as "canceladoMotivo", uc.nome as "criadoPorNome", d.criado_em as "criadoEm",
  (select count(*)::int from aditivo_item where aditivo_id = d.id) as itens,
  d.ocorrencias, d.reequilibrio_percentual::text as "reequilibrioPercentual", to_char(d.reequilibrio_inicio, 'YYYY-MM-DD') as "reequilibrioInicio",
  d.reequilibrio_evento as "reequilibrioEvento", d.reequilibrio_risco as "reequilibrioRisco", to_char(d.reequilibrio_pedido_em, 'YYYY-MM-DD') as "reequilibrioPedidoEm",
  d.reequilibrio_documento as "reequilibrioDocumento", d.reequilibrio_memoria as "reequilibrioMemoria"`;
const DE = "from aditivo d left join usuario ua on ua.id = d.assinado_por left join usuario uc on uc.id = d.criado_por";

export type RevisaoPreco = {
  id: string; numero: number; tipo: TipoRevisao; indice: string | null; indiceBase: string | null; indiceAtual: string | null;
  percentual: string; inicio: string; justificativa: string | null; documento: string | null; valorSaldo: string; valorImpacto: string;
  criadoPorNome: string | null; criadoEm: Date; fatorAcumulado: string;
  instrumento: "apostila" | "aditivo"; aditivoId: string | null; aditivoNumero: number | null; ordemApostila: number | null; fundamento: string | null;
};

async function lerRevisoes(c: PoolClient, contratoId: string): Promise<RevisaoPreco[]> {
  return (await c.query(
    `select r.id, r.numero, r.tipo, r.indice, r.indice_base::text as "indiceBase", r.indice_atual::text as "indiceAtual", r.percentual::text,
            to_char(r.inicio, 'YYYY-MM-DD') as inicio, r.justificativa, r.documento, r.valor_saldo::text as "valorSaldo",
            r.valor_impacto::text as "valorImpacto", u.nome as "criadoPorNome", r.criado_em as "criadoEm",
            fator_revisao(r.contrato_id, r.inicio)::text as "fatorAcumulado",
            r.instrumento, r.aditivo_id as "aditivoId", ad.numero as "aditivoNumero", r.fundamento,
            case when r.instrumento = 'apostila' then (row_number() over (partition by r.instrumento order by r.numero))::int end as "ordemApostila"
       from revisao_preco r left join usuario u on u.id = r.criado_por left join aditivo ad on ad.id = r.aditivo_id
      where r.contrato_id = $1 order by r.numero`, [contratoId])).rows;
}

export type Alteracoes = {
  contrato: ResumoContrato; aditivos: Aditivo[]; revisoes: RevisaoPreco[];
  base: string; limiteAcrescimoPct: number; limiteAcrescimo: string; limiteSupressao: string;
  /** Setor público: valem os limites do art. 125 da Lei 14.133/2021. No privado, o contrato manda. */
  limiteLegal: boolean;
  acrescimoPct: number; supressaoPct: number; saldoAcrescimo: string; saldoSupressao: string;
  proximoReajuste: string | null; fatorAtual: string; reajustePct: number;
  podeElaborar: boolean; podeRegistrarRevisao: boolean; podeElaborarRerratificacao: boolean;
};

const limiteLegal = async (c: PoolClient, a: Ator) => (await c.query("select setor_publico($1) as v", [a.orgaoId])).rows[0].v as boolean;

/** Base dos limites: valor inicial atualizado pelos reajustes em vigor. */
function limites(k: ResumoContrato) {
  const base = ajustar(mul(dec(k.valorInicial), dec(k.fatorReajuste)), 2, "arredondar");
  const limiteAcrescimoPct = LIMITE_ADITIVO[k.natureza];
  const limiteAcrescimo = ajustar((base * BigInt(limiteAcrescimoPct)) / 100n, 2, "arredondar");
  const limiteSupressao = ajustar((base * 25n) / 100n, 2, "arredondar");
  const pct = (v: Dec) => (base > ZERO ? paraNumero(div(v * 100n, base)) : 0);
  return { base, limiteAcrescimoPct, limiteAcrescimo, limiteSupressao, pct };
}

/** Aditivos e revisões de preço do contrato, com os limites legais. */
export async function alteracoesDoContrato(a: Ator, contratoId: string): Promise<Alteracoes> {
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId);
    const aditivos = (await c.query(`select ${COLUNAS} ${DE} where d.contrato_id = $1 order by d.numero`, [contratoId])).rows as Aditivo[];
    const revisoes = await lerRevisoes(c, contratoId);
    const l = limites(k);
    const acr = dec(k.acrescimos), sup = dec(k.supressoes);
    const ultimoReajuste = revisoes.filter((r) => r.tipo === "reajuste").at(-1)?.inicio ?? null;
    const ref = ultimoReajuste ?? k.dataBase ?? k.dataAssinatura;
    const proximoReajuste = ref ? anoDepois(ref) : null;
    return {
      contrato: k, aditivos, revisoes, base: texto(l.base), limiteAcrescimoPct: l.limiteAcrescimoPct, limiteLegal: await limiteLegal(c, a),
      limiteAcrescimo: texto(l.limiteAcrescimo), limiteSupressao: texto(l.limiteSupressao),
      acrescimoPct: l.pct(acr), supressaoPct: l.pct(sup),
      saldoAcrescimo: texto(l.limiteAcrescimo - acr), saldoSupressao: texto(l.limiteSupressao - sup),
      proximoReajuste, fatorAtual: k.fatorRevisao, reajustePct: paraNumero((dec(k.fatorRevisao) - UM) * 100n),
      podeElaborar: k.situacao === "vigente" && pode(a, "aditivo.elaborar"),
      podeElaborarRerratificacao: pode(a, "aditivo.elaborar"),
      podeRegistrarRevisao: k.situacao === "vigente" && k.regime !== "direta" && pode(a, "revisao.registrar"),
    };
  });
}

export type LinhaAditivo = {
  itemServicoId: string; etapa: string; numero: string; codigo: string | null; descricao: string; unidade: string; executor: Executor; fonte: Fonte;
  precoUnitario: string; novo: boolean; anterior: string; medido: string; variacao: string; nova: string; valorAnterior: string; valorVariacao: string; valorNovo: string;
};

export type AditivoCompleto = Aditivo & {
  contrato: ResumoContrato; linhas: LinhaAditivo[]; etapas: { nome: string; valorVariacao: string; linhas: LinhaAditivo[] }[];
  liquido: string; valorAnterior: string; valorNovo: string;
  base: string; limiteAcrescimoPct: number; limiteAcrescimo: string; limiteSupressao: string;
  limiteLegal: boolean;
  acrescimoAnterior: string; supressaoAnterior: string; acrescimoAcumulado: string; supressaoAcumulado: string;
  acrescimoPct: number; supressaoPct: number; acrescimoAcumuladoPct: number; supressaoAcumuladoPct: number;
  prazoAnterior: number | null; prazoNovo: number | null; fimExecucaoAnterior: string | null; fimExecucaoNovo: string | null;
  vigenciaAnterior: string | null; vigenciaNova: string | null;
  pendencias: string[]; podeEditar: boolean; podeAssinar: boolean; etapasExistentes: string[]; hoje: string;
};

async function cabecalho(c: PoolClient, a: Ator, id: string, travar = false): Promise<{ d: Aditivo; k: ResumoContrato }> {
  if (!uuid(id)) throw new ErroDeRegra("Aditivo não encontrado.");
  if (travar) await c.query("select 1 from aditivo where id = $1 for update", [id]);
  const d = (await c.query(`select ${COLUNAS} ${DE} where d.id = $1`, [id])).rows[0] as Aditivo | undefined;
  if (!d) throw new ErroDeRegra("Aditivo não encontrado.");
  const k = await contratoNaTransacao(c, a, d.contratoId);
  return { d, k };
}

export async function obterAditivo(a: Ator, id: string): Promise<AditivoCompleto> {
  return comContexto(ctx(a), async (c) => {
    const { d, k } = await cabecalho(c, a, id);
    // Quantidade anterior: inicial mais os aditivos assinados antes deste.
    const rows = (await c.query(
      `select i.id as "itemServicoId", i.etapa, i.numero, i.codigo, i.descricao, i.unidade, i.executor, i.fonte, i.preco_unitario::text as "precoUnitario",
              i.aditivo_id = $2 as novo,
              (i.quantidade + coalesce((select sum(ai.quantidade) from aditivo_item ai join aditivo x on x.id = ai.aditivo_id
                                         where ai.item_servico_id = i.id and x.situacao = 'assinado' and x.numero < $3), 0))::text as anterior,
              coalesce((select sum(m.quantidade) from item_medido m join medicao y on y.id = m.medicao_id
                         where m.item_servico_id = i.id and y.situacao <> 'cancelada'), 0)::text as medido,
              coalesce(n.quantidade, 0)::text as variacao, coalesce(n.valor, 0)::text as "valorVariacao", i.total::text as "totalInicial", i.quantidade::text as inicial
         from item_servico i left join aditivo_item n on n.item_servico_id = i.id and n.aditivo_id = $2
        where i.contrato_id = $1
          and (i.aditivo_id is null or i.aditivo_id = $2
               or exists (select 1 from aditivo x where x.id = i.aditivo_id and x.situacao = 'assinado' and x.numero < $3))
        order by i.ordem`, [d.contratoId, id, d.numero])).rows;
    const linhas: LinhaAditivo[] = rows.map((l) => {
      const anterior = dec(l.anterior), variacao = dec(l.variacao), pu = dec(l.precoUnitario);
      const valorAnterior = anterior === dec(l.inicial) ? dec(l.totalInicial) : ajustar(mul(anterior, pu), 2, k.arredondamento);
      const valorVariacao = dec(l.valorVariacao);
      return {
        itemServicoId: l.itemServicoId, etapa: l.etapa, numero: l.numero, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
        executor: l.executor, fonte: l.fonte, precoUnitario: l.precoUnitario, novo: l.novo,
        anterior: texto(anterior, 4), medido: texto(dec(l.medido), 4), variacao: texto(variacao, 4), nova: texto(anterior + variacao, 4),
        valorAnterior: texto(valorAnterior), valorVariacao: texto(valorVariacao), valorNovo: texto(valorAnterior + valorVariacao),
      };
    });
    const etapas: AditivoCompleto["etapas"] = [];
    for (const l of linhas) {
      let e = etapas.find((x) => x.nome === l.etapa);
      if (!e) { e = { nome: l.etapa, valorVariacao: "0", linhas: [] }; etapas.push(e); }
      e.linhas.push(l);
    }
    for (const e of etapas) e.valorVariacao = texto(e.linhas.reduce((s, l) => s + dec(l.valorVariacao), ZERO));

    const anteriores = (await c.query(
      `select coalesce(sum(valor_acrescimo), 0)::text as acr, coalesce(sum(valor_supressao), 0)::text as sup,
              coalesce(sum(prazo_dias), 0)::int as prazo, to_char(max(nova_vigencia), 'YYYY-MM-DD') as vig
         from aditivo where contrato_id = $1 and situacao = 'assinado' and numero < $2`, [d.contratoId, d.numero])).rows[0];
    const acr = dec(d.acrescimo), sup = dec(d.supressao);
    const acrAnt = dec(anteriores.acr), supAnt = dec(anteriores.sup);
    const l = limites(k);
    const valorAnterior = dec(k.valorInicial) + acrAnt - supAnt;
    const prazoAnterior = k.prazoInicialDias == null ? null : k.prazoInicialDias + anteriores.prazo;
    const prazoNovo = prazoAnterior == null ? null : prazoAnterior + d.prazoDias;
    const fim = (p: number | null) => (k.dataOrdemServico && p ? somarDias(k.dataOrdemServico, p - 1) : null);
    const vigenciaAnterior = [k.vigenciaInicial, anteriores.vig].filter(Boolean).sort().at(-1) ?? null;
    const vigenciaNova = d.novaVigencia ?? vigenciaAnterior;
    const hj = hoje();

    const pendencias: string[] = [];
    if (d.situacao === "rascunho") {
      if (acr === ZERO && sup === ZERO && d.prazoDias === 0 && !d.novaVigencia && !d.reequilibrioPercentual) pendencias.push("O aditivo não altera valor, prazo, vigência nem preços.");
      if (d.reequilibrioPercentual) {
        const falta = [
          !d.reequilibrioEvento && "o evento", !d.reequilibrioInicio && "a data dos novos preços",
          !d.reequilibrioMemoria && "a memória de cálculo", !d.reequilibrioDocumento && "o processo ou parecer",
        ].filter(Boolean);
        if (falta.length) pendencias.push(`Reequilíbrio: falta ${falta.join(", ")}.`);
        if (d.reequilibrioRisco === "contratado" && d.reequilibrioEvento !== "tributos" && d.reequilibrioEvento !== "alteracao_unilateral") {
          pendencias.push("O evento está atribuído ao contratado na matriz de riscos; nesse caso não cabe reequilíbrio (art. 103, § 5º).");
        }
        if (d.reequilibrioPedidoEm && vigenciaAnterior && d.reequilibrioPedidoEm > vigenciaAnterior) pendencias.push("O pedido de reequilíbrio foi feito depois do fim da vigência.");
      }
      const novosSem = linhas.filter((x) => x.novo && dec(x.variacao) === ZERO);
      if (novosSem.length) pendencias.push(`Item novo sem quantidade: ${novosSem.map((x) => x.numero).join(", ")}.`);
      const abaixo = linhas.filter((x) => dec(x.nova) < dec(x.medido));
      if (abaixo.length) pendencias.push(`Supressão abaixo do já medido nos itens ${abaixo.map((x) => x.numero).join(", ")}.`);
      const legal = await limiteLegal(c, a);
      if (legal && acrAnt + acr > l.limiteAcrescimo) pendencias.push(`Os acréscimos passam do limite de ${l.limiteAcrescimoPct}% do valor inicial atualizado.`);
      if (legal && supAnt + sup > l.limiteSupressao) pendencias.push("As supressões passam do limite de 25% do valor inicial atualizado.");
      const fimNovo = fim(prazoNovo);
      if (fimNovo && vigenciaNova && fimNovo > vigenciaNova) pendencias.push(`O prazo de execução vai até ${dataBr(fimNovo)}, depois do fim da vigência (${dataBr(vigenciaNova)}).`);
      if (d.novaVigencia && vigenciaAnterior && d.novaVigencia <= vigenciaAnterior) pendencias.push("A nova vigência deve ser posterior à atual.");
      if (k.vigenciaFim && hj > k.vigenciaFim) pendencias.push("A vigência do contrato já terminou.");
    }
    const etapasExistentes = [...new Set(linhas.map((x) => x.etapa))];
    return {
      ...d, contrato: k, linhas, etapas, liquido: texto(acr - sup), valorAnterior: texto(valorAnterior), valorNovo: texto(valorAnterior + acr - sup),
      base: texto(l.base), limiteAcrescimoPct: l.limiteAcrescimoPct, limiteAcrescimo: texto(l.limiteAcrescimo), limiteSupressao: texto(l.limiteSupressao),
      limiteLegal: await limiteLegal(c, a),
      acrescimoAnterior: texto(acrAnt), supressaoAnterior: texto(supAnt), acrescimoAcumulado: texto(acrAnt + acr), supressaoAcumulado: texto(supAnt + sup),
      acrescimoPct: l.pct(acr), supressaoPct: l.pct(sup), acrescimoAcumuladoPct: l.pct(acrAnt + acr), supressaoAcumuladoPct: l.pct(supAnt + sup),
      prazoAnterior, prazoNovo, fimExecucaoAnterior: fim(prazoAnterior), fimExecucaoNovo: fim(prazoNovo), vigenciaAnterior, vigenciaNova,
      pendencias, podeEditar: d.situacao === "rascunho" && k.situacao === "vigente" && pode(a, "aditivo.elaborar"),
      podeAssinar: d.situacao === "rascunho" && k.situacao === "vigente" && pode(a, "aditivo.assinar"),
      etapasExistentes, hoje: hj,
    };
  });
}

// ---------------------------------------------------------------------------
// Elaboração
// ---------------------------------------------------------------------------
export type DadosReequilibrio = {
  percentual?: string | null; inicio?: string | null; evento?: string | null; risco?: string | null;
  pedidoEm?: string | null; documento?: string | null; memoria?: string | null;
};
export type DadosAditivo = {
  objeto: string; justificativa: string; fundamento?: string | null; prazoDias?: string | number | null; novaVigencia?: string | null;
  ocorrencias?: string[] | null; reequilibrio?: DadosReequilibrio | null;
};

function validar(d: DadosAditivo) {
  if (!d.objeto.trim()) throw new ErroDeRegra("Informe o objeto do aditivo.");
  if (!d.justificativa.trim()) throw new ErroDeRegra("Informe a justificativa técnica.");
  const prazo = d.prazoDias == null || d.prazoDias === "" ? 0 : Number(d.prazoDias);
  if (!Number.isInteger(prazo) || prazo < 0 || prazo > 3650) throw new ErroDeRegra("Acréscimo de prazo inválido.");
  const vig = limpo(d.novaVigencia);
  if (vig && !dataValida(vig)) throw new ErroDeRegra("Data da nova vigência inválida.");
  const ocorrencias = [...new Set((d.ocorrencias ?? []).filter((o): o is OcorrenciaAditivo => (OCORRENCIAS_ADITIVO as string[]).includes(o)))];
  const r = d.reequilibrio ?? {};
  let pct: Dec | null = null;
  if (limpo(r.percentual)) {
    pct = lerNumeroBr(r.percentual!);
    if (pct == null || pct === ZERO || pct <= -100n * UM) throw new ErroDeRegra("Percentual de reequilíbrio inválido.");
    pct = ajustar(pct, 4, "arredondar");
  }
  const inicio = limpo(r.inicio), pedido = limpo(r.pedidoEm);
  if (inicio && !dataValida(inicio)) throw new ErroDeRegra("Data dos novos preços inválida.");
  if (pedido && !dataValida(pedido)) throw new ErroDeRegra("Data do pedido de reequilíbrio inválida.");
  const evento = limpo(r.evento) as EventoReequilibrio | null;
  if (evento && !(evento in ROTULO_EVENTO)) throw new ErroDeRegra("Evento de reequilíbrio inválido.");
  const risco = limpo(r.risco) as RiscoMatriz | null;
  if (risco && !(risco in ROTULO_RISCO)) throw new ErroDeRegra("Alocação de risco inválida.");
  if (pct != null && !ocorrencias.includes("evento") && evento !== "alteracao_unilateral") ocorrencias.push("evento");
  return {
    prazo, vig, ocorrencias,
    reeq: [pct == null ? null : texto(pct, 4), inicio, evento, risco, pedido, limpo(r.documento), limpo(r.memoria)] as const,
  };
}

export async function criarAditivo(a: Ator, contratoId: string, d: DadosAditivo): Promise<string> {
  exigir(a, "aditivo.elaborar");
  const v = validar(d);
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId, true);
    if (k.situacao !== "vigente") throw new ErroDeRegra("Só contrato vigente recebe aditivo.");
    if (k.aditivosAbertos) throw new ErroDeRegra("Já existe um aditivo em elaboração neste contrato. Assine ou cancele antes de abrir outro.");
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from aditivo where contrato_id = $1", [contratoId])).rows[0].n as number;
    return (await c.query(
      `insert into aditivo (orgao_id, contrato_id, numero, objeto, justificativa, fundamento, prazo_dias, nova_vigencia, ocorrencias,
                            reequilibrio_percentual, reequilibrio_inicio, reequilibrio_evento, reequilibrio_risco, reequilibrio_pedido_em, reequilibrio_documento, reequilibrio_memoria)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`,
      [a.orgaoId, contratoId, numero, d.objeto.trim(), d.justificativa.trim(), limpo(d.fundamento), v.prazo, v.vig, v.ocorrencias, ...v.reeq])).rows[0].id as string;
  });
}

async function emElaboracao(c: PoolClient, a: Ator, id: string) {
  exigir(a, "aditivo.elaborar");
  const r = await cabecalho(c, a, id, true);
  if (r.d.situacao !== "rascunho") throw new ErroDeRegra("Aditivo assinado ou cancelado não pode ser alterado.");
  if (r.k.situacao !== "vigente") throw new ErroDeRegra("Só contrato vigente recebe aditivo.");
  return r;
}

export type LinhaVariacao = { itemServicoId: string; variacao: string };

/** Grava os dados e a planilha do aditivo: variação vazia ou zero tira o item do aditivo. */
export async function salvarAditivo(a: Ator, id: string, d: DadosAditivo & { linhas: LinhaVariacao[] }) {
  const v = validar(d);
  await comContexto(ctx(a), async (c) => {
    const { k } = await emElaboracao(c, a, id);
    const atual = (await c.query(
      `select ocorrencias, reequilibrio_percentual::text as p, to_char(reequilibrio_inicio, 'YYYY-MM-DD') as i, reequilibrio_evento as e, reequilibrio_risco as r,
              to_char(reequilibrio_pedido_em, 'YYYY-MM-DD') as pe, reequilibrio_documento as doc, reequilibrio_memoria as m from aditivo where id = $1`, [id])).rows[0];
    // Formulário sem a seção de reequilíbrio mantém o que já estava gravado.
    const reeq = d.reequilibrio == null ? [atual.p, atual.i, atual.e, atual.r, atual.pe, atual.doc, atual.m] : v.reeq;
    await c.query(
      `update aditivo set objeto = $2, justificativa = $3, fundamento = $4, prazo_dias = $5, nova_vigencia = $6, ocorrencias = $7,
              reequilibrio_percentual = $8, reequilibrio_inicio = $9, reequilibrio_evento = $10, reequilibrio_risco = $11,
              reequilibrio_pedido_em = $12, reequilibrio_documento = $13, reequilibrio_memoria = $14 where id = $1`,
      [id, d.objeto.trim(), d.justificativa.trim(), limpo(d.fundamento), v.prazo, v.vig, d.ocorrencias == null ? atual.ocorrencias : v.ocorrencias, ...reeq]);
    const itens = new Map((await c.query(
      "select id, numero, preco_unitario::text as pu, aditivo_id from item_servico where contrato_id = $1", [k.id])).rows.map((i) => [i.id as string, i]));
    for (const l of d.linhas) {
      const i = itens.get(l.itemServicoId);
      if (!i) throw new ErroDeRegra("Item não pertence a este contrato.");
      const q = l.variacao.trim() === "" ? ZERO : lerNumeroBr(l.variacao);
      if (q == null) throw new ErroDeRegra(`Item ${i.numero}: variação inválida.`);
      if (q === ZERO) {
        await c.query("delete from aditivo_item where aditivo_id = $1 and item_servico_id = $2", [id, i.id]);
        continue;
      }
      const pu = dec(i.pu);
      const valor = ajustar(mul(q, pu), 2, k.arredondamento);
      await c.query(
        `insert into aditivo_item (orgao_id, aditivo_id, item_servico_id, quantidade, preco_unitario, valor) values ($1,$2,$3,$4,$5,$6)
         on conflict (aditivo_id, item_servico_id) do update set quantidade = excluded.quantidade, valor = excluded.valor`,
        [a.orgaoId, id, i.id, texto(q, 4), i.pu, texto(valor)]);
    }
  });
}

export type DadosItemNovo = {
  etapa: string; descricao: string; unidade: string; quantidade: string; precoUnitario: string;
  codigo?: string | null; fonte?: Fonte | null; executor?: Executor | null;
};

const FONTES: Fonte[] = ["sinapi", "sicro", "sco", "propria", "cotacao"];

/** Inclui serviço novo na planilha pelo aditivo, com preço e quantidade. */
export async function incluirItem(a: Ator, id: string, d: DadosItemNovo): Promise<string> {
  if (!d.etapa.trim()) throw new ErroDeRegra("Informe a etapa.");
  if (!d.descricao.trim()) throw new ErroDeRegra("Informe a descrição do serviço.");
  if (!d.unidade.trim()) throw new ErroDeRegra("Informe a unidade.");
  const q = lerNumeroBr(d.quantidade);
  const pu = lerValorBr(d.precoUnitario);
  if (q == null || q <= ZERO) throw new ErroDeRegra("Informe a quantidade.");
  if (pu == null || pu <= ZERO) throw new ErroDeRegra("Informe o preço unitário.");
  const fonte = d.fonte && FONTES.includes(d.fonte) ? d.fonte : "cotacao";
  return comContexto(ctx(a), async (c) => {
    const { d: ad, k } = await emElaboracao(c, a, id);
    const executor: Executor = k.regime === "direta" ? "equipe_propria" : d.executor === "equipe_propria" ? "equipe_propria" : "contratada";
    let planilha = (await c.query("select planilha_id from aditivo where id = $1", [id])).rows[0].planilha_id as string | null;
    if (!planilha) {
      const versao = (await c.query("select coalesce(max(versao), 0) + 1 as v from planilha_contratual where contrato_id = $1", [k.id])).rows[0].v as number;
      planilha = (await c.query("insert into planilha_contratual (orgao_id, contrato_id, versao, origem) values ($1,$2,$3,'aditivo') returning id",
        [a.orgaoId, k.id, versao])).rows[0].id as string;
      await c.query("update aditivo set planilha_id = $2 where id = $1", [id, planilha]);
    }
    const n = (await c.query("select count(*)::int as n from item_servico where aditivo_id = $1", [id])).rows[0].n as number;
    const numero = `A${String(ad.numero).padStart(2, "0")}.${n + 1}`;
    const ordem = (await c.query("select coalesce(max(ordem), 0) + 1 as o from item_servico where contrato_id = $1", [k.id])).rows[0].o as number;
    const puTxt = texto(ajustar(pu, 2, k.arredondamento));
    const itemId = (await c.query(
      `insert into item_servico (orgao_id, contrato_id, planilha_id, aditivo_id, etapa, numero, ordem, fonte, codigo, descricao, unidade, quantidade, preco_unitario, total, executor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,$12,0,$13) returning id`,
      [a.orgaoId, k.id, planilha, id, d.etapa.trim(), numero, ordem, fonte, limpo(d.codigo), d.descricao.trim(), d.unidade.trim(), puTxt, executor])).rows[0].id as string;
    const valor = ajustar(mul(q, dec(puTxt)), 2, k.arredondamento);
    await c.query("insert into aditivo_item (orgao_id, aditivo_id, item_servico_id, quantidade, preco_unitario, valor) values ($1,$2,$3,$4,$5,$6)",
      [a.orgaoId, id, itemId, texto(q, 4), puTxt, texto(valor)]);
    return itemId;
  });
}

export async function removerItem(a: Ator, id: string, itemId: string) {
  await comContexto(ctx(a), async (c) => {
    await emElaboracao(c, a, id);
    const i = (await c.query("select id from item_servico where id = $1 and aditivo_id = $2", [itemId, id])).rows[0];
    if (!i) throw new ErroDeRegra("Item novo não encontrado neste aditivo.");
    await c.query("delete from aditivo_item where item_servico_id = $1", [itemId]);
    await c.query("delete from item_servico where id = $1", [itemId]);
  });
}

/**
 * Assina o aditivo. A data de eficácia é o dia em que ele passa a valer para a medição; sem ela, vale desde a assinatura.
 * Até a eficácia, o acréscimo aparece no contrato, mas não libera quantidade no boletim.
 */
export async function assinarAditivo(a: Ator, id: string, dataAssinatura: string, dataEficacia?: string | null) {
  exigir(a, "aditivo.assinar");
  if (!dataValida(dataAssinatura)) throw new ErroDeRegra("Informe a data de assinatura.");
  if (dataAssinatura > hoje()) throw new ErroDeRegra("A data de assinatura não pode ser futura.");
  const eficacia = dataEficacia && dataEficacia.trim() ? dataEficacia.trim() : null;
  if (eficacia && !dataValida(eficacia)) throw new ErroDeRegra("Data de eficácia inválida.");
  if (eficacia && eficacia < dataAssinatura) throw new ErroDeRegra("A eficácia não pode ser anterior à assinatura.");
  await comContexto(ctx(a), async (c) => {
    const { d } = await cabecalho(c, a, id, true);
    if (d.situacao !== "rascunho") throw new ErroDeRegra("Este aditivo já foi assinado ou cancelado.");
    await c.query("select 1 from contrato where id = $1 for update", [d.contratoId]);
    await c.query("update aditivo set situacao = 'assinado', data_assinatura = $2, data_eficacia = $4, assinado_por = $3, assinado_em = now() where id = $1",
      [id, dataAssinatura, a.id, eficacia]);
    if (d.reequilibrioPercentual) await revisaoDoReequilibrio(c, a, d);
    // Nova versão do cronograma, em elaboração, para gravar a nova linha de base com o aditivo.
    await versaoParaAditivo(c, d.contratoId, rotuloAditivo(d).replace(/^./, (x) => x.toUpperCase()));
  });
}

/** Grava o reequilíbrio do termo assinado como revisão de preço, para que as medições usem os novos preços a partir do início informado. */
async function revisaoDoReequilibrio(c: PoolClient, a: Ator, d: Aditivo) {
  const k = await contratoNaTransacao(c, a, d.contratoId);
  const pct = dec(d.reequilibrioPercentual!);
  const fatorAntes = dec((await c.query("select fator_revisao($1, $2)::text as f", [d.contratoId, d.reequilibrioInicio])).rows[0].f);
  const saldo = dec(k.saldo) > ZERO ? dec(k.saldo) : ZERO;
  const impacto = ajustar(mul(mul(saldo, fatorAntes), pct / 100n), 2, "arredondar");
  const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from revisao_preco where contrato_id = $1", [d.contratoId])).rows[0].n as number;
  const fundamento = d.reequilibrioEvento ? FUNDAMENTO_EVENTO[d.reequilibrioEvento] : "Lei 14.133/2021, art. 124, II, d";
  await c.query(
    `insert into revisao_preco (orgao_id, contrato_id, numero, tipo, percentual, inicio, justificativa, documento, valor_saldo, valor_impacto, instrumento, aditivo_id, fundamento)
     values ($1,$2,$3,'reequilibrio',$4,$5,$6,$7,$8,$9,'aditivo',$10,$11)`,
    [a.orgaoId, d.contratoId, numero, d.reequilibrioPercentual, d.reequilibrioInicio, d.reequilibrioMemoria, d.reequilibrioDocumento, texto(saldo), texto(impacto), d.id, fundamento]);
}

export async function cancelarAditivo(a: Ator, id: string, motivo: string) {
  if (!pode(a, "aditivo.elaborar") && !pode(a, "aditivo.assinar")) throw new SemPermissao();
  if (!motivo.trim()) throw new ErroDeRegra("Informe o motivo do cancelamento.");
  await comContexto(ctx(a), async (c) => {
    const { d } = await cabecalho(c, a, id, true);
    if (d.situacao !== "rascunho") throw new ErroDeRegra("Só aditivo em elaboração pode ser cancelado.");
    await c.query("update aditivo set situacao = 'cancelado', cancelado_motivo = $2 where id = $1", [id, motivo.trim()]);
  });
}

// ---------------------------------------------------------------------------
// Reajuste por apostila (o reequilíbrio vem do termo aditivo)
// ---------------------------------------------------------------------------
export type DadosRevisao = {
  tipo: TipoRevisao; inicio: string; indice?: string | null; indiceBase?: string | null; indiceAtual?: string | null;
  percentual?: string | null; justificativa?: string | null; documento?: string | null;
};

/** Percentual do reajuste pelos índices, em quatro casas: (atual ÷ base − 1) × 100. */
export function percentualDoIndice(base: Dec, atual: Dec) {
  return ajustar((div(atual, base) - UM) * 100n, 4, "arredondar");
}

export async function registrarRevisao(a: Ator, contratoId: string, d: DadosRevisao): Promise<string> {
  exigir(a, "revisao.registrar");
  if (d.tipo === "reequilibrio") {
    throw new ErroDeRegra("O reequilíbrio econômico-financeiro é formalizado por termo aditivo (Lei 14.133/2021, art. 124, II, d), não por apostila. Abra um termo aditivo com o efeito de reequilíbrio.");
  }
  if (d.tipo !== "reajuste") throw new ErroDeRegra("Escolha o tipo de revisão.");
  if (!dataValida(d.inicio)) throw new ErroDeRegra("Informe a data de início dos novos preços.");
  let pct: Dec;
  let base: Dec | null = null, atual: Dec | null = null;
  if (d.tipo === "reajuste") {
    if (!limpo(d.indice)) throw new ErroDeRegra("Informe o índice de reajuste.");
    base = lerNumeroBr(d.indiceBase ?? "");
    atual = lerNumeroBr(d.indiceAtual ?? "");
    if (base == null || base <= ZERO) throw new ErroDeRegra("Informe o número-índice da data-base.");
    if (atual == null || atual <= ZERO) throw new ErroDeRegra("Informe o número-índice atual.");
    pct = percentualDoIndice(base, atual);
    if (pct === ZERO) throw new ErroDeRegra("Os índices não variaram.");
  } else {
    const p = lerNumeroBr(d.percentual ?? "");
    if (p == null || p === ZERO) throw new ErroDeRegra("Informe o percentual de reequilíbrio.");
    pct = ajustar(p, 4, "arredondar");
    if (!limpo(d.justificativa)) throw new ErroDeRegra("Informe a justificativa do reequilíbrio.");
    if (!limpo(d.documento)) throw new ErroDeRegra("Informe o processo ou parecer que fundamenta o reequilíbrio.");
  }
  if (pct <= -100n * UM) throw new ErroDeRegra("Percentual inválido.");
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId, true);
    if (k.situacao !== "vigente") throw new ErroDeRegra("Só contrato vigente recebe revisão de preço.");
    if (k.regime === "direta") throw new ErroDeRegra("Execução direta não tem reajuste de preço.");
    if (k.dataAssinatura && d.inicio < k.dataAssinatura) throw new ErroDeRegra("O início da revisão é anterior à assinatura do contrato.");
    if (d.tipo === "reajuste") {
      const ult = (await c.query("select to_char(max(inicio), 'YYYY-MM-DD') as d from revisao_preco where contrato_id = $1 and tipo = 'reajuste'", [contratoId])).rows[0].d as string | null;
      const ref = ult ?? k.dataBase ?? k.dataAssinatura;
      if (ref && d.inicio < anoDepois(ref)) {
        throw new ErroDeRegra(`O reajuste só vale após 12 meses da ${ult ? "data do último reajuste" : "data-base do orçamento"} (a partir de ${dataBr(anoDepois(ref))}).`);
      }
    }
    const fatorAntes = dec((await c.query("select fator_revisao($1, $2)::text as f", [contratoId, d.inicio])).rows[0].f);
    const saldo = dec(k.saldo) > ZERO ? dec(k.saldo) : ZERO;
    const impacto = ajustar(mul(mul(saldo, fatorAntes), pct / 100n), 2, "arredondar");
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from revisao_preco where contrato_id = $1", [contratoId])).rows[0].n as number;
    return (await c.query(
      `insert into revisao_preco (orgao_id, contrato_id, numero, tipo, indice, indice_base, indice_atual, percentual, inicio, justificativa, documento, valor_saldo, valor_impacto, fundamento)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Lei 14.133/2021, art. 136, I, e cláusula de reajuste do contrato') returning id`,
      [a.orgaoId, contratoId, numero, d.tipo, d.tipo === "reajuste" ? limpo(d.indice) : null, base == null ? null : texto(base, 6), atual == null ? null : texto(atual, 6),
        texto(pct, 4), d.inicio, limpo(d.justificativa), limpo(d.documento), texto(saldo), texto(impacto)])).rows[0].id as string;
  });
}

export async function obterRevisao(a: Ator, id: string): Promise<RevisaoPreco & { contrato: ResumoContrato }> {
  if (!uuid(id)) throw new ErroDeRegra("Apostilamento não encontrado.");
  return comContexto(ctx(a), async (c) => {
    const r = (await c.query("select contrato_id from revisao_preco where id = $1", [id])).rows[0];
    if (!r) throw new ErroDeRegra("Apostilamento não encontrado.");
    const contrato = await contratoNaTransacao(c, a, r.contrato_id);
    const rev = (await lerRevisoes(c, r.contrato_id)).find((x) => x.id === id)!;
    return { ...rev, contrato };
  });
}

// ---------------------------------------------------------------------------
// Rerratificação
// ---------------------------------------------------------------------------
export type SituacaoRerratificacao = "em_analise" | "aprovada" | "recusada";
export const ROTULO_RERRATIFICACAO: Record<SituacaoRerratificacao, string> = { em_analise: "Em análise", aprovada: "Aprovada", recusada: "Recusada" };

export type Rerratificacao = {
  id: string; numero: number; documento: string; textoOriginal: string; textoCorrigido: string; pontosRatificados: string | null; motivo: string;
  tocaValores: boolean; situacao: SituacaoRerratificacao; parecer: string | null; solicitante: string | null; criadoEm: Date;
  decididoPor: string | null; decididoEm: Date | null;
};

export async function rerratificacoesDoContrato(a: Ator, contratoId: string): Promise<Rerratificacao[]> {
  return comContexto(ctx(a), async (c) => {
    await contratoNaTransacao(c, a, contratoId);
    return (await c.query(
      `select r.id, r.numero, r.documento, r.texto_original as "textoOriginal", r.texto_corrigido as "textoCorrigido", r.pontos_ratificados as "pontosRatificados",
              r.motivo, r.toca_valores as "tocaValores", r.situacao, r.parecer, s.nome as solicitante, r.criado_em as "criadoEm", u.nome as "decididoPor", r.decidido_em as "decididoEm"
         from rerratificacao r left join usuario s on s.id = r.criado_por left join usuario u on u.id = r.decidido_por
        where r.contrato_id = $1 order by r.numero desc`, [contratoId])).rows;
  });
}

export type DadosRerratificacao = { documento: string; textoOriginal: string; textoCorrigido: string; pontosRatificados?: string | null; motivo: string; tocaValores?: boolean };

/** Registra a correção de erro material. Se tocar objeto, valor, prazo ou quantidade, fica marcada e não pode ser aprovada como rerratificação. */
export async function registrarRerratificacao(a: Ator, contratoId: string, d: DadosRerratificacao): Promise<string> {
  exigir(a, "aditivo.elaborar");
  if (!d.documento.trim()) throw new ErroDeRegra("Informe o documento a corrigir.");
  if (!d.textoOriginal.trim() || !d.textoCorrigido.trim()) throw new ErroDeRegra("Informe o texto original e o texto corrigido.");
  if (d.textoOriginal.trim() === d.textoCorrigido.trim()) throw new ErroDeRegra("O texto corrigido é igual ao original.");
  if (!d.motivo.trim()) throw new ErroDeRegra("Informe o motivo da correção.");
  return comContexto(ctx(a), async (c) => {
    const k = await contratoNaTransacao(c, a, contratoId, true);
    if (k.situacao === "rascunho") throw new ErroDeRegra("Contrato em elaboração é corrigido direto na ficha.");
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from rerratificacao where contrato_id = $1", [contratoId])).rows[0].n as number;
    return (await c.query(
      `insert into rerratificacao (orgao_id, contrato_id, numero, documento, texto_original, texto_corrigido, pontos_ratificados, motivo, toca_valores)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [a.orgaoId, contratoId, numero, d.documento.trim(), d.textoOriginal.trim(), d.textoCorrigido.trim(), limpo(d.pontosRatificados), d.motivo.trim(), !!d.tocaValores])).rows[0].id as string;
  });
}

export async function decidirRerratificacao(a: Ator, id: string, d: { aprovar: boolean; parecer?: string | null }) {
  exigir(a, "aditivo.assinar");
  await comContexto(ctx(a), async (c) => {
    const r = (await c.query("select contrato_id, situacao, toca_valores, criado_por from rerratificacao where id = $1 for update", [uuid(id) ? id : null])).rows[0];
    if (!r) throw new ErroDeRegra("Rerratificação não encontrada.");
    await contratoNaTransacao(c, a, r.contrato_id);
    if (r.situacao !== "em_analise") throw new ErroDeRegra("Esta rerratificação já foi decidida.");
    if (r.criado_por === a.id) throw new ErroDeRegra("Quem registrou a correção não decide sobre ela.");
    if (d.aprovar && r.toca_valores) throw new ErroDeRegra("A correção altera objeto, valor, prazo ou quantidade. Avalie o instrumento cabível: aditivo ou apostilamento.");
    if (!d.aprovar && !limpo(d.parecer)) throw new ErroDeRegra("Informe o motivo da recusa.");
    await c.query("update rerratificacao set situacao = $2, parecer = $3, decidido_por = $4, decidido_em = now() where id = $1",
      [id, d.aprovar ? "aprovada" : "recusada", limpo(d.parecer), a.id]);
  });
}
