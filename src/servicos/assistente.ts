/**
 * Consultas do assistente de orçamento: assuntos, grupos de cada base, serviços com custo e ficha do serviço.
 *
 * Os assuntos são uma organização do CiviObras sobre a classificação de cada base (grupos do SINAPI,
 * grupos do SICRO, categoria > clã > família do SCO-Rio). A classificação original fica sempre visível.
 */
import { comContexto, type Contexto } from "../lib/db";
import { compararTamanho, familiaDoMaterial, naoEMaterial, tamanhoDoMaterial } from "../lib/material-familia";
import { ehEquivalente, motivoSemPreco, palavrasChave, semelhanca } from "../lib/sem-preco";
import type { Regra } from "../lib/decimal";
import type { Ator } from "./obras";
import { colunasPublicado, custoAjustado, filtroBusca, obterComposicao, type DetalheComposicao, type Fonte, type Regime, type TipoInsumo } from "./precos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const soUuids = (l: string[]) => [...new Set(l.filter(uuid))];
/** O filtro de busca compara também o código; aqui a coluna precisa do apelido da tabela. */
const busca = (termo: string | undefined, coluna: string, params: unknown[], apelido: string) =>
  filtroBusca(termo, coluna, params).replaceAll(" codigo ilike", ` ${apelido}.codigo ilike`);

export type Assunto = { id: string; nome: string; resumo: string; icone: string; ordem: number; servicos: number; porFonte: Partial<Record<Fonte, number>> };

/** Assuntos com a quantidade de serviços disponíveis nas bases escolhidas. */
export async function listarAssuntos(a: Ator, tabelaIds: string[]): Promise<Assunto[]> {
  const ids = soUuids(tabelaIds);
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `select s.id, s.nome, s.resumo, s.icone, s.ordem, k.fonte, count(k.id)::int as n
         from assunto s
         left join (select k.id, k.fonte, k.assunto_id from composicao k
                     where k.aprovada and k.fonte in (select fonte from tabela_preco where id = any($1::uuid[]))) k on k.assunto_id = s.id
        group by s.id, k.fonte order by s.ordem`, [ids]);
    const m = new Map<string, Assunto>();
    for (const l of r.rows) {
      let s = m.get(l.id);
      if (!s) { s = { id: l.id, nome: l.nome, resumo: l.resumo, icone: l.icone, ordem: l.ordem, servicos: 0, porFonte: {} }; m.set(l.id, s); }
      if (l.fonte) { s.servicos += l.n; s.porFonte[l.fonte as Fonte] = l.n; }
    }
    return [...m.values()];
  });
}

export type GrupoDoAssunto = { chave: string; fonte: Fonte; nome: string; caminho: string; servicos: number };

/** Grupos da classificação original de cada base dentro de um assunto (família do SCO-Rio, grupo do SINAPI e do SICRO). */
export async function gruposDoAssunto(a: Ator, assuntoId: string, tabelaIds: string[]): Promise<GrupoDoAssunto[]> {
  const ids = soUuids(tabelaIds);
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `select coalesce(cl.id::text, 'g:' || k.fonte || ':' || coalesce(k.grupo, '')) as chave, k.fonte,
              coalesce(cl.nome, k.grupo, 'Sem grupo') as nome,
              coalesce(concat_ws(' > ', c1.nome, c2.nome), '') as caminho,
              count(*)::int as servicos
         from composicao k
         left join classificacao cl on cl.id = k.classificacao_id
         left join classificacao c2 on c2.id = cl.pai_id
         left join classificacao c1 on c1.id = c2.pai_id
        where k.aprovada and k.assunto_id = $1 and k.fonte in (select fonte from tabela_preco where id = any($2::uuid[]))
        group by 1, 2, 3, 4 order by 2, 4, 3`, [assuntoId, ids]);
    return r.rows;
  });
}

export type ServicoComCusto = {
  id: string; fonte: Fonte; tabelaId: string; mes: string; regime: Regime; codigo: string; descricao: string; unidade: string;
  classificacao: string | null; assuntoId: string | null; custo: string | null; material: string; maoDeObra: string; equipamento: string; semPreco: number;
  /** Por que não há preço válido nesta data-base; null quando há. */
  motivo: string | null;
};

/**
 * Serviços (composições) das bases escolhidas, com o custo na data-base de cada uma.
 * Filtra por assunto, por grupo e por palavras da descrição ou do código.
 */
export async function buscarServicos(
  a: Ator, f: { tabelaIds: string[]; assuntoId?: string | null; grupo?: string | null; busca?: string; codigos?: string[]; unidade?: string; limite?: number; regra?: Regra },
): Promise<ServicoComCusto[]> {
  const ids = soUuids(f.tabelaIds);
  if (!ids.length) return [];
  return comContexto(ctx(a), async (c) => {
    const params: unknown[] = [ids];
    const cond = ["k.aprovada", busca(f.busca, "k.descricao", params, "k")];
    if (f.assuntoId) { params.push(f.assuntoId); cond.push(`k.assunto_id = $${params.length}`); }
    if (f.codigos?.length) { params.push(f.codigos); cond.push(`k.codigo = any($${params.length}::text[])`); }
    if (f.unidade) { params.push(f.unidade); cond.push(`upper(k.unidade) = upper($${params.length})`); }
    if (f.grupo) {
      if (uuid(f.grupo)) { params.push(f.grupo); cond.push(`k.classificacao_id = $${params.length}`); }
      else if (f.grupo.startsWith("g:")) {
        const [, fonte, ...g] = f.grupo.split(":");
        params.push(fonte, g.join(":"));
        cond.push(`k.classificacao_id is null and k.fonte::text = $${params.length - 1} and coalesce(k.grupo, '') = $${params.length}`);
      }
    }
    const r = await c.query(
      // Primeiro escolhe as linhas da página; o custo (recursivo) é calculado só para elas.
      `select k.id, k.fonte, k.tabela as "tabelaId", to_char(k.mes, 'YYYY-MM') as mes, k.regime, k.codigo, k.descricao, k.unidade,
              k.classificacao, k.assunto_id as "assuntoId", x.*, ${colunasPublicado("k", "k.tabela")}
         from (select k.*, t.id as tabela, t.mes, t.regime, nullif(case when cl.codigo = cl.nome then cl.nome else concat_ws(' ', cl.codigo, cl.nome) end, '') as classificacao
                 from composicao k
                 join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = k.fonte
                 left join classificacao cl on cl.id = k.classificacao_id
                where ${cond.join(" and ")}
                order by k.descricao, k.fonte limit ${Math.min(f.limite ?? 40, 100)}) k
         cross join lateral custo_composicao(k.id, k.tabela) x
        order by k.descricao, k.fonte`,
      params,
    );
    return r.rows.map((l) => {
      const c = custoAjustado(l, f.regra ?? "arredondar");
      return {
        id: l.id, fonte: l.fonte, tabelaId: l.tabelaId, mes: l.mes, regime: l.regime, codigo: l.codigo, descricao: l.descricao, unidade: l.unidade,
        classificacao: l.classificacao, assuntoId: l.assuntoId, ...c,
        motivo: motivoSemPreco({ tipo: "composicao", insumos: l.insumos, semPreco: l.sem_preco, valor: c.custo, semPublicado: !l.publicado && !!l.exige_publicado }),
      };
    });
  });
}

export type AlternativaComPreco = {
  id: string; tabelaId: string; fonte: Fonte; mes: string; regime: Regime; codigo: string; descricao: string; unidade: string; custo: string;
};

/**
 * Para cada serviço sem preço, o serviço equivalente com preço válido em outra base liberada (uma por serviço).
 * Equivalente: mesmo assunto, mesma unidade, mesmas medidas e a maior parte das palavras da descrição.
 * Só consulta: nada é trocado no orçamento. A chave do resultado é `${id}-${tabelaId}` do serviço sem preço.
 */
export async function alternativasComPreco(
  a: Ator, servicos: ServicoComCusto[], outras: { tabelaId: string; fonte: Fonte }[], regra: Regra = "arredondar",
): Promise<Record<string, AlternativaComPreco>> {
  const semPreco = servicos.filter((k) => k.motivo).slice(0, 12);
  const tabelas = soUuids(outras.map((b) => b.tabelaId));
  const saida: Record<string, AlternativaComPreco> = {};
  if (!semPreco.length || !tabelas.length) return saida;
  for (const k of semPreco) {
    const { palavras } = palavrasChave(k.descricao);
    if (!palavras.length) continue;
    const doutraFonte = outras.filter((b) => b.fonte !== k.fonte).map((b) => b.tabelaId);
    if (!doutraFonte.length) continue;
    const candidatos = await comContexto(ctx(a), async (c) => (await c.query(
      `select k.id, k.codigo, k.descricao, k.unidade, t.id as "tabelaId"
         from composicao k join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = k.fonte and t.situacao = 'liberada'
        where k.aprovada and upper(k.unidade) = upper($2) and ($3::text is null or k.assunto_id = $3)
          and unaccent_simples(k.descricao) ilike unaccent_simples($4)
        order by k.descricao limit 200`, [doutraFonte, k.unidade, k.assuntoId, `%${palavras[0]}%`])).rows as { id: string; codigo: string; descricao: string; unidade: string; tabelaId: string }[]);
    const melhores = candidatos.filter((x) => ehEquivalente(k, x))
      .map((x) => ({ ...x, nota: semelhanca(k.descricao, x.descricao) }))
      .sort((x, y) => y.nota - x.nota || x.descricao.length - y.descricao.length).slice(0, 4);
    for (const m of melhores) {
      const [com] = (await buscarServicos(a, { tabelaIds: [m.tabelaId], codigos: [m.codigo], unidade: m.unidade, limite: 5, regra })).filter((x) => x.id === m.id);
      if (com?.custo && !com.motivo) {
        saida[`${k.id}-${k.tabelaId}`] = { id: com.id, tabelaId: com.tabelaId, fonte: com.fonte, mes: com.mes, regime: com.regime, codigo: com.codigo, descricao: com.descricao, unidade: com.unidade, custo: com.custo };
        break;
      }
    }
  }
  return saida;
}

export type MaterialComPreco = {
  id: string; fonte: Fonte; tabelaId: string; mes: string; codigo: string; descricao: string; unidade: string; tipo: TipoInsumo; preco: string | null;
};

/** Materiais e demais insumos avulsos das bases escolhidas (orçamento livre). */
export async function buscarMateriais(
  a: Ator, f: { tabelaIds: string[]; busca?: string; tipo?: TipoInsumo | ""; limite?: number },
): Promise<MaterialComPreco[]> {
  const ids = soUuids(f.tabelaIds);
  if (!ids.length || !f.busca?.trim()) return [];
  return comContexto(ctx(a), async (c) => {
    const params: unknown[] = [ids];
    const cond = [busca(f.busca, "i.descricao", params, "i")];
    if (f.tipo) { params.push(f.tipo); cond.push(`i.tipo = $${params.length}`); }
    const r = await c.query(
      `select i.id, i.fonte, t.id as "tabelaId", to_char(t.mes, 'YYYY-MM') as mes, i.codigo, i.descricao, i.unidade, i.tipo, p.preco::text as preco
         from insumo i
         join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = i.fonte
         left join preco_insumo p on p.insumo_id = i.id and p.tabela_id = t.id
        where ${cond.join(" and ")}
        order by (p.preco is null), i.descricao limit ${Math.min(f.limite ?? 40, 100)}`, params);
    return r.rows;
  });
}

export type MaterialDoAssunto = MaterialComPreco & { familia: string; tamanho: string | null };
export type FamiliaDeMaterial = { nome: string; itens: MaterialDoAssunto[]; tamanhos: string[]; menor: number | null; maior: number | null; fontes: Fonte[] };

/**
 * Materiais que as composições de um assunto usam, organizados em família e tamanho
 * (bloco cerâmico de vedação → 9 × 19 × 39 cm). Preço de cada base escolhida, sem alteração.
 */
export async function materiaisDoAssunto(a: Ator, assuntoId: string, tabelaIds: string[]): Promise<FamiliaDeMaterial[]> {
  const ids = soUuids(tabelaIds);
  if (!ids.length) return [];
  const linhas: MaterialComPreco[] = await comContexto(ctx(a), async (c) => (await c.query(
    `select i.id, i.fonte, t.id as "tabelaId", to_char(t.mes, 'YYYY-MM') as mes, i.codigo, i.descricao, i.unidade, i.tipo, p.preco::text as preco
       from insumo i
       join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = i.fonte
       left join preco_insumo p on p.insumo_id = i.id and p.tabela_id = t.id
      where i.tipo = 'material'
        and exists (select 1 from composicao_item ci join composicao k on k.id = ci.composicao_id
                     where ci.insumo_id = i.id and k.aprovada and k.assunto_id = $2)
      order by i.descricao limit 4000`, [ids, assuntoId])).rows);
  const familias = new Map<string, FamiliaDeMaterial>();
  for (const l of linhas) {
    if (naoEMaterial(l.descricao)) continue;
    const item: MaterialDoAssunto = { ...l, familia: familiaDoMaterial(l.descricao), tamanho: tamanhoDoMaterial(l.descricao) };
    let f = familias.get(item.familia);
    if (!f) { f = { nome: item.familia, itens: [], tamanhos: [], menor: null, maior: null, fontes: [] }; familias.set(item.familia, f); }
    f.itens.push(item);
    if (item.tamanho && !f.tamanhos.includes(item.tamanho)) f.tamanhos.push(item.tamanho);
    if (!f.fontes.includes(item.fonte)) f.fontes.push(item.fonte);
    if (l.preco != null) {
      const v = Number(l.preco);
      f.menor = f.menor == null ? v : Math.min(f.menor, v);
      f.maior = f.maior == null ? v : Math.max(f.maior, v);
    }
  }
  for (const f of familias.values()) {
    f.tamanhos.sort(compararTamanho);
    f.itens.sort((x, y) => compararTamanho(x.tamanho, y.tamanho) || x.descricao.localeCompare(y.descricao));
  }
  return [...familias.values()].sort((x, y) => y.itens.length - x.itens.length || x.nome.localeCompare(y.nome));
}

export type FichaDoServico = DetalheComposicao & { caminho: string[]; assunto: { id: string; nome: string } | null };

/** Ficha do serviço: dados da base, classificação original, assunto e composição de primeiro nível com custos. */
export async function fichaDoServico(a: Ator, composicaoId: string, tabelaId: string): Promise<FichaDoServico> {
  const d = await obterComposicao(a, composicaoId, tabelaId);
  const extra = await comContexto(ctx(a), async (c) => (await c.query(
    `select s.id as assunto_id, s.nome as assunto_nome,
            array_remove(array[nullif(concat_ws(' ', nullif(c1.codigo, c1.nome), c1.nome), ''), nullif(concat_ws(' ', nullif(c2.codigo, c2.nome), c2.nome), ''), nullif(concat_ws(' ', nullif(cl.codigo, cl.nome), cl.nome), '')], null) as caminho
       from composicao k
       left join assunto s on s.id = k.assunto_id
       left join classificacao cl on cl.id = k.classificacao_id
       left join classificacao c2 on c2.id = cl.pai_id
       left join classificacao c1 on c1.id = c2.pai_id
      where k.id = $1`, [composicaoId])).rows[0]);
  const caminho = [...new Set<string>((extra?.caminho ?? []) as string[])];
  return {
    ...d, caminho: caminho.length ? caminho : d.grupo ? [d.grupo] : [],
    assunto: extra?.assunto_id ? { id: extra.assunto_id, nome: extra.assunto_nome } : null,
  };
}
