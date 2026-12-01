/**
 * Regras de representação da planta baixa (NBR 6492:2021 e prática de escritório).
 *
 * - Plano de corte horizontal a 1,50 m (NBR 6492, 4.1.2): o que passa dessa altura é cortado
 *   (traço grosso e hachura); o que fica abaixo aparece em vista (traço médio); o que fica acima
 *   aparece em projeção (tracejado).
 * - Esquadrias identificadas por código (P1, J1, PT1) com largura × altura e, nas janelas, o peitoril.
 * - Ambientes com nome, área e acabamento do piso.
 * - Cotas externas encadeadas: parciais (vãos e paredes) e total, com traço oblíquo nas extremidades.
 *
 * Funções puras, usadas pela tela, pela impressão e pelos testes.
 */
import { itemDoCatalogo } from "./catalogo";
import { amostrarPercurso, arcoDoTrecho, comprimento, dentro, distancia, maisProximo, pontoNaPosicao, type Ponto, type Trecho } from "./geometria";
import { n2, propsDe, trechosDe, vaosDe, type Elemento, type Geometria } from "./quantitativos";

export const ALTURA_DO_CORTE = 1.5;

const num = (v: number | string | undefined, padrao = 0) => {
  const x = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? x : padrao;
};

export const espessuraDe = (el: Elemento) => (el.item === "cerca" ? 0.05 : el.item === "guia" ? 0.15 : num(propsDe(el).espessura, 0.15));
export const alturaDe = (el: Elemento) => num(propsDe(el).altura, el.item === "muro" ? 2 : 2.8);

/** Parede ou muro que o plano de corte atravessa (desenhado cortado, com hachura). */
export const cortada = (el: Elemento) => (el.item === "parede" || el.item === "muro") && alturaDe(el) > ALTURA_DO_CORTE;
/** Mureta, peitoril de varanda, muro baixo: fica abaixo do corte e aparece em vista. */
export const baixa = (el: Elemento) => (el.item === "parede" || el.item === "muro") && alturaDe(el) <= ALTURA_DO_CORTE;

/** Para cada parede aberta, se cada ponta encosta em outra parede (para fechar o canto sem degrau). */
export function pontasLigadas(geo: Geometria): Map<string, [boolean, boolean]> {
  const paredes = geo.elementos.filter((e) => (e.item === "parede" || e.item === "muro") && e.pontos?.length);
  const r = new Map<string, [boolean, boolean]>();
  for (const e of paredes) {
    if (e.fechado || !e.pontos) continue;
    const pts = e.pontos;
    const toca = (p: Ponto) => paredes.some((o) => {
      if (o.id === e.id) return false;
      const m = maisProximo(trechosDe(o), p);
      return !!m && m.distancia <= espessuraDe(o) / 2 + 0.02;
    });
    r.set(e.id, [toca(pts[0]), toca(pts[pts.length - 1])]);
  }
  return r;
}

/** Percurso amostrado com as pontas prolongadas ao longo da tangente. */
export function percursoProlongado(ts: Trecho[], ini: number, fim: number): Ponto[] {
  const pts = amostrarPercurso(ts);
  if (pts.length < 2) return pts;
  const L = comprimento(ts);
  const a = pontoNaPosicao(ts, 0), b = pontoNaPosicao(ts, L);
  if (a && ini) pts[0] = [a.ponto[0] - a.tangente[0] * ini, a.ponto[1] - a.tangente[1] * ini];
  if (b && fim) pts[pts.length - 1] = [b.ponto[0] + b.tangente[0] * fim, b.ponto[1] + b.tangente[1] * fim];
  return pts;
}

/** Desloca um percurso para um dos lados (positivo = lado esquerdo do sentido do desenho, face A). */
export function deslocar(ts: Trecho[], d: number, intervalo?: [number, number], passo = 0.1): Ponto[] {
  const pts: Ponto[] = [];
  const L = comprimento(ts);
  const [i0, i1] = intervalo ?? [0, L];
  const n = Math.min(400, Math.max(1, Math.ceil((i1 - i0) / passo)));
  for (let i = 0; i <= n; i++) {
    const r = pontoNaPosicao(ts, i0 + ((i1 - i0) * i) / n);
    if (r) pts.push([r.ponto[0] - r.tangente[1] * d, r.ponto[1] + r.tangente[0] * d]);
  }
  return pts;
}

// ------------------------------------------------------------------ esquadrias
export type Esquadria = { el: Elemento; codigo: string; rotulo: string; tipo: "porta" | "janela" | "portao"; largura: number; altura: number; peitoril: number; abertura: string; quantidade: number };

const ROTULO_ABERTURA: Record<string, string> = {
  abrir: "de abrir", correr: "de correr", basculante: "basculante", maximar: "maxim-ar",
};
export const descricaoAbertura = (a: string) => ROTULO_ABERTURA[a] ?? a;

/** Numera portas (P), janelas (J) e portões (PT): mesmo tipo e mesmas medidas, mesmo código. */
export function esquadrias(geo: Geometria): Esquadria[] {
  const lista = geo.elementos.filter((e) => ["porta", "janela", "portao"].includes(e.item) && e.situacao !== "remover");
  const posicao = (e: Elemento): Ponto => {
    const host = geo.elementos.find((x) => x.id === e.hospedeiro);
    const r = host ? pontoNaPosicao(trechosDe(host), e.posicao ?? 0) : null;
    return r?.ponto ?? e.pontos?.[0] ?? [0, 0];
  };
  // Ordem de leitura da planta: de cima para baixo, da esquerda para a direita.
  const ordenada = [...lista].sort((a, b) => { const pa = posicao(a), pb = posicao(b); return Math.abs(pa[1] - pb[1]) > 0.5 ? pa[1] - pb[1] : pa[0] - pb[0]; });
  const prefixo = { porta: "P", janela: "J", portao: "PT" } as const;
  const codigos = new Map<string, string>();
  const contagem = { porta: 0, janela: 0, portao: 0 };
  const quantos = new Map<string, number>();
  const chaves = ordenada.map((e) => {
    const p = propsDe(e);
    const tipo = e.item as Esquadria["tipo"];
    const largura = num(p.largura, 0.8), altura = num(p.altura, 2.1), peitoril = tipo === "janela" ? num(p.peitoril, 1) : 0;
    const abertura = String(p.abertura ?? (tipo === "janela" ? "correr" : "abrir"));
    const chave = `${tipo}|${largura.toFixed(2)}|${altura.toFixed(2)}|${peitoril.toFixed(2)}|${abertura}|${e.situacao}`;
    if (!codigos.has(chave)) codigos.set(chave, `${prefixo[tipo]}${++contagem[tipo]}`);
    quantos.set(chave, (quantos.get(chave) ?? 0) + 1);
    return { e, tipo, largura, altura, peitoril, abertura, chave };
  });
  return chaves.map(({ e, tipo, largura, altura, peitoril, abertura, chave }) => ({
    el: e, codigo: codigos.get(chave)!, tipo, largura, altura, peitoril, abertura, quantidade: quantos.get(chave)!,
    rotulo: tipo === "janela" ? `${n2(largura)}×${n2(altura)}/${n2(peitoril)}` : `${n2(largura)}×${n2(altura)}`,
  }));
}

/** Quadro de esquadrias: uma linha por código. */
export function quadroDeEsquadrias(geo: Geometria) {
  const vistos = new Map<string, Esquadria>();
  for (const e of esquadrias(geo)) if (!vistos.has(e.codigo)) vistos.set(e.codigo, e);
  const ordem = { porta: 0, portao: 1, janela: 2 };
  return [...vistos.values()].sort((a, b) => ordem[a.tipo] - ordem[b.tipo] || Number(a.codigo.replace(/\D/g, "")) - Number(b.codigo.replace(/\D/g, "")));
}

// ------------------------------------------------------------------ ambientes
/** Ponto dentro da área mais afastado das bordas, para o nome do ambiente não cair em cima de parede. */
export function pontoDoRotulo(ts: Trecho[], evitar?: [number, number, number, number]): Ponto {
  const pts = amostrarPercurso(ts);
  if (!pts.length) return [0, 0];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const borda = (p: Ponto) => {
    let m = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
      m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
    }
    return m;
  };
  let melhor: Ponto = [(x0 + x1) / 2, (y0 + y1) / 2], md = dentro(ts, melhor) ? borda(melhor) : -1;
  const N = 14;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const p: Ponto = [x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N];
    if (!dentro(ts, p)) continue;
    // Prefere o centro: pequena penalidade pela distância ao meio.
    const d = borda(p) - 0.04 * distancia(p, [(x0 + x1) / 2, (y0 + y1) / 2]);
    if (d > md) { md = d; melhor = p; }
  }
  if (!evitar) return melhor;
  // Áreas externas (calçada, canteiro): afasta o rótulo da edificação, onde passam as cotas.
  const [ex0, ey0, ex1, ey1] = evitar;
  const fora = (p: Ponto) => Math.hypot(Math.max(ex0 - p[0], 0, p[0] - ex1), Math.max(ey0 - p[1], 0, p[1] - ey1));
  let alvo = melhor, ma = borda(melhor) >= 0.3 ? fora(melhor) : -1;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const p: Ponto = [x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N];
    if (!dentro(ts, p) || borda(p) < 0.3) continue;
    const d = Math.min(fora(p), 2.5) - 0.02 * distancia(p, [(x0 + x1) / 2, (y0 + y1) / 2]);
    if (d > ma) { ma = d; alvo = p; }
  }
  return alvo;
}

/** Largura × comprimento quando o ambiente é retangular e alinhado aos eixos (o recuo já descontado). */
export function dimensoesDoRetangulo(el: Elemento): [number, number] | null {
  const ts = trechosDe(el);
  if (ts.length !== 4 || ts.some((t) => arcoDoTrecho(t))) return null;
  const pts = el.pontos!;
  const xs = [...new Set(pts.map((p) => Math.round(p[0] * 1000)))], ys = [...new Set(pts.map((p) => Math.round(p[1] * 1000)))];
  if (xs.length !== 2 || ys.length !== 2) return null;
  const r = el.recuo ?? 0;
  const w = Math.abs(xs[1] - xs[0]) / 1000 - 2 * r, h = Math.abs(ys[1] - ys[0]) / 1000 - 2 * r;
  return w > 0 && h > 0 ? [w, h] : null;
}

// ------------------------------------------------------------------ cotas externas
export type Lado = "N" | "S" | "L" | "O";
/** Linha de cota encadeada: posições ao longo do eixo (x para N/S, y para L/O) e a coordenada da face externa. */
export type Cadeia = { lado: Lado; nivel: number; marcas: number[]; face: number };

/**
 * Cotas externas como em prancha: em cada lado da edificação, uma linha com vãos e paredes
 * (parciais) e outra com a medida total. Usa as paredes cortadas retas e alinhadas aos eixos.
 */
export function cotasExternas(geo: Geometria): Cadeia[] {
  const paredes = geo.elementos.filter((e) => cortada(e) && e.situacao !== "remover" && e.pontos?.length);
  if (!paredes.length) return [];
  type Seg = { el: Elemento; t: Trecho; inicio: number; e: number; horizontal: boolean; fixo: number; de: number; ate: number };
  const segs: Seg[] = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const el of paredes) {
    const e = espessuraDe(el);
    let pos = 0;
    for (const t of trechosDe(el)) {
      const L = distancia(t.a, t.b);
      for (const p of amostrarPercurso([t])) {
        x0 = Math.min(x0, p[0] - e / 2); x1 = Math.max(x1, p[0] + e / 2);
        y0 = Math.min(y0, p[1] - e / 2); y1 = Math.max(y1, p[1] + e / 2);
      }
      if (!arcoDoTrecho(t) && L > 0.01) {
        const horizontal = Math.abs(t.a[1] - t.b[1]) < 0.005, vertical = Math.abs(t.a[0] - t.b[0]) < 0.005;
        if (horizontal || vertical) {
          const i = horizontal ? 0 : 1;
          segs.push({ el, t, inicio: pos, e, horizontal, fixo: horizontal ? t.a[1] : t.a[0], de: Math.min(t.a[i], t.b[i]), ate: Math.max(t.a[i], t.b[i]) });
        }
      }
      pos += arcoDoTrecho(t) ? arcoDoTrecho(t)!.raio * arcoDoTrecho(t)!.angulo : L;
    }
  }
  const cadeias: Cadeia[] = [];
  const lados: { lado: Lado; horizontal: boolean; face: number; sinal: 1 | -1 }[] = [
    { lado: "N", horizontal: true, face: y0, sinal: 1 }, { lado: "S", horizontal: true, face: y1, sinal: -1 },
    { lado: "O", horizontal: false, face: x0, sinal: 1 }, { lado: "L", horizontal: false, face: x1, sinal: -1 },
  ];
  for (const l of lados) {
    const fachada = segs.filter((s) => s.horizontal === l.horizontal && Math.abs(s.fixo - s.e / 2 * l.sinal - l.face) < 0.03);
    const total: [number, number] = l.horizontal ? [x0, x1] : [y0, y1];
    const marcas = new Set<number>([total[0], total[1]].map((v) => Math.round(v * 1000) / 1000));
    for (const s of fachada) {
      // Vãos de portas e janelas nessa parede.
      for (const v of vaosDe(geo, s.el.id)) {
        const L = distancia(s.t.a, s.t.b);
        const rel = v.posicao - s.inicio;
        if (rel < -0.01 || rel > L + 0.01) continue;
        const i = l.horizontal ? 0 : 1;
        const dir = Math.sign(s.t.b[i] - s.t.a[i]) || 1;
        const c = s.t.a[i] + dir * rel;
        marcas.add(Math.round((c - v.largura / 2) * 1000) / 1000);
        marcas.add(Math.round((c + v.largura / 2) * 1000) / 1000);
      }
      // Paredes internas que chegam na fachada: as duas faces.
      for (const o of segs) {
        if (o.horizontal === l.horizontal || o.el.id === s.el.id && o.t === s.t) continue;
        const toca = Math.abs(o.de - s.fixo) < s.e / 2 + 0.02 || Math.abs(o.ate - s.fixo) < s.e / 2 + 0.02;
        if (!toca || o.fixo < s.de - 0.01 || o.fixo > s.ate + 0.01) continue;
        if (Math.abs(o.fixo - total[0]) < o.e || Math.abs(o.fixo - total[1]) < o.e) continue;
        marcas.add(Math.round((o.fixo - o.e / 2) * 1000) / 1000);
        marcas.add(Math.round((o.fixo + o.e / 2) * 1000) / 1000);
      }
    }
    const lista = [...marcas].filter((v) => v >= total[0] - 0.001 && v <= total[1] + 0.001).sort((a, b) => a - b);
    if (lista.length > 2) cadeias.push({ lado: l.lado, nivel: 0, marcas: lista, face: l.face });
    cadeias.push({ lado: l.lado, nivel: lista.length > 2 ? 1 : 0, marcas: [total[0], total[1]], face: l.face });
  }
  // Só um par de lados com total, para não repetir cota (NBR 6492: evitar cotas repetidas).
  return cadeias.filter((c) => !((c.lado === "S" || c.lado === "L") && c.marcas.length === 2 && cadeias.some((o) => o.lado === (c.lado === "S" ? "N" : "O") && o.marcas.length === 2)));
}

// ------------------------------------------------------------------ escala
const ESCALAS = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 2000];
/** Escala aproximada da tela (96 dpi) e a escala usual mais próxima. */
export function escalaDaTela(pxPorMetro: number): { real: number; usual: number } {
  const real = 1000 / (pxPorMetro * (25.4 / 96));
  const usual = ESCALAS.reduce((m, e) => (Math.abs(Math.log(e / real)) < Math.abs(Math.log(m / real)) ? e : m), ESCALAS[0]);
  return { real, usual };
}
/** Escala usual que faz a planta caber numa área de papel (mm). */
export function escalaQueCabe(larguraM: number, alturaM: number, papelL: number, papelA: number) {
  return ESCALAS.find((e) => (larguraM * 1000) / e <= papelL && (alturaM * 1000) / e <= papelA) ?? 2000;
}

/** Quadro de áreas: ambientes com área e perímetro. */
export function ambientes(geo: Geometria) {
  return geo.elementos.filter((e) => e.item === "piso" && e.situacao !== "remover").map((e, i) => ({ el: e, nome: e.nome ?? `Ambiente ${i + 1}` }));
}

export const desenhoDe = (el: Elemento) => itemDoCatalogo(el.item)?.desenho;
