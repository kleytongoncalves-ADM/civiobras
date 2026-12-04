/**
 * Da seleção no mapa à planta da rua: conversão para metros locais, recorte dos eixos pela área
 * escolhida, caminho entre dois pontos acompanhando a rua e largura estimada pelas marcas do OSM.
 *
 * Funções puras (navegador e servidor). Coordenadas locais em metros: x para leste, y para o sul
 * (o mesmo sentido da planta), a partir de uma origem geográfica guardada no estudo.
 */
import type { AreaReferencia, ViaReferencia } from "./quantitativos";

export type LatLon = [number, number]; // [lat, lon]
export type P = [number, number]; // metros locais

/** Via como vem do OpenStreetMap (Overpass, `out geom`). */
export type ViaOsm = { id: number; nome: string; highway: string; geometria: LatLon[]; largura?: number; faixas?: number; sentidoUnico?: boolean };

const M_POR_GRAU = 111320;

/** Projeção local equirretangular: erro desprezível para áreas de alguns quilômetros. */
export function paraLocal(o: { lat: number; lon: number }, p: LatLon): P {
  return [(p[1] - o.lon) * M_POR_GRAU * Math.cos(o.lat * Math.PI / 180), -(p[0] - o.lat) * M_POR_GRAU];
}
export function paraGeo(o: { lat: number; lon: number }, p: P): LatLon {
  return [o.lat - p[1] / M_POR_GRAU, o.lon + p[0] / (M_POR_GRAU * Math.cos(o.lat * Math.PI / 180))];
}

/** Distância geodésica (haversine), em metros. */
export function distanciaGeo(a: LatLon, b: LatLon): number {
  const R = 6371008.8, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Largura de pista estimada quando o OSM não traz `width`: faixas × 3,20 m quando há `lanes`,
 * senão a largura típica da classe da via (pista de rolamento, sem calçadas).
 */
const LARGURA_TIPICA: Record<string, number> = {
  motorway: 10.5, trunk: 10.5, primary: 10.5, secondary: 9, tertiary: 7.5, unclassified: 7, residential: 7,
  living_street: 6, service: 4.5, pedestrian: 6, track: 3.5, busway: 7, road: 7,
  motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 6,
};
export const TIPOS_DE_VIA = Object.keys(LARGURA_TIPICA);
export function larguraDaVia(v: Pick<ViaOsm, "largura" | "faixas" | "highway">): { largura: number; origem: ViaReferencia["origemLargura"]; texto: string } {
  if (v.largura && v.largura > 1 && v.largura < 80) return { largura: v.largura, origem: "osm", texto: `largura informada no OpenStreetMap (${fmt(v.largura)} m)` };
  if (v.faixas && v.faixas > 0 && v.faixas < 12) return { largura: Math.round(v.faixas * 3.2 * 100) / 100, origem: "estimada", texto: `${v.faixas} faixa${v.faixas > 1 ? "s" : ""} × 3,20 m (estimada)` };
  const l = LARGURA_TIPICA[v.highway] ?? 7;
  return { largura: l, origem: "estimada", texto: `largura típica de via ${v.highway} (estimada)` };
}
const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

// ---------------------------------------------------------------------------
// Recorte de polilinhas por um polígono
// ---------------------------------------------------------------------------
function dentro(pol: P[], p: P): boolean {
  let ok = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i], [xj, yj] = pol[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi || 1e-12) + xi) ok = !ok;
  }
  return ok;
}
/** Parâmetros t (0..1) em que o segmento a–b cruza as bordas do polígono. */
function cortes(pol: P[], a: P, b: P): number[] {
  const ts: number[] = [];
  for (let i = 0; i < pol.length; i++) {
    const c = pol[i], d = pol[(i + 1) % pol.length];
    const r: P = [b[0] - a[0], b[1] - a[1]], s: P = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) continue;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
    const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) ts.push(t);
  }
  return ts.sort((x, y) => x - y);
}
/** Partes da polilinha que ficam dentro do polígono. */
export function recortarLinha(linha: P[], pol: P[]): P[][] {
  const partes: P[][] = [];
  let atual: P[] = [];
  for (let i = 0; i < linha.length - 1; i++) {
    const a = linha[i], b = linha[i + 1];
    const ts = [0, ...cortes(pol, a, b), 1];
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      const p0: P = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1: P = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      const meio: P = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      if (dentro(pol, meio)) {
        if (!atual.length) atual.push(p0);
        atual.push(p1);
      } else if (atual.length) { partes.push(atual); atual = []; }
    }
  }
  if (atual.length > 1) partes.push(atual);
  return partes.filter((p) => comprimentoLinha(p) > 0.5);
}
export const comprimentoLinha = (l: P[]) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);

// ---------------------------------------------------------------------------
// Trecho entre dois pontos acompanhando a rua (grafo dos eixos)
// ---------------------------------------------------------------------------
type No = { id: string; p: P };
type Aresta = { de: string; para: string; via: number; pontos: P[]; comp: number };

function chave(p: P) { return `${p[0].toFixed(2)}|${p[1].toFixed(2)}`; }

/** Ponto do eixo mais próximo de q: via, segmento e projeção. */
export function encaixarNaVia(vias: { id: number; eixo: P[] }[], q: P) {
  let melhor: { via: number; seg: number; p: P; d: number } | null = null;
  for (const v of vias) for (let i = 0; i < v.eixo.length - 1; i++) {
    const a = v.eixo[i], b = v.eixo[i + 1];
    const ab: P = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] ** 2 + ab[1] ** 2;
    const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / l2));
    const p: P = [a[0] + ab[0] * t, a[1] + ab[1] * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!melhor || d < melhor.d) melhor = { via: v.id, seg: i, p, d };
  }
  return melhor;
}

/** Vias a menos de `raio` metros do ponto: em cruzamentos e pistas paralelas, a pessoa escolhe. */
export function viasPerto(vias: { id: number; eixo: P[] }[], q: P, raio = 12): number[] {
  return vias.filter((v) => { const e = encaixarNaVia([v], q); return !!e && e.d <= raio; }).map((v) => v.id);
}

/**
 * Caminho mais curto pelos eixos entre dois pontos (Dijkstra). Os pontos são encaixados na via
 * indicada (ou na mais próxima). Devolve a polilinha e as vias percorridas.
 */
export function trechoPelaRua(vias: { id: number; eixo: P[] }[], inicio: P, fim: P, viaInicio?: number, viaFim?: number): { pontos: P[]; vias: number[] } | null {
  const pegar = (q: P, via?: number) => encaixarNaVia(via != null ? vias.filter((v) => v.id === via) : vias, q);
  const a = pegar(inicio, viaInicio), b = pegar(fim, viaFim);
  if (!a || !b) return null;
  const nos = new Map<string, No>();
  const arestas = new Map<string, Aresta[]>();
  const no = (p: P) => { const k = chave(p); if (!nos.has(k)) nos.set(k, { id: k, p }); return k; };
  const ligar = (p: P, q: P, via: number) => {
    const de = no(p), para = no(q), comp = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const [x, y, pts] of [[de, para, [p, q]], [para, de, [q, p]]] as [string, string, P[]][]) {
      if (!arestas.has(x)) arestas.set(x, []);
      arestas.get(x)!.push({ de: x, para: y, via, pontos: pts, comp });
    }
  };
  for (const v of vias) for (let i = 0; i < v.eixo.length - 1; i++) {
    const p = v.eixo[i], q = v.eixo[i + 1];
    // Os pontos encaixados dividem o segmento em que caíram.
    const extras = [a, b].filter((e) => e.via === v.id && e.seg === i).map((e) => e.p)
      .sort((m, n) => Math.hypot(m[0] - p[0], m[1] - p[1]) - Math.hypot(n[0] - p[0], n[1] - p[1]));
    let anterior = p;
    for (const e of extras) { ligar(anterior, e, v.id); anterior = e; }
    ligar(anterior, q, v.id);
  }
  const origem = chave(a.p), destino = chave(b.p);
  const dist = new Map<string, number>([[origem, 0]]);
  const veio = new Map<string, Aresta>();
  const abertos = new Set<string>([origem]);
  while (abertos.size) {
    let atual = "", menor = Infinity;
    for (const k of abertos) { const d = dist.get(k) ?? Infinity; if (d < menor) { menor = d; atual = k; } }
    abertos.delete(atual);
    if (atual === destino) break;
    for (const ar of arestas.get(atual) ?? []) {
      const nd = menor + ar.comp;
      if (nd < (dist.get(ar.para) ?? Infinity)) { dist.set(ar.para, nd); veio.set(ar.para, ar); abertos.add(ar.para); }
    }
  }
  if (!dist.has(destino)) return null;
  const pontos: P[] = [nos.get(destino)!.p];
  const usadas = new Set<number>();
  let k = destino;
  while (k !== origem) { const ar = veio.get(k)!; pontos.unshift(nos.get(ar.de)!.p); usadas.add(ar.via); k = ar.de; }
  return { pontos, vias: [...usadas] };
}

/** Faixa em volta de uma polilinha (para mostrar o trecho como área): contorno simples por deslocamento. */
export function faixaEmVolta(l: P[], meia: number): P[] {
  if (l.length < 2) return [];
  const esq: P[] = [], dir: P[] = [];
  for (let i = 0; i < l.length; i++) {
    const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
    const nx = -dy / n, ny = dx / n;
    esq.push([l[i][0] + nx * meia, l[i][1] + ny * meia]);
    dir.push([l[i][0] - nx * meia, l[i][1] - ny * meia]);
  }
  return [...esq, ...dir.reverse()];
}

// ---------------------------------------------------------------------------
// Montagem da área de referência
// ---------------------------------------------------------------------------
export type Selecao =
  | { modo: "area"; contorno: LatLon[] }
  | { modo: "trecho"; inicio: LatLon; fim: LatLon; viaInicio?: number; viaFim?: number };

/**
 * Converte a seleção e as vias do OSM na área de referência do estudo. Só a base de trabalho:
 * nada aqui gera quantidade nem orçamento. Vias marcadas por `escolhidas` ficam como selecionadas.
 */
export function montarReferencia(sel: Selecao, vias: ViaOsm[], o: { dataOrigem: string; agora: string; escolhidas?: number[] }): AreaReferencia {
  const pontosGeo = sel.modo === "area" ? sel.contorno : [sel.inicio, sel.fim];
  const origem = { lat: pontosGeo.reduce((s, p) => s + p[0], 0) / pontosGeo.length, lon: pontosGeo.reduce((s, p) => s + p[1], 0) / pontosGeo.length };
  const locais = vias.map((v) => ({ v, eixo: v.geometria.map((g) => paraLocal(origem, g)) }));
  let contorno: P[];
  const ruas: ViaReferencia[] = [];
  const escolhidas = new Set(o.escolhidas ?? []);
  if (sel.modo === "area") {
    contorno = sel.contorno.map((g) => paraLocal(origem, g));
    for (const { v, eixo } of locais) {
      recortarLinha(eixo, contorno).forEach((parte, i) => {
        const l = larguraDaVia(v);
        ruas.push({ id: `osm${v.id}-${i}`, nome: v.nome || "Via sem nome", eixo: arred(parte), largura: l.largura, origemLargura: l.origem, tipoOsm: v.highway,
          ...(v.faixas ? { faixas: v.faixas } : {}), ...(escolhidas.size === 0 || escolhidas.has(v.id) ? { selecionada: true } : {}) });
      });
    }
  } else {
    const grafo = locais.map(({ v, eixo }) => ({ id: v.id, eixo }));
    const t = trechoPelaRua(grafo, paraLocal(origem, sel.inicio), paraLocal(origem, sel.fim), sel.viaInicio, sel.viaFim);
    if (!t) throw new Error("Não encontrei um caminho pela rua entre os dois pontos. Marque pontos sobre a mesma via ou ligadas entre si.");
    const larguras = t.vias.map((id) => larguraDaVia(vias.find((v) => v.id === id)!));
    const maior = Math.max(...larguras.map((l) => l.largura));
    contorno = faixaEmVolta(t.pontos, maior / 2 + 3);
    const v0 = vias.find((v) => v.id === t.vias[0])!;
    const l = larguras[0];
    ruas.push({ id: `trecho-${v0.id}`, nome: [...new Set(t.vias.map((id) => vias.find((v) => v.id === id)!.nome || "Via sem nome"))].join(" / "), eixo: arred(t.pontos),
      largura: l.largura, origemLargura: l.origem, tipoOsm: v0.highway, selecionada: true });
  }
  return {
    fonte: "OpenStreetMap (Overpass API)", atribuicao: "© colaboradores do OpenStreetMap (ODbL)", dataOrigem: o.dataOrigem, importadoEm: o.agora, versao: 1,
    origem, contorno: arred(contorno), contornoGeo: pontosGeo.map((p) => [p[0], p[1]] as [number, number]),
    modo: sel.modo, ruas,
  };
}
const arred = (l: P[]): P[] => l.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);

/** Pista existente como polígono (eixo ± meia largura), para desenhar a rua revisada. */
export const pistaDaVia = (v: ViaReferencia): P[] => faixaEmVolta(v.eixo as P[], v.largura / 2);
