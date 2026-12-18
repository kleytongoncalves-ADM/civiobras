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

/** Contorno em ordem perimetral, a partir de quaisquer dois cantos opostos. */
export function contornoRetangular(a: LatLon, b: LatLon): LatLon[] {
  const sul = Math.min(a[0], b[0]), norte = Math.max(a[0], b[0]);
  const oeste = Math.min(a[1], b[1]), leste = Math.max(a[1], b[1]);
  if (sul === norte || oeste === leste) return [];
  return [[sul, oeste], [sul, leste], [norte, leste], [norte, oeste]];
}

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
export function recortarLinha(linha: P[], pol: P[], exterior = false): P[][] {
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
      if (t1 - t0 < 1e-9) continue;
      if (dentro(pol, meio) !== exterior) {
        if (!atual.length) atual.push(p0);
        atual.push(p1);
      } else if (atual.length) { partes.push(atual); atual = []; }
    }
  }
  if (atual.length > 1) partes.push(atual);
  return partes.filter((p) => comprimentoLinha(p) > (exterior ? 0.02 : 0.5));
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

/**
 * Tira os vértices que não mudam o traçado (Douglas-Peucker): o OSM desenha a rua com dezenas de
 * pontos quase alinhados, e cada um vira um "dente" no bordo da pista. Curvas reais (desvio maior que `tol`) ficam.
 */
export function simplificarLinha(l: P[], tol = 0.6): P[] {
  if (l.length <= 2) return l.slice();
  const manter = new Array(l.length).fill(false);
  manter[0] = manter[l.length - 1] = true;
  const pilha: [number, number][] = [[0, l.length - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    let maior = -1, k = -1;
    for (let i = a + 1; i < b; i++) {
      const d = distanciaAoSegmento(l[i], l[a], l[b]);
      if (d > maior) { maior = d; k = i; }
    }
    if (maior > tol) { manter[k] = true; pilha.push([a, k], [k, b]); }
  }
  return l.filter((_, i) => manter[i]);
}
function distanciaAoSegmento(q: P, a: P, b: P) {
  const ab: P = [b[0] - a[0], b[1] - a[1]], l2 = ab[0] ** 2 + ab[1] ** 2;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / l2));
  return Math.hypot(q[0] - a[0] - ab[0] * t, q[1] - a[1] - ab[1] * t);
}

/** Polilinha deslocada para o lado (positivo = esquerda do sentido do traçado), com cantos em esquadria. */
export function deslocarLinha(l: P[], d: number): P[] {
  if (l.length < 2) return l.slice();
  const normal = (a: P, b: P): P => { const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1; return [-dy / n, dx / n]; };
  const out: P[] = [];
  for (let i = 0; i < l.length; i++) {
    if (i === 0 || i === l.length - 1) {
      const n = i === 0 ? normal(l[0], l[1]) : normal(l[i - 1], l[i]);
      out.push([l[i][0] + n[0] * d, l[i][1] + n[1] * d]);
      continue;
    }
    const n1 = normal(l[i - 1], l[i]), n2 = normal(l[i], l[i + 1]);
    const bx = n1[0] + n2[0], by = n1[1] + n2[1], bn = Math.hypot(bx, by);
    // Esquadria: o canto fica na interseção dos dois bordos; limitada em curvas fechadas.
    const cos = bn < 1e-9 ? 0 : (bx * n1[0] + by * n1[1]) / bn;
    const f = Math.min(1 / Math.max(cos, 0.35), 3);
    out.push(bn < 1e-9 ? [l[i][0] + n1[0] * d, l[i][1] + n1[1] * d] : [l[i][0] + (bx / bn) * d * f, l[i][1] + (by / bn) * d * f]);
  }
  return out;
}

/** Faixa em volta de uma polilinha (pista, trecho): bordos paralelos ao eixo, sem dentes. */
export function faixaEmVolta(l: P[], meia: number): P[] {
  if (l.length < 2) return [];
  return [...deslocarLinha(l, meia), ...deslocarLinha(l, -meia).reverse()];
}

/** Posição ao longo da linha (metros desde o início) do ponto do eixo mais próximo de q. */
export function posicaoNaLinha(l: P[], q: P): { s: number; p: P; d: number } {
  let melhor = { s: 0, p: l[0], d: Infinity }, acum = 0;
  for (let i = 0; i < l.length - 1; i++) {
    const a = l[i], b = l[i + 1], ab: P = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(ab[0], ab[1]);
    const t = L < 1e-9 ? 0 : Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / (L * L)));
    const p: P = [a[0] + ab[0] * t, a[1] + ab[1] * t], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < melhor.d) melhor = { s: acum + L * t, p, d };
    acum += L;
  }
  return melhor;
}

/** Pedaço da linha entre duas posições (em metros), na ordem pedida, com os vértices do meio. */
export function trechoDaLinha(l: P[], s1: number, s2: number): P[] {
  const ida = s1 <= s2, a = Math.min(s1, s2), b = Math.max(s1, s2);
  const out: P[] = [];
  let acum = 0;
  const ponto = (i: number, s: number): P => { const p = l[i], q = l[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, t = (s - acum) / L; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
  for (let i = 0; i < l.length - 1; i++) {
    const L = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]);
    if (acum + L >= a && acum <= b) {
      if (!out.length) out.push(ponto(i, Math.max(a, acum)));
      if (acum + L <= b) out.push(l[i + 1]); else { out.push(ponto(i, b)); break; }
    }
    acum += L;
  }
  const limpo = out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1e-6);
  return ida ? limpo : limpo.reverse();
}

/** Junta pedaços da mesma rua que se continuam (fim de um = início do outro) numa linha só. */
export function juntarTrechos(linhas: P[][], tol = 0.5): P[][] {
  // Uma aresta repetida, mesmo em sentido inverso, não é uma continuação.
  const resto: P[][] = [];
  const vistas = new Set<string>();
  for (const linha of linhas) {
    let parte: P[] = [];
    for (let i = 1; i < linha.length; i++) {
      const a = linha[i - 1], b = linha[i];
      if (chave(a) === chave(b)) continue;
      const id = [chave(a), chave(b)].sort().join("/");
      if (vistas.has(id)) { parte = []; continue; }
      vistas.add(id);
      if (!parte.length) { parte = [a]; resto.push(parte); }
      parte.push(b);
    }
  }
  const grau = new Map<string, number>();
  for (const l of resto) for (const p of [l[0], l[l.length - 1]]) grau.set(chave(p), (grau.get(chave(p)) ?? 0) + 1);
  const out: P[][] = [];
  const perto = (a: P, b: P) => grau.get(chave(a))! <= 2 && grau.get(chave(b))! <= 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
  while (resto.length) {
    let atual = resto.shift()!;
    let mudou = true;
    while (mudou) {
      mudou = false;
      for (let i = 0; i < resto.length; i++) {
        const o = resto[i];
        if (perto(atual[0], atual[atual.length - 1]) || perto(o[0], o[o.length - 1])) continue;
        if (perto(atual[atual.length - 1], o[0])) atual = [...atual, ...o.slice(1)];
        else if (perto(atual[atual.length - 1], o[o.length - 1])) atual = [...atual, ...o.slice(0, -1).reverse()];
        else if (perto(atual[0], o[o.length - 1])) atual = [...o, ...atual.slice(1)];
        else if (perto(atual[0], o[0])) atual = [...o.slice().reverse(), ...atual.slice(1)];
        else continue;
        resto.splice(i, 1); mudou = true; break;
      }
    }
    out.push(atual);
  }
  return out;
}

/** Pedaços de traço de uma linha tracejada (traço e intervalo em metros). */
export function trechosTracejados(l: P[], traco: number, vao: number): P[][] {
  const total = comprimentoLinha(l), out: P[][] = [];
  for (let s = vao / 2; s < total; s += traco + vao) { const t = trechoDaLinha(l, s, Math.min(total, s + traco)); if (t.length >= 2) out.push(t); }
  return out;
}

/** Faixas de rolamento da via: número (marca do OSM ou largura ÷ 3,20 m) e eixo de cada uma. */
export function faixasDaVia(v: Pick<ViaReferencia, "eixo" | "largura" | "faixas">): { n: number; largura: number; eixos: P[][] } {
  const n = Math.max(1, Math.round(v.faixas ?? v.largura / 3.2));
  const w = v.largura / n, base = simplificarLinha(v.eixo as P[]);
  return { n, largura: w, eixos: Array.from({ length: n }, (_, i) => deslocarLinha(base, v.largura / 2 - w * (i + 0.5))) };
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
    // O OSM corta a mesma rua em vários pedaços (a cada cruzamento ou mudança de marca): pedaços
    // da mesma rua, com a mesma largura, que se continuam viram uma linha só, já simplificada.
    // A simplificação não pode apagar um nó de conexão que fica no meio de uma reta.
    const repetidos = new Set<string>(), vistos = new Set<string>();
    for (const { eixo } of locais) for (const p of eixo) {
      const k = chave(p);
      if (vistos.has(k)) repetidos.add(k);
      vistos.add(k);
    }
    const simplificarComNos = (linha: P[]) => {
      let inicio = 0;
      const resultado = [linha[0]];
      for (let i = 1; i < linha.length; i++) if (i === linha.length - 1 || repetidos.has(chave(linha[i]))) {
        resultado.push(...simplificarLinha(linha.slice(inicio, i+1)).slice(1));
        inicio = i;
      }
      return resultado;
    };
    const grupos = new Map<string, { v: ViaOsm; partes: P[][]; ids: number[] }>();
    for (const { v, eixo } of locais) {
      const partes = recortarLinha(eixo, contorno);
      if (!partes.length) continue;
      const l = larguraDaVia(v);
      const k = `${v.nome || `#${v.id}`}|${v.highway}|${l.largura}|${v.faixas ?? ""}|${v.sentidoUnico ? 1 : 0}`;
      const g = grupos.get(k) ?? { v, partes: [], ids: [] };
      g.partes.push(...partes); g.ids.push(v.id);
      grupos.set(k, g);
    }
    for (const { v, partes, ids } of grupos.values()) {
      const l = larguraDaVia(v);
      juntarTrechos(partes).forEach((linha, i) => {
        ruas.push({ id: `osm${ids[0]}-${i}`, nome: v.nome || "Via sem nome", eixo: arred(simplificarComNos(linha)), largura: l.largura, origemLargura: l.origem, tipoOsm: v.highway,
          ...(v.faixas ? { faixas: v.faixas } : {}), sentidoUnico: !!v.sentidoUnico, ...(escolhidas.size === 0 || ids.some((id) => escolhidas.has(id)) ? { selecionada: true } : {}) });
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
    ruas.push({ id: `trecho-${v0.id}`, nome: [...new Set(t.vias.map((id) => vias.find((v) => v.id === id)!.nome || "Via sem nome"))].join(" / "), eixo: arred(simplificarLinha(t.pontos)),
      largura: l.largura, origemLargura: l.origem, tipoOsm: v0.highway, sentidoUnico: !!v0.sentidoUnico, selecionada: true });
  }
  return {
    fonte: "OpenStreetMap (Overpass API)", atribuicao: "© colaboradores do OpenStreetMap (ODbL)", dataOrigem: o.dataOrigem, importadoEm: o.agora, versao: 1,
    origem, contorno: arred(contorno), contornoGeo: pontosGeo.map((p) => [p[0], p[1]] as [number, number]),
    modo: sel.modo, ruas: escolhidas.size ? ruas : ruasVisiveis(ruas),
  };
}
const arred = (l: P[]): P[] => l.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);

/** Pista existente como polígono (eixo ± meia largura), para desenhar a rua revisada. */
/** Pedaço da pista entre duas posições do eixo (metros), na largura da via, com as curvas; null se curto demais. */
export function pistaEntre(eixo: P[], largura: number, s1: number, s2: number): P[] | null {
  const t = trechoDaLinha(eixo, s1, s2);
  if (t.length < 2 || comprimentoLinha(t) < 0.5) return null;
  return faixaEmVolta(t, largura / 2);
}
export const pistaDaVia = (v: Pick<ViaReferencia, "eixo" | "largura">): P[] => faixaEmVolta(simplificarLinha(v.eixo as P[]), v.largura / 2);


/** Base visível, sem alterar os dados importados ou as quantidades do estudo. */
export function ruasVisiveis(ruas: ViaReferencia[]) {
  const unicas = new Map<string, ViaReferencia>();
  for (const r of ruas) {
    if (!r.selecionada) continue;
    const eixo = r.eixo.filter((p, i) => !i || chave(p) !== chave(r.eixo[i - 1]));
    if (eixo.length < 2) continue;
    const pontos = simplificarLinha(eixo, 0.01).map(chave);
    const id = [pontos.join("/"), pontos.reverse().join("/")].sort()[0];
    const anterior = unicas.get(id);
    if (!anterior || (r.origemLargura === "campo" && anterior.origemLargura !== "campo")) unicas.set(id, { ...r, eixo });
  }
  return [...unicas.values()];
}

function caixa(pol: P[]) {
  const x = pol.map(p => p[0]), y = pol.map(p => p[1]);
  return { x: Math.min(...x), y: Math.min(...y), fimX: Math.max(...x), fimY: Math.max(...y) };
}

/** Recorta bordos e divisórias em todos os cruzamentos, inclusive ruas sem nome.
 * Os polígonos de pista continuam inteiros. Nenhum caminho é inventado entre vias. */
export function redeViaria(vias: ViaReferencia[]) {
  const base = vias.map(r => {
    const pista = pistaDaVia(r);
    return { r, eixo: simplificarLinha(r.eixo), pista, limites: caixa(pista) };
  });
  return base.map(v => {
    const a = v.limites;
    const vizinhas = base.filter(o => {
      const b = o.limites;
      return o !== v && b.x <= a.fimX && b.fimX >= a.x && b.y <= a.fimY && b.fimY >= a.y;
    });
    const fora = (linha: P[]) => vizinhas.reduce((partes, o) => partes.flatMap(p => recortarLinha(p, o.pista, true)), [linha]);
    const { n, largura } = faixasDaVia(v.r);
    const marcas: { linha: P[]; centro: boolean; continua: boolean }[] = [];
    function marcar(d: number, centro: boolean, continua: boolean) {
      for (const linha of fora(deslocarLinha(v.eixo, d))) marcas.push({ linha, centro, continua });
    }
    const meia = v.r.largura / 2;
    if (meia > 2) { marcar(meia - 0.3, false, true); marcar(0.3 - meia, false, true); }
    for (let i = 1; i < n; i++) marcar(meia - largura * i, v.r.sentidoUnico === false && i * 2 === n, false);
    const livre = fora(v.eixo).sort((x, y) => comprimentoLinha(y) - comprimentoLinha(x))[0];
    return { ...v, marcas, livre };
  });
}

/** Uma legenda por rua, no maior trecho fora dos cruzamentos. */
export function nomesDaRede(rede: ReturnType<typeof redeViaria>, altura: number) {
  const nomes = new Set<string>();
  const rotulos: { r: ViaReferencia; p: P; ang: number; raio: number }[] = [];
  const partes = rede.filter(v => v.livre && v.r.nome && v.r.nome !== "Via sem nome")
    .map(v => ({ ...v, L: comprimentoLinha(v.livre) })).sort((a, b) => b.L - a.L);
  for (const { r, livre, L } of partes) {
    const raio = (r.nome.length + 10) * altura * 0.31;
    if (nomes.has(r.nome) || L < raio * 2) continue;
    const [p, b] = trechoDaLinha(livre, L / 2, L / 2 + 0.05);
    if (!b || rotulos.some(o => Math.hypot(p[0] - o.p[0], p[1] - o.p[1]) < raio + o.raio)) continue;
    const ang = Math.atan2(b[1] - p[1], b[0] - p[0]) * 180 / Math.PI;
    rotulos.push({ r, p, ang: ang > 90 ? ang - 180 : ang < -90 ? ang + 180 : ang, raio });
    nomes.add(r.nome);
  }
  return rotulos;
}

/** Conectividade por vértices comuns do mapa. Um viaduto sem nó comum não cria conversão. */
export function gruposDeRuas(ruas: ViaReferencia[]) {
  const porPonto = new Map<string, string[]>();
  const porId = new Map(ruas.map(r => [r.id, r]));
  for (const r of ruas) for (const p of r.eixo) {
    const k = chave(p);
    const lista = porPonto.get(k) ?? [];
    lista.push(r.id);
    porPonto.set(k, lista);
  }
  const grupos: string[][] = [];
  const vistos = new Set<string>();
  for (const rua of ruas) {
    if (vistos.has(rua.id)) continue;
    const fila = [rua.id];
    vistos.add(rua.id);
    for (let i = 0; i < fila.length; i++) {
      for (const p of porId.get(fila[i])!.eixo) {
        const k = chave(p);
        for (const id of porPonto.get(k) ?? []) if (!vistos.has(id)) { vistos.add(id); fila.push(id); }
        porPonto.delete(k);
      }
    }
    grupos.push(fila);
  }
  return grupos.sort((a,b) => b.length - a.length);
}
