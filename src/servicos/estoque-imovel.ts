import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { exigir, pode } from "./permissoes";
import type { Ator } from "./obras";
import { obraVisivel } from "./imoveis";
import { quantidade, ROTULO_MOVIMENTO, type TipoMovimento } from "./suprimentos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

/** Movimentos manuais no estoque do imóvel. Não há entrada de compra: pedidos são feitos pela obra. */
export const MOVIMENTOS_IMOVEL = ["ajuste_entrada", "saida", "transferencia_saida", "perda", "ajuste_saida"] as const;
export type MovimentoImovel = (typeof MOVIMENTOS_IMOVEL)[number];
export const ROTULO_MOVIMENTO_IMOVEL: Record<TipoMovimento, string> = {
  ...ROTULO_MOVIMENTO, saida: "Consumo no imóvel", ajuste_entrada: "Entrada por inventário ou doação",
};

export type LinhaEstoqueImovel = {
  materialId: string; codigo: string | null; descricao: string; unidade: string; grupo: string | null;
  saldo: number; valor: number; custoMedio: number; minimo: number | null; local: string | null; abaixoMinimo: boolean; ultimoMovimento: string | null;
};
export type EstoqueNaObra = { obraId: string; obraCodigo: string; obraNome: string; materiais: number; valor: number };
export type MovimentoDoImovel = {
  id: string; data: string; tipo: TipoMovimento; material: string; unidade: string; quantidade: number; valor: number;
  origemDestino: string | null; observacao: string | null; por: string | null;
};

/**
 * Estoque do imóvel: saldo próprio do local (almoxarifado) e, em separado, o material que pertence às
 * obras deste imóvel. O de obra só se movimenta pela obra; aqui aparece como consulta.
 */
export async function estoqueDoImovel(a: Ator, imovelId: string) {
  if (!uuid(imovelId)) throw new ErroDeRegra("Imóvel não encontrado.");
  const ver = pode(a, "suprimentos.ver");
  if (!ver) return null;
  return comContexto(ctx(a), async (c) => {
    const proprio = (await c.query(
      `with mov as (
         select material_id, sum(sinal_movimento(tipo) * quantidade) as saldo, sum(sinal_movimento(tipo) * quantidade * custo_unitario) as valor,
                max(data) as ultimo
           from movimento_estoque where imovel_id = $1 group by material_id)
       select m.id as "materialId", m.codigo, m.descricao, m.unidade, m.grupo,
              coalesce(mov.saldo, 0)::float8 as saldo, greatest(coalesce(mov.valor, 0), 0)::float8 as valor,
              case when coalesce(mov.saldo, 0) > 0 then (mov.valor / mov.saldo)::float8 else 0 end as "custoMedio",
              em.quantidade::float8 as minimo, em.local_armazenagem as local, to_char(mov.ultimo, 'YYYY-MM-DD') as "ultimoMovimento"
         from material m
         left join mov on mov.material_id = m.id
         left join estoque_minimo em on em.material_id = m.id and em.imovel_id = $1
        where mov.material_id is not null or em.id is not null
        order by m.descricao`, [imovelId])).rows.map((r) => ({ ...r, abaixoMinimo: r.minimo != null && r.saldo < r.minimo })) as LinhaEstoqueImovel[];
    const ob = obraVisivel(a, "b", 2);
    const nasObras = (await c.query(
      `select b.id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome",
              (count(*) filter (where s.saldo > 0))::int as materiais, coalesce(sum(s.valor) filter (where s.saldo > 0), 0)::float8 as valor
         from obra b
         join lateral (select x.material_id, sum(sinal_movimento(x.tipo) * x.quantidade) as saldo, sum(sinal_movimento(x.tipo) * x.quantidade * x.custo_unitario) as valor
                         from movimento_estoque x where x.obra_id = b.id group by x.material_id) s on true
        where b.imovel_id = $1 and ${ob.sql}
        group by b.id having count(*) filter (where s.saldo > 0) > 0
        order by b.codigo`, [imovelId, ...ob.params])).rows as EstoqueNaObra[];
    const movimentos = (await c.query(
      `select x.id, to_char(x.data, 'YYYY-MM-DD') as data, x.tipo, m.descricao as material, m.unidade, x.quantidade::float8 as quantidade,
              (x.quantidade * x.custo_unitario)::float8 as valor,
              coalesce(od.codigo || ' · ' || od.nome, idn.nome, oo.codigo || ' · ' || oo.nome, io.nome) as "origemDestino", x.observacao, u.nome as por
         from movimento_estoque x join material m on m.id = x.material_id
         left join obra od on od.id = x.obra_destino_id left join imovel idn on idn.id = x.imovel_destino_id
         left join movimento_estoque px on px.id = x.par_id left join obra oo on oo.id = px.obra_id left join imovel io on io.id = px.imovel_id
         left join usuario u on u.id = x.criado_por
        where x.imovel_id = $1 order by x.data desc, x.criado_em desc limit 60`, [imovelId])).rows as MovimentoDoImovel[];
    const materiais = (await c.query("select id, descricao, unidade, codigo from material where ativo order by descricao")).rows as
      { id: string; descricao: string; unidade: string; codigo: string | null }[];
    const ov = obraVisivel(a, "o", 2);
    const destinos = [
      ...(await c.query(
        `select 'obra:' || o.id as id, o.codigo || ' · ' || o.nome as rotulo from obra o
          where o.situacao in ('em_execucao', 'paralisada', 'contratada', 'licitada', 'orcada', 'em_estudo') and ${ov.sql}
          order by (o.imovel_id = $1) desc nulls last, o.codigo`, [imovelId, ...ov.params])).rows,
      ...(await c.query(`select 'imovel:' || id as id, 'Imóvel · ' || nome as rotulo from imovel where id <> $1 and situacao = 'ativo' order by nome`, [imovelId])).rows,
    ] as { id: string; rotulo: string }[];
    return {
      proprio, nasObras, movimentos, materiais, destinos,
      valor: proprio.reduce((s, l) => s + l.valor, 0),
      abaixoMinimo: proprio.filter((l) => l.abaixoMinimo).length,
      podeMovimentar: pode(a, "suprimentos.estoque"),
    };
  });
}

export type DadosMovimentoImovel = {
  tipo: string; materialId: string; quantidade: string; data: string; destino?: string | null; observacao?: string | null; custoUnitario?: string | null;
};

/** Registra um movimento no estoque do imóvel. Transferência leva o material para uma obra ou outro imóvel pelo custo médio. */
export async function registrarMovimentoImovel(a: Ator, imovelId: string, d: DadosMovimentoImovel): Promise<string> {
  exigir(a, "suprimentos.estoque");
  if (!uuid(imovelId)) throw new ErroDeRegra("Imóvel não encontrado.");
  const tipo = d.tipo as MovimentoImovel;
  if (!MOVIMENTOS_IMOVEL.includes(tipo)) throw new ErroDeRegra("Escolha o tipo de movimento.");
  if (!uuid(d.materialId)) throw new ErroDeRegra("Escolha o material.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data ?? "")) throw new ErroDeRegra("Informe a data.");
  if (d.data > hoje()) throw new ErroDeRegra("A data não pode ser futura.");
  const q = quantidade(d.quantidade);
  if (!limpo(d.observacao)) throw new ErroDeRegra(tipo === "saida" ? "Informe onde o material foi usado." : "Informe a justificativa.");
  let obraDestino: string | null = null, imovelDestino: string | null = null;
  if (tipo === "transferencia_saida") {
    const [k, id] = (d.destino ?? "").split(":");
    if (k === "obra" && uuid(id)) obraDestino = id;
    else if (k === "imovel" && uuid(id)) imovelDestino = id;
    else throw new ErroDeRegra("Escolha o destino.");
  }
  const custo = tipo === "ajuste_entrada" && limpo(d.custoUnitario) ? quantidade(d.custoUnitario, "Custo unitário", true) : "0";
  return comContexto(ctx(a), async (c) => {
    if (obraDestino) {
      const ov = obraVisivel(a, "o", 2);
      if (!(await c.query(`select 1 from obra o where o.id = $1 and ${ov.sql}`, [obraDestino, ...ov.params])).rowCount) throw new ErroDeRegra("Obra de destino fora do seu acesso.");
    }
    return (await c.query(
      `insert into movimento_estoque (orgao_id, imovel_id, material_id, data, tipo, quantidade, custo_unitario, obra_destino_id, imovel_destino_id, observacao, criado_por)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
      [a.orgaoId, imovelId, d.materialId, d.data, tipo, q, custo, obraDestino, imovelDestino, limpo(d.observacao), a.id])).rows[0].id as string;
  });
}

/** Estoque mínimo e local de armazenagem do material no imóvel. Mínimo em branco retira o controle. */
export async function definirMinimoImovel(a: Ator, imovelId: string, materialId: string, d: { minimo: string; local?: string | null }) {
  exigir(a, "suprimentos.estoque");
  if (!uuid(imovelId) || !uuid(materialId)) throw new ErroDeRegra("Material não encontrado.");
  await comContexto(ctx(a), async (c) => {
    if (!limpo(d.minimo) && !limpo(d.local)) {
      await c.query("delete from estoque_minimo where imovel_id = $1 and material_id = $2", [imovelId, materialId]);
      return;
    }
    const q = limpo(d.minimo) ? quantidade(d.minimo, "Estoque mínimo", true) : "0";
    const ja = await c.query("update estoque_minimo set quantidade = $3, local_armazenagem = $4 where imovel_id = $1 and material_id = $2",
      [imovelId, materialId, q, limpo(d.local)]);
    if (!ja.rowCount) {
      await c.query("insert into estoque_minimo (orgao_id, imovel_id, material_id, quantidade, local_armazenagem) values ($1,$2,$3,$4,$5)",
        [a.orgaoId, imovelId, materialId, q, limpo(d.local)]);
    }
  });
}
