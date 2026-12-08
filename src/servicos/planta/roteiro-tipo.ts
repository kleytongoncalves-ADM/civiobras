/**
 * Orçamento por trechos, sem desenhar e sem mapa: Categoria → Tipo de obra → Serviço → Quantidades.
 *
 * Usa o mesmo catálogo do modo construção (itens, opções e regras com o código de cada base) e o mesmo
 * motor de quantitativos. Cada trecho informado (comprimento × largura, ou a quantidade de peças) vira
 * um elemento simples, e as quantidades saem exatamente como sairiam do desenho, na unidade de cada
 * composição: m² da área, m do meio-fio, m³ da camada, t·km do transporte, un das peças.
 *
 * Função pura: a mesma conta na prévia (navegador) e no que vai para o orçamento (servidor).
 */
import { CATALOGO, itemDoCatalogo, type ItemCatalogo, type Propriedade, type Regra } from "./catalogo";
import { quantitativosDe, r2, n2, un, type Elemento, type Geometria } from "./quantitativos";
import { CATEGORIAS_OBRA, gruposDoTipo, tipoObra, tiposDaCategoria, type TipoObra } from "./tipos-obra";

/** Categorias em que o orçamento começa pelos serviços do tipo (o mapa fica como opção). */
export const CATEGORIAS_POR_TRECHO = ["vias", "especiais"];

export const categoriasDoTipo = (t: TipoObra) => [t.categoria, ...(t.tambemEm ?? [])];
export function temRoteiro(tipoId: string | null | undefined): boolean {
  const t = tipoObra(tipoId);
  return !!t && categoriasDoTipo(t).some((c) => CATEGORIAS_POR_TRECHO.includes(c)) && gruposDoRoteiro(t.id).length > 0;
}

/** Como o trecho alimenta o serviço. */
export type FormaDeMedir = "area" | "faixa" | "linha" | "peca";
/** Itens desenhados por percurso cuja largura é a do próprio trecho (pista, ponte, passarela). Nos demais, é a da vala ou da faixa de reparo. */
const LARGURA_DO_TRECHO = new Set(["recapeamento", "tabuleiro", "passarela"]);
/** Itens contados dos dois lados da via. */
const POR_LADO = new Set(["guia"]);
/** Propriedades que só fazem sentido no desenho (posição, lado da sarjeta, direção da rampa). */
const SO_DO_DESENHO = new Set(["sobe", "ladoSarjeta", "frente"]);

export type Medicao = { forma: FormaDeMedir; largura: boolean; lados: boolean };
export function medicaoDoItem(item: ItemCatalogo): Medicao {
  if (item.desenho === "area") return { forma: "area", largura: true, lados: false };
  if (item.desenho === "percurso") return { forma: "faixa", largura: LARGURA_DO_TRECHO.has(item.id), lados: false };
  if (item.desenho === "ponto") return { forma: "peca", largura: false, lados: false };
  return { forma: "linha", largura: false, lados: POR_LADO.has(item.id) };
}

/** Espessura de camada: aparece em centímetros e a conta mostra a conversão para metros. */
export const emCentimetros = (p: Propriedade) => p.tipo === "numero" && p.unidade === "m" && /^(esp|lastro|profundidade)/.test(p.chave) && Number(p.padrao) < 0.5;

/** Opções do serviço que a pessoa escolhe (material, espessura, DMT...). A largura do trecho entra na tabela de trechos. */
export function opcoesDoItem(item: ItemCatalogo): Propriedade[] {
  const m = medicaoDoItem(item);
  return item.props.filter((p) => p.tipo !== "cor" && !SO_DO_DESENHO.has(p.chave) && !(m.largura && p.chave === "largura"));
}

// ---------------------------------------------------------------------------
// Assuntos do tipo
// ---------------------------------------------------------------------------
export type AssuntoRoteiro = { nome: string; foto: string; itens: string[] };

/** Grupos do tipo, só com itens que se orçam sozinhos (os conjuntos do desenho ficam fora). */
export function gruposDoRoteiro(tipoId: string): AssuntoRoteiro[] {
  return gruposDoTipo(tipoId)
    .map((g) => ({ nome: g.nome, foto: g.foto, itens: g.itens.filter((i) => !itemDoCatalogo(i)?.conjunto && (itemDoCatalogo(i)?.regras.length ?? 0) > 0) }))
    .filter((g) => g.itens.length);
}

/** Serviços dos outros tipos da mesma categoria, para quando a obra pede itens de assuntos diferentes. */
export function outrosDaCategoria(tipoId: string): AssuntoRoteiro[] {
  const t = tipoObra(tipoId);
  if (!t) return [];
  const ja = new Set(gruposDoRoteiro(tipoId).flatMap((g) => g.itens));
  const porNome = new Map<string, AssuntoRoteiro>();
  for (const c of categoriasDoTipo(t)) {
    for (const outro of tiposDaCategoria(c)) {
      if (outro.id === tipoId) continue;
      for (const g of gruposDoRoteiro(outro.id)) {
        const itens = g.itens.filter((i) => !ja.has(i));
        if (!itens.length) continue;
        const atual = porNome.get(g.nome) ?? { nome: g.nome, foto: g.foto, itens: [] };
        for (const i of itens) { if (!atual.itens.includes(i)) atual.itens.push(i); ja.add(i); }
        porNome.set(g.nome, atual);
      }
    }
  }
  return [...porNome.values()];
}

export const nomeDaCategoria = (id: string) => CATEGORIAS_OBRA.find((c) => c.id === id)?.nome ?? id;

// ---------------------------------------------------------------------------
// Referências
// ---------------------------------------------------------------------------
/** O catálogo guarda o código SINAPI sem prefixo; aqui toda referência leva a fonte, qualquer que seja a base principal. */
export const refDoCodigo = (codigo: string) => (codigo.includes(":") ? codigo : `sinapi:${codigo}`);

/** Todas as referências que o serviço pode usar, em qualquer opção (para buscar os preços de uma vez). */
export function refsDoItem(item: ItemCatalogo): string[] {
  const s = new Set<string>();
  for (const r of item.regras) {
    if (r.quando === "remover") continue;
    if (r.codigo) s.add(refDoCodigo(r.codigo));
    for (const c of Object.values(r.porOpcao?.codigos ?? {})) if (c) s.add(refDoCodigo(c));
    for (const f of r.porFaixa?.faixas ?? []) s.add(refDoCodigo(f.codigo));
  }
  return [...s];
}

// ---------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------
export type LinhaTrecho = { trecho: string; comprimento: number; largura?: number; quantidade?: number; lados?: number };
export type ValoresDoItem = Record<string, number | string>;

export type ServicoCalculado = {
  regra: string; nome: string; ref: string | null; unidade: string; etapa: string;
  quantidade: number;
  /** Uma linha por trecho, já com o nome do trecho. */
  memorias: string[];
};
export type Calculo = { servicos: ServicoCalculado[]; parametros: string; avisos: string[] };

const numero = (v: unknown) => { if (v == null || String(v).trim() === "") return NaN; const x = typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : NaN; };

/** Opções efetivas: padrão do catálogo + o que a pessoa escolheu, dentro dos limites de cada campo. */
export function valoresEfetivos(item: ItemCatalogo, escolhidos: ValoresDoItem): ValoresDoItem {
  const v: ValoresDoItem = {};
  for (const p of opcoesDoItem(item)) {
    const e = escolhidos[p.chave];
    if (p.tipo === "opcao") v[p.chave] = p.opcoes?.some((o) => o.valor === String(e)) ? String(e) : p.padrao;
    else if (p.tipo === "numero") {
      const x = numero(e);
      v[p.chave] = Number.isFinite(x) ? Math.min(p.max ?? Infinity, Math.max(p.min ?? 0, x)) : p.padrao;
    }
  }
  return v;
}

/** Texto das opções numéricas para a memória (espessura em cm convertida para m, DMT, profundidade...). */
export function textoParametros(item: ItemCatalogo, v: ValoresDoItem): string {
  return opcoesDoItem(item).filter((p) => p.tipo === "numero").map((p) => {
    const x = Number(v[p.chave]);
    if (emCentimetros(p)) return `${p.nome.toLowerCase()} ${n2(x * 100).replace(/,00$/, "")} cm = ${n2(x)} m`;
    return `${p.nome.toLowerCase()} ${n2(x).replace(/,00$/, "")}${p.unidade ? ` ${p.unidade}` : ""}`;
  }).join("; ");
}

function elementoDoTrecho(item: ItemCatalogo, m: Medicao, l: LinhaTrecho, v: ValoresDoItem, i: number): Elemento {
  const C = Math.max(0, l.comprimento || 0), L = Math.max(0, l.largura ?? Number(v.largura ?? 0));
  const props: Record<string, number | string> = { ...v };
  if (m.forma === "faixa" && m.largura) props.largura = L;
  const base = { id: `t${i}`, nome: l.trecho, item: item.id, situacao: "executar" as const, props };
  if (m.forma === "area") return { ...base, pontos: [[0, 0], [C, 0], [C, L], [0, L]], fechado: true };
  if (m.forma === "peca") return { ...base, pontos: [[0, 0]] };
  return { ...base, pontos: [[0, 0], [C, 0]] };
}

/** Linha do trecho tem o que precisa para medir? */
export function linhaValida(m: Medicao, l: LinhaTrecho): boolean {
  if (m.forma === "peca") return (l.quantidade ?? 0) > 0;
  if (!(l.comprimento > 0)) return false;
  return m.forma !== "area" && !(m.forma === "faixa" && m.largura) ? true : (l.largura ?? 0) > 0;
}

/**
 * Quantidades do serviço para os trechos informados: cada composição na sua unidade, com a memória
 * de cada trecho. Serviços repetidos entre trechos somam numa linha só.
 */
export function calcularServico(itemId: string, escolhidos: ValoresDoItem, linhas: LinhaTrecho[]): Calculo {
  const item = itemDoCatalogo(itemId);
  if (!item) return { servicos: [], parametros: "", avisos: ["Serviço fora do catálogo."] };
  const m = medicaoDoItem(item);
  const v = valoresEfetivos(item, escolhidos);
  const porRegra = new Map<string, ServicoCalculado>();
  const avisos = new Set<string>();
  linhas.forEach((l, i) => {
    if (!linhaValida(m, l)) return;
    const el = elementoDoTrecho(item, m, l, v, i);
    const geo: Geometria = { versao: 1, terreno: { largura: Math.max(10, l.comprimento + 10), profundidade: Math.max(10, (l.largura ?? 0) + 10) }, elementos: [el], manuais: [] };
    const r = quantitativosDe(geo);
    for (const a of r.avisos) if (a.texto) avisos.add(a.texto);
    const mult = m.forma === "peca" ? Math.round(l.quantidade ?? 0) : m.lados ? Math.max(1, Math.round(l.lados ?? 1)) : 1;
    const regras = new Map(item.regras.map((x) => [x.chave, x] as [string, Regra]));
    for (const lan of r.lancamentos) {
      const q = lan.quantidade * mult;
      if (!(q > 0)) continue;
      const regra = regras.get(lan.regra);
      const ref = lan.codigo ? refDoCodigo(lan.codigo) : null;
      const chave = `${lan.regra}|${ref ?? ""}`;
      const atual = porRegra.get(chave) ?? { regra: lan.regra, nome: regra?.nome ?? lan.nome, ref, unidade: lan.unidade, etapa: lan.etapa, quantidade: 0, memorias: [] };
      atual.quantidade += q;
      const conta = m.forma === "peca"
        ? (un(lan.unidade) === "un" ? `${l.trecho}: ${mult} un` : `${l.trecho}: ${mult} × (${semNome(lan.memoria, l.trecho)}) = ${n2(q)} ${un(lan.unidade)}`)
        : mult > 1 ? `${l.trecho}: ${mult} lados × ${semNome(lan.memoria, l.trecho)} = ${n2(q)} ${un(lan.unidade)}` : lan.memoria;
      // O motor já começa a memória pelo nome do elemento, que aqui é o nome do trecho.
      atual.memorias.push(conta.includes(`${l.trecho}:`) ? conta : `${l.trecho}: ${conta}`);
      porRegra.set(chave, atual);
    }
  });
  const servicos = [...porRegra.values()].map((s) => ({ ...s, quantidade: r2(s.quantidade) }));
  return { servicos, parametros: textoParametros(item, v), avisos: [...avisos] };
}

const semNome = (memoria: string, nome: string) => memoria.startsWith(`${nome}: `) ? memoria.slice(nome.length + 2) : memoria;

/** Memória do item no orçamento: o serviço, as opções numéricas e a conta de cada trecho. */
export function memoriaDoServico(nomeItem: string, parametros: string, memorias: string[]): string {
  return `${nomeItem}${parametros ? ` (${parametros})` : ""}: ${memorias.join("; ")}`;
}

export const itensDoCatalogo = (ids: string[]) => ids.map((i) => CATALOGO.find((c) => c.id === i)).filter(Boolean) as ItemCatalogo[];

/**
 * Caminho manual quando o mapa não ajuda ou falha: abre o novo orçamento no mesmo tipo de obra,
 * com o endereço e as ruas já marcadas (nome, extensão e largura) como trechos.
 */
export function linkSemMapa(d: { tipo: string; obraId?: string | null; local?: string; ruas: { nome: string; comprimento: number; largura: number }[] }) {
  const p = new URLSearchParams({ tipo: d.tipo });
  if (d.obraId) p.set("obra", d.obraId);
  if (d.local) p.set("local", d.local.slice(0, 120));
  const vistos = new Set<string>();
  for (const r of d.ruas.slice(0, 20)) {
    const base = r.nome.replace(/\|/g, " ").trim().slice(0, 95) || "Trecho";
    let nome = base;
    // A mesma rua em pedaços diferentes vira trechos numerados.
    for (let i = 2; vistos.has(nome.toLowerCase()); i++) nome = `${base} (${i})`;
    vistos.add(nome.toLowerCase());
    p.append("t", `${nome}|${Math.round(r.comprimento * 100) / 100}|${Math.round(r.largura * 100) / 100}`);
  }
  return `/orcamentos/novo?${p.toString()}`;
}

/** Lê os trechos que vieram do mapa ("nome|comprimento|largura"); descarta o que não tiver medida válida. */
export function trechosDoLink(t: string | string[] | undefined): { nome: string; comprimento: number; largura: number | null }[] {
  const lista = t === undefined ? [] : Array.isArray(t) ? t : [t];
  const out: { nome: string; comprimento: number; largura: number | null }[] = [];
  for (const x of lista.slice(0, 20)) {
    const [nome, c, l] = x.split("|");
    const comprimento = Number(c), largura = Number(l);
    if (!nome?.trim() || !(comprimento > 0) || comprimento > 100000) continue;
    if (out.some((o) => o.nome.toLowerCase() === nome.trim().toLowerCase())) continue;
    out.push({ nome: nome.trim().slice(0, 100), comprimento, largura: largura > 0 && largura <= 100 ? largura : null });
  }
  return out;
}
