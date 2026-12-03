/**
 * Geometria do modo construção: trechos retos e em arco, percursos, áreas com lados curvos e faces de parede.
 * Funções puras, em metros, usadas no navegador (prévia durante o gesto) e no servidor (valor que vale).
 *
 * Um arco é guardado pela flecha: a distância do meio da corda até a curva, com sinal.
 * Flecha positiva curva para a esquerda de quem anda do primeiro para o segundo ponto; zero é reta.
 */
export type Ponto = [number, number];
export type Trecho = { a: Ponto; b: Ponto; flecha: number };

const EPS = 1e-9;
const sub = (p: Ponto, q: Ponto): Ponto => [p[0] - q[0], p[1] - q[1]];
const len = (v: Ponto) => Math.hypot(v[0], v[1]);
export const distancia = (p: Ponto, q: Ponto) => len(sub(p, q));

/** Trechos de um percurso; fechado liga o último ponto ao primeiro. */
export function trechos(pontos: Ponto[], flechas: number[] = [], fechado = false): Trecho[] {
  const n = pontos.length;
  const t: Trecho[] = [];
  const total = fechado ? n : n - 1;
  for (let i = 0; i < total; i++) t.push({ a: pontos[i], b: pontos[(i + 1) % n], flecha: flechas[i] ?? 0 });
  return t;
}

export type Arco = { centro: Ponto; raio: number; angulo: number; inicio: number; sentido: 1 | -1 };

/** Centro, raio e ângulo central do arco; null quando o trecho é reto. */
export function arcoDoTrecho(t: Trecho): Arco | null {
  const c = distancia(t.a, t.b);
  const s = t.flecha;
  if (Math.abs(s) < 1e-6 || c < EPS) return null;
  const raio = (c * c / 4 + s * s) / (2 * Math.abs(s));
  const angulo = 4 * Math.atan((2 * Math.abs(s)) / c);
  const meio: Ponto = [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2];
  const n: Ponto = [-(t.b[1] - t.a[1]) / c, (t.b[0] - t.a[0]) / c]; // normal à esquerda
  const pico: Ponto = [meio[0] + n[0] * s, meio[1] + n[1] * s];
  const centro: Ponto = [pico[0] - n[0] * Math.sign(s) * raio, pico[1] - n[1] * Math.sign(s) * raio];
  const inicio = Math.atan2(t.a[1] - centro[1], t.a[0] - centro[0]);
  // Flecha à esquerda: do início ao fim o arco gira no sentido horário em coordenadas matemáticas.
  return { centro, raio, angulo, inicio, sentido: s > 0 ? -1 : 1 };
}

/** Comprimento desenvolvido do trecho (no eixo). */
export function comprimentoTrecho(t: Trecho): number {
  const arco = arcoDoTrecho(t);
  return arco ? arco.raio * arco.angulo : distancia(t.a, t.b);
}

/**
 * Comprimento de uma face de parede afastada meia espessura do eixo.
 * Face A fica à esquerda do sentido do desenho; num arco, a face do lado de fora é mais longa.
 */
export function comprimentoFace(t: Trecho, espessura: number, face: "A" | "B"): number {
  const arco = arcoDoTrecho(t);
  if (!arco) return distancia(t.a, t.b);
  const lado = (face === "A" ? 1 : -1) * Math.sign(t.flecha);
  return Math.max(0, arco.raio + lado * espessura / 2) * arco.angulo;
}

export const comprimento = (ts: Trecho[]) => ts.reduce((s, t) => s + comprimentoTrecho(t), 0);
export const comprimentoReto = (ts: Trecho[]) => ts.filter((t) => !arcoDoTrecho(t)).reduce((s, t) => s + comprimentoTrecho(t), 0);
export const comprimentoCurvo = (ts: Trecho[]) => ts.filter((t) => arcoDoTrecho(t)).reduce((s, t) => s + comprimentoTrecho(t), 0);

/** Área de um contorno fechado, somando ou tirando o segmento circular de cada lado curvo. */
export function area(ts: Trecho[]): number {
  if (ts.length < 2) return 0;
  let s = 0;
  for (const t of ts) {
    s += (t.a[0] * t.b[1] - t.b[0] * t.a[1]) / 2;
    const arco = arcoDoTrecho(t);
    if (arco) s += -Math.sign(t.flecha) * (arco.raio * arco.raio / 2) * (arco.angulo - Math.sin(arco.angulo));
  }
  return Math.abs(s);
}

/** Pontos ao longo do trecho, para desenhar e para localizar. Retas devolvem só as pontas. */
export function amostrar(t: Trecho, passos = 24): Ponto[] {
  const arco = arcoDoTrecho(t);
  if (!arco) return [t.a, t.b];
  const n = Math.max(4, Math.ceil(passos * arco.angulo / Math.PI));
  const pts: Ponto[] = [];
  for (let i = 0; i <= n; i++) {
    const ang = arco.inicio + arco.sentido * arco.angulo * (i / n);
    pts.push([arco.centro[0] + arco.raio * Math.cos(ang), arco.centro[1] + arco.raio * Math.sin(ang)]);
  }
  pts[0] = t.a; pts[pts.length - 1] = t.b;
  return pts;
}

export function amostrarPercurso(ts: Trecho[]): Ponto[] {
  const pts: Ponto[] = [];
  ts.forEach((t, i) => { const p = amostrar(t); pts.push(...(i === 0 ? p : p.slice(1))); });
  return pts;
}

/** Ponto do percurso mais próximo de p: posição ao longo do percurso, distância e direção da tangente. */
export function maisProximo(ts: Trecho[], p: Ponto): { posicao: number; distancia: number; ponto: Ponto; tangente: Ponto; lado: 1 | -1 } | null {
  let melhor: ReturnType<typeof maisProximo> = null;
  let acumulado = 0;
  for (const t of ts) {
    const pts = amostrar(t, 64);
    const lt = comprimentoTrecho(t);
    let bruto = 0;
    const brutos: number[] = [0];
    for (let i = 1; i < pts.length; i++) { bruto += distancia(pts[i - 1], pts[i]); brutos.push(bruto); }
    const escala = bruto > EPS ? lt / bruto : 1;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const ab = sub(b, a), l2 = ab[0] ** 2 + ab[1] ** 2;
      const u = l2 < EPS ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2));
      const q: Ponto = [a[0] + ab[0] * u, a[1] + ab[1] * u];
      const d = distancia(p, q);
      if (!melhor || d < melhor.distancia) {
        const l = Math.sqrt(l2) || 1;
        const tangente: Ponto = [ab[0] / l, ab[1] / l];
        const cruz = tangente[0] * (p[1] - q[1]) - tangente[1] * (p[0] - q[0]);
        melhor = { posicao: acumulado + (brutos[i - 1] + Math.sqrt(l2) * u) * escala, distancia: d, ponto: q, tangente, lado: cruz >= 0 ? 1 : -1 };
      }
    }
    acumulado += lt;
  }
  return melhor;
}

/** Ponto e tangente numa posição (em metros) ao longo do percurso. */
export function pontoNaPosicao(ts: Trecho[], posicao: number): { ponto: Ponto; tangente: Ponto } | null {
  let resto = posicao;
  for (const t of ts) {
    const lt = comprimentoTrecho(t);
    if (resto <= lt + EPS || t === ts[ts.length - 1]) {
      const pts = amostrar(t, 64);
      let bruto = 0;
      for (let i = 1; i < pts.length; i++) bruto += distancia(pts[i - 1], pts[i]);
      let alvo = Math.max(0, Math.min(lt, resto)) * (bruto / (lt || 1));
      for (let i = 1; i < pts.length; i++) {
        const d = distancia(pts[i - 1], pts[i]);
        if (alvo <= d + EPS || i === pts.length - 1) {
          const u = d < EPS ? 0 : Math.min(1, alvo / d);
          const ab = sub(pts[i], pts[i - 1]);
          const l = len(ab) || 1;
          return { ponto: [pts[i - 1][0] + ab[0] * u, pts[i - 1][1] + ab[1] * u], tangente: [ab[0] / l, ab[1] / l] };
        }
        alvo -= d;
      }
    }
    resto -= lt;
  }
  return null;
}

/** Ponto dentro de um contorno fechado (curvas amostradas). */
export function dentro(ts: Trecho[], p: Ponto): boolean {
  const pts = amostrarPercurso(ts);
  let ok = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + EPS) + xi) ok = !ok;
  }
  return ok;
}

/** Centro aproximado de um contorno (média dos pontos amostrados). */
export function centro(ts: Trecho[]): Ponto {
  const pts = amostrarPercurso(ts);
  const s = pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1]] as Ponto, [0, 0] as Ponto);
  return [s[0] / pts.length, s[1] / pts.length];
}

/**
 * Flecha que faz o arco de a até b passar pelo ponto p (o cursor).
 * Usada no gesto do arco: as pontas ficam fixas e o cursor dá a curvatura.
 */
export function flechaPeloPonto(a: Ponto, b: Ponto, p: Ponto): number {
  const c = distancia(a, b);
  if (c < EPS) return 0;
  const n: Ponto = [-(b[1] - a[1]) / c, (b[0] - a[0]) / c];
  const meio: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const h = (p[0] - meio[0]) * n[0] + (p[1] - meio[1]) * n[1];
  return Math.abs(h) < 0.02 ? 0 : h;
}

/** Flecha de um arco com o raio dado (o menor arco); o sinal indica o lado. */
export function flechaPeloRaio(a: Ponto, b: Ponto, raio: number, lado: number): number {
  const c = distancia(a, b);
  if (raio < c / 2) raio = c / 2;
  return Math.sign(lado || 1) * (raio - Math.sqrt(Math.max(0, raio * raio - c * c / 4)));
}

/** Arredonda para a grade (em metros). */
export const naGrade = (v: number, passo: number) => Math.round(v / passo) * passo;

/** Arredonda uma medida para guardar: milímetro. */
export const mm = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Área fechada pelas paredes em volta de p: percorre o grafo dos eixos (com arcos) e devolve
 * o menor contorno que contém o ponto, no sentido anti-horário. Pontas a menos de 1 cm se juntam,
 * e uma ponta que cai no meio de um trecho reto divide esse trecho (encontro em T).
 */
export function areaFechada(percursos: Trecho[][], p: Ponto): { pontos: Ponto[]; flechas: number[] } | null {
  const chave = (q: Ponto) => `${Math.round(q[0] * 100)}:${Math.round(q[1] * 100)}`;
  const vertices = new Map<string, Ponto>();
  for (const ts of percursos) for (const t of ts) { if (!vertices.has(chave(t.a))) vertices.set(chave(t.a), t.a); if (!vertices.has(chave(t.b))) vertices.set(chave(t.b), t.b); }
  // Divide trechos retos onde outra ponta encosta.
  const todos: Trecho[] = [];
  for (const ts of percursos) for (const t of ts) {
    if (Math.abs(t.flecha) >= 1e-6) { todos.push(t); continue; }
    const L = distancia(t.a, t.b);
    if (L < 0.01) continue;
    const d: Ponto = [(t.b[0] - t.a[0]) / L, (t.b[1] - t.a[1]) / L];
    const cortes = [...vertices.values()].map((v) => ({ v, s: (v[0] - t.a[0]) * d[0] + (v[1] - t.a[1]) * d[1], f: Math.abs((v[0] - t.a[0]) * d[1] - (v[1] - t.a[1]) * d[0]) }))
      .filter((x) => x.f < 0.01 && x.s > 0.01 && x.s < L - 0.01).sort((x, y) => x.s - y.s).map((x) => x.v);
    let ini = t.a;
    for (const c of cortes) { todos.push({ a: ini, b: c, flecha: 0 }); ini = c; }
    todos.push({ a: ini, b: t.b, flecha: 0 });
  }
  type Meia = { de: string; para: string; a: Ponto; b: Ponto; flecha: number; saida: number; chegada: number; usada: boolean };
  const meias: Meia[] = [];
  const rumo = (a: Ponto, b: Ponto, s: number) => {
    const alfa = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const arco = arcoDoTrecho({ a, b, flecha: s });
    const giro = arco ? -Math.sign(s) * arco.angulo : 0;
    return { saida: alfa - giro / 2, chegada: alfa + giro / 2 };
  };
  const vistos = new Set<string>();
  for (const t of todos) {
    const ka = chave(t.a), kb = chave(t.b);
    if (ka === kb) continue;
    const id = [ka, kb].sort().join("|") + `|${Math.abs(t.flecha).toFixed(3)}`;
    if (vistos.has(id)) continue;
    vistos.add(id);
    const a = vertices.get(ka)!, b = vertices.get(kb)!;
    meias.push({ de: ka, para: kb, a, b, flecha: t.flecha, ...rumo(a, b, t.flecha), usada: false });
    meias.push({ de: kb, para: ka, a: b, b: a, flecha: -t.flecha, ...rumo(b, a, -t.flecha), usada: false });
  }
  const saindo = new Map<string, Meia[]>();
  for (const m of meias) (saindo.get(m.de) ?? saindo.set(m.de, []).get(m.de)!).push(m);
  const norm = (x: number) => { let y = x % (2 * Math.PI); if (y < 0) y += 2 * Math.PI; return y; };
  let melhor: { pontos: Ponto[]; flechas: number[]; area: number } | null = null;
  for (const m0 of meias) {
    if (m0.usada) continue;
    const ciclo: Meia[] = [];
    let m: Meia | undefined = m0;
    while (m && !m.usada && ciclo.length < 500) {
      m.usada = true;
      ciclo.push(m);
      const volta: number = m.chegada + Math.PI;
      const opcoes: Meia[] = (saindo.get(m.para) ?? []).filter((x) => !(x.para === m!.de && Math.abs(x.flecha + m!.flecha) < 1e-6) || (saindo.get(m!.para) ?? []).length === 1);
      opcoes.sort((x, y) => norm(x.saida - volta) - norm(y.saida - volta));
      m = opcoes.find((x) => norm(x.saida - volta) > 1e-6) ?? opcoes[0];
    }
    if (!m || m !== m0 || ciclo.length < 2) continue;
    const ts = ciclo.map((c) => ({ a: c.a, b: c.b, flecha: c.flecha }));
    if (!dentro(ts, p)) continue;
    const a = area(ts);
    if (a < 0.01) continue;
    if (!melhor || a < melhor.area) melhor = { pontos: ts.map((t) => t.a), flechas: ts.map((t) => t.flecha), area: a };
  }
  if (!melhor) return null;
  // Sentido anti-horário.
  let s = 0;
  const n = melhor.pontos.length;
  for (let i = 0; i < n; i++) { const a = melhor.pontos[i], b = melhor.pontos[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }
  if (s < 0) {
    const pontos = [melhor.pontos[0], ...melhor.pontos.slice(1).reverse()];
    const flechas = melhor.flechas.slice().reverse().map((f) => -f);
    return { pontos, flechas };
  }
  return { pontos: melhor.pontos, flechas: melhor.flechas };
}

export type GuiaDeAlinhamento = { p: Ponto; tipo: "perpendicular" | "retangulo" | "quadrado" | "eixo" | "pontas"; origem: Ponto; fechar?: Ponto; refs?: Ponto[] };

/**
 * Alinha o ponto com pontas de outras peças (mesmo x ou mesmo y), como as guias de objeto dos programas de CAD.
 * `travado` é o eixo que não pode mudar (o da direção em que a parede está sendo puxada).
 * Devolve o ponto ajustado e as pontas de referência, para a tela mostrar com quem ele está alinhado.
 */
export function alinharComPontas(p: Ponto, pontos: Ponto[], tolerancia: number, travado?: 0 | 1): { p: Ponto; refs: Ponto[] } | null {
  const q: Ponto = [p[0], p[1]];
  const refs: Ponto[] = [];
  for (const eixo of [0, 1] as const) {
    if (eixo === travado) continue;
    const outro = eixo === 0 ? 1 : 0;
    let melhor: Ponto | null = null, md = tolerancia;
    for (const r of pontos) {
      const d = Math.abs(p[eixo] - r[eixo]);
      // A referência precisa estar afastada no outro sentido: senão é a própria ponta, não um alinhamento.
      if (d < md && Math.abs(r[outro] - p[outro]) > 0.05) { md = d; melhor = r; }
    }
    if (melhor) { q[eixo] = melhor[eixo]; refs.push(melhor); }
  }
  return refs.length ? { p: q, refs } : null;
}

/** Sugestões em metros, com tolerância fornecida pelo zoom da tela. */
export function guiaOrtogonal(p: Ponto, pontos: Ponto[], tolerancia: number): GuiaDeAlinhamento | null {
  if (pontos.length < 2) return null;
  const a = pontos[pontos.length - 2], b = pontos[pontos.length - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], lado = Math.hypot(dx, dy);
  if (lado <= 0.05) return null;
  const nx = -dy / lado, ny = dx / lado;
  const comprimento = (p[0] - b[0]) * nx + (p[1] - b[1]) * ny;
  const reto: Ponto = [b[0] + nx * comprimento, b[1] + ny * comprimento];
  if (pontos.length === 3) {
    const [inicio, canto, ultimo] = pontos;
    const ux = canto[0] - inicio[0], uy = canto[1] - inicio[1];
    const primeira = Math.hypot(ux, uy);
    const perpendicular = Math.abs(ux * dx + uy * dy) <= 1e-8 * primeira * lado;
    const quarto: Ponto = [inicio[0] + dx, inicio[1] + dy];
    if (primeira > 0.05 && perpendicular && distancia(p, quarto) <= tolerancia) {
      return { p: quarto, tipo: Math.abs(primeira - lado) < 1e-7 ? "quadrado" : "retangulo", origem: ultimo, fechar: inicio };
    }
  }
  if (Math.abs(comprimento) < 0.05 || distancia(p, reto) > Math.min(tolerancia, Math.abs(comprimento) * 0.08)) return null;
  if (pontos.length === 2 && Math.abs(Math.abs(comprimento) - lado) <= Math.min(tolerancia * 0.5, lado * 0.03)) {
    const ladoIgual = lado * Math.sign(comprimento);
    return { p: [b[0] + nx * ladoIgual, b[1] + ny * ladoIgual], tipo: "quadrado", origem: b };
  }
  return { p: reto, tipo: "perpendicular", origem: b };
}

export function guiaDoQuadrado(p: Ponto, inicio: Ponto, tolerancia: number): GuiaDeAlinhamento | null {
  const dx = p[0] - inicio[0], dy = p[1] - inicio[1];
  const lado = Math.max(Math.abs(dx), Math.abs(dy));
  if (lado <= 0.05 || Math.abs(Math.abs(dx) - Math.abs(dy)) > Math.min(tolerancia, lado * 0.06)) return null;
  return { p: [inicio[0] + Math.sign(dx) * lado, inicio[1] + Math.sign(dy) * lado], tipo: "quadrado", origem: inicio };
}

/** Subtrai intervalos de um trecho, aceitando vãos sobrepostos ou fora de alcance. */
export function faixasLivres(inicio: number, fim: number, recortes: [number, number][]): [number, number][] {
  if (fim <= inicio) return [];
  const livres: [number, number][] = [];
  let cursor = inicio;
  for (const [a, b] of [...recortes].sort((x, y) => x[0] - y[0])) {
    if (b <= cursor || a >= fim || b <= a) continue;
    if (a > cursor) livres.push([cursor, a]);
    cursor = Math.min(fim, b);
  }
  if (cursor < fim) livres.push([cursor, fim]);
  return livres;
}

/** Valida um contorno fechado usando a mesma aproximação usada para desenhar arcos. */
export function contornoValido(ts: Trecho[]): boolean {
  if (ts.length < 3 || area(ts) <= 1e-6) return false;
  const pontos = amostrarPercurso(ts);
  const fim = pontos.length - 1;
  const eps = 1e-8;
  const lado = (a: Ponto, b: Ponto, p: Ponto) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const faixa = (a: number, b: number, c: number, d: number) => Math.max(Math.min(a, b), Math.min(c, d)) <= Math.min(Math.max(a, b), Math.max(c, d)) + eps;
  for (let i = 0; i < fim; i++) {
    const a = pontos[i], b = pontos[i + 1];
    if (distancia(a, b) <= eps) return false;
    for (let j = i + 2; j < fim; j++) {
      if (i === 0 && j === fim - 1) continue;
      const c = pontos[j], d = pontos[j + 1];
      if (!faixa(a[0], b[0], c[0], d[0]) || !faixa(a[1], b[1], c[1], d[1])) continue;
      const opostos = (x: number, y: number) => !((x > eps && y > eps) || (x < -eps && y < -eps));
      if (opostos(lado(a, b, c), lado(a, b, d)) && opostos(lado(c, d, a), lado(c, d, b))) return false;
    }
  }
  return true;
}
