/**
 * Custo do estudo por elemento, por pavimento e por cômodo.
 *
 * Não recalcula nada: parte das linhas do orçamento do estudo (agrupar) e reparte o total de cada linha
 * entre os elementos que a formam, na proporção da quantidade de cada um, centavo a centavo. Assim a soma
 * dos cartões de um pavimento é o total daquele pavimento, e a soma dos pavimentos é o total do estudo.
 */
import { itemDoCatalogo } from "./catalogo";
import { comAutomaticos } from "./automaticos";
import { dentro, pontoNaPosicao, comprimento, type Ponto } from "./geometria";
import {
  agrupar, chaveDaLinha, fracaoDentro, pavimentoDo, pavimentosDe, propsDe, r2, r4, totalDe, trechosDe,
  type Elemento, type Geometria, type Lancamento, type Preco,
} from "./quantitativos";

export type ServicoDoCartao = {
  chave: string; nome: string; codigo: string | null; etapa: string; unidade: string;
  quantidade: number; unitario: number | null; total: number | null;
};
export type CartaoDeCusto = {
  elementoId: string; nome: string; item: string;
  pavimentoId: string | null; pavimento: string | null; comodoId: string | null; comodo: string | null;
  servicos: ServicoDoCartao[]; total: number; semPreco: number;
};
export type CustoDoComodo = { id: string | null; nome: string; total: number; elementos: string[] };
export type CustoDoPavimento = { id: string | null; nome: string; total: number; elementos: string[]; comodos: CustoDoComodo[] };
export type CustosDoEstudo = { total: number; cartoes: Map<string, CartaoDeCusto>; pavimentos: CustoDoPavimento[] };

/** O que não fica dentro de um cômodo: paredes, esquadrias, estrutura, cobertura e áreas externas. */
export const FORA_DOS_COMODOS = "Paredes, esquadrias, estrutura e cobertura";
export const SEM_PAVIMENTO = "Itens com quantidade informada";

const USO: Record<string, string> = {
  ambiente: "Ambiente", sala: "Sala", quarto: "Quarto", cozinha: "Cozinha", servico: "Área de serviço", banheiro: "Banheiro", circulacao: "Circulação",
};

/** Reparte `centavos` na proporção dos pesos, pelo maior resto: a soma das partes é sempre o valor repartido. */
export function repartirCentavos(centavos: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + Math.max(0, p), 0);
  if (!pesos.length) return [];
  if (soma <= 0) return pesos.map((_, i) => (i === 0 ? centavos : 0));
  const exatos = pesos.map((p) => (centavos * Math.max(0, p)) / soma);
  const partes = exatos.map((x) => Math.floor(x + 1e-9));
  let resto = centavos - partes.reduce((s, x) => s + x, 0);
  const ordem = exatos.map((x, i) => ({ i, sobra: x - partes[i] })).sort((a, b) => b.sobra - a.sobra || a.i - b.i);
  for (let k = 0; resto > 0 && k < ordem.length; k++, resto--) partes[ordem[k].i] += 1;
  return partes;
}

/** Nome dos cômodos de um pavimento: o nome dado no desenho ou o uso, numerado quando repete. */
function nomesDosComodos(comodos: Elemento[]): Map<string, string> {
  const base = comodos.map((c) => c.nome?.trim() || USO[String(propsDe(c).uso ?? "ambiente")] || "Ambiente");
  const vezes = new Map<string, number>();
  for (const n of base) vezes.set(n, (vezes.get(n) ?? 0) + 1);
  const conta = new Map<string, number>();
  return new Map(comodos.map((c, i) => {
    const n = base[i];
    if ((vezes.get(n) ?? 0) < 2) return [c.id, n];
    conta.set(n, (conta.get(n) ?? 0) + 1);
    return [c.id, `${n} ${conta.get(n)}`];
  }));
}

/**
 * Cômodo em que o elemento fica, dentro do próprio pavimento:
 * o piso é o cômodo; peças (louças, quadro) vão para o cômodo onde estão; áreas (forro, impermeabilização)
 * para o cômodo que cobre a maior parte delas; pintura e revestimento de parede, para o cômodo à frente da
 * face. Paredes, portas, janelas, estrutura, laje e cobertura servem a mais de um cômodo e ficam fora.
 */
export function comodoDoElemento(geo: Geometria, el: Elemento, comodos: Elemento[]): string | null {
  if (el.item === "piso") return comodos.some((c) => c.id === el.id) ? el.id : null;
  if (el.id.startsWith("auto:") || el.item === "telhado" || el.item === "laje") return null;
  const desenho = itemDoCatalogo(el.item)?.desenho;
  const contendo = (p: Ponto) => comodos.find((c) => dentro(trechosDe(c), p))?.id ?? null;
  if (desenho === "ponto") return el.pontos?.[0] ? contendo(el.pontos[0]) : null;
  if (desenho === "area") {
    let melhor: { id: string; f: number } | null = null;
    for (const c of comodos) {
      const f = fracaoDentro(c, el);
      if (f >= 0.5 && (!melhor || f > melhor.f)) melhor = { id: c.id, f };
    }
    return melhor?.id ?? null;
  }
  if (desenho === "face" && el.hospedeiro) {
    const parede = geo.elementos.find((x) => x.id === el.hospedeiro);
    const ts = parede ? trechosDe(parede) : [];
    if (!parede || !ts.length) return null;
    const total = comprimento(ts);
    const [de, ate] = el.intervalo ?? [0, total];
    const meio = pontoNaPosicao(ts, Math.min(total, Math.max(0, (de + ate) / 2)));
    if (!meio) return null;
    const esp = Number(propsDe(parede).espessura) || 0.15;
    const lado = (el.face ?? "A") === "A" ? 1 : -1; // normal à esquerda = face A, como em faceDaParedeExterna
    const d = esp / 2 + 0.1;
    return contendo([meio.ponto[0] - meio.tangente[1] * lado * d, meio.ponto[1] + meio.tangente[0] * lado * d]);
  }
  return null;
}

/** Cartões de custo de cada elemento e os totais por pavimento e por cômodo, a partir do orçamento do estudo. */
export function custosDoEstudo(projeto: Geometria, lancamentos: Lancamento[], precos: Record<string, Preco>): CustosDoEstudo {
  const geo = comAutomaticos(projeto);
  const linhas = agrupar(lancamentos, precos);
  const total = totalDe(linhas);
  const linhaDe = new Map(linhas.map((l) => [l.chave, l]));

  // Parte de cada lançamento no total da linha a que pertence.
  const porLinha = new Map<string, Lancamento[]>();
  for (const l of lancamentos) {
    const k = chaveDaLinha(l, precos);
    porLinha.set(k, [...(porLinha.get(k) ?? []), l]);
  }
  const valor = new Map<Lancamento, number | null>();
  for (const [k, ls] of porLinha) {
    const linha = linhaDe.get(k);
    if (!linha || linha.total == null) { for (const l of ls) valor.set(l, null); continue; }
    const partes = repartirCentavos(Math.round(linha.total * 100), ls.map((l) => l.quantidade));
    ls.forEach((l, i) => valor.set(l, partes[i] / 100));
  }

  const pisos = pavimentosDe(geo);
  const elementoDe = new Map(geo.elementos.map((e) => [e.id, e]));
  const comodosDoPiso = new Map(pisos.map((p) => [p.id, geo.elementos.filter((e) => e.item === "piso" && e.pontos?.length && pavimentoDo(e) === p.id)]));
  const nomeDoComodo = new Map<string, string>();
  for (const cs of comodosDoPiso.values()) for (const [id, n] of nomesDosComodos(cs)) nomeDoComodo.set(id, n);
  const geoDoPiso = new Map(pisos.map((p) => [p.id, { ...geo, elementos: geo.elementos.filter((e) => pavimentoDo(e) === p.id) }]));

  const cartoes = new Map<string, CartaoDeCusto>();
  for (const l of lancamentos) {
    let c = cartoes.get(l.elementoId);
    if (!c) {
      const el = elementoDe.get(l.elementoId);
      const pisoId = el ? pavimentoDo(el) : null;
      const piso = pisoId ? pisos.find((p) => p.id === pisoId) ?? null : null;
      const comodoId = el && piso ? comodoDoElemento(geoDoPiso.get(piso.id)!, el, comodosDoPiso.get(piso.id) ?? []) : null;
      c = {
        elementoId: l.elementoId, item: l.item,
        nome: el ? el.nome?.trim() || (el.item === "piso" && comodoId ? nomeDoComodo.get(comodoId)! : itemDoCatalogo(el.item)?.nome ?? "Elemento") : l.nome,
        pavimentoId: piso?.id ?? null, pavimento: piso?.nome ?? null, comodoId, comodo: comodoId ? nomeDoComodo.get(comodoId) ?? null : null,
        servicos: [], total: 0, semPreco: 0,
      };
      cartoes.set(l.elementoId, c);
    }
    const k = chaveDaLinha(l, precos);
    const linha = linhaDe.get(k);
    const v = valor.get(l) ?? null;
    let s = c.servicos.find((x) => x.chave === k);
    if (!s) {
      s = { chave: k, nome: l.nome, codigo: l.codigo, etapa: l.etapa, unidade: l.unidade, quantidade: 0, unitario: linha?.unitario ?? null, total: v == null ? null : 0 };
      c.servicos.push(s);
    }
    s.quantidade = r4(s.quantidade + l.quantidade);
    if (v != null) { s.total = r2((s.total ?? 0) + v); c.total = r2(c.total + v); }
  }
  for (const c of cartoes.values()) c.semPreco = c.servicos.filter((s) => s.total == null).length;

  const lista = [...cartoes.values()];
  const somar = (cs: CartaoDeCusto[]) => r2(cs.reduce((s, c) => s + c.total, 0));
  const pavimentos: CustoDoPavimento[] = [...pisos].sort((a, b) => a.cota - b.cota).map((p) => {
    const doPiso = lista.filter((c) => c.pavimentoId === p.id);
    const comodos: CustoDoComodo[] = (comodosDoPiso.get(p.id) ?? []).map((cm) => {
      const cs = doPiso.filter((c) => c.comodoId === cm.id);
      return { id: cm.id, nome: nomeDoComodo.get(cm.id)!, total: somar(cs), elementos: cs.map((c) => c.elementoId) };
    }).filter((x) => x.elementos.length > 0);
    const fora = doPiso.filter((c) => c.comodoId == null);
    if (fora.length) comodos.push({ id: null, nome: FORA_DOS_COMODOS, total: somar(fora), elementos: fora.map((c) => c.elementoId) });
    return { id: p.id, nome: p.nome, total: somar(doPiso), elementos: doPiso.map((c) => c.elementoId), comodos };
  }).filter((p) => p.elementos.length > 0);
  const avulsos = lista.filter((c) => c.pavimentoId == null);
  if (avulsos.length) pavimentos.push({ id: null, nome: SEM_PAVIMENTO, total: somar(avulsos), elementos: avulsos.map((c) => c.elementoId), comodos: [] });
  return { total, cartoes, pavimentos };
}
