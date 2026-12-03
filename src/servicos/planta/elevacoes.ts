/**
 * Cortes e fachadas tirados da planta (NBR 6492:2021, 4.2 e 4.3).
 * Projeção ortogonal: cada peça vira um polígono no plano da vista (h na horizontal, z na altura),
 * desenhado do mais distante para o mais próximo, de modo que o que está na frente cobre o que está atrás.
 * No corte, o que o plano atravessa sai cheio (hachura escura) e o que fica além aparece em vista.
 *
 * Funções puras, usadas pela tela, pela impressão e pelos testes.
 */
import { itemDoCatalogo } from "./catalogo";
import { alturaDe, cortada, espessuraDe } from "./desenho";
import { amostrar, amostrarPercurso, arcoDoTrecho, comprimentoTrecho, type Ponto } from "./geometria";
import { propsDe, trechosDe, vaosDe, type Elemento, type Geometria } from "./quantitativos";
import { geometriaDaEscada } from "./escada";
import { geometriaDoTelhado, type GeometriaTelhado } from "./telhado";

export type Lado = "frente" | "fundos" | "direita" | "esquerda";
export const ROTULO_FACHADA: Record<Lado, string> = {
  frente: "Fachada frontal", fundos: "Fachada posterior", direita: "Fachada lateral direita", esquerda: "Fachada lateral esquerda",
};

/** Linha de corte em planta: "x" corre na horizontal da planta (y fixo) e "y" na vertical (x fixo). */
export type LinhaDeCorte = { letra: string; eixo: "x" | "y"; pos: number; de: number; ate: number };

export type TipoPeca =
  | "parede" | "porta" | "janela" | "portao" | "telhado" | "testeira" | "oitao" | "laje"
  | "corte" | "vaoCortado";
export type Peca = {
  tipo: TipoPeca; pts: [number, number][]; dist: number;
  /** Traços internos (folhas, montantes, grades), em coordenadas da vista. */
  tracos?: [number, number, number, number][];
  elementoId?: string;
  /** Pedaço de parede curva: sem os traços verticais entre um pedaço e outro, só a linha de cima. */
  semLados?: boolean;
};
export type Vista = { titulo: string; pecas: Peca[]; h0: number; h1: number; zMax: number; niveis: { z: number; rotulo: string }[]; chao: [number, number] };

type Ponto3 = [number, number, number];
type Projecao = { h: (p: Ponto) => number; dist: (p: Ponto) => number; manter?: (p: Ponto) => number };

const PROJECOES: Record<Lado, Projecao> = {
  frente: { h: (p) => p[0], dist: (p) => -p[1] },
  fundos: { h: (p) => -p[0], dist: (p) => p[1] },
  direita: { h: (p) => -p[1], dist: (p) => -p[0] },
  esquerda: { h: (p) => p[1], dist: (p) => p[0] },
};

/** No corte AA (eixo x) o observador olha para o alto da planta; no BB (eixo y), para a esquerda. */
function projecaoDoCorte(c: LinhaDeCorte): Projecao {
  return c.eixo === "x"
    ? { h: (p) => p[0], dist: (p) => c.pos - p[1], manter: (p) => p[1] - c.pos }
    : { h: (p) => -p[1], dist: (p) => c.pos - p[0], manter: (p) => p[0] - c.pos };
}

const paredesDe = (geo: Geometria) => geo.elementos.filter((e) => (e.item === "parede" || e.item === "muro") && e.situacao !== "remover" && (e.pontos?.length ?? 0) > 1);

/** Segmentos do eixo de um elemento linear, com a posição acumulada (para achar os vãos). */
function segmentos(el: Elemento) {
  const r: { a: Ponto; b: Ponto; s0: number; s1: number; curvo: boolean }[] = [];
  let s = 0;
  for (const t of trechosDe(el)) {
    const lt = comprimentoTrecho(t);
    const pts = arcoDoTrecho(t) ? amostrar(t, Math.max(4, Math.ceil(lt / 0.4))) : [t.a, t.b];
    let bruto = 0;
    for (let i = 1; i < pts.length; i++) bruto += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const k = bruto > 0 ? lt / bruto : 1;
    let acc = s;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * k;
      r.push({ a: pts[i - 1], b: pts[i], s0: acc, s1: acc + d, curvo: pts.length > 2 });
      acc += d;
    }
    s += lt;
  }
  return r;
}

/** Recorta um polígono pelo semiplano f(p) ≤ 0 (Sutherland–Hodgman). */
function recortar<T extends number[]>(pts: T[], f: (p: T) => number): T[] {
  const r: T[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const fa = f(a), fb = f(b);
    if (fa <= 0) r.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
      const t = fa / (fa - fb);
      r.push(a.map((v, j) => v + (b[j] - v) * t) as T);
    }
  }
  return r;
}

/** Faces do telhado em 3D: águas, oitões e testeiras. */
export function facesDoTelhado(g: GeometriaTelhado, props: Record<string, unknown> = {}): { tipo: "telhado" | "oitao" | "testeira"; pts: Ponto3[] }[] {
  const { L, V, beiral: b, beiralAltura: bA, topo, i } = g;
  const P = (s: number, t: number, z: number): Ponto3 => (g.aoLongoDeX ? [g.x0 + s, g.y0 + t, z] : [g.x0 + t, g.y0 + s, z]);
  const e = 0.14; // altura da testeira
  const f: { tipo: "telhado" | "oitao" | "testeira"; pts: Ponto3[] }[] = [];
  const faixa = (pts: Ponto3[]) => [...pts, ...[...pts].reverse().map((p) => [p[0], p[1], p[2] + e] as Ponto3)];
  if (g.forma === "duas") {
    // Ponta que morre em outro telhado: sem oitão nem testeira, e a água termina no rincão (igual ao 3D).
    const se = props.semEmpena;
    const aberta = (fim: boolean) => se === "ambas" || se === (fim ? "fim" : "inicio");
    const rec = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > V / 2 && n < L ? n : 0; };
    const e0 = aberta(false) ? rec(props.recuoInicio) : 0, e1 = aberta(true) ? rec(props.recuoFim) : 0;
    const b0 = e0, b1 = L - e1, c0 = e0 ? e0 - V / 2 : 0, c1 = e1 ? L - e1 + V / 2 : L;
    f.push({ tipo: "telhado", pts: [P(b0, 0, bA), P(b1, 0, bA), P(c1, V / 2, topo), P(c0, V / 2, topo)] });
    f.push({ tipo: "telhado", pts: [P(b0, V, bA), P(b1, V, bA), P(c1, V / 2, topo), P(c0, V / 2, topo)] });
    for (const [s, fim] of [[b, false], [L - b, true]] as const) if (!aberta(fim)) f.push({ tipo: "oitao", pts: [P(s, b, g.base), P(s, V - b, g.base), P(s, V / 2, topo)] });
    for (const [s, fim] of [[0, false], [L, true]] as const) if (!aberta(fim)) f.push({ tipo: "testeira", pts: faixa([P(s, 0, bA), P(s, V / 2, topo), P(s, V, bA)]) });
    for (const t of [0, V]) f.push({ tipo: "testeira", pts: [P(b0, t, bA - e), P(b1, t, bA - e), P(b1, t, bA), P(b0, t, bA)] });
  } else if (g.forma === "quatro") {
    const m = Math.min(V / 2, L / 2);
    const a = P(m, V / 2, topo), c = P(L - m, V / 2, topo);
    f.push({ tipo: "telhado", pts: [P(0, 0, bA), P(L, 0, bA), c, a] });
    f.push({ tipo: "telhado", pts: [P(0, V, bA), P(L, V, bA), c, a] });
    f.push({ tipo: "telhado", pts: [P(0, 0, bA), P(0, V, bA), a] });
    f.push({ tipo: "telhado", pts: [P(L, 0, bA), P(L, V, bA), c] });
    for (const t of [0, V]) f.push({ tipo: "testeira", pts: [P(0, t, bA - e), P(L, t, bA - e), P(L, t, bA), P(0, t, bA)] });
    for (const s of [0, L]) f.push({ tipo: "testeira", pts: [P(s, 0, bA - e), P(s, V, bA - e), P(s, V, bA), P(s, 0, bA)] });
  } else {
    // 1 água: alta em t = 0 e baixa em t = V no sistema local; "altoNoFim" espelha o vão.
    const Q = (s: number, t: number, z: number) => P(s, g.altoNoFim ? V - t : t, z);
    const z = (t: number) => topo - i * t;
    f.push({ tipo: "telhado", pts: [Q(0, 0, topo), Q(L, 0, topo), Q(L, V, bA), Q(0, V, bA)] });
    for (const s of [b, L - b]) f.push({ tipo: "oitao", pts: [Q(s, b, g.base), Q(s, V - b, g.base), Q(s, V - b, z(V - b)), Q(s, b, z(b))] });
    f.push({ tipo: "oitao", pts: [Q(b, b, g.base), Q(L - b, b, g.base), Q(L - b, b, z(b)), Q(b, b, z(b))] });
    for (const s of [0, L]) f.push({ tipo: "testeira", pts: faixa([Q(s, 0, topo), Q(s, V, bA)]) });
    f.push({ tipo: "testeira", pts: [Q(0, V, bA - e), Q(L, V, bA - e), Q(L, V, bA), Q(0, V, bA)] });
    f.push({ tipo: "testeira", pts: [Q(0, 0, topo - e), Q(L, 0, topo - e), Q(L, 0, topo), Q(0, 0, topo)] });
  }
  return f;
}

const telhadosDe = (geo: Geometria) => geo.elementos
  .filter((e) => e.item === "telhado" && e.situacao !== "remover" && e.pontos?.length)
  .map((e) => ({ el: e, g: geometriaDoTelhado(e.pontos!, propsDe(e)) }))
  .filter((x): x is { el: Elemento; g: GeometriaTelhado } => !!x.g);

/** Detalhe da esquadria na vista: folhas, montantes, grade. */
function tracosDoVao(tipo: "porta" | "janela" | "portao", abertura: string, h0: number, h1: number, z0: number, z1: number): [number, number, number, number][] {
  const r: [number, number, number, number][] = [];
  const w = h1 - h0, m = Math.min(0.05, w / 8);
  if (tipo === "janela") {
    r.push([h0 + m, z0 + m, h1 - m, z0 + m], [h1 - m, z0 + m, h1 - m, z1 - m], [h1 - m, z1 - m, h0 + m, z1 - m], [h0 + m, z1 - m, h0 + m, z0 + m]);
    if (abertura === "correr" || abertura === "abrir") r.push([(h0 + h1) / 2, z0 + m, (h0 + h1) / 2, z1 - m]);
    if (abertura === "basculante") for (let k = 1; k < 4; k++) { const z = z0 + ((z1 - z0) * k) / 4; r.push([h0 + m, z, h1 - m, z]); }
    if (abertura === "maximar") r.push([h0 + m, z1 - m, (h0 + h1) / 2, z0 + m], [(h0 + h1) / 2, z0 + m, h1 - m, z1 - m]);
  } else if (tipo === "porta") {
    r.push([h0 + m, z0, h0 + m, z1 - m], [h0 + m, z1 - m, h1 - m, z1 - m], [h1 - m, z1 - m, h1 - m, z0]);
    if (abertura === "correr") r.push([(h0 + h1) / 2, z0, (h0 + h1) / 2, z1 - m]);
    else { const x = h1 - m - Math.min(0.1, w / 6); r.push([x, z0 + 1.0, x, z0 + 1.1]); }
  } else {
    for (let x = h0 + 0.12; x < h1 - 0.06; x += 0.12) r.push([x, z0 + 0.05, x, z1 - 0.05]);
    r.push([h0, z0 + 0.1, h1, z0 + 0.1], [h0, z1 - 0.1, h1, z1 - 0.1]);
    if (abertura !== "correr") r.push([(h0 + h1) / 2, z0, (h0 + h1) / 2, z1]);
  }
  return r;
}

/** Monta as peças de uma vista: fachada (sem recorte) ou corte (recorta e acrescenta o que o plano atravessa). */
function montar(geo: Geometria, pr: Projecao, corte: LinhaDeCorte | null): Omit<Vista, "titulo" | "niveis" | "chao"> & { alturas: number[] } {
  const pecas: Peca[] = [];
  const alturas: number[] = [0];
  const manter = pr.manter;
  const lado = (p: Ponto) => (manter ? manter(p) : -1);
  for (const el of paredesDe(geo)) {
    const H = alturaDe(el), esp = espessuraDe(el);
    alturas.push(H);
    const vaos = vaosDe(geo, el.id);
    for (const sg of segmentos(el)) {
      const dx = sg.b[0] - sg.a[0], dy = sg.b[1] - sg.a[1], len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      const nx = (-dy / len) * (esp / 2), ny = (dx / len) * (esp / 2);
      // Parte do segmento que fica além do plano de corte (ou todo ele, na fachada).
      let a = sg.a, b = sg.b, s0 = sg.s0, s1 = sg.s1;
      if (manter) {
        const fa = lado(a), fb = lado(b);
        if (fa > 0 && fb > 0) continue;
        if (fa > 0 || fb > 0) {
          const t = fa / (fa - fb);
          const q: Ponto = [a[0] + dx * t, a[1] + dy * t];
          const sq = sg.s0 + (sg.s1 - sg.s0) * t;
          // O plano atravessa a parede aqui: seção cheia, com os vãos abertos.
          const sen = Math.abs(corte!.eixo === "x" ? dy : dx) / len;
          if (sen > 0.2) {
            const hq = pr.h(q), w = Math.min(esp / sen, esp * 4) / 2;
            const vao = vaos.find((v) => sq > v.posicao - v.largura / 2 && sq < v.posicao + v.largura / 2);
            const faixas: [number, number][] = vao ? [[0, vao.base], [vao.base + vao.altura, H]] : [[0, H]];
            for (const [z0, z1] of faixas) if (z1 - z0 > 0.005) pecas.push({ tipo: "corte", pts: [[hq - w, z0], [hq + w, z0], [hq + w, z1], [hq - w, z1]], dist: -1, elementoId: el.id });
            if (vao && vao.el.item === "janela") pecas.push({ tipo: "vaoCortado", pts: [[hq - w, vao.base], [hq + w, vao.base], [hq + w, vao.base + vao.altura], [hq - w, vao.base + vao.altura]], dist: -1, tracos: [[hq, vao.base, hq, vao.base + vao.altura]] });
          }
          if (fa > 0) { a = q; s0 = sq; } else { b = q; s1 = sq; }
        }
      }
      const cantos: Ponto[] = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]];
      const hs = cantos.map(pr.h);
      const h0 = Math.min(...hs), h1 = Math.max(...hs);
      if (h1 - h0 < 1e-4) continue;
      const dist = (pr.dist(a) + pr.dist(b)) / 2;
      pecas.push({ tipo: "parede", pts: [[h0, 0], [h1, 0], [h1, H], [h0, H]], dist, elementoId: el.id, semLados: sg.curvo });
      // Vãos deste trecho, na face voltada para quem olha.
      const ha = pr.h(a), hb = pr.h(b);
      for (const v of vaos) {
        const v0 = Math.max(s0, v.posicao - v.largura / 2), v1 = Math.min(s1, v.posicao + v.largura / 2);
        if (v1 - v0 < 0.02) continue;
        const ta = (v0 - s0) / (s1 - s0 || 1), tb = (v1 - s0) / (s1 - s0 || 1);
        const x0 = ha + (hb - ha) * ta, x1 = ha + (hb - ha) * tb;
        const lo = Math.min(x0, x1), hi = Math.max(x0, x1);
        if (hi - lo < 0.02) continue;
        const tipo = v.el.item as "porta" | "janela" | "portao";
        const ab = String(propsDe(v.el).abertura ?? (tipo === "janela" ? "correr" : "abrir"));
        pecas.push({ tipo, pts: [[lo, v.base], [hi, v.base], [hi, v.base + v.altura], [lo, v.base + v.altura]], dist: dist - 0.001, tracos: tracosDoVao(tipo, ab, lo, hi, v.base, v.base + v.altura), elementoId: v.el.id });
      }
    }
  }
  // Lajes
  for (const el of geo.elementos.filter((e) => e.item === "laje" && e.situacao !== "remover" && e.pontos?.length)) {
    const p = propsDe(el);
    const z0 = Number(p.nivel ?? 2.8), z1 = z0 + Number(p.lt ?? 12) / 100;
    alturas.push(z1);
    let contorno = amostrarPercurso(trechosDe(el));
    if (manter) {
      // Seção da laje no plano de corte.
      const xs: number[] = [];
      for (let k = 0; k < contorno.length; k++) {
        const a = contorno[k], b = contorno[(k + 1) % contorno.length];
        const fa = lado(a), fb = lado(b);
        if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) { const t = fa / (fa - fb); xs.push(pr.h([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); }
      }
      xs.sort((x, y) => x - y);
      for (let k = 0; k + 1 < xs.length; k += 2) pecas.push({ tipo: "corte", pts: [[xs[k], z0], [xs[k + 1], z0], [xs[k + 1], z1], [xs[k], z1]], dist: -1, elementoId: el.id });
      contorno = recortar(contorno, lado);
    }
    if (contorno.length < 2) continue;
    const hs = contorno.map(pr.h);
    const dist = Math.max(...contorno.map(pr.dist));
    pecas.push({ tipo: "laje", pts: [[Math.min(...hs), z0], [Math.max(...hs), z0], [Math.max(...hs), z1], [Math.min(...hs), z1]], dist, elementoId: el.id });
  }
  // Escadas: degraus cortados em seção (espelho + laje de 12 cm) e os demais em vista
  for (const el of geo.elementos.filter((e) => e.item === "escada" && e.situacao !== "remover" && e.pontos?.[0])) {
    const g = geometriaDaEscada(el.pontos![0], el.rotacao ?? 0, propsDe(el));
    alturas.push(g.altura);
    for (const d of g.degraus) {
      const z1 = d.topo, z0 = Math.max(0, z1 - (d.patamar ? 0.12 : g.espelho));
      let contorno = d.pontos;
      if (manter) {
        const xs: number[] = [];
        for (let k = 0; k < contorno.length; k++) {
          const a = contorno[k], b = contorno[(k + 1) % contorno.length];
          const fa = lado(a), fb = lado(b);
          if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) { const t = fa / (fa - fb); xs.push(pr.h([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); }
        }
        xs.sort((x, y) => x - y);
        const zb = g.forma === "helicoidal" ? z0 - 0.04 : Math.max(0, z0 - 0.12);
        for (let k = 0; k + 1 < xs.length; k += 2) pecas.push({ tipo: "corte", pts: [[xs[k], zb], [xs[k + 1], zb], [xs[k + 1], z1], [xs[k], z1]], dist: -1, elementoId: el.id });
        contorno = recortar(contorno, lado);
      }
      if (contorno.length < 2) continue;
      const hs = contorno.map(pr.h);
      if (Math.max(...hs) - Math.min(...hs) < 1e-3) continue;
      pecas.push({ tipo: "laje", pts: [[Math.min(...hs), z0], [Math.max(...hs), z0], [Math.max(...hs), z1], [Math.min(...hs), z1]], dist: Math.max(...contorno.map(pr.dist)), elementoId: el.id });
    }
  }
  // Telhados
  for (const { el, g } of telhadosDe(geo)) {
    alturas.push(g.base, g.topo);
    for (const fc of facesDoTelhado(g, propsDe(el))) {
      let pts = fc.pts;
      if (manter) {
        const f3 = (p: Ponto3) => lado([p[0], p[1]]);
        if (fc.tipo === "telhado") {
          // Perfil do telhado no plano de corte: telha e estrutura com 12 cm.
          const cruz: Ponto3[] = [];
          for (let k = 0; k < pts.length; k++) {
            const a = pts[k], b = pts[(k + 1) % pts.length];
            const fa = f3(a), fb = f3(b);
            if ((fa <= 0 && fb > 0) || (fa > 0 && fb <= 0)) { const t = fa / (fa - fb); cruz.push(a.map((v, j) => v + (b[j] - v) * t) as Ponto3); }
          }
          if (cruz.length >= 2) {
            const [p, q] = cruz;
            const hp = pr.h([p[0], p[1]]), hq = pr.h([q[0], q[1]]);
            if (Math.abs(hq - hp) > 1e-3 || Math.abs(q[2] - p[2]) > 1e-3) pecas.push({ tipo: "corte", pts: [[hp, p[2]], [hq, q[2]], [hq, q[2] + 0.12], [hp, p[2] + 0.12]], dist: -1, elementoId: el.id });
          }
        }
        pts = recortar(pts, f3);
        if (pts.length < 3) continue;
      }
      const proj = pts.map((p) => [pr.h([p[0], p[1]]), p[2]] as [number, number]);
      const area = Math.abs(proj.reduce((s, p, k) => { const q = proj[(k + 1) % proj.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      if (area < 1e-4) continue;
      const dist = pts.reduce((s, p) => s + pr.dist([p[0], p[1]]), 0) / pts.length - (fc.tipo === "testeira" ? 0.05 : 0);
      pecas.push({ tipo: fc.tipo, pts: proj, dist, elementoId: el.id });
    }
  }
  pecas.sort((a, b) => b.dist - a.dist);
  const hs = pecas.flatMap((p) => p.pts.map((q) => q[0]));
  const zs = pecas.flatMap((p) => p.pts.map((q) => q[1]));
  return { pecas, h0: hs.length ? Math.min(...hs) : 0, h1: hs.length ? Math.max(...hs) : 1, zMax: zs.length ? Math.max(...zs) : 3, alturas };
}

const fmtNivel = (z: number) => `${z >= 0 ? "+" : ""}${z.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function niveisDe(alturas: number[]) {
  const r: { z: number; rotulo: string }[] = [];
  for (const z of [...new Set(alturas.map((a) => Math.round(a * 100) / 100))].sort((a, b) => a - b)) {
    if (r.some((x) => Math.abs(x.z - z) < 0.12)) continue;
    r.push({ z, rotulo: fmtNivel(z) });
  }
  return r;
}

export function fachada(geo: Geometria, lado: Lado): Vista {
  const m = montar(geo, PROJECOES[lado], null);
  return { titulo: ROTULO_FACHADA[lado], pecas: m.pecas, h0: m.h0, h1: m.h1, zMax: m.zMax, niveis: niveisDe(m.alturas), chao: [m.h0 - 0.6, m.h1 + 0.6] };
}

export function corte(geo: Geometria, c: LinhaDeCorte): Vista {
  const m = montar(geo, projecaoDoCorte(c), c);
  return { titulo: `Corte ${c.letra}${c.letra}`, pecas: m.pecas, h0: m.h0, h1: m.h1, zMax: m.zMax, niveis: niveisDe(m.alturas), chao: [m.h0 - 0.6, m.h1 + 0.6] };
}

/** Caixa da edificação: paredes que o plano da planta corta (as de altura inteira). */
export function caixaDaEdificacao(geo: Geometria): [number, number, number, number] | null {
  const pts = paredesDe(geo).filter(cortada).flatMap((e) => amostrarPercurso(trechosDe(e)));
  if (!pts.length) return null;
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

/**
 * Posição dos cortes AA (horizontal na planta) e BB (vertical): entre os candidatos (meio da edificação e
 * o centro de cada vão das paredes que o corte atravessa), o que passa por mais vãos, sem correr sobre uma parede.
 */
export function cortesAutomaticos(geo: Geometria): LinhaDeCorte[] {
  const cx = caixaDaEdificacao(geo);
  if (!cx) return [];
  const [x0, y0, x1, y1] = cx;
  const paredes = paredesDe(geo).filter(cortada);
  const r: LinhaDeCorte[] = [];
  // Um dos cortes passa pela escada, ao longo do primeiro lance.
  const escada = geo.elementos.find((e) => e.item === "escada" && e.situacao !== "remover" && e.pontos?.[0]);
  const ge = escada ? geometriaDaEscada(escada.pontos![0], escada.rotacao ?? 0, propsDe(escada)) : null;
  const lance = ge?.seta ?? [];
  const pelaEscada = !ge ? null : ge.forma !== "helicoidal" && lance.length > 1
    ? (Math.abs(lance[1][0] - lance[0][0]) >= Math.abs(lance[1][1] - lance[0][1]) ? { eixo: "x" as const, c: lance[0][1] } : { eixo: "y" as const, c: lance[0][0] })
    : { eixo: "x" as const, c: escada!.pontos![0][1] };
  for (const eixo of ["x", "y"] as const) {
    const ini = eixo === "x" ? y0 : x0, fim = eixo === "x" ? y1 : x1;
    const meio = (ini + fim) / 2;
    const candidatos = [meio];
    const daEscada = pelaEscada?.eixo === eixo ? pelaEscada.c : null;
    if (daEscada != null) candidatos.push(daEscada);
    const vaos: { c: number; r: number }[] = [];
    for (const el of paredes) {
      const segs = segmentos(el);
      for (const v of vaosDe(geo, el.id)) {
        const sg = segs.find((s) => v.posicao >= s.s0 && v.posicao <= s.s1);
        if (!sg) continue;
        const dx = sg.b[0] - sg.a[0], dy = sg.b[1] - sg.a[1], len = Math.hypot(dx, dy) || 1;
        const t = (v.posicao - sg.s0) / (sg.s1 - sg.s0 || 1);
        const c = eixo === "x" ? sg.a[1] + dy * t : sg.a[0] + dx * t;
        const comp = Math.abs(eixo === "x" ? dy : dx) / len;
        if (comp < 0.7) continue; // parede quase paralela ao corte
        vaos.push({ c, r: (v.largura / 2) * comp });
        candidatos.push(c);
      }
    }
    // Eixos das paredes paralelas ao corte: o corte não deve correr sobre elas.
    const paralelas: number[] = [];
    for (const el of paredes) for (const sg of segmentos(el)) {
      const dx = sg.b[0] - sg.a[0], dy = sg.b[1] - sg.a[1];
      if (eixo === "x" ? Math.abs(dy) < 0.05 * Math.abs(dx) : Math.abs(dx) < 0.05 * Math.abs(dy)) paralelas.push(eixo === "x" ? sg.a[1] : sg.a[0]);
    }
    let melhor = meio, nota = -Infinity;
    for (const c of candidatos) {
      if (c <= ini + 0.2 || c >= fim - 0.2) continue;
      if (paralelas.some((p) => Math.abs(p - c) < 0.25)) continue;
      const n = vaos.filter((v) => Math.abs(v.c - c) < v.r).length * 10 - Math.abs(c - meio) / Math.max(1, fim - ini) + (daEscada != null && Math.abs(c - daEscada) < 1e-6 ? 1000 : 0);
      if (n > nota) { nota = n; melhor = c; }
    }
    if (nota === -Infinity) {
      // Nenhum candidato livre: procura uma posição perto do meio longe das paredes paralelas.
      for (let d = 0; d < (fim - ini) / 2; d += 0.1) {
        const c = [meio + d, meio - d].find((x) => !paralelas.some((p) => Math.abs(p - x) < 0.25));
        if (c != null) { melhor = c; break; }
      }
    }
    const a = eixo === "x" ? x0 : y0, b = eixo === "x" ? x1 : y1;
    r.push({ letra: eixo === "x" ? "A" : "B", eixo, pos: Math.round(melhor * 100) / 100, de: a - 1.2, ate: b + 1.2 });
  }
  return r;
}

export function cortesEFachadas(geo: Geometria): { cortes: { linha: LinhaDeCorte; vista: Vista }[]; fachadas: Vista[] } {
  const linhas = cortesAutomaticos(geo);
  return {
    cortes: linhas.map((l) => ({ linha: l, vista: corte(geo, l) })),
    fachadas: linhas.length ? (["frente", "direita", "fundos", "esquerda"] as Lado[]).map((l) => fachada(geo, l)) : [],
  };
}

export const temEdificacao = (geo: Geometria) => paredesDe(geo).some((e) => cortada(e) && itemDoCatalogo(e.item));
