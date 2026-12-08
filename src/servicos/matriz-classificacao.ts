/**
 * Matriz de classificação: cada serviço do catálogo do modo construção com a classificação de origem
 * (classe SINAPI, categoria SCO-Rio, grupo SICRO), o grupo do catálogo, os tipos de obra, a regra de
 * quantitativo, a etapa sugerida e a cobertura de preço publicado na base liberada mais recente.
 * Também a cobertura das 29 classes oficiais e os grupos que esperam validação.
 */
import { comContexto, ErroDeRegra, pool, type Contexto } from "../lib/db";
import { CATALOGO, type Regra } from "./planta/catalogo";
import { ROTULO_MEDIDA } from "./planta/quantitativos";
import { coberturaDasBases, type ConferenciaRegra } from "./catalogo-bases";
import { lerRef } from "./planta/referencias";
import { TIPOS_OBRA, itensDoTipo } from "./planta/tipos-obra";
import { etapaCanonica } from "./etapas-obra";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";
import type { Fonte } from "./precos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

/** A cobertura vem da conferência do catálogo da página Cobertura (mesma regra, uma conta só). */
export type Cobertura = ConferenciaRegra["situacao"];

export type LinhaMatriz = {
  item: string; itemNome: string; grupoCatalogo: string; tiposObra: string[];
  servico: string; condicao: string | null; medida: string; unidadeRegra: string; etapa: string; etapaNaLista: boolean;
  fonte: Fonte; codigo: string; ref: string; descricaoBase: string | null; unidadeBase: string | null;
  classeOrigem: string | null; grupoOrigem: string | null; assunto: string | null;
  cobertura: Cobertura; evidencia: string;
};

export type FonteOficial = "sinapi" | "sicro" | "sco";
export const FONTES_OFICIAIS: FonteOficial[] = ["sinapi", "sicro", "sco"];
export type PorFonte = Record<FonteOficial, number>;
export type CoberturaClasse = { sigla: string; nome: string; grupos: number; composicoes: PorFonte; aRevisar: number };
export type GrupoARevisar = {
  fonte: FonteOficial; grupo: string; nome: string; situacao: string; candidatas: string[]; composicoes: number;
  observacao: string | null; classe: string | null; validadoPor: string | null; validadoEm: Date | null;
};
export type TotaisDaFonte = { fonte: FonteOficial; total: number; comClasse: number };

/** Composições de um grupo da tabela de correspondência: SINAPI pelo nome do grupo; SICRO e SCO pelo início do código. */
const COMPOSICOES_DO_GRUPO = `(select count(*)::int from composicao k where k.orgao_id is null and k.fonte = g.fonte
   and case g.fonte when 'sinapi' then k.grupo = g.grupo else left(k.codigo, 2) = g.grupo end)`;
const CAMPOS_DO_GRUPO = `g.fonte::text as fonte, g.grupo, coalesce(g.nome, g.grupo) as nome, g.situacao, g.candidatas, g.observacao, g.classe,
  g.validado_por_nome as "validadoPor", g.validado_em as "validadoEm", ${COMPOSICOES_DO_GRUPO} as composicoes`;

/** Códigos de cada regra (fixo, por opção ou por faixa), com a condição que escolhe cada um. */
function codigosDaRegra(r: Regra): { codigo: string; condicao: string | null }[] {
  const lista: { codigo: string; condicao: string | null }[] = [];
  if (r.codigo) lista.push({ codigo: r.codigo, condicao: null });
  if (r.porOpcao) for (const [v, c] of Object.entries(r.porOpcao.codigos)) if (c) lista.push({ codigo: c, condicao: `${r.porOpcao.prop} = ${v}` });
  if (r.porFaixa) for (const f of r.porFaixa.faixas) if (f.codigo) lista.push({ codigo: f.codigo, condicao: `${r.porFaixa.prop} até ${String(f.ate).replace(".", ",")}` });
  return lista;
}

/** Linhas do catálogo (sem consultar o banco): uma por serviço e código possível. */
export function linhasDoCatalogo() {
  const tiposDoItem = new Map<string, string[]>();
  for (const t of TIPOS_OBRA) for (const i of itensDoTipo(t.id)) tiposDoItem.set(i, [...(tiposDoItem.get(i) ?? []), t.nome]);
  const linhas: Omit<LinhaMatriz, "descricaoBase" | "unidadeBase" | "classeOrigem" | "grupoOrigem" | "assunto" | "cobertura" | "evidencia">[] = [];
  for (const item of CATALOGO) {
    for (const r of item.regras) {
      for (const { codigo, condicao } of codigosDaRegra(r)) {
        const ref = lerRef(codigo);
        if (!ref) continue;
        linhas.push({
          item: item.id, itemNome: item.nome, grupoCatalogo: item.grupo, tiposObra: tiposDoItem.get(item.id) ?? [],
          servico: r.nome, condicao: [condicao, r.quando === "remover" ? "na remoção" : null].filter(Boolean).join("; ") || null,
          medida: ROTULO_MEDIDA[r.medida] ?? r.medida, unidadeRegra: r.unidade, etapa: r.etapa, etapaNaLista: etapaCanonica(r.etapa) != null,
          fonte: (ref.fonte ?? "sinapi") as Fonte, codigo: ref.tipo === "insumo" ? `i:${ref.codigo}` : ref.codigo, ref: codigo,
        });
      }
    }
  }
  return linhas;
}

export async function matrizDoCatalogo(a: Ator): Promise<{ linhas: LinhaMatriz[] }> {
  exigir(a, "orcamento.ver");
  const base = linhasDoCatalogo();
  const conferencia = new Map((await coberturaDasBases(a)).catalogo.map((r) => [`${r.item}|${r.regra}|${r.ref}`, r]));
  return comContexto(ctx(a), async (c) => {
    const chaves = [...new Set(base.map((l) => `${l.fonte}|${l.codigo}`))];
    const r = await c.query(
      `with pedidos as (select split_part(x, '|', 1) as fonte, split_part(x, '|', 2) as codigo from unnest($1::text[]) x)
       select p.fonte, p.codigo, coalesce(k.descricao, i.descricao) as descricao, coalesce(k.unidade, i.unidade) as unidade, k.classe, ag.nome as assunto,
              case when cl.codigo = cl.nome or cl.nome like 'Grupo ' || cl.codigo || '%' then cl.nome else concat_ws(' ', cl.codigo, cl.nome) end as classificacao
         from pedidos p
         left join composicao k on k.orgao_id is null and k.fonte::text = p.fonte and k.codigo = p.codigo
         left join classificacao cl on cl.id = k.classificacao_id
         left join assunto ag on ag.id = k.assunto_id
         left join insumo i on i.orgao_id is null and i.fonte::text = p.fonte and p.codigo like 'i:%' and i.codigo = substr(p.codigo, 3)`,
      [chaves]);
    const porChave = new Map(r.rows.map((x) => [`${x.fonte}|${x.codigo}`, x]));
    const linhas: LinhaMatriz[] = base.map((l) => {
      const x = porChave.get(`${l.fonte}|${l.codigo}`);
      const conf = conferencia.get(`${l.itemNome}|${l.servico}|${l.ref}`);
      return {
        ...l, descricaoBase: x?.descricao ?? null, unidadeBase: x?.unidade ?? null,
        classeOrigem: x?.classe ?? null,
        grupoOrigem: x?.classificacao ?? null, assunto: x?.assunto ?? null,
        cobertura: conf?.situacao ?? (x?.descricao ? "ok" : "nao_encontrada"),
        evidencia: conf?.detalhe ?? (x?.descricao ?? "Código ausente na base carregada"),
      };
    });
    return { linhas };
  });
}

/** Cobertura das 29 classes nas três bases e grupos sem classe definida, pela carga pública. */
export async function coberturaDasClasses(a: Ator): Promise<{ classes: CoberturaClasse[]; revisar: GrupoARevisar[]; fontes: TotaisDaFonte[] }> {
  exigir(a, "orcamento.ver");
  return comContexto(ctx(a), async (c) => {
    const classes = (await c.query(
      `select s.sigla, s.nome,
              (select count(*)::int from grupo_classe g where g.classe = s.sigla) as grupos,
              json_build_object(
                'sinapi', (select count(*)::int from composicao k where k.orgao_id is null and k.fonte = 'sinapi' and k.classe = s.sigla),
                'sicro', (select count(*)::int from composicao k where k.orgao_id is null and k.fonte = 'sicro' and k.classe = s.sigla),
                'sco', (select count(*)::int from composicao k where k.orgao_id is null and k.fonte = 'sco' and k.classe = s.sigla)) as composicoes,
              (select count(*)::int from grupo_classe g where g.situacao = 'a_revisar' and s.sigla = any(g.candidatas)) as "aRevisar"
         from sinapi_classe s order by s.sigla`)).rows;
    const revisar = (await c.query(
      `select ${CAMPOS_DO_GRUPO} from grupo_classe g
        where g.situacao in ('a_revisar', 'validado', 'sem_classe') order by g.situacao = 'validado', g.fonte, g.grupo`)).rows;
    const fontes = (await c.query(
      `select fonte::text as fonte, count(*)::int as total, count(classe)::int as "comClasse" from composicao
        where orgao_id is null and fonte in ('sinapi', 'sicro', 'sco') group by fonte`)).rows as TotaisDaFonte[];
    return { classes, revisar, fontes: FONTES_OFICIAIS.map((f) => fontes.find((x) => x.fonte === f) ?? { fonte: f, total: 0, comClasse: 0 }) };
  });
}

// ---------------------------------------------------------------------------
// Validação pela administração da plataforma (a base pública vale para todas as empresas)
// ---------------------------------------------------------------------------
export type GrupoParaValidar = GrupoARevisar & { classes: { sigla: string; nome: string }[] };

export async function gruposParaValidar(): Promise<GrupoParaValidar[]> {
  const db = pool();
  const classes = (await db.query("select sigla, nome from sinapi_classe order by sigla")).rows as { sigla: string; nome: string }[];
  const r = await db.query(
    `select ${CAMPOS_DO_GRUPO} from grupo_classe g where g.situacao in ('a_revisar', 'validado') order by g.situacao = 'validado', g.fonte, g.grupo`);
  return r.rows.map((g) => ({ ...g, classes }));
}

/**
 * Confirma a classe de um grupo publicado (ou volta o grupo para revisão, com classe vazia) e reclassifica
 * as composições da base. Registra quem validou e quando. Preço, grupo e código não mudam.
 */
export async function validarGrupo(dono: { id: string; nome: string }, fonte: string, grupo: string, classe: string | null): Promise<number> {
  if (!FONTES_OFICIAIS.includes(fonte as FonteOficial)) throw new ErroDeRegra("Base de preços inválida.");
  if (classe != null && !/^[A-Z]{4}$/.test(classe)) throw new ErroDeRegra("Escolha uma das classes oficiais.");
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.carga_precos', 'sim', true)");
    if (classe) {
      const ok = (await c.query("select 1 from sinapi_classe where sigla = $1", [classe])).rowCount;
      if (!ok) throw new ErroDeRegra("Escolha uma das classes oficiais.");
    }
    const r = await c.query(
      `update grupo_classe
          set classe = $3, situacao = case when $3::text is null then 'a_revisar' else 'validado' end,
              validado_por = case when $3::text is null then null else $4::uuid end,
              validado_por_nome = case when $3::text is null then null else $5 end,
              validado_em = case when $3::text is null then null else now() end
        where fonte = $1::fonte_preco and grupo = $2 and situacao in ('a_revisar', 'validado')`, [fonte, grupo, classe, dono.id, dono.nome]);
    if (!r.rowCount) throw new ErroDeRegra("Grupo não encontrado entre os que esperam validação.");
    const n = (await c.query("select classificar_oficial($1::fonte_preco) as n", [fonte])).rows[0].n as number;
    await c.query("commit");
    return n;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
