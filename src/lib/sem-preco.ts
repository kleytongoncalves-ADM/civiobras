/**
 * Por que um serviço ou insumo está sem preço numa data-base, e como reconhecer um serviço equivalente
 * em outra base. O mesmo texto vale no catálogo do modo construção e na lista de Montar orçamento.
 */

export type DadosDoCusto = {
  tipo: "composicao" | "insumo";
  /** Linhas da composição analítica (0 = cadastrada sem composição). */
  insumos?: number | null;
  /** Insumos da composição sem preço na data-base. */
  semPreco?: number | null;
  /** Custo calculado (composição) ou preço (insumo); null quando não há. */
  valor?: string | number | null;
  /** A base publica o custo pronto e não publicou o desta composição. */
  semPublicado?: boolean;
};

/** Motivo de não haver preço válido; null quando há preço. */
export function motivoSemPreco(d: DadosDoCusto): string | null {
  if (d.tipo === "composicao") {
    if (!d.insumos) return "Cadastrada sem composição analítica nesta competência";
    if ((d.semPreco ?? 0) > 0) return `${d.semPreco} insumo(s) sem preço nesta competência`;
    if (d.semPublicado) return "Custo não publicado pela base nesta competência";
    if (d.valor != null && Number(d.valor) <= 0) return "Custo zero nesta competência";
    return d.valor == null ? "Sem custo nesta competência" : null;
  }
  if (d.valor == null) return "Sem preço nesta competência";
  if (Number(d.valor) <= 0) return "Preço zero nesta competência";
  return null;
}

const GENERICAS = new Set([
  "com", "para", "sem", "por", "sob", "sobre", "entre", "ate", "que", "uma", "dos", "das", "nos", "nas", "aos", "tipo", "ref",
  "inclusive", "incluso", "inclusos", "exclusive", "fornecimento", "instalacao", "assentamento", "execucao", "aplicacao", "colocacao",
  "servico", "servicos", "material", "materiais", "mao", "obra", "nao", "sim", "etc", "demais", "geral", "padrao",
]);

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Palavras que identificam o serviço: substantivos e medidas, sem preposições, sem "fornecimento e instalação"
 * e sem o código de aferição do SINAPI (AF_12/2015).
 */
export function palavrasChave(descricao: string): { palavras: string[]; medidas: string[] } {
  const limpo = normal(descricao).replace(/\baf_?\d{1,2}\/\d{4}\w*/g, " ");
  const palavras: string[] = [], medidas: string[] = [];
  for (const bruto of limpo.split(/[^a-z0-9,.]+/)) {
    const t = bruto.replace(/^[.,]+|[.,]+$/g, "");
    if (!t) continue;
    if (/^\d+([.,]\d+)?$/.test(t)) { const n = t.replace(",", "."); if (!medidas.includes(n)) medidas.push(n); continue; }
    if (t.length < 3 || GENERICAS.has(t)) continue;
    // Plural simples vira singular, para "tubos" casar com "tubo".
    const p = t.length > 4 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t;
    if (!palavras.includes(p)) palavras.push(p);
  }
  return { palavras, medidas };
}

/** Parte mínima das palavras do serviço que o outro precisa repetir para ser tratado como equivalente. */
export const SEMELHANCA_MINIMA = 0.6;

/**
 * Semelhança entre dois serviços, de 0 a 1: parte das palavras-chave do primeiro que aparece no segundo.
 * Medidas diferentes (DN 100 × DN 400) zeram a semelhança: não é o mesmo serviço.
 */
export function semelhanca(origem: string, candidato: string): number {
  const a = palavrasChave(origem), b = palavrasChave(candidato);
  if (!a.palavras.length) return 0;
  if (a.medidas.some((m) => !b.medidas.includes(m))) return 0;
  const iguais = a.palavras.filter((p) => b.palavras.includes(p)).length;
  return iguais / a.palavras.length;
}

/** Equivalente: mesma unidade, mesmas medidas e pelo menos 60% das palavras-chave (no mínimo duas, se houver). */
export function ehEquivalente(origem: { descricao: string; unidade: string }, candidato: { descricao: string; unidade: string }): boolean {
  if (normal(origem.unidade).trim() !== normal(candidato.unidade).trim()) return false;
  const total = palavrasChave(origem.descricao).palavras.length;
  const s = semelhanca(origem.descricao, candidato.descricao);
  return s >= SEMELHANCA_MINIMA && Math.round(s * total) >= Math.min(2, total);
}
