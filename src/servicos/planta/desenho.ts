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
import { amostrar, amostrarPercurso, arcoDoTrecho, comprimento, comprimentoTrecho, dentro, distancia, maisProximo, pontoNaPosicao, type Ponto, type Trecho } from "./geometria";
import { espessuraReal, n2, propsDe, trechosDe, vaosDe, type Elemento, type Geometria } from "./quantitativos";

export const ALTURA_DO_CORTE = 1.5;

const num = (v: number | string | undefined, padrao = 0) => {
  const x = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? x : padrao;
};

export const espessuraDe = (el: Elemento) => (el.item === "cerca" ? 0.05 : el.item === "guia" ? 0.15 : espessuraReal(el.item, propsDe(el)));
export const alturaDe = (el: Elemento) => num(propsDe(el).altura, el.item === "muro" ? 2 : 2.8);

/** Parede ou muro que o plano de corte atravessa (desenhado cortado, com hachura). */
export const cortada = (el: Elemento) => (el.item === "parede" || el.item === "muro") && alturaDe(el) > ALTURA_DO_CORTE;
/** Mureta, peitoril de varanda, muro baixo: fica abaixo do corte e aparece em vista. */
export const baixa = (el: Elemento) => (el.item === "parede" || el.item === "muro") && alturaDe(el) <= ALTURA_DO_CORTE;

/** Contorno fechado: marcado assim ou desenhado voltando ao ponto de partida. */
export const ehFechado = (e: Elemento) => {
  if (e.fechado) return true;
  const p = e.pontos;
  return !!p && p.length > 2 && Math.hypot(p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1]) < 0.01;
};

/** Para cada parede aberta, se cada ponta encosta em outra parede (para fechar o canto sem degrau). */
export function pontasLigadas(geo: Geometria): Map<string, [boolean, boolean]> {
  const paredes = geo.elementos.filter((e) => (e.item === "parede" || e.item === "muro") && e.pontos?.length);
  const r = new Map<string, [boolean, boolean]>();
  for (const e of paredes) {
    if (ehFechado(e) || !e.pontos) continue;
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

/**
 * Quanto cada ponta de parede aberta avança (+) ou recua (−) no 3D para o encontro ficar como na obra:
 * no canto em L uma parede passa até a face externa da outra e a outra encosta nela (junta de topo);
 * no encontro em T a parede encosta na face da que continua. Assim nenhuma peça entra na outra e não
 * sobra face no mesmo plano (topo, cabeça da parede), que é o que fazia o 3D piscar nas paredes baixas e nos muros.
 */
export function encontrosDasPontas(geo: Geometria): Map<string, [number, number]> {
  const paredes = geo.elementos.filter((e) => (e.item === "parede" || e.item === "muro") && e.pontos?.length);
  const r = new Map<string, [number, number]>();
  const pontas = (o: Elemento): Ponto[] => (ehFechado(o) || !o.pontos ? [] : [o.pontos[0], o.pontos[o.pontos.length - 1]]);
  for (const e of paredes) {
    if (ehFechado(e) || !e.pontos) continue;
    const pts = e.pontos, ts = trechosDe(e), L = comprimento(ts);
    const encontro = (p: Ponto, fim: boolean): number => {
      const esp = espessuraDe(e);
      for (const o of paredes) {
        if (o.id === e.id) continue;
        const m = maisProximo(trechosDe(o), p);
        const eo = espessuraDe(o);
        if (!m || m.distancia > eo / 2 + 0.02) continue;
        // Canto em L (as duas terminam no mesmo ponto): a de id menor passa, a outra encosta.
        const emL = pontas(o).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= Math.max(esp, eo) / 2 + 0.02);
        if (emL && e.id < o.id) return eo / 2;
        // Encosta na face da outra; se recuar deixaria fresta (parede que segue na mesma direção), passa como antes.
        const r0 = pontoNaPosicao(ts, fim ? Math.max(0, L - eo / 2) : Math.min(L, eo / 2));
        if (L > eo + 0.05 && r0) {
          const d = maisProximo(trechosDe(o), r0.ponto)?.distancia ?? 0;
          if (Math.abs(d - eo / 2) <= 0.01) return -eo / 2;
        }
        return esp / 2;
      }
      return 0;
    };
    r.set(e.id, [encontro(pts[0], false), encontro(pts[pts.length - 1], true)]);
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

/**
 * Telhado que acompanha a edificação: o retângulo vai até a face externa das paredes de altura cheia
 * que ele cobre, mais o beiral, e apoia no respaldo da parede mais alta. Assim, ao mexer nas paredes,
 * na espessura ou no beiral, o telhado se refaz sozinho. Com "Desenho livre" fica como foi desenhado.
 * Devolve a mesma geometria quando nada muda.
 */
export function ajustarTelhados(geo: Geometria): Geometria {
  const paredes = geo.elementos.filter((e) => e.item === "parede" && cortada(e) && e.situacao !== "remover" && e.pontos?.length);
  if (!paredes.length) return geo;
  const amostras = paredes.map((e) => {
    const pts = amostrarPercurso(trechosDe(e));
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return { e, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  let mudou = false;
  const elementos = geo.elementos.map((el) => {
    if (el.item !== "telhado" || !el.pontos || el.pontos.length < 3) return el;
    const p = propsDe(el);
    if (p.ajuste === "livre") return el;
    const xs = el.pontos.map((q) => q[0]), ys = el.pontos.map((q) => q[1]);
    const folga = 1;
    const r = { x0: Math.min(...xs) - folga, x1: Math.max(...xs) + folga, y0: Math.min(...ys) - folga, y1: Math.max(...ys) + folga };
    const cobertas = amostras.filter((a) => a.x1 >= r.x0 && a.x0 <= r.x1 && a.y1 >= r.y0 && a.y0 <= r.y1);
    if (!cobertas.length) return el;
    const esp = Math.max(...cobertas.map((a) => espessuraDe(a.e)));
    const b = esp / 2 + Math.max(0, num(p.beiral, 0.5));
    const x0 = Math.min(...cobertas.map((a) => a.x0)) - b, x1 = Math.max(...cobertas.map((a) => a.x1)) + b;
    const y0 = Math.min(...cobertas.map((a) => a.y0)) - b, y1 = Math.max(...cobertas.map((a) => a.y1)) + b;
    const altura = Math.max(...cobertas.map((a) => alturaDe(a.e)));
    const pontos: Ponto[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((q) => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000] as Ponto);
    const igual = el.pontos.length === 4 && el.pontos.every((q, i) => Math.abs(q[0] - pontos[i][0]) < 1e-4 && Math.abs(q[1] - pontos[i][1]) < 1e-4)
      && num(p.altura, 2.8) === altura && !el.flechas?.some((f) => f);
    if (igual) return el;
    mudou = true;
    return { ...el, pontos, flechas: undefined, fechado: true, props: { ...el.props, altura } };
  });
  return mudou ? { ...geo, elementos } : geo;
}

// ------------------------------------------------------------------ faces de parede
/** Vértices do eixo com a posição (comprimento real) de cada um; curvas amostradas. */
function verticesComPosicao(ts: Trecho[]): { p: Ponto; s: number }[] {
  const out: { p: Ponto; s: number }[] = [];
  let s0 = 0;
  ts.forEach((t, i) => {
    const lt = comprimentoTrecho(t);
    const pts = arcoDoTrecho(t) ? amostrar(t, 24) : [t.a, t.b];
    pts.forEach((p, k) => { if (i === 0 || k > 0) out.push({ p, s: s0 + (lt * k) / (pts.length - 1) }); });
    s0 += lt;
  });
  return out;
}

const cruzar = (p: Ponto, d: Ponto, q: Ponto, e: Ponto): number | null => {
  // p + d·t = q + e·u → devolve t
  const den = d[0] * e[1] - d[1] * e[0];
  if (Math.abs(den) < 1e-9) return null;
  return ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
};

/**
 * Linha paralela ao eixo da parede, a uma distância d (positiva do lado A), com os cantos em esquadria:
 * as retas de cada lado se encontram, sem falha no canto de fora nem cruz no canto de dentro.
 */
export function paralela(ts: Trecho[], d: number, intervalo?: [number, number], fechado = false): Ponto[] {
  const L = comprimento(ts);
  const [i0, i1] = intervalo ?? [0, L];
  const inteira = fechado && i0 <= 1e-6 && i1 >= L - 1e-6;
  const vs = verticesComPosicao(ts);
  let base: Ponto[];
  if (inteira) {
    base = vs.map((v) => v.p);
    while (base.length > 2 && distancia(base[base.length - 1], base[0]) < 1e-6) base = base.slice(0, -1);
  } else {
    const a = pontoNaPosicao(ts, i0), b = pontoNaPosicao(ts, i1);
    if (!a || !b) return [];
    base = [a.ponto, ...vs.filter((v) => v.s > i0 + 1e-6 && v.s < i1 - 1e-6).map((v) => v.p), b.ponto];
  }
  base = base.filter((p, k) => k === 0 || distancia(p, base[k - 1]) > 1e-6);
  const n = base.length;
  if (n < 2) return [];
  const seg = (k: number) => {
    const p = base[k], q = base[(k + 1) % n];
    const l = distancia(p, q) || 1;
    const t: Ponto = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const off: Ponto = [-t[1] * d, t[0] * d];
    return { p: [p[0] + off[0], p[1] + off[1]] as Ponto, t, q: [q[0] + off[0], q[1] + off[1]] as Ponto };
  };
  const nSeg = inteira ? n : n - 1;
  const segs = Array.from({ length: nSeg }, (_, k) => seg(k));
  const junta = (s1: ReturnType<typeof seg>, s2: ReturnType<typeof seg>, v: Ponto): Ponto => {
    const t = cruzar(s1.p, s1.t, s2.p, s2.t);
    if (t == null) return s2.p;
    const x: Ponto = [s1.p[0] + s1.t[0] * t, s1.p[1] + s1.t[1] * t];
    return distancia(x, v) > 4 * Math.abs(d) + 0.01 ? s2.p : x;
  };
  const out: Ponto[] = [];
  if (inteira) {
    for (let k = 0; k < nSeg; k++) out.push(junta(segs[(k - 1 + nSeg) % nSeg], segs[k], base[k]));
    out.push(out[0]);
  } else {
    out.push(segs[0].p);
    for (let k = 1; k < nSeg; k++) out.push(junta(segs[k - 1], segs[k], base[k]));
    out.push(segs[nSeg - 1].q);
  }
  return out;
}

/**
 * Face de parede (pintura, revestimento, impermeabilização) desenhada como linha paralela, com cantos
 * em esquadria e, nas pontas que encostam em outra parede, até a face dessa parede: estende no canto
 * de fora (L) e para na face no canto de dentro e nos encontros em T.
 */
export function linhaDaFace(geo: Geometria, host: Elemento, d: number, intervalo?: [number, number]): Ponto[] {
  const ts = trechosDe(host);
  const fechado = ehFechado(host);
  const pts = paralela(ts, d, intervalo, fechado);
  if (pts.length < 2 || (fechado && !intervalo)) return pts;
  const L = comprimento(ts);
  const [i0, i1] = intervalo ?? [0, L];
  const extra = Math.abs(d) - espessuraDe(host) / 2;
  const outras = geo.elementos.filter((e) => e.id !== host.id && (e.item === "parede" || e.item === "muro") && e.situacao !== "remover" && e.pontos?.length);
  if (fechado) {
    // Contorno fechado com a face só num trecho: no canto do fechamento, encontra o lado vizinho em esquadria.
    const todo = paralela(ts, d, undefined, true);
    if (todo.length > 3) {
      const m = todo.length - 1; // último repete o primeiro
      const esquadria = (b: Ponto, a: Ponto, q0: Ponto, q1: Ponto) => {
        const l = distancia(a, b) || 1, dir: Ponto = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        const lq = distancia(q0, q1) || 1;
        const t = cruzar(b, dir, q0, [(q1[0] - q0[0]) / lq, (q1[1] - q0[1]) / lq]);
        return t != null && Math.abs(t) < 4 * Math.abs(d) + 0.01 ? [b[0] + dir[0] * t, b[1] + dir[1] * t] as Ponto : b;
      };
      if (i0 <= 0.02) pts[0] = esquadria(pts[0], pts[1], todo[m - 1], todo[m]);
      if (i1 >= L - 0.02) pts[pts.length - 1] = esquadria(pts[pts.length - 1], pts[pts.length - 2], todo[0], todo[1]);
    }
    return pts;
  }
  const ajustarPonta = (inicio: boolean) => {
    if (inicio ? i0 > 0.02 : i1 < L - 0.02) return;
    const extremo = inicio ? ts[0].a : ts[ts.length - 1].b;
    const a = inicio ? pts[1] : pts[pts.length - 2], b = inicio ? pts[0] : pts[pts.length - 1];
    const l = distancia(a, b) || 1;
    const dir: Ponto = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    let melhor: number | null = null;
    for (const o of outras) {
      const to = trechosDe(o);
      const m = maisProximo(to, extremo);
      const eo = espessuraDe(o);
      if (!m || m.distancia > eo / 2 + 0.03) continue;
      const vo = amostrarPercurso(to);
      // Trecho reto da outra parede mais perto da ponta.
      let k = 0, dm = Infinity;
      for (let j = 0; j < vo.length - 1; j++) {
        const q = maisProximo([{ a: vo[j], b: vo[j + 1], flecha: 0 }], extremo);
        if (q && q.distancia < dm) { dm = q.distancia; k = j; }
      }
      const p0 = vo[k], p1 = vo[k + 1];
      const lo = distancia(p0, p1) || 1;
      const t: Ponto = [(p1[0] - p0[0]) / lo, (p1[1] - p0[1]) / lo];
      // A linha da face atravessa o corpo da outra parede? Então para na face mais próxima; senão é canto: estende.
      const u = cruzar(p0, t, b, dir);
      const sEixo = cruzar(b, dir, p0, t);
      if (u == null || sEixo == null) continue;
      const cruzaPeloMeio = (() => { const s = (b[0] + dir[0] * sEixo - p0[0]) * t[0] + (b[1] + dir[1] * sEixo - p0[1]) * t[1]; return s > 0.01 && s < lo - 0.01; })();
      const cand = [1, -1].map((lado) => {
        const off: Ponto = [-t[1] * lado * (eo / 2 + extra), t[0] * lado * (eo / 2 + extra)];
        return cruzar(b, dir, [p0[0] + off[0], p0[1] + off[1]], t);
      }).filter((x): x is number => x != null && Math.abs(x) < eo + 2 * Math.abs(extra) + 0.3);
      if (!cand.length) continue;
      const tt = cruzaPeloMeio ? Math.min(...cand) : Math.max(...cand);
      if (melhor == null || Math.abs(tt) < Math.abs(melhor)) melhor = tt;
    }
    if (melhor == null) return;
    const novo: Ponto = [b[0] + dir[0] * melhor, b[1] + dir[1] * melhor];
    if (inicio) pts[0] = novo; else pts[pts.length - 1] = novo;
  };
  ajustarPonta(true);
  ajustarPonta(false);
  return pts;
}
