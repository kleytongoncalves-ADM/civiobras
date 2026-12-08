/**
 * Planilhas sintética e analítica do orçamento, montadas a partir dos itens e dos insumos congelados
 * no lançamento. A mesma estrutura alimenta a tela, o PDF (impressão) e o Excel.
 *
 * Nada é estimado: cada linha vem da composição da base (fonte, código e data-base do item).
 * As composições auxiliares aparecem com o custo unitário calculado a partir dos próprios insumos.
 */
import type { InsumoDoItem, Item, OrcamentoCompleto } from "./orcamentos";
import type { Fonte, TipoInsumo } from "./precos";

export type LinhaAnalitica = {
  nivel: 0 | 1;
  tipo: "insumo" | "auxiliar";
  codigo: string;
  fonte: Fonte | null;
  descricao: string;
  tipoInsumo: TipoInsumo | null;
  unidade: string;
  /** Na linha de nível 0: coeficiente na composição do item. No nível 1: coeficiente dentro da auxiliar. */
  coeficiente: number;
  preco: number | null;
  parcial: number | null;
};

export type ItemAnalitico = { item: Item; linhas: LinhaAnalitica[]; soma: number | null };

const num = (v: string | null | undefined) => (v == null ? null : Number(v));

/** Separa os insumos do item em diretos e composições auxiliares (com os insumos de cada uma). */
export function analiticaDoItem(item: Item, insumos: InsumoDoItem[]): ItemAnalitico {
  const blocos: ({ tipo: "insumo"; l: InsumoDoItem } | { tipo: "auxiliar"; codigo: string; l: InsumoDoItem[] })[] = [];
  const porAux = new Map<string, InsumoDoItem[]>();
  for (const l of insumos) {
    if (!l.auxiliarCodigo) { blocos.push({ tipo: "insumo", l }); continue; }
    const chave = `${l.auxiliarCodigo}|${l.auxiliarDescricao ?? ""}`;
    let g = porAux.get(chave);
    if (!g) { g = []; porAux.set(chave, g); blocos.push({ tipo: "auxiliar", codigo: l.auxiliarCodigo, l: g }); }
    g.push(l);
  }
  const linhas: LinhaAnalitica[] = [];
  let soma: number | null = 0;
  for (const b of blocos) {
    if (b.tipo === "insumo") {
      const coef = Number(b.l.coeficiente), preco = num(b.l.preco);
      const parcial = preco == null ? null : coef * preco;
      linhas.push({ nivel: 0, tipo: "insumo", codigo: b.l.codigo, fonte: b.l.fonte, descricao: b.l.descricao, tipoInsumo: b.l.tipo, unidade: b.l.unidade, coeficiente: coef, preco, parcial });
      soma = soma == null || parcial == null ? null : soma + parcial;
      continue;
    }
    const p = b.l[0];
    const coefAux = Number(p.auxiliarCoeficiente ?? 0) || 1;
    const filhos: LinhaAnalitica[] = b.l.map((l) => {
      const coef = Number(l.coeficiente) / coefAux, preco = num(l.preco);
      return { nivel: 1, tipo: "insumo", codigo: l.codigo, fonte: l.fonte, descricao: l.descricao, tipoInsumo: l.tipo, unidade: l.unidade, coeficiente: coef, preco, parcial: preco == null ? null : coef * preco };
    });
    const custoAux = filhos.some((f) => f.parcial == null) ? null : filhos.reduce((s, f) => s + f.parcial!, 0);
    const parcial = custoAux == null ? null : custoAux * coefAux;
    linhas.push({ nivel: 0, tipo: "auxiliar", codigo: b.codigo, fonte: p.fonte, descricao: p.auxiliarDescricao ?? "", tipoInsumo: null, unidade: p.auxiliarUnidade ?? "", coeficiente: coefAux, preco: custoAux, parcial });
    linhas.push(...filhos);
    soma = soma == null || parcial == null ? null : soma + parcial;
  }
  return { item, linhas, soma };
}

export function analiticaDoOrcamento(o: OrcamentoCompleto, insumos: Map<string, InsumoDoItem[]>): ItemAnalitico[] {
  return o.etapas.flatMap((e) => e.itens).map((i) => analiticaDoItem(i, insumos.get(i.id) ?? []));
}

/** Peso de cada item no valor global, em %. */
export const peso = (o: OrcamentoCompleto, total: string) => (Number(o.totais.total) ? (Number(total) / Number(o.totais.total)) * 100 : 0);

/** Insumo final consumido por um item do orçamento (somando o que vem de dentro das composições auxiliares). */
export type ConsumoInsumo = {
  chave: string; mes: string | null; codigo: string; fonte: Fonte | null; descricao: string; tipo: TipoInsumo; unidade: string;
  /** Quanto do insumo vai em uma unidade do serviço. */
  porUnidade: number;
  /** Quanto do insumo vai na quantidade lançada do serviço. */
  total: number;
  preco: number | null;
  custo: number | null;
  /** De onde veio: direto na composição ou dentro de uma auxiliar (código). */
  origens: string[];
};

/**
 * Consumo do item: cada insumo final com a quantidade por unidade e a quantidade total para a quantidade
 * lançada. Um mesmo insumo em várias auxiliares (ex.: cimento na argamassa e no chapisco) aparece somado.
 * Os coeficientes dos insumos de auxiliares já vêm por unidade do serviço.
 */
export function consumoDoItem(item: Item, insumos: InsumoDoItem[]): ConsumoInsumo[] {
  const qtd = Number(item.quantidade) || 0;
  const m = new Map<string, ConsumoInsumo>();
  for (const l of insumos) {
    const coef = Number(l.coeficiente) || 0;
    const preco = num(l.preco);
    const chave = JSON.stringify([l.fonte ?? item.fonte, l.codigo || l.descricao, l.tipo, l.unidade, preco, item.baseMes]);
    let c = m.get(chave);
    if (!c) {
      c = { chave, mes: item.baseMes, codigo: l.codigo, fonte: l.fonte, descricao: l.descricao, tipo: l.tipo, unidade: l.unidade, porUnidade: 0, total: 0, preco, custo: 0, origens: [] };
      m.set(chave, c);
    }
    c.porUnidade += coef;
    c.total = c.porUnidade * qtd;
    c.custo = preco == null || c.custo == null ? null : c.porUnidade * preco * qtd;
    const origem = l.auxiliarCodigo ? `${l.auxiliarDescricao ?? "Auxiliar"} (${l.auxiliarCodigo})` : "Direto";
    if (!c.origens.includes(origem)) c.origens.push(origem);
  }
  const ordem: Record<string, number> = { material: 0, mao_de_obra: 1, equipamento: 2, servico: 3, taxa: 4 };
  return [...m.values()].sort((a, b) => (ordem[a.tipo] ?? 9) - (ordem[b.tipo] ?? 9) || (b.custo ?? 0) - (a.custo ?? 0));
}

/** Conversão prática para quem compra: cimento e cal em kg viram sacos. */
export function emEmbalagem(descricao: string, unidade: string, total: number): string | null {
  const u = unidade.trim().toUpperCase(), d = descricao.toUpperCase();
  const n = (v: number, um: string, varios: string) => `${v.toLocaleString("pt-BR")} ${v === 1 ? um : varios}`;
  if (u === "UN" || u === "UND") return total % 1 ? n(Math.ceil(total), "peça", "peças") : null;
  if (u !== "KG" || d.includes("GRANEL")) return null;
  if (d.includes("CIMENTO")) return n(Math.ceil(total / 50), "saco de 50 kg", "sacos de 50 kg");
  if (d.includes("CAL ") || d.includes("ARGAMASSA")) return n(Math.ceil(total / 20), "saco de 20 kg", "sacos de 20 kg");
  return null;
}

/** Insumo somado no orçamento inteiro, com os itens que o usam. */
export type ConsumoTotal = ConsumoInsumo & { itens: string[] };

/**
 * Lista de materiais do orçamento: soma o consumo de cada insumo em todos os serviços
 * (quantidade lançada × coeficiente), para compra, conferência e cronograma de suprimentos.
 */
export function consumoDoOrcamento(o: OrcamentoCompleto, insumos: Map<string, InsumoDoItem[]>): ConsumoTotal[] {
  const m = new Map<string, ConsumoTotal>();
  for (const i of o.etapas.flatMap((e) => e.itens)) {
    for (const c of consumoDoItem(i, insumos.get(i.id) ?? [])) {
      const chave = c.chave;
      const t = m.get(chave);
      if (!t) { m.set(chave, { ...c, porUnidade: 0, itens: [i.numero] }); continue; }
      t.total += c.total;
      t.custo = t.custo == null || c.custo == null ? null : t.custo + c.custo;
      if (!t.itens.includes(i.numero)) t.itens.push(i.numero);
    }
  }
  const ordem: Record<string, number> = { material: 0, mao_de_obra: 1, equipamento: 2, servico: 3, taxa: 4 };
  return [...m.values()].sort((a, b) => (ordem[a.tipo] ?? 9) - (ordem[b.tipo] ?? 9) || (b.custo ?? 0) - (a.custo ?? 0));
}
