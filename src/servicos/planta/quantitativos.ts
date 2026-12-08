/**
 * Motor de quantitativos do modo construção: do desenho às quantidades de cada serviço, com memória.
 * Função pura, a mesma no navegador (prévia durante o gesto) e no servidor (o que vai para o orçamento).
 * Cadeia: elemento → medida → regra → serviço (código da base) → preço.
 */
import { comprimentoDeBeiral, comprimentoDeCumeeira, fracaoSobreposta, geometriaDoTelhado, INCLINACAO_MINIMA, ROTULO_TELHA, type TelhaTipo } from "./telhado";
import { medirOae } from "./oae";
import { CATALOGO, PLACAS, itemDoCatalogo, type ItemCatalogo, type Medida, type Regra, type Situacao } from "./catalogo";
import { mesmaUnidade } from "./referencias";
import { automaticosDo, comAutomaticos, configDe, type ConfigProjeto } from "./automaticos";
import { geometriaDaEscada } from "./escada";
import { geometriaDaRampa } from "./rampa";
import {
  area, comprimento, comprimentoCurvo, comprimentoFace, comprimentoReto, centro, dentro, distancia, maisProximo, trechos,
  arcoDoTrecho, faixasLivres, type Ponto, type Trecho,
} from "./geometria";

/** Gabião de muro de contenção: caixa de no mínimo 0,50 m de largura (menor módulo comercial). */
export const ESPESSURA_MINIMA_GABIAO = 0.5;
/** Espessura usada no orçamento e no desenho: respeita o mínimo construtivo do material. */
export function espessuraReal(item: string | undefined, p: Record<string, number | string>): number {
  const e = num(p.espessura, 0.15);
  return item === "muro" && p.material === "gabiao" ? Math.max(ESPESSURA_MINIMA_GABIAO, e) : e;
}

export type Elemento = {
  id: string;
  item: string;
  situacao: Situacao;
  nome?: string;
  pavimentoId?: string;
  origemMedida?: "campo" | "projeto" | "estimativa";
  /** Traçado, contorno ou percurso. */
  pontos?: Ponto[];
  flechas?: number[];
  fechado?: boolean;
  /** Contorno tirado das paredes: recua meia espessura para medir pela face interna. */
  recuo?: number;
  /** Encaixe e face: em qual elemento entra e onde (metros ao longo do eixo). */
  hospedeiro?: string;
  posicao?: number;
  face?: "A" | "B";
  intervalo?: [number, number];
  /** Peças: posição e giro em graus. */
  rotacao?: number;
  /** Aberturas dentro da área (vão da escada na laje gerada). */
  furos?: Ponto[][];
  /** Frente de trabalho a que o elemento pertence (sem frente: a principal). */
  frenteId?: string;
  props: Record<string, number | string>;
};

/** Lote: largura × profundidade; `contorno` (metros) quando a pessoa ajusta a forma do lote. */
export type Terreno = { largura: number; profundidade: number; nome?: string; norte?: number; contorno?: Ponto[] };
/**
 * Item lançado a partir do catálogo das bases (ou à mão): `codigo` guarda a referência (ver referencias.ts).
 * Vinculado a um elemento, a quantidade sai da medida escolhida dele e acompanha o desenho;
 * sem vínculo (mobilização, ensaio, hora de equipamento), vale a quantidade informada.
 */
export type ItemManual = {
  id: string; codigo: string; nome: string; unidade: string; quantidade: number; etapa: string;
  elementoId?: string; medida?: Medida; fator?: number; descricao?: string;
};
/** Nível (cota) e pé-direito do pavimento; sem altura, vale a distância até o pavimento de cima. */
export type Pavimento = { id: string; nome: string; cota: number; altura?: number };
export const TERREO: Pavimento = { id: "terreo", nome: "Térreo", cota: 0 };
/** Versão de preço escolhida para cada fonte além da principal (tabela da competência), guardada no estudo. */
/** Competência escolhida de cada fonte; `modo: "unica"` usa só a base principal, sem completar preço em outras bases. */
export type BasesDoEstudo = Partial<Record<"sinapi" | "sicro" | "sco", string>> & { modo?: "todas" | "unica" };
/** Categoria e tipo de obra do estudo; `confirmada: false` é a sugestão para um estudo antigo. */
export type ClassificacaoEstudo = { categoria: string; tipo: string; confirmada?: boolean };
export type FrenteEstudo = { id: string; tipo: string; nome: string };
/**
 * Área de referência importada do mapa: só base de trabalho, nunca entra no orçamento.
 * `ruas` é a rua existente revisada pela pessoa (eixo, largura e origem de cada medida).
 */
export type ViaReferencia = {
  id: string; nome: string; eixo: Ponto[]; largura: number; faixas?: number;
  origemLargura: "osm" | "estimada" | "campo" | "projeto"; tipoOsm?: string; selecionada?: boolean;
  /** Mão única (marca oneway do OSM): sem eixo amarelo; ausente = não informado. */
  sentidoUnico?: boolean;
};
export type AreaReferencia = {
  fonte: string; atribuicao: string; dataOrigem: string; importadoEm: string; versao: number;
  /** Origem das coordenadas locais (graus) e contorno selecionado em metros locais (x leste, y sul). */
  origem: { lat: number; lon: number }; contorno: Ponto[]; contornoGeo: [number, number][];
  modo: "trecho" | "area"; ruas: ViaReferencia[];
  /** Imagem do mapa de referência (tiles) visível na planta. */
  imagem?: { url: string; atribuicao: string };
};
export type Geometria = {
  versao: 1; pavimentos?: Pavimento[]; terreno: Terreno; elementos: Elemento[]; manuais?: ItemManual[]; config?: ConfigProjeto; bases?: BasesDoEstudo;
  classificacao?: ClassificacaoEstudo; frentes?: FrenteEstudo[]; referencia?: AreaReferencia;
};

export const GEOMETRIA_VAZIA = (terreno: Terreno = { largura: 20, profundidade: 30 }): Geometria => ({ versao: 1, terreno, elementos: [], manuais: [] });

export function pavimentosDe(geo: Geometria): Pavimento[] {
  return geo.pavimentos?.length ? geo.pavimentos : [TERREO];
}

export function pavimentoDo(el: Elemento): string {
  return el.pavimentoId ?? TERREO.id;
}

export function geometriaDoPavimento(geo: Geometria, id: string): Geometria {
  return { ...geo, pavimentos: undefined, elementos: geo.elementos.filter((el) => pavimentoDo(el) === id) };
}

export function atualizarPavimento(projeto: Geometria, id: string, desenho: Geometria): Geometria {
  return { ...projeto, terreno: desenho.terreno, manuais: desenho.manuais, elementos: [
    ...projeto.elementos.filter((el) => pavimentoDo(el) !== id),
    ...desenho.elementos.map((el) => ({ ...el, pavimentoId: id })),
  ] };
}

/**
 * Cópia independente dos elementos de um pavimento para outro: ids novos, encaixes religados às cópias.
 * `incluir` filtra o que vai; porta ou janela cujo hospedeiro ficou de fora não é copiada (não fica solta no ar).
 */
export function copiarElementosDoPavimento(projeto: Geometria, origem: string, destino: string, novoId: () => string, incluir?: (el: Elemento) => boolean): Elemento[] {
  const todos = geometriaDoPavimento(projeto, origem).elementos;
  const escolhidos = incluir ? todos.filter(incluir) : todos;
  const ids = new Map(escolhidos.map((el) => [el.id, novoId()]));
  return escolhidos.filter((el) => !el.hospedeiro || ids.has(el.hospedeiro)).map((el) => ({
    ...structuredClone(el), id: ids.get(el.id)!, pavimentoId: destino,
    hospedeiro: el.hospedeiro ? ids.get(el.hospedeiro) : undefined,
  }));
}

export type Lancamento = {
  codigoPadrao?: string | null;
  elementoId: string;
  item: string;
  regra: string;
  nome: string;
  codigo: string | null;
  unidade: string;
  etapa: string;
  situacao: Situacao;
  quantidade: number;
  memoria: string;
};

export type Aviso = { elementoId?: string; texto: string; /** Serviço segurado até a pessoa confirmar um campo (DMT, altura...). */ aConfirmar?: true };

// ------------------------------------------------------------------ números e memória
export const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
export const r4 = (v: number) => Math.round((v + Number.EPSILON) * 10000) / 10000;
const fmt = (v: number, casas = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
export const n2 = (v: number) => fmt(v, 2);
const UN: Record<string, string> = { M: "m", M2: "m²", M3: "m³", UN: "un", KG: "kg", TXKM: "t·km", DM3: "dm³" };
export const un = (u: string) => UN[u] ?? u.toLowerCase();
const juntar = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}` : v[0] ?? "");

// ------------------------------------------------------------------ propriedades e regras
export type AcabamentoFace = "bruto" | "massa" | "latex" | "textura";
/**
 * Acabamento de cada face [A, B]. O muro escolhe face a face; a parede (e o muro salvo antes da escolha por face)
 * usa "Chapisco e massa" nas duas faces, só na face A ou em nenhuma.
 */
export function acabamentosDasFaces(el: Elemento): [AcabamentoFace, AcabamentoFace] {
  const v = (x: unknown): AcabamentoFace => (x === "bruto" || x === "latex" || x === "textura" ? x : "massa");
  if (el.item === "muro" && (el.props.acabamentoA != null || el.props.acabamentoB != null || el.props.revestir == null)) return [v(el.props.acabamentoA), v(el.props.acabamentoB)];
  const r = String(el.props.revestir ?? "2");
  return [r === "0" ? "bruto" : "massa", r === "2" ? "massa" : "bruto"];
}

export function propsDe(el: Elemento, item = itemDoCatalogo(el.item)): Record<string, number | string> {
  const p: Record<string, number | string> = {};
  for (const d of item?.props ?? []) p[d.chave] = d.padrao;
  return { ...p, ...el.props };
}
const num = (v: number | string | undefined, padrao = 0) => {
  const x = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? x : padrao;
};

export function codigoDaRegra(r: Regra, props: Record<string, number | string>): string | null {
  if (r.porOpcao) return r.porOpcao.codigos[String(props[r.porOpcao.prop])] || null;
  if (r.porFaixa) {
    const v = num(props[r.porFaixa.prop]);
    const fs = r.porFaixa.faixas;
    return (fs.find((f) => v <= f.ate + 1e-9) ?? fs[fs.length - 1])?.codigo || null;
  }
  return r.codigo ?? null;
}

export function regrasAplicaveis(item: ItemCatalogo, el: Elemento): Regra[] {
  const props = propsDe(el, item);
  const fases = el.situacao === "executar" ? ["executar"] : el.situacao === "remover" ? ["remover"] : el.situacao === "substituir" ? ["remover", "executar"] : [];
  const vale = (c: { prop: string; valores: string[] }) => c.valores.includes(String(props[c.prop]));
  return item.regras.filter((r) => fases.includes(r.quando ?? "executar") && (!r.se || (Array.isArray(r.se) ? r.se.every(vale) : vale(r.se))));
}

// ------------------------------------------------------------------ geometria dos elementos
export const trechosDe = (el: Elemento): Trecho[] => (el.pontos?.length ? trechos(el.pontos, el.flechas ?? [], !!el.fechado) : []);

/** Vãos (portas, janelas, portões) encaixados num elemento. */
export function vaosDe(geo: Geometria, hospedeiroId: string) {
  return geo.elementos.filter((e) => e.hospedeiro === hospedeiroId && itemDoCatalogo(e.item)?.desenho === "encaixe" && e.situacao !== "remover").map((e) => {
    const p = propsDe(e);
    const largura = num(p.largura, 0.8), alt = num(p.altura, 2.1);
    const base = e.item === "janela" ? num(p.peitoril, 1) : 0;
    return { el: e, nome: itemDoCatalogo(e.item)!.nome.toLowerCase(), largura, altura: alt, base, posicao: e.posicao ?? 0 };
  });
}

function descontoDoVao(criterio: string, a: number) {
  if (criterio === "nenhum") return 0;
  if (criterio === "acima2") return Math.max(0, a - 2);
  return a;
}

/** Fração da área do contorno `b` que fica dentro do contorno `a` (amostragem em malha, aceita curvas). */
export function fracaoDentro(a: Elemento, b: Elemento): number {
  if (!a.pontos?.length || !b.pontos?.length || fracaoSobreposta(a.pontos, b.pontos) === 0) return 0;
  const ta = trechosDe(a), tb = trechosDe(b);
  const xs = b.pontos.map((q) => q[0]), ys = b.pontos.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const passo = Math.max(0.05, Math.sqrt(((x1 - x0) * (y1 - y0)) / 2500));
  let dentroB = 0, comum = 0;
  for (let y = y0 + passo / 2; y < y1; y += passo) for (let x = x0 + passo / 2; x < x1; x += passo) {
    if (!dentro(tb, [x, y])) continue;
    dentroB++;
    if (dentro(ta, [x, y])) comum++;
  }
  return dentroB ? comum / dentroB : 0;
}

/**
 * Outro elemento do mesmo item (telhado ou piso), desenhado antes no mesmo pavimento, que ocupa
 * praticamente o mesmo lugar: cópia ou clique repetido. Na obra só existe um, então a cópia não soma.
 */
const CACHE_REPETIDOS = new WeakMap<Geometria, Map<string, Elemento | null>>();
export function repeteOutro(geo: Geometria, el: Elemento): Elemento | null {
  let cache = CACHE_REPETIDOS.get(geo);
  if (!cache) { cache = new Map(); CACHE_REPETIDOS.set(geo, cache); }
  const guardado = cache.get(el.id);
  if (guardado !== undefined) return guardado;
  const achado = procurarRepetido(geo, el);
  cache.set(el.id, achado);
  return achado;
}
function procurarRepetido(geo: Geometria, el: Elemento): Elemento | null {
  for (const outro of geo.elementos) {
    if (outro.id === el.id) break;
    if (outro.item !== el.item || outro.situacao === "remover" || pavimentoDo(outro) !== pavimentoDo(el)) continue;
    if (fracaoDentro(outro, el) > 0.9 && fracaoDentro(el, outro) > 0.9) return outro;
  }
  return null;
}

/**
 * A face da parede dá para fora quando o ponto logo à frente dela não cai em nenhum piso de cômodo do mesmo pavimento.
 * Sem nenhum cômodo desenhado não há como saber: a face conta como interna (como antes).
 */
export function faceDaParedeExterna(geo: Geometria, parede: Elemento, t: Trecho, espessura: number, face: "A" | "B"): boolean {
  const comodos = geo.elementos.filter((x) => x.item === "piso" && x.situacao !== "remover" && x.pontos?.length && pavimentoDo(x) === pavimentoDo(parede));
  if (!comodos.length) return false;
  const c = distancia(t.a, t.b);
  if (c < 1e-6) return false;
  const n: Ponto = [-(t.b[1] - t.a[1]) / c, (t.b[0] - t.a[0]) / c]; // normal à esquerda = face A
  const lado = face === "A" ? 1 : -1;
  const meio: Ponto = [(t.a[0] + t.b[0]) / 2 + n[0] * t.flecha, (t.a[1] + t.b[1]) / 2 + n[1] * t.flecha];
  const d = espessura / 2 + 0.1;
  const p: Ponto = [meio[0] + n[0] * lado * d, meio[1] + n[1] * lado * d];
  return !comodos.some((x) => dentro(trechosDe(x), p));
}

/** Largura média de um contorno (2 × área ÷ perímetro): abaixo de 15 cm é uma fresta entre paredes, não um cômodo. */
export const LARGURA_MINIMA_DE_COMODO = 0.15;

/** Trecho reto de outra parede, já desenhada antes, sobre o mesmo eixo: não se conta duas vezes. */
export function sobreposicao(geo: Geometria, el: Elemento): { comprimento: number; com: Elemento[] } {
  const meus = trechosDe(el).filter((t) => !arcoDoTrecho(t));
  const recortes = meus.map((): [number, number][] => []);
  const com: Elemento[] = [];
  for (const outro of geo.elementos) {
    if (outro.id === el.id) break;
    if (outro.item !== el.item || pavimentoDo(outro) !== pavimentoDo(el) || outro.situacao === "remover" || el.situacao === "remover") continue;
    const retos = trechosDe(outro).filter((t) => !arcoDoTrecho(t));
    let coincide = false;
    meus.forEach((t, i) => {
      for (const u of retos) {
        const faixa = trechoSobreposto(t, u);
        if (faixa) { recortes[i].push(faixa); coincide = true; }
      }
    });
    if (coincide) com.push(outro);
  }
  const total = meus.reduce((soma, t, i) => {
    if (!recortes[i].length) return soma;
    const l = distancia(t.a, t.b);
    const livre = faixasLivres(0, l, recortes[i]).reduce((s, [a, b]) => s + b - a, 0);
    return soma + l - livre;
  }, 0);
  return { comprimento: total, com };
}
function trechoSobreposto(t: Trecho, u: Trecho): [number, number] | null {
  const L = distancia(t.a, t.b);
  if (L < 1e-6) return null;
  const d: Ponto = [(t.b[0] - t.a[0]) / L, (t.b[1] - t.a[1]) / L];
  const fora = (p: Ponto) => Math.abs((p[0] - t.a[0]) * d[1] - (p[1] - t.a[1]) * d[0]);
  if (fora(u.a) > 0.01 || fora(u.b) > 0.01) return null;
  const s = (p: Ponto) => (p[0] - t.a[0]) * d[0] + (p[1] - t.a[1]) * d[1];
  const [u0, u1] = [s(u.a), s(u.b)].sort((x, y) => x - y);
  const inicio = Math.max(0, u0), fim = Math.min(L, u1);
  return fim - inicio > 0.005 ? [inicio, fim] : null;
}

/** Área e perímetro do contorno; com recuo, medidos pela face interna das paredes. */
export function medidasDoContorno(el: Elemento): { area: number; perimetro: number; reto: number; curvo: number } {
  const ts = trechosDe(el);
  const A = area(ts), P = comprimento(ts);
  const reto = comprimentoReto(ts), curvo = comprimentoCurvo(ts);
  const d = el.recuo ?? 0;
  if (!d || ts.length < 3) return { area: A, perimetro: P, reto, curvo };
  // Recuo para dentro (Steiner): A' = A − P·d + d²·(Σ tan(φ/2) + Σ θ/2), P' = P − d·(2·Σ tan(φ/2) + Σ θ).
  let sinal = 0;
  for (const t of ts) sinal += t.a[0] * t.b[1] - t.b[0] * t.a[1];
  const orient = sinal >= 0 ? 1 : -1;
  const dir = (t: Trecho) => Math.atan2(t.b[1] - t.a[1], t.b[0] - t.a[0]);
  const giro = (t: Trecho) => { const a = arcoDoTrecho(t); return a ? -Math.sign(t.flecha) * a.angulo : 0; };
  let cantos = 0, arcos = 0;
  ts.forEach((t, i) => {
    const prox = ts[(i + 1) % ts.length];
    const fim = dir(t) + giro(t) / 2, ini = dir(prox) - giro(prox) / 2;
    let phi = ini - fim;
    while (phi > Math.PI) phi -= 2 * Math.PI;
    while (phi < -Math.PI) phi += 2 * Math.PI;
    cantos += Math.tan((orient * phi) / 2);
    arcos += orient * giro(t);
  });
  return {
    area: Math.max(0, A - P * d + d * d * (cantos + arcos / 2)),
    perimetro: Math.max(0, P - d * (2 * cantos + arcos)),
    reto: Math.max(0, reto - d * 2 * cantos),
    curvo: Math.max(0, curvo - d * arcos),
  };
}

/** Canteiros dentro de uma calçada: a área deles sai da calçada. */
function canteirosDentro(geo: Geometria, el: Elemento) {
  if (el.item !== "calcada") return [];
  const ts = trechosDe(el);
  return geo.elementos.filter((c) => c.item === "canteiro" && c.situacao !== "remover" && c.pontos?.length && dentro(ts, centro(trechosDe(c))));
}

/** Diâmetro externo aproximado dos tubos de concreto (DN + duas paredes, NBR 8890), para descontar do reaterro. */
const DIAMETRO_EXTERNO: Record<string, number> = { "300": 0.4, "400": 0.5, "500": 0.62, "600": 0.74, "700": 0.86, "800": 0.98, "900": 1.1, "1000": 1.22 };

// ------------------------------------------------------------------ medidas
type Resultado = { q: number; memoria: string; aviso?: string };

const MEDIDAS_ELETRICAS = new Set<Medida>(["tomadas", "interruptores", "pontosLuz", "caixas4x2", "eletroduto", "caboEletrico"]);

/**
 * Previsão mínima da NBR 5410 (9.5.2) por cômodo: tomadas de uso geral por perímetro (1 a cada 5 m em salas e quartos,
 * 1 a cada 3,5 m em cozinha e serviço, 1 junto ao lavatório no banheiro, pelo menos 1 em qualquer cômodo), um ponto de luz
 * no teto a cada 20 m² (mínimo 1) e um interruptor por cômodo. Eletroduto: 5 m por ponto, do quadro ao ponto; cabo: 3 condutores.
 */
export function eletricaDoComodo(el: Elemento, medida: Medida): Resultado {
  const { area: A, perimetro: Pm } = medidasDoContorno(el);
  const uso = String(propsDe(el).uso ?? "ambiente");
  const regra = uso === "cozinha" || uso === "servico" ? { passo: 3.5, txt: "1 a cada 3,5 m de perímetro" } : uso === "banheiro" ? null : { passo: 5, txt: "1 a cada 5 m de perímetro" };
  const tomadas = uso === "circulacao" ? (A > 6 ? 1 : 0) : regra ? Math.max(1, Math.ceil(Pm / regra.passo)) : 1;
  const txtTom = uso === "circulacao" ? "circulação: 1 tomada se passar de 6 m²" : regra ? `${n2(Pm)} m de perímetro, ${regra.txt}` : "banheiro: 1 junto ao lavatório";
  const luz = Math.max(1, Math.ceil(A / 20));
  const interruptores = 1;
  const pontos = tomadas + luz + interruptores;
  switch (medida) {
    case "tomadas": return { q: tomadas, memoria: `${tomadas} un (${txtTom}, NBR 5410)` };
    case "interruptores": return { q: 1, memoria: "1 un por cômodo" };
    case "pontosLuz": return { q: luz, memoria: `${luz} un (${n2(A)} m², 1 ponto a cada 20 m²)` };
    case "caixas4x2": return { q: tomadas + interruptores, memoria: `${tomadas} tomada(s) + ${interruptores} interruptor` };
    case "eletroduto": return { q: pontos * 5, memoria: `${pontos} pontos × 5 m = ${n2(pontos * 5)} m` };
    case "caboEletrico": return { q: pontos * 15, memoria: `${pontos} pontos × 5 m × 3 condutores = ${n2(pontos * 15)} m` };
  }
  return { q: 0, memoria: "" };
}

export function medir(geo: Geometria, el: Elemento, medida: Medida): Resultado {
  if ((el.item === "telhado" || el.item === "piso") && el.situacao !== "remover" && !el.id.startsWith("auto:")) {
    // Telhado ou piso repetido no mesmo lugar (cópia ou clique a mais): na obra só existe um, então não soma.
    const copia = repeteOutro(geo, el);
    const rotulo = el.item === "telhado" ? "Telhado" : "Piso";
    if (copia) return { q: 0, memoria: `repete ${copia.nome ?? "outro elemento"} no mesmo lugar; não soma`, aviso: `${rotulo} repetido sobre ${copia.nome ?? "outro elemento"} neste pavimento. Exclua a cópia.` };
    if (el.item === "piso") {
      const m = medidasDoContorno(el);
      const largura = m.perimetro > 0 ? (2 * m.area) / m.perimetro : 0;
      if (m.area > 0 && largura < LARGURA_MINIMA_DE_COMODO) {
        return { q: 0, memoria: `fresta de ${n2(m.area)} m² com ${Math.round(largura * 100)} cm de largura média; não soma`,
          aviso: `${el.nome ?? "Cômodo"}: área de ${n2(m.area)} m² com ${Math.round(largura * 100)} cm de largura média. Parece uma fresta entre paredes; exclua ou corrija o contorno.` };
      }
    }
  }
  const item = itemDoCatalogo(el.item);
  const p = propsDe(el, item);
  const ts = trechosDe(el);

  // Peças geradas pelo sistema já trazem a quantidade e a memória calculadas.
  if (typeof p[`q:${medida}`] === "number") return { q: Number(p[`q:${medida}`]), memoria: String(p[`m:${medida}`] ?? "") };
  if (medida === "rufoEncosto") return { q: 0, memoria: "" };
  if (medida.startsWith("oae:")) return medirOae(el.item, medida, p, comprimento(ts)) ?? { q: 0, memoria: "" };

  if (el.item === "escada") {
    const g = geometriaDaEscada(el.pontos?.[0] ?? [0, 0], el.rotacao ?? 0, p);
    const aviso = g.avisos[0];
    const cm = (v: number) => (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    const resumo = `${g.espelhos} espelhos de ${cm(g.espelho)} cm, pisos de ${cm(g.piso)} cm`;
    const lados = String(p.lados) === "2" ? 2 : 1;
    switch (medida) {
      case "unidade": return { q: 1, memoria: `1 un (${resumo})`, aviso };
      case "volumeEscada": return { q: g.volume, memoria: `${resumo}; laje de 12 cm × ${n2(g.comprimentoInclinado)} m inclinados × ${n2(g.largura)} m + degraus${g.forma !== "reta" ? " + patamar" : ""} = ${n2(g.volume)} m³`, aviso };
      case "alturaEscada": return { q: g.altura, memoria: `Altura vencida: ${n2(g.altura)} m (${g.espelhos} degraus)`, aviso };
      case "acoEscadaHelicoidal": {
        // Tubo central Ø 4" (16 kg/m), degrau em chapa xadrez 3/16" com apoio (13,5 kg cada) e guarda-corpo helicoidal (15 kg/m).
        const kg = 16 * g.altura + 13.5 * g.espelhos + 15 * g.altura;
        return { q: kg, memoria: `Tubo central 16 kg/m × ${n2(g.altura)} m + ${g.espelhos} degraus × 13,5 kg + guarda-corpo 15 kg/m × ${n2(g.altura)} m = ${n2(kg)} kg`, aviso };
      }
      case "areaDegraus": return { q: g.areaRevestimento, memoria: `Pisos e espelhos × ${n2(g.largura)} m de largura${g.forma !== "reta" ? " + patamar" : ""} = ${n2(g.areaRevestimento)} m²`, aviso };
      case "areaGuardaCorpo": return { q: g.corrimao * lados * 1.1, memoria: `${lados > 1 ? "2 lados × " : ""}${n2(g.corrimao)} m × 1,10 m de altura = ${n2(g.corrimao * lados * 1.1)} m²`, aviso };
      case "corrimaoEscada": return { q: g.corrimao * lados, memoria: `${lados > 1 ? "2 lados × " : ""}${n2(g.corrimao)} m ao longo dos lances${g.forma !== "reta" ? " e do patamar" : ""} = ${n2(g.corrimao * lados)} m`, aviso };
    }
  }

  if (el.item === "rampa") {
    const gr = geometriaDaRampa(el.pontos ?? [], p);
    const L = gr?.L ?? 0, h = gr?.desnivel ?? 0, i = gr?.i ?? 0;
    const A = medidasDoContorno(el).area;
    const fator = Math.sqrt(1 + i * i);
    const aviso = i > 0.0833 + 1e-6 ? `Rampa com ${n2(i * 100)}% de inclinação: a NBR 9050 pede no máximo 8,33%. Aumente o comprimento para ${n2(h / 0.0833)} m.` : undefined;
    if (medida === "areaRampa") return { q: A * fator, memoria: `${n2(A)} m² × √(1 + ${n2(i)}²) (desnível ${n2(h)} m em ${n2(L)} m, ${n2(i * 100)}%) = ${n2(A * fator)} m²`, aviso };
    if (medida === "corrimaoRampa") return { q: 2 * L * fator, memoria: `2 lados × ${n2(L * fator)} m inclinados = ${n2(2 * L * fator)} m`, aviso };
  }

  if (el.item === "janela" && medida === "peitorilJanela") {
    const w = num(p.largura, 1.2);
    return { q: w + 0.05, memoria: `vão ${n2(w)} m + 2,5 cm de cada lado = ${n2(w + 0.05)} m` };
  }
  if (el.item === "laje" && medida === "areaExposta") {
    if (typeof p.areaExposta === "number") return { q: p.areaExposta, memoria: String(p["m:areaExposta"] ?? `${n2(p.areaExposta)} m²`) };
    if (p.impermeabilizar !== "sim") return { q: 0, memoria: "" };
  }
  if (el.item === "telhado" && medida === "rincao") {
    return { q: num(p.rincao, 0), memoria: String(p["m:rincao"] ?? "") };
  }

  if (el.item === "piscina") {
    const A = area(ts), P = comprimento(ts);
    const Dmax = num(p.profundidade, 1.4), E = num(p.espessura, 0.2);
    // Perfil do fundo: a profundidade média muda escavação, paredes, concreto e acabamento; espelho d'água, borda e equipamentos não mudam.
    const perfil = String(p.perfil ?? "plano");
    const xs = (el.pontos ?? [[0, 0]]).map((q) => q[0]), ys = (el.pontos ?? [[0, 0]]).map((q) => q[1]);
    const cx = { L: Math.max(...xs) - Math.min(...xs), P: Math.max(...ys) - Math.min(...ys) };
    const menorLado = Math.max(0.01, Math.min(cx.L, cx.P));
    const Ap = perfil === "prainha" ? Math.min(A, num(p.prainha, 1.2) * menorLado) : 0;
    const rasa = Math.min(num(p.rasa, 0.9), Dmax);
    const D = perfil === "rampa" ? (rasa + Dmax) / 2 : perfil === "prainha" && A > 0 ? ((A - Ap) * Dmax + Ap * 0.4) / A : Dmax;
    const txtPerfil = perfil === "rampa" ? ` (média entre ${n2(rasa)} m e ${n2(Dmax)} m)` : perfil === "prainha" ? ` (prainha de ${n2(Ap)} m² com 0,40 m)` : "";
    const margem = E + num(p.folga, 0.5);
    const escavacao = (A + P * margem + Math.PI * margem ** 2) * (D + E);
    const superficie = A + P * D;
    switch (medida) {
      case "area": return { q: A, memoria: `Espelho d’água ${n2(A)} m² · profundidade média ${n2(D)} m${txtPerfil} · volume útil ${n2(A * D)} m³` };
      case "unidade": return { q: A > 0 ? 1 : 0, memoria: "1 conjunto conforme especificação da piscina" };
      case "perimetro": return { q: P, memoria: `Perímetro do contorno: ${n2(P)} m` };
      case "piscinaEscavacao": return { q: A > 0 ? escavacao : 0, memoria: `Estimativa com ${n2(margem)} m de acréscimo lateral e ${n2(D + E)} m de profundidade. Conferir terreno, taludes e folgas.` };
      case "piscinaSuperficie": return { q: superficie, memoria: `Fundo ${n2(A)} m² + laterais ${n2(P)} m × ${n2(D)} m${txtPerfil}` };
      case "piscinaConcreto": return { q: superficie * E, memoria: `Área interna ${n2(superficie)} m² × espessura ${n2(E)} m. Estimativa a conferir no projeto estrutural.` };
      case "piscinaForma": return { q: 2 * P * D, memoria: `Paredes: ${n2(P)} m de perímetro × ${n2(D)} m de altura × 2 faces = ${n2(2 * P * D)} m²` };
      case "piscinaAco": return { q: superficie * E * 90, memoria: `${n2(superficie * E)} m³ de concreto × 90 kg/m³ (taxa usual de reservatório enterrado; conferir no projeto) = ${n2(superficie * E * 90)} kg` };
      case "piscinaTubos": return { q: num(p.rede, 10), memoria: "Comprimento preliminar informado. Conferir o traçado da rede." };
    }
  }

  if (item?.desenho === "linha") {
    const L = comprimento(ts), h = num(p.altura, 2.8), e = espessuraReal(el.item, p);
    const sob = sobreposicao(geo, el);
    const Lc = Math.max(0, L - sob.comprimento);
    const curvo = comprimentoCurvo(ts) > 0 ? " (desenvolvido no eixo)" : "";
    const txtL = sob.comprimento > 0 ? `(${n2(L)} − ${n2(sob.comprimento)} já contado em outra parede) = ${n2(Lc)} m` : `${n2(L)} m${curvo}`;
    const vaos = vaosDe(geo, el.id);
    const criterio = String(p.vaos ?? "integral");
    const descontos = vaos.map((v) => {
      const largura = Math.max(0, Math.min(L, v.posicao + v.largura / 2) - Math.max(0, v.posicao - v.largura / 2));
      const altura = Math.max(0, Math.min(h, v.base + v.altura) - Math.max(0, v.base));
      return { v, largura, altura, d: descontoDoVao(criterio, largura * altura) };
    }).filter((x) => x.d > 0);
    const totalDesc = descontos.reduce((s, x) => s + x.d, 0);
    const txtDesc = descontos.map((x) => ` − ${x.v.nome} ${n2(x.largura)} × ${n2(x.altura)}${criterio === "acima2" ? " (acima de 2 m²)" : ""}`).join("");
    switch (medida) {
      case "comprimento": return { q: Lc, memoria: `Comprimento ${txtL}` };
      case "comprimentoReto": return { q: comprimentoReto(ts), memoria: `Trechos retos: ${n2(comprimentoReto(ts))} m` };
      case "comprimentoCurvo": return { q: comprimentoCurvo(ts), memoria: `Trechos curvos, desenvolvidos: ${n2(comprimentoCurvo(ts))} m` };
      case "areaParede": {
        const q = Math.max(0, Lc * h - totalDesc);
        return { q, memoria: `${txtL} × ${n2(h)} m${txtDesc} = ${n2(q)} m²` };
      }
      case "volumeParede": {
        const q = Math.max(0, Lc * h - totalDesc) * e;
        return { q, memoria: `(${n2(Lc)} × ${n2(h)}${txtDesc}) × ${n2(e)} m de espessura = ${n2(q)} m³` };
      }
      case "areaFacesInternas":
      case "areaFacesExternas": {
        const faces = String(p.revestir ?? "2");
        if (faces === "0") return { q: 0, memoria: "Sem revestimento" };
        const fator = Lc / (L || 1);
        const externa = medida === "areaFacesExternas";
        const partes: string[] = [];
        let q = 0;
        for (const f of (faces === "2" ? ["A", "B"] : ["A"]) as ("A" | "B")[]) {
          const total = ts.reduce((s, t) => s + comprimentoFace(t, e, f), 0);
          const fora = ts.reduce((s, t) => s + (faceDaParedeExterna(geo, el, t, e, f) ? comprimentoFace(t, e, f) : 0), 0);
          const parte = externa ? fora : total - fora;
          if (parte <= 1e-6) continue;
          // O desconto dos vãos acompanha a parte da face que leva este revestimento.
          const desc = total > 0 ? totalDesc * (parte / total) : 0;
          q += Math.max(0, parte * fator * h - desc);
          partes.push(`face ${f} ${n2(parte * fator)} × ${n2(h)}${desc > 0 ? ` − vãos ${n2(desc)}` : ""}`);
        }
        if (!partes.length) return { q: 0, memoria: externa ? "Sem face voltada para fora" : "Sem face voltada para cômodo" };
        return { q, memoria: `${externa ? "Fachada" : "Interna"}: ${partes.join(" + ")} = ${n2(q)} m²` };
      }
      case "areaFaces": case "areaFacesPintadas": case "areaFacesLatex": case "areaFacesTextura": {
        const acab = acabamentosDasFaces(el);
        const vale = (a: AcabamentoFace) => medida === "areaFaces" ? a !== "bruto" : medida === "areaFacesPintadas" ? a === "latex" || a === "textura" : medida === "areaFacesLatex" ? a === "latex" : a === "textura";
        const fator = Lc / (L || 1);
        const partes: string[] = [];
        let q = 0;
        for (const [i, face] of (["A", "B"] as const).entries()) {
          if (!vale(acab[i])) continue;
          const f = ts.reduce((s, t) => s + comprimentoFace(t, e, face), 0) * fator;
          q += Math.max(0, f * h - totalDesc);
          partes.push(`face ${face} ${n2(f)} × ${n2(h)}${txtDesc}`);
        }
        if (!partes.length) return { q: 0, memoria: "Nenhuma face com este acabamento" };
        return { q, memoria: `${partes.join(" + ")} = ${n2(q)} m²` };
      }
    }
  }

  if (item?.desenho === "encaixe") {
    const w = num(p.largura, 0.8), h = num(p.altura, 2.1);
    const host = geo.elementos.find((x) => x.id === el.hospedeiro);
    let aviso: string | undefined;
    if (!host) aviso = "Encaixe sem parede: arraste para uma parede";
    else {
      const pos = el.posicao ?? 0;
      const base = el.item === "janela" ? num(p.peitoril, 1) : 0;
      if (pos - w / 2 < -1e-6 || pos + w / 2 > comprimento(trechosDe(host)) + 1e-6)
        aviso = "O vão ultrapassa a ponta da parede. Ajuste a posição ou a largura.";
      else if (base < 0 || base + h > num(propsDe(host).altura, 2.8) + 1e-6)
        aviso = "O vão ultrapassa a altura da parede. Confira a altura e a posição do vão.";
    }
    switch (medida) {
      case "unidade": return { q: 1, memoria: `1 un (${n2(w)} × ${n2(h)} m)`, aviso };
      case "areaVao": return { q: w * h, memoria: `${n2(w)} × ${n2(h)} = ${n2(w * h)} m²`, aviso };
      case "larguraVao": return { q: w + 0.6, memoria: `vão ${n2(w)} m + 0,30 m de apoio de cada lado = ${n2(w + 0.6)} m`, aviso };
    }
  }

  if (item?.desenho === "face") {
    const host = geo.elementos.find((x) => x.id === el.hospedeiro);
    if (!host) return { q: 0, memoria: "Sem parede", aviso: "Acabamento sem parede: clique numa face de parede" };
    const hp = propsDe(host);
    const hts = trechosDe(host);
    const L = comprimento(hts), H = num(hp.altura, 2.8), e = espessuraReal(host.item, hp);
    const face = el.face ?? "A";
    const fLen = hts.reduce((s, t) => s + comprimentoFace(t, e, face), 0);
    const [i0, i1] = el.intervalo ?? [0, L];
    const ini = Math.max(0, Math.min(i0, i1)), fim = Math.min(L, Math.max(i0, i1));
    const de = Math.max(0, num(p.de, 0)), ate = num(p.ate, 0) > 0 ? Math.min(H, num(p.ate)) : H;
    const faixa = Math.max(0, ate - de);
    const compr = L > 0 ? fLen * (fim - ini) / L : 0;
    let desc = 0;
    const txt: string[] = [];
    for (const v of vaosDe(geo, host.id)) {
      const hz = Math.max(0, Math.min(fim, v.posicao + v.largura / 2) - Math.max(ini, v.posicao - v.largura / 2));
      const vt = Math.max(0, Math.min(ate, v.base + v.altura) - Math.max(de, v.base));
      if (hz * vt > 0) { desc += hz * vt; txt.push(` − ${v.nome} ${n2(hz)} × ${n2(vt)}`); }
    }
    // Pintura não passa por trás da cerâmica: desconta a faixa da mesma face já revestida.
    if (el.item === "pintura") {
      for (const r of geo.elementos) {
        if (r.item !== "revestimento" || r.hospedeiro !== host.id || (r.face ?? "A") !== face) continue;
        const rp = propsDe(r);
        const [r0, r1] = r.intervalo ?? [0, L];
        const rIni = Math.max(ini, Math.min(r0, r1)), rFim = Math.min(fim, Math.max(r0, r1));
        const rDe = Math.max(de, num(rp.de, 0)), rAte = Math.min(ate, num(rp.ate, 0) > 0 ? Math.min(H, num(rp.ate)) : H);
        if (rFim <= rIni || rAte <= rDe) continue;
        let a = (L > 0 ? fLen * (rFim - rIni) / L : 0) * (rAte - rDe);
        for (const v of vaosDe(geo, host.id)) {
          const hz = Math.max(0, Math.min(rFim, v.posicao + v.largura / 2) - Math.max(rIni, v.posicao - v.largura / 2));
          const vt = Math.max(0, Math.min(rAte, v.base + v.altura) - Math.max(rDe, v.base));
          a -= hz * vt;
        }
        if (a > 0.005) { desc += a; txt.push(` − revestimento ${n2(rDe)} a ${n2(rAte)} m ${n2(a)} m²`); }
      }
    }
    const q = Math.max(0, compr * faixa - desc);
    const parte = de > 0 || ate < H ? ` (de ${n2(de)} a ${n2(ate)} m)` : "";
    return { q, memoria: `Face ${face}: ${n2(compr)} m × ${n2(faixa)} m${parte}${txt.join("")} = ${n2(q)} m²` };
  }

  if (el.item === "telhado" && medida === "condutorPluvial") {
    // Um condutor a cada 50 m² de projeção (mínimo 1), do beiral ao chão (NBR 10844, prática usual para chuva de 150 mm/h).
    const A = typeof p.areaProjetada === "number" ? p.areaProjetada : medidasDoContorno(el).area;
    const n = Math.max(1, Math.ceil(A / 50));
    const cota = geo.pavimentos?.find((x) => x.id === (el.pavimentoId ?? "terreo"))?.cota ?? 0;
    const h = cota + num(p.altura, 2.8) + configDe(geo).estrutura.soleira;
    return { q: n * h, memoria: `${n} condutor${n > 1 ? "es" : ""} (1 a cada 50 m² de ${n2(A)} m²) × ${n2(h)} m do beiral ao chão = ${n2(n * h)} m` };
  }

  if (el.item === "telhado" && medida === "areaOitao") {
    // Oitões: triângulos de alvenaria que fecham as empenas, da altura do apoio até a cumeeira.
    const g = geometriaDoTelhado(el.pontos ?? [], p);
    const fechaEmpenas = p.ajuste !== "livre" || p.oitoes === "sim";
    if (!g || !fechaEmpenas || g.forma === "quatro" || p.encostado === "sim") return { q: 0, memoria: "" };
    const larg = Math.max(0, g.V - 2 * g.beiral);
    if (g.forma === "duas") {
      const n = p.semEmpena === "ambas" ? 0 : p.semEmpena === "inicio" || p.semEmpena === "fim" ? 1 : 2;
      const h = g.topo - g.base;
      const q = n * 0.5 * larg * h;
      return { q, memoria: `${n} oitão${n > 1 ? "ões" : ""} × ½ × ${n2(larg)} m × ${n2(h)} m = ${n2(q)} m²` };
    }
    const alto = g.base + g.i * larg;
    const h = alto - g.base;
    const frente = Math.max(0, g.L - 2 * g.beiral) * h;
    const q = 2 * 0.5 * larg * h + frente;
    return { q, memoria: `2 oitões × ½ × ${n2(larg)} m × ${n2(h)} m + parede do lado alto ${n2(Math.max(0, g.L - 2 * g.beiral))} m × ${n2(h)} m = ${n2(q)} m²` };
  }

  if (el.item === "telhado" && (medida === "areaTelhado" || medida === "cumeeira" || medida === "beiral")) {
    const g = geometriaDoTelhado(el.pontos ?? [], p);
    if (!g) return { q: 0, memoria: "", aviso: "Desenhe o contorno do telhado" };
    const tel = String(p.telha) as TelhaTipo;
    const minimo = INCLINACAO_MINIMA[tel] ?? 0;
    const aviso = g.i * 100 < minimo - 1e-6 ? `${ROTULO_TELHA[tel]} pede inclinação mínima de ${minimo}% (está com ${n2(g.i * 100)}%)` : undefined;
    if (medida === "cumeeira" && typeof p.cumeeiraReal === "number") return { q: p.cumeeiraReal, memoria: String(p["m:cumeeira"] ?? `${n2(p.cumeeiraReal)} m`), aviso };
    if (medida === "cumeeira") return { ...comprimentoDeCumeeira(g), aviso };
    if (medida === "beiral") return { ...comprimentoDeBeiral(g), aviso };
    const projetada = typeof p.areaProjetada === "number" ? p.areaProjetada : null;
    const A = projetada ?? medidasDoContorno(el).area;
    const q = A * g.fator;
    return { q, memoria: `Projeção ${n2(A)} m²${projetada != null ? " (sem a parte que encontra outro telhado)" : ""} × √(1 + ${n2(g.i)}²) = ${n2(A)} × ${g.fator.toFixed(3).replace(".", ",")} = ${n2(q)} m²`, aviso };
  }

  if (el.item === "piso" && MEDIDAS_ELETRICAS.has(medida)) return eletricaDoComodo(el, medida);

  if (item?.desenho === "area") {
    const m = medidasDoContorno(el);
    const cants = canteirosDentro(geo, el);
    const descA = cants.reduce((s, c) => s + medidasDoContorno(c).area, 0);
    const descF = (el.furos ?? []).reduce((s, f) => s + Math.abs(areaPoligono(f)), 0);
    const A = Math.max(0, m.area - descA - descF);
    const txtRecuo = el.recuo ? " pela face interna das paredes" : "";
    const txtA = cants.length || descF
      ? `${n2(m.area)} m²${cants.length ? ` − canteiros ${n2(descA)} m²` : ""}${descF ? ` − abertura da escada ${n2(descF)} m²` : ""} = ${n2(A)} m²`
      : `Área${txtRecuo} = ${n2(A)} m²`;
    switch (medida) {
      case "area": return { q: A, memoria: txtA };
      case "perimetro": return { q: m.perimetro, memoria: `Perímetro${txtRecuo} = ${n2(m.perimetro)} m` };
      case "perimetroReto": return { q: m.reto, memoria: `Contorno reto = ${n2(m.reto)} m` };
      case "perimetroCurvo": return { q: m.curvo, memoria: `Contorno curvo, desenvolvido = ${n2(m.curvo)} m` };
      case "volume": {
        const prof = el.item === "calcada" ? num(p.lastro, 0.05) : num(p.profundidade, 0.3);
        return { q: A * prof, memoria: `${n2(A)} m² × ${n2(prof)} m = ${n2(A * prof)} m³` };
      }
      case "volumeRevestimento": case "volumeBase": case "volumeSubbase": {
        const [chave, nome] = medida === "volumeRevestimento" ? ["espRevestimento", "revestimento"] : medida === "volumeBase" ? ["espBase", "base"] : ["espSubbase", "sub-base"];
        const e = num(p[chave], 0);
        return { q: A * e, memoria: `Camada de ${nome}: ${n2(A)} m² × ${n2(e)} m = ${n2(A * e)} m³` };
      }
    }
  }

  if (item?.desenho === "percurso") {
    const L = comprimento(ts), larg = num(p.largura, 1), prof = num(p.profundidade, 1.2);
    const de = DIAMETRO_EXTERNO[String(p.diametro)] ?? 0.5;
    const curvo = comprimentoCurvo(ts) > 0 ? ", com curvas desenvolvidas" : "";
    switch (medida) {
      case "comprimento": return { q: L, memoria: `${n2(L)} m${curvo}` };
      // Faixa ao longo do percurso (recapeamento, recuperação de borda): comprimento × largura.
      case "area": return { q: L * larg, memoria: `${n2(L)} m${curvo} × ${n2(larg)} m de largura = ${n2(L * larg)} m²` };
      case "volume": return { q: L * larg * prof, memoria: `${n2(L)} m × ${n2(larg)} m × ${n2(prof)} m = ${n2(L * larg * prof)} m³` };
      case "volumeRevestimento": {
        const e = num(p.espRevestimento, 0.04);
        return { q: L * larg * e, memoria: `${n2(L)} m × ${n2(larg)} m × ${n2(e)} m = ${n2(L * larg * e)} m³` };
      }
      case "transporteCbuq": {
        const e = num(p.espRevestimento, 0.04), dmt = num(p.dmt, 0);
        const v = L * larg * e, q = v * 2.4 * dmt;
        return { q, memoria: `${n2(v)} m³ × 2,4 t/m³ × ${n2(dmt)} km = ${n2(q)} t·km` };
      }
      case "valaVolume": return { q: L * larg * prof, memoria: `${n2(L)} × ${n2(larg)} × ${n2(prof)} = ${n2(L * larg * prof)} m³` };
      case "reaterroVolume": {
        const tubo = Math.PI * (de / 2) ** 2 * L;
        const q = Math.max(0, L * larg * prof - tubo);
        return { q, memoria: `vala ${n2(L * larg * prof)} m³ − tubo π × (${n2(de)}/2)² × ${n2(L)} = ${n2(q)} m³` };
      }
    }
  }

  if (medida === "unidade") return { q: 1, memoria: "1 un" };
  if (medida === "areaPlaca") {
    const pl = PLACAS[String(p.modelo ?? "r1")] ?? PLACAS.r1;
    return { q: pl.area, memoria: `${pl.nome}: chapa de ${n2(pl.area)} m²` };
  }
  return { q: 0, memoria: "", aviso: "Medida não disponível para este elemento" };
}

function areaPoligono(p: Ponto[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}

// ------------------------------------------------------------------ quantitativos de tudo
/**
 * Quantitativos do projeto inteiro, com a laje, a cobertura e a estrutura que o sistema gera das paredes
 * e os avisos técnicos (pé-direito, escada, laje).
 */
export function quantitativos(geo: Geometria): { lancamentos: Lancamento[]; avisos: Aviso[] } {
  const r = quantitativosDe(comAutomaticos(geo));
  return { lancamentos: r.lancamentos, avisos: [...automaticosDo(geo).avisos, ...r.avisos] };
}

// ------------------------------------------------------------------ dados a confirmar (planta importada)
/** Campos que a planta importada não informava e ainda não foram confirmados (prop `aConfirmar`). */
export const pendentesDe = (el: Elemento) => new Set(String(el.props?.aConfirmar ?? "").split(/[\s,]+/).filter(Boolean));
/** Medida → propriedades do próprio elemento de que ela depende. */
const DEPENDE: Partial<Record<Medida, string[]>> = {
  areaParede: ["altura"], areaFaces: ["altura"], areaFacesInternas: ["altura"], areaFacesExternas: ["altura"], areaFacesPintadas: ["altura"], areaFacesLatex: ["altura"], areaFacesTextura: ["altura"], volumeParede: ["altura", "espessura"], areaOitao: ["altura"],
  areaVao: ["largura", "altura"], larguraVao: ["largura"], peitorilJanela: ["largura"], areaFace: ["altura"],
  valaVolume: ["profundidade", "largura"], reaterroVolume: ["profundidade", "largura"],
  volumeRevestimento: ["espRevestimento"], transporteCbuq: ["dmt", "espRevestimento"], volumeBase: ["espBase"], volumeSubbase: ["espSubbase"],
  piscinaEscavacao: ["profundidade"], piscinaSuperficie: ["profundidade"], piscinaConcreto: ["profundidade"], piscinaForma: ["profundidade"], piscinaAco: ["profundidade"],
};
const MEDIDAS_COM_VAOS = new Set<Medida>(["areaParede", "areaFaces", "areaFacesInternas", "areaFacesExternas", "areaFacesPintadas", "areaFacesLatex", "areaFacesTextura", "volumeParede"]);
const propsDaRegra = (r: Regra) => [
  ...(r.se ? (Array.isArray(r.se) ? r.se : [r.se]).map((c) => c.prop) : []), r.porOpcao?.prop, r.porFaixa?.prop,
].filter(Boolean) as string[];

/** O que falta confirmar para a regra valer: nomes legíveis dos campos, ou lista vazia. */
export function faltaParaRegra(geo: Geometria, el: Elemento, r: Regra, item = itemDoCatalogo(el.item)): string[] {
  const falta: string[] = [];
  const nome = (it: ItemCatalogo | undefined, chave: string) => (it?.props.find((p) => p.chave === chave)?.nome ?? chave).toLowerCase();
  const meus = pendentesDe(el);
  if (meus.size) for (const c of new Set([...(DEPENDE[r.medida] ?? []), ...propsDaRegra(r)])) if (meus.has(c)) falta.push(nome(item, c));
  if (MEDIDAS_COM_VAOS.has(r.medida)) {
    for (const v of vaosDe(geo, el.id)) {
      const pv = pendentesDe(v.el);
      if (pv.has("altura") || pv.has("largura")) { falta.push(`altura ${v.el.item === "porta" ? "das portas" : "das janelas"} desta parede`); break; }
    }
  }
  if (item?.desenho === "face" && r.medida === "areaFace" && el.hospedeiro) {
    const host = geo.elementos.find((e) => e.id === el.hospedeiro);
    if (host && pendentesDe(host).has("altura")) falta.push("altura da parede");
  }
  return [...new Set(falta)];
}

/** Quantitativos dos elementos como estão (sem gerar nada). */
export function quantitativosDe(geo: Geometria): { lancamentos: Lancamento[]; avisos: Aviso[] } {
  const pisos = pavimentosDe(geo);
  if (geo.pavimentos?.length) {
    const resultado = { lancamentos: [] as Lancamento[], avisos: [] as Aviso[] };
    for (const piso of pisos) {
      const desenho = geometriaDoPavimento(geo, piso.id);
      const parcial = quantitativosDe({ ...desenho, manuais: [] });
      resultado.lancamentos.push(...parcial.lancamentos.map((l) => ({ ...l, memoria: `${piso.nome}: ${l.memoria}` })));
      resultado.avisos.push(...parcial.avisos);
    }
    const manuais = lancamentosDosManuais(geo);
    resultado.lancamentos.push(...manuais.lancamentos);
    resultado.avisos.push(...manuais.avisos);
    return resultado;
  }
  const lancamentos: Lancamento[] = [];
  const avisos: Aviso[] = [];
  // Estrutura e cobertura automáticas dependem da altura das paredes: esperam a confirmação.
  const alturaPendente = geo.elementos.some((e) => e.item === "parede" && !e.id.startsWith("auto:") && pendentesDe(e).has("altura"));
  let avisouAutomaticos = false;
  // Frente de trabalho somada ao estudo (calçadas, drenagem...): entra na memória de cálculo.
  const frenteDe = (el: Elemento) => { const f = el.frenteId ? geo.frentes?.find((x) => x.id === el.frenteId) : undefined; return f ? `${f.nome} · ` : ""; };
  for (const el of geo.elementos) {
    const item = itemDoCatalogo(el.item);
    if (!item) { avisos.push({ elementoId: el.id, texto: `Item fora do catálogo: ${el.item}` }); continue; }
    if (alturaPendente && el.id.startsWith("auto:")) {
      if (!avisouAutomaticos) { avisos.push({ texto: "Estrutura e cobertura automáticas: confirme a altura das paredes importadas para liberar as quantidades." }); avisouAutomaticos = true; }
      continue;
    }
    const props = propsDe(el, item);
    const aplicaveis = regrasAplicaveis(item, el);
    const inicio = lancamentos.length;
    const medidas = new Map<Medida, Resultado>();
    let avisou = false;
    const bloqueadas: { regra: string; falta: string[] }[] = [];
    for (const r of aplicaveis) {
      // Parte retirada do conjunto pela pessoa: fica listada como retirada, sem quantidade.
      if (el.props[`omitir:${r.chave}`]) continue;
      const falta = faltaParaRegra(geo, el, r, item);
      if (falta.length) { bloqueadas.push({ regra: r.nome.toLowerCase(), falta }); continue; }
      let m = medidas.get(r.medida);
      if (!m) {
        m = medir(geo, el, r.medida);
        medidas.set(r.medida, m);
      }
      if (m.aviso && !avisou) { avisos.push({ elementoId: el.id, texto: m.aviso }); avisou = true; }
      if (m.q <= 1e-9) continue;
      const remocao = (r.quando ?? "executar") === "remover";
      // Faixa pela área do próprio contorno (piso por tamanho de cômodo).
      const padrao = codigoDaRegra(r, r.porFaixa?.prop === "_area" ? { ...props, _area: m.q } : props);
      const escolhido = el.props[`composicao:${r.chave}:${padrao ?? ""}`];
      lancamentos.push({
        elementoId: el.id, item: el.item, regra: r.chave, nome: r.nome, codigoPadrao: padrao, codigo: typeof escolhido === "string" ? escolhido : padrao, unidade: r.unidade, etapa: r.etapa,
        situacao: remocao ? "remover" : "executar", quantidade: r4(m.q), memoria: `${frenteDe(el)}${el.nome ?? item.nome}: ${m.memoria}`,
      });
    }
    if (bloqueadas.length) {
      const campos = [...new Set(bloqueadas.flatMap((b) => b.falta))];
      avisos.push({ elementoId: el.id, aConfirmar: true, texto: `${el.nome ?? item.nome}: confirme ${juntar(campos)} para liberar ${juntar(bloqueadas.map((b) => b.regra))}.` });
      avisou = true;
    }
    if (el.situacao !== "existente" && aplicaveis.length && lancamentos.length === inicio && !avisou) {
      avisos.push({ elementoId: el.id, texto: `${el.nome ?? item.nome}: sem medida (desenho incompleto)` });
    }
  }
  // Pintura desenhada na face de um muro que já tem pintura escolhida nessa face: a mesma área seria paga duas vezes.
  for (const pt of geo.elementos) {
    if (pt.item !== "pintura" || !pt.hospedeiro || pt.situacao === "existente") continue;
    const muro = geo.elementos.find((x) => x.id === pt.hospedeiro && x.item === "muro");
    if (!muro) continue;
    const i = pt.face === "B" ? 1 : 0;
    if (acabamentosDasFaces(muro)[i] === "latex" || acabamentosDasFaces(muro)[i] === "textura")
      avisos.push({ elementoId: pt.id, texto: `${pt.nome ?? "Pintura"}: a face ${i ? "B" : "A"} de ${muro.nome ?? "Muro"} já tem pintura no acabamento do muro. Retire uma das duas para não pagar a mesma área duas vezes.` });
  }
  const manuais = lancamentosDosManuais(geo);
  lancamentos.push(...manuais.lancamentos);
  avisos.push(...manuais.avisos);
  return { lancamentos, avisos };
}

/** Medidas que um item avulso pode tomar de um elemento, conforme a unidade da referência. */
export const MEDIDAS_POR_CLASSE: Record<string, Medida[]> = {
  comprimento: ["comprimento", "perimetro", "comprimentoReto", "comprimentoCurvo", "larguraVao", "beiral", "cumeeira"],
  area: ["area", "areaParede", "areaFaces", "areaFacesInternas", "areaFacesExternas", "areaFacesPintadas", "areaFacesLatex", "areaFacesTextura", "areaFace", "areaTelhado", "areaVao", "piscinaSuperficie", "areaRampa", "areaExposta", "areaPlaca"],
  volume: ["volume", "valaVolume", "reaterroVolume", "volumeParede", "piscinaEscavacao", "piscinaConcreto", "volumeConcreto", "escavacaoVolume", "volumeRevestimento", "volumeBase", "volumeSubbase"],
  contagem: ["unidade", "vaos"],
  massa: ["piscinaAco", "acoLongitudinal", "acoEstribo"],
};
export const ROTULO_MEDIDA: Partial<Record<Medida, string>> = {
  comprimento: "Comprimento", perimetro: "Perímetro", comprimentoReto: "Comprimento em reta", comprimentoCurvo: "Comprimento em curva", larguraVao: "Largura do vão",
  beiral: "Beiral", cumeeira: "Cumeeira", area: "Área", areaParede: "Área da parede (descontados os vãos)", areaFaces: "Área das faces revestidas", areaFacesInternas: "Área das faces internas", areaFacesExternas: "Área das faces de fachada", areaFacesPintadas: "Área das faces pintadas", areaFacesLatex: "Área das faces em látex", areaFacesTextura: "Área das faces em textura", areaFace: "Área da face",
  areaTelhado: "Área do telhado", areaVao: "Área do vão", piscinaSuperficie: "Superfície interna da piscina", areaRampa: "Área da rampa", areaExposta: "Área exposta",
  volume: "Volume", valaVolume: "Volume de escavação da vala", reaterroVolume: "Volume de reaterro", volumeParede: "Volume da parede", piscinaEscavacao: "Volume de escavação da piscina",
  piscinaConcreto: "Volume de concreto da piscina", volumeConcreto: "Volume de concreto", escavacaoVolume: "Volume de escavação", unidade: "Unidade", vaos: "Quantidade de vãos", areaPlaca: "Área da chapa da placa",
  piscinaAco: "Aço da piscina", acoLongitudinal: "Aço longitudinal", acoEstribo: "Aço dos estribos",
  volumeRevestimento: "Volume do revestimento", volumeBase: "Volume da base", volumeSubbase: "Volume da sub-base", transporteCbuq: "Momento de transporte",
};

/** Quantidade de um item avulso vinculado: a medida escolhida do elemento, com a memória dele. */
export function medidaDoVinculo(geo: Geometria, m: Pick<ItemManual, "elementoId" | "medida" | "fator">): (Resultado & { el: Elemento }) | null {
  if (!m.elementoId || !m.medida) return null;
  const el = geo.elementos.find((e) => e.id === m.elementoId);
  if (!el) return null;
  const r = medir(geo, el, m.medida);
  const f = m.fator && m.fator > 0 ? m.fator : 1;
  return { ...r, q: r.q * f, memoria: f !== 1 ? `${r.memoria} × ${String(f).replace(".", ",")}` : r.memoria, el };
}

function lancamentosDosManuais(geo: Geometria): { lancamentos: Lancamento[]; avisos: Aviso[] } {
  const lancamentos: Lancamento[] = [];
  const avisos: Aviso[] = [];
  for (const m of geo.manuais ?? []) {
    if (m.elementoId) {
      const v = medidaDoVinculo(geo, m);
      if (!v) { avisos.push({ texto: `${m.nome}: o elemento de origem saiu do desenho. Vincule de novo ou informe a quantidade.` }); continue; }
      if (v.el.situacao === "existente") continue;
      const falta = pendentesDe(v.el).size ? [...new Set((DEPENDE[m.medida!] ?? []).filter((c) => pendentesDe(v.el).has(c)))] : [];
      if (falta.length) { avisos.push({ elementoId: v.el.id, texto: `${m.nome}: confirme ${juntar(falta)} de ${v.el.nome ?? itemDoCatalogo(v.el.item)?.nome ?? "elemento"} para calcular a quantidade.` }); continue; }
      if (v.q <= 1e-9) { avisos.push({ elementoId: v.el.id, texto: `${m.nome}: a medida escolhida está zerada neste elemento.` }); continue; }
      lancamentos.push({
        elementoId: v.el.id, item: v.el.item, regra: `manual:${m.id}`, nome: m.nome, codigo: m.codigo || null, unidade: m.unidade, etapa: m.etapa,
        situacao: "executar", quantidade: r4(v.q), memoria: `${v.el.nome ?? itemDoCatalogo(v.el.item)?.nome ?? "Elemento"}: ${v.memoria}`,
      });
      continue;
    }
    lancamentos.push({ elementoId: `manual:${m.id}`, item: "manual", regra: "manual", nome: m.nome, codigo: m.codigo || null, unidade: m.unidade, etapa: m.etapa, situacao: "executar", quantidade: r4(m.quantidade), memoria: `Quantidade informada: ${n2(m.quantidade)} ${un(m.unidade)}` });
  }
  return { lancamentos, avisos };
}

// ------------------------------------------------------------------ preços
export type Preco = {
  codigo: string; descricao: string; unidade: string; unitario: number | null; composicaoId: string;
  /** Identidade e versão da referência (fonte, natureza, tabela da competência). Ausentes em preços antigos: SINAPI da base do estudo. */
  fonte?: string; tipo?: "composicao" | "insumo"; insumoId?: string; tabelaId?: string; mes?: string; regime?: string; localidade?: string; natureza?: string;
  /** Sem preço válido na competência, com o motivo (separado de "referência não encontrada"). */
  motivo?: string | null;
  /** Horas do ofício principal por unidade (maior coeficiente de mão de obra em H) e o nome dele. */
  horas?: number | null; oficio?: string | null;
};
export type Linha = {
  chave: string; codigo: string | null; nome: string; descricao: string | null; unidade: string; etapa: string;
  quantidade: number; unitario: number | null; total: number | null; elementos: string[]; memorias: string[]; unidadeDiferente: boolean;
};

/** Linha do orçamento em que o lançamento entra: mesma etapa e mesmo serviço (a unidade separa quando difere da referência). */
export function chaveDaLinha(l: Lancamento, precos: Record<string, Preco>): string {
  const p = l.codigo ? precos[l.codigo] : undefined;
  const unidadeDiferente = !!p && !mesmaUnidade(p.unidade, l.unidade);
  return `${l.etapa}|${l.codigo ?? `sem:${l.nome}`}${unidadeDiferente ? `|${l.unidade}` : ""}`;
}

/** Junta os lançamentos por serviço e etapa: uma linha por composição, com a soma e a memória de cada parte. */
export function agrupar(lancamentos: Lancamento[], precos: Record<string, Preco>): Linha[] {
  const mapa = new Map<string, Linha>();
  for (const l of lancamentos) {
    const p = l.codigo ? precos[l.codigo] : undefined;
    const unidadeDiferente = !!p && !mesmaUnidade(p.unidade, l.unidade);
    const chave = chaveDaLinha(l, precos);
    let linha = mapa.get(chave);
    if (!linha) {
      linha = {
        chave, codigo: l.codigo, nome: l.nome, descricao: p?.descricao ?? null, unidade: l.unidade, etapa: l.etapa,
        quantidade: 0, unitario: unidadeDiferente || p?.unitario == null || p.unitario <= 0 ? null : p.unitario, total: null, elementos: [], memorias: [], unidadeDiferente,
      };
      mapa.set(chave, linha);
    }
    linha.quantidade += l.quantidade;
    if (!linha.elementos.includes(l.elementoId)) linha.elementos.push(l.elementoId);
    linha.memorias.push(l.memoria);
  }
  const ordem = ordemDasEtapas();
  return [...mapa.values()].map((l) => {
    const q = r2(l.quantidade);
    return { ...l, quantidade: q, total: l.unitario == null ? null : r2(q * l.unitario) };
  }).sort((a, b) => (ordem.indexOf(a.etapa) - ordem.indexOf(b.etapa)) || a.nome.localeCompare(b.nome));
}

export function totalDe(linhas: Linha[]) {
  return r2(linhas.reduce((s, l) => s + (l.total ?? 0), 0));
}

/** Valor de um elemento (soma dos seus lançamentos com preço). */
export function valorDoElemento(lancamentos: Lancamento[], precos: Record<string, Preco>, id: string) {
  return totalDe(agrupar(lancamentos.filter((l) => l.elementoId === id), precos));
}

function ordemDasEtapas(): string[] {
  const base = ["Demolições e remoções", "Movimento de terra", "Fundações", "Estrutura", "Paredes e vedações", "Muros e fechamentos", "Cobertura", "Esquadrias", "Revestimentos", "Impermeabilização", "Pisos", "Pintura", "Louças e metais", "Pavimentação", "Drenagem"];
  for (const i of CATALOGO) for (const r of i.regras) if (!base.includes(r.etapa)) base.push(r.etapa);
  return base;
}

/** Medida principal mostrada junto ao cursor. */
export function medidaPrincipal(geo: Geometria, el: Elemento): { valor: number; unidade: string } {
  const item = itemDoCatalogo(el.item);
  if (!item) return { valor: 0, unidade: "" };
  const m = medir(geo, el, item.principal);
  const u: Record<string, string> = { areaOitao: "M2", volumeConcreto: "M3", areaRampa: "M2", areaTelhado: "M2", areaParede: "M2", areaFaces: "M2", areaFacesInternas: "M2", areaFacesExternas: "M2", areaFacesPintadas: "M2", areaFacesLatex: "M2", areaFacesTextura: "M2", areaFace: "M2", area: "M2", areaVao: "M2", volume: "M3", volumeParede: "M3", valaVolume: "M3", reaterroVolume: "M3", unidade: "UN" };
  return { valor: m.q, unidade: u[item.principal] ?? "M" };
}

export { maisProximo };
