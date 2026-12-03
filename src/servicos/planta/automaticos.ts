/**
 * Elementos que o sistema gera sozinho a partir das paredes de cada pavimento, como nos jogos de construir casa:
 * laje entre os pavimentos, cobertura do último pavimento (telhado em L, T ou U, platibanda ou laje impermeabilizada)
 * e a estrutura (pilares, vigas, baldrame e fundação). Nada disso é gravado: é recalculado do desenho a cada mudança,
 * igual no navegador e no servidor, e cada peça leva a sua memória de cálculo.
 */
import { CATALOGO } from "./catalogo";
import { ALTURA_PADRAO_ESCADA, geometriaDaEscada } from "./escada";
import { amostrarPercurso, comprimento, comprimentoTrecho, maisProximo, pontoNaPosicao, type Ponto, type Trecho } from "./geometria";
import { geometriaDaRampa, rampaEncostada } from "./rampa";
import { geometriaDoTelhado, INCLINACAO_MINIMA, type TelhaTipo } from "./telhado";
import type { Aviso, Elemento, Geometria, Pavimento } from "./quantitativos";

/** soleira: altura do piso do térreo acima do terreno (m). */
export type ConfigEstrutura = { ligada: boolean; fundacao: "estaca" | "sapata"; soleira: number };
export type ConfigCobertura = {
  modo: "automatica" | "manual";
  estilo: "telhado" | "platibanda" | "laje";
  forma: "uma" | "duas" | "quatro";
  telha: string;
  inclinacao: number;
  beiral: number;
  calha: "sim" | "nao";
  lajeDeForro: boolean;
  /** Parte de um pavimento que fica descoberta pelo de cima: telhado encostado (padrão) ou terraço. */
  partesBaixas: "telhado" | "terraco";
};
/** Acabamento das faces externas das paredes da edificação. */
export type ConfigAcabamento = { externo: "textura" | "pintura" | "nenhum"; cor: string };
export type ConfigProjeto = { estrutura?: Partial<ConfigEstrutura>; cobertura?: Partial<ConfigCobertura>; acabamento?: Partial<ConfigAcabamento> };
export const ACABAMENTO_PADRAO: ConfigAcabamento = { externo: "textura", cor: "#e9e2d4" };

export const ESTRUTURA_PADRAO: ConfigEstrutura = { ligada: true, fundacao: "estaca", soleira: 0.15 };
export const COBERTURA_PADRAO: ConfigCobertura = { modo: "automatica", estilo: "telhado", forma: "duas", telha: "ceramica", inclinacao: 30, beiral: 0.5, calha: "nao", lajeDeForro: false, partesBaixas: "telhado" };

export function configDe(geo: Geometria): { estrutura: ConfigEstrutura; cobertura: ConfigCobertura; acabamento: ConfigAcabamento } {
  return {
    estrutura: { ...ESTRUTURA_PADRAO, ...(geo.config?.estrutura ?? {}) }, cobertura: { ...COBERTURA_PADRAO, ...(geo.config?.cobertura ?? {}) },
    acabamento: { ...ACABAMENTO_PADRAO, ...(geo.config?.acabamento ?? {}) },
  };
}

/** Seção usual da estrutura de casas térreas e sobrados (pilares e vigas embutidos na alvenaria). */
export const PILAR_COMPRIMENTO = 0.3;
export const VIGA_ALTURA = 0.3;
export const VAO_MAXIMO_ENTRE_PILARES = 4;
export const ESTACA_COMPRIMENTO = 3;
export const LAJE_LT = 12;
const KG_12 = 0.963, KG_10 = 0.617, KG_8 = 0.395, KG_5 = 0.154;

const n2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (v: unknown, padrao: number) => {
  if (v == null || v === "") return padrao;
  const x = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(x) ? x : padrao;
};
const itemExiste = (id: string) => CATALOGO.some((i) => i.id === id);

// ------------------------------------------------------------------ paredes que valem
const nova = (e: Elemento) => e.situacao === "executar" || e.situacao === "substituir";
const altura = (e: Elemento) => num(e.props.altura, e.item === "muro" ? 2 : 2.8);
const espessura = (e: Elemento) => num(e.props.espessura, 0.15);
const trechosDe = (e: Elemento): Trecho[] => {
  if (!e.pontos?.length) return [];
  const pts = e.pontos, fl = e.flechas ?? [];
  const n = e.fechado ? pts.length : pts.length - 1;
  const ts: Trecho[] = [];
  for (let i = 0; i < n; i++) ts.push({ a: pts[i], b: pts[(i + 1) % pts.length], flecha: fl[i] ?? 0 });
  return ts;
};
/** Paredes de altura cheia (que a planta corta a 1,50 m) e novas: delimitam a edificação. */
const paredesDaEdificacao = (els: Elemento[]) => els.filter((e) => e.item === "parede" && nova(e) && altura(e) > 1.5 && (e.pontos?.length ?? 0) >= 2);
/** Paredes de alvenaria (drywall não leva pilar nem viga). */
const paredesEstruturais = (els: Elemento[]) => paredesDaEdificacao(els).filter((e) => e.props.material !== "drywall");

// ------------------------------------------------------------------ grade da projeção
export const PASSO_GRADE = 0.05;
type Grade = { x0: number; y0: number; nx: number; ny: number; s: number };
const novaGrade = (g: Grade) => new Uint8Array(g.nx * g.ny);

function gradeComum(els: Elemento[]): Grade | null {
  const pts = paredesDaEdificacao(els).flatMap((e) => amostrarPercurso(trechosDe(e)));
  if (!pts.length) return null;
  const s = PASSO_GRADE;
  const minx = Math.min(...pts.map((p) => p[0])) - 1.5, miny = Math.min(...pts.map((p) => p[1])) - 1.5;
  const maxx = Math.max(...pts.map((p) => p[0])) + 1.5, maxy = Math.max(...pts.map((p) => p[1])) + 1.5;
  // Origem meio passo fora da malha de 5 cm: a face externa de paredes de 15 cm cai na borda das células.
  const x0 = Math.floor(minx / s) * s - s / 2, y0 = Math.floor(miny / s) * s - s / 2;
  const nx = Math.ceil((maxx - x0) / s) + 1, ny = Math.ceil((maxy - y0) / s) + 1;
  if (nx * ny > 4_000_000) return null;
  return { x0, y0, nx, ny, s };
}

/** Projeção de um pavimento: paredes + tudo o que elas fecham. */
function projecao(g: Grade, paredes: Elemento[]): Uint8Array | null {
  if (!paredes.length) return null;
  const { x0, y0, nx, ny, s } = g;
  const m = novaGrade(g);
  for (const e of paredes) {
    const r = espessura(e) / 2 + 1e-6;
    const pts = amostrarPercurso(trechosDe(e));
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / s)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + r - x0) / s));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r - y0) / s)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + r - y0) / s));
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-12;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const cx = x0 + (i + 0.5) * s, cy = y0 + (j + 0.5) * s;
        const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / L2));
        if (Math.hypot(cx - ax - t * dx, cy - ay - t * dy) <= r) m[j * nx + i] = 1;
      }
    }
  }
  // Preenche de fora para dentro: o que não for alcançado de fora está dentro da edificação.
  const fora = novaGrade(g);
  const fila: number[] = [];
  const empurrar = (i: number, j: number) => { const k = j * nx + i; if (!m[k] && !fora[k]) { fora[k] = 1; fila.push(k); } };
  for (let i = 0; i < nx; i++) { empurrar(i, 0); empurrar(i, ny - 1); }
  for (let j = 0; j < ny; j++) { empurrar(0, j); empurrar(nx - 1, j); }
  while (fila.length) {
    const k = fila.pop()!, i = k % nx, j = (k - i) / nx;
    if (i > 0) empurrar(i - 1, j);
    if (i < nx - 1) empurrar(i + 1, j);
    if (j > 0) empurrar(i, j - 1);
    if (j < ny - 1) empurrar(i, j + 1);
  }
  for (let k = 0; k < m.length; k++) m[k] = fora[k] ? 0 : 1;
  return m;
}

const contar = (m: Uint8Array) => { let c = 0; for (let k = 0; k < m.length; k++) c += m[k]; return c; };
const uniao = (a: Uint8Array, b: Uint8Array) => a.map((v, k) => (v || b[k] ? 1 : 0));
const menos = (a: Uint8Array, b: Uint8Array) => a.map((v, k) => (v && !b[k] ? 1 : 0));

/** Contornos da região: externos no sentido anti-horário (área positiva), furos no horário. */
function contornos(g: Grade, m: Uint8Array): Ponto[][] {
  const { nx, ny, x0, y0, s } = g;
  const dentro = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && m[j * nx + i] === 1;
  const arestas = new Map<string, [number, number][]>();
  const add = (a: [number, number], b: [number, number]) => {
    const k = `${a[0]},${a[1]}`;
    (arestas.get(k) ?? arestas.set(k, []).get(k)!).push(b);
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!dentro(i, j)) continue;
    if (!dentro(i, j - 1)) add([i, j], [i + 1, j]);
    if (!dentro(i + 1, j)) add([i + 1, j], [i + 1, j + 1]);
    if (!dentro(i, j + 1)) add([i + 1, j + 1], [i, j + 1]);
    if (!dentro(i - 1, j)) add([i, j + 1], [i, j]);
  }
  const laços: Ponto[][] = [];
  for (const [k0, saidas] of arestas) {
    while (saidas.length) {
      const [si, sj] = k0.split(",").map(Number);
      const laco: [number, number][] = [[si, sj]];
      let atual = saidas.pop()!;
      let anterior: [number, number] = [si, sj];
      let guarda = 0;
      while (!(atual[0] === si && atual[1] === sj) && guarda++ < 1_000_000) {
        laco.push(atual);
        const op = arestas.get(`${atual[0]},${atual[1]}`);
        if (!op?.length) break;
        // Num vértice com duas saídas, vira à esquerda (mantém regiões que se tocam pela ponta separadas).
        let escolha = 0;
        if (op.length > 1) {
          const d = [atual[0] - anterior[0], atual[1] - anterior[1]];
          const esq = op.findIndex((q) => (d[0] * (q[1] - atual[1]) - d[1] * (q[0] - atual[0])) > 0);
          escolha = esq >= 0 ? esq : 0;
        }
        anterior = atual;
        atual = op.splice(escolha, 1)[0];
      }
      // Tira os pontos no meio de retas.
      const simples = laco.filter((p, i) => {
        const a = laco[(i - 1 + laco.length) % laco.length], b = laco[(i + 1) % laco.length];
        return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0;
      });
      if (simples.length >= 3) laços.push(simples.map(([i, j]) => [r4(x0 + i * s), r4(y0 + j * s)] as Ponto));
    }
  }
  return laços;
}
const r4 = (v: number) => Math.round(v * 10000) / 10000;
export function areaDoPoligono(p: Ponto[]) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return a / 2;
}
const perimetroDoPoligono = (p: Ponto[]) => p.reduce((s, q, i) => s + Math.hypot(p[(i + 1) % p.length][0] - q[0], p[(i + 1) % p.length][1] - q[1]), 0);
export function pontoDentro(p: Ponto, poli: Ponto[]) {
  let c = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [xi, yi] = poli[i], [xj, yj] = poli[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Recua um polígono (anti-horário) para dentro, com cantos em esquadria. */
export function recuar(p: Ponto[], d: number): Ponto[] {
  const n = p.length;
  const linha = (i: number) => {
    const a = p[i], b = p[(i + 1) % n];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; // normal à esquerda = para dentro
    return { a: [a[0] + nx * d, a[1] + ny * d] as Ponto, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as Ponto };
  };
  return p.map((_, i) => {
    const l1 = linha((i - 1 + n) % n), l2 = linha(i);
    const den = l1.u[0] * l2.u[1] - l1.u[1] * l2.u[0];
    if (Math.abs(den) < 1e-9) return l2.a;
    const t = ((l2.a[0] - l1.a[0]) * l2.u[1] - (l2.a[1] - l1.a[1]) * l2.u[0]) / den;
    return [r4(l1.a[0] + l1.u[0] * t), r4(l1.a[1] + l1.u[1] * t)] as Ponto;
  });
}

// ------------------------------------------------------------------ retângulos da cobertura
type Ret = { i0: number; j0: number; i1: number; j1: number };
function retangulos(g: Grade, m: Uint8Array): Ret[] {
  const { nx, ny } = g;
  const soma = new Int32Array((nx + 1) * (ny + 1));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    soma[(j + 1) * (nx + 1) + i + 1] = m[j * nx + i] + soma[j * (nx + 1) + i + 1] + soma[(j + 1) * (nx + 1) + i] - soma[j * (nx + 1) + i];
  const cheio = (r: Ret) => r.i0 >= 0 && r.j0 >= 0 && r.i1 < nx && r.j1 < ny &&
    soma[(r.j1 + 1) * (nx + 1) + r.i1 + 1] - soma[r.j0 * (nx + 1) + r.i1 + 1] - soma[(r.j1 + 1) * (nx + 1) + r.i0] + soma[r.j0 * (nx + 1) + r.i0] === (r.i1 - r.i0 + 1) * (r.j1 - r.j0 + 1);
  const coberto = new Uint8Array(nx * ny);
  const lista: Ret[] = [];
  const minimo = Math.round(0.6 / g.s);
  for (let k = 0; k < m.length && lista.length < 24; k++) {
    if (!m[k] || coberto[k]) continue;
    const i = k % nx, j = (k - i) / nx;
    const r: Ret = { i0: i, j0: j, i1: i, j1: j };
    // Cresce para os lados e depois na outra direção: cada braço do L, T ou U vira um retângulo inteiro.
    while (cheio({ ...r, i1: r.i1 + 1 })) r.i1++;
    while (cheio({ ...r, i0: r.i0 - 1 })) r.i0--;
    while (cheio({ ...r, j1: r.j1 + 1 })) r.j1++;
    while (cheio({ ...r, j0: r.j0 - 1 })) r.j0--;
    // Se o retângulo ficou fino, tenta crescer primeiro na outra direção.
    const alt: Ret = { i0: i, j0: j, i1: i, j1: j };
    while (cheio({ ...alt, j1: alt.j1 + 1 })) alt.j1++;
    while (cheio({ ...alt, j0: alt.j0 - 1 })) alt.j0--;
    while (cheio({ ...alt, i1: alt.i1 + 1 })) alt.i1++;
    while (cheio({ ...alt, i0: alt.i0 - 1 })) alt.i0--;
    const area = (q: Ret) => (q.i1 - q.i0 + 1) * (q.j1 - q.j0 + 1);
    const novos = (q: Ret) => { let c = 0; for (let jj = q.j0; jj <= q.j1; jj++) for (let ii = q.i0; ii <= q.i1; ii++) c += coberto[jj * nx + ii] ? 0 : 1; return c; };
    const melhor = novos(alt) > novos(r) || (novos(alt) === novos(r) && area(alt) > area(r)) ? alt : r;
    for (let jj = melhor.j0; jj <= melhor.j1; jj++) for (let ii = melhor.i0; ii <= melhor.i1; ii++) coberto[jj * nx + ii] = 1;
    if (melhor.i1 - melhor.i0 + 1 >= minimo && melhor.j1 - melhor.j0 + 1 >= minimo) lista.push(melhor);
  }
  return lista;
}

type RetM = { x0: number; y0: number; x1: number; y1: number };
const emMetros = (g: Grade, r: Ret): RetM => ({ x0: r4(g.x0 + r.i0 * g.s), y0: r4(g.y0 + r.j0 * g.s), x1: r4(g.x0 + (r.i1 + 1) * g.s), y1: r4(g.y0 + (r.j1 + 1) * g.s) });
const sobrepoe = (a: RetM, b: RetM) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-6 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1e-6;

type Agua = { r: RetM; aoLongoDeX: boolean; aparada: { x0: boolean; x1: boolean; y0: boolean; y1: boolean }; encontros: { V: number; Vo: number }[]; recuo: { inicio: number; fim: number } };

/**
 * Telhado por retângulo: a cumeeira vai no sentido do lado maior. O braço que encontra outro retângulo
 * termina na cumeeira dele (o oitão some dentro do outro telhado) e forma dois rincões, como num L de verdade.
 */
function aguas(rets: RetM[]): Agua[] {
  const lista: Agua[] = rets.map((r) => ({ r: { ...r }, aoLongoDeX: r.x1 - r.x0 >= r.y1 - r.y0, aparada: { x0: false, x1: false, y0: false, y1: false }, encontros: [], recuo: { inicio: 0, fim: 0 } }));
  const vao = (x: Agua) => (x.aoLongoDeX ? x.r.y1 - x.r.y0 : x.r.x1 - x.r.x0);
  // Apara o braço `a` na cumeeira de `b`. Só funciona quando `a` não é mais largo que `b`: o braço mais largo
  // furaria o telhado mais estreito (oitão, testeiras e um buraco para dentro da casa aparecendo por cima).
  const aparar = (a: Agua, b: Agua) => {
    if (a.aoLongoDeX) {
      const meio = (b.r.x0 + b.r.x1) / 2;
      if (a.r.x0 >= b.r.x0 - 1e-6 && a.r.x0 < meio) { a.r.x0 = meio; a.aparada.x0 = true; a.recuo.inicio = vao(b) / 2; }
      else if (a.r.x1 <= b.r.x1 + 1e-6 && a.r.x1 > meio) { a.r.x1 = meio; a.aparada.x1 = true; a.recuo.fim = vao(b) / 2; }
      else return false;
    } else {
      const meio = (b.r.y0 + b.r.y1) / 2;
      if (a.r.y0 >= b.r.y0 - 1e-6 && a.r.y0 < meio) { a.r.y0 = meio; a.aparada.y0 = true; a.recuo.inicio = vao(b) / 2; }
      else if (a.r.y1 <= b.r.y1 + 1e-6 && a.r.y1 > meio) { a.r.y1 = meio; a.aparada.y1 = true; a.recuo.fim = vao(b) / 2; }
      else return false;
    }
    a.encontros.push({ V: vao(a), Vo: vao(b) });
    return true;
  };
  for (let k = 1; k < lista.length; k++) {
    for (let j = 0; j < k; j++) {
      const a = lista[k], b = lista[j];
      if (!sobrepoe(a.r, b.r) || a.aoLongoDeX === b.aoLongoDeX) continue;
      // O mais estreito morre no mais largo; se não couber assim, tenta o outro sentido.
      const [estreito, largo] = vao(a) <= vao(b) + 1e-6 ? [a, b] : [b, a];
      if (!aparar(estreito, largo)) aparar(largo, estreito);
    }
  }
  return lista;
}

// ------------------------------------------------------------------ estrutura
type No = { p: Ponto; giro: number; b: number };

function nosDaEstrutura(paredes: Elemento[], vaos: (id: string) => { posicao: number; largura: number }[]): No[] {
  const nos: No[] = [];
  const perto = (p: Ponto) => nos.find((n) => Math.hypot(n.p[0] - p[0], n.p[1] - p[1]) < 0.25);
  const ang = (t: Ponto) => (Math.atan2(t[1], t[0]) * 180) / Math.PI;
  const somar = (p: Ponto, tangente: Ponto, b: number) => { if (!perto(p)) nos.push({ p: [r4(p[0]), r4(p[1])], giro: ang(tangente), b }); };
  // 1) Cantos, pontas e encontros.
  for (const e of paredes) {
    const ts = trechosDe(e);
    const b = espessura(e);
    ts.forEach((t, i) => {
      const d: Ponto = [t.b[0] - t.a[0], t.b[1] - t.a[1]];
      if (i === 0 || t.flecha || ts[i - 1].flecha || Math.abs(ang(d) - ang([ts[i - 1].b[0] - ts[i - 1].a[0], ts[i - 1].b[1] - ts[i - 1].a[1]])) > 1) somar(t.a, d, b);
    });
    const ult = ts[ts.length - 1];
    if (ult && !e.fechado) somar(ult.b, [ult.b[0] - ult.a[0], ult.b[1] - ult.a[1]], b);
  }
  // 2) Intermediários: nenhum vão de viga passa de 4 m; fogem das portas e janelas.
  for (const e of paredes) {
    const ts = trechosDe(e);
    const L = comprimento(ts);
    if (L < 0.3) continue;
    const b = espessura(e);
    const sobre = nos.map((n) => maisProximo(ts, n.p)).filter((m): m is NonNullable<typeof m> => !!m && m.distancia < 0.05).map((m) => m.posicao);
    const posicoes = [...new Set([...(e.fechado ? [] : [0, L]), ...sobre].map((v) => Math.round(v * 1000) / 1000))].sort((x, y) => x - y);
    if (e.fechado && posicoes.length) posicoes.push(posicoes[0] + L);
    const livres = vaos(e.id).map((v) => [v.posicao - v.largura / 2 - 0.2, v.posicao + v.largura / 2 + 0.2] as [number, number]);
    for (let k = 0; k < posicoes.length - 1; k++) {
      const a = posicoes[k], c = posicoes[k + 1], gap = c - a;
      const n = Math.ceil(gap / VAO_MAXIMO_ENTRE_PILARES - 1e-6) - 1;
      for (let q = 1; q <= n; q++) {
        let s = a + (gap * q) / (n + 1);
        const v = livres.find(([x0, x1]) => s > x0 && s < x1);
        if (v) s = s - v[0] < v[1] - s ? v[0] : v[1];
        s = ((s % L) + L) % L;
        const r = pontoNaPosicao(ts, s);
        if (r) somar(r.ponto, r.tangente, b);
      }
    }
  }
  return nos;
}

/** Vãos de viga: distância entre pilares consecutivos ao longo de cada parede. */
function vaosEntrePilares(paredes: Elemento[], nos: No[]): number[] {
  const r: number[] = [];
  for (const e of paredes) {
    const ts = trechosDe(e);
    const L = comprimento(ts);
    if (L < 0.3) continue;
    const pos = nos.map((n) => maisProximo(ts, n.p)).filter((m): m is NonNullable<typeof m> => !!m && m.distancia < 0.05).map((m) => m.posicao);
    if (!e.fechado) pos.push(0, L);
    const u = [...new Set(pos.map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);
    for (let i = 0; i < u.length - 1; i++) if (u[i + 1] - u[i] > 0.05) r.push(u[i + 1] - u[i]);
    if (e.fechado && u.length) r.push(u[0] + L - u[u.length - 1]);
  }
  return r.filter((v) => v > 0.05);
}

/** Maior vão livre da laje: o lado menor do maior ambiente desenhado; sem ambientes, o da projeção. */
function vaoDaLaje(g: Grade, m: Uint8Array, els: Elemento[]): number {
  const ambientes = els.filter((e) => e.item === "piso" && (e.pontos?.length ?? 0) >= 3);
  const menor = (pts: Ponto[]) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); };
  if (ambientes.length) return Math.max(...ambientes.map((e) => menor(e.pontos!)));
  // A projeção inclui as paredes: o vão livre é a medida entre faces internas.
  return Math.max(0, ...retangulos(g, m).map((r) => { const q = emMetros(g, r); return Math.min(q.x1 - q.x0, q.y1 - q.y0) - 0.15; }));
}

function comprimentoLiquido(paredes: Elemento[]): { L: number; partes: string[] } {
  // Trechos coincidentes de paredes desenhadas por cima de outras contam uma vez só.
  const vistos: { a: Ponto; b: Ponto }[] = [];
  let L = 0;
  const partes: string[] = [];
  for (const e of paredes) {
    let le = 0;
    for (const t of trechosDe(e)) {
      const lt = comprimentoTrecho(t);
      if (!t.flecha) {
        const dup = vistos.some((v) => colinearDentro(t.a, t.b, v.a, v.b));
        vistos.push({ a: t.a, b: t.b });
        if (dup) continue;
      }
      le += lt;
    }
    L += le;
    partes.push(n2(le));
  }
  return { L, partes };
}
function colinearDentro(a: Ponto, b: Ponto, c: Ponto, d: Ponto) {
  const L = Math.hypot(d[0] - c[0], d[1] - c[1]);
  if (L < 1e-6) return false;
  const u = [(d[0] - c[0]) / L, (d[1] - c[1]) / L];
  const fora = (p: Ponto) => Math.abs((p[0] - c[0]) * u[1] - (p[1] - c[1]) * u[0]);
  const s = (p: Ponto) => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1];
  return fora(a) < 0.01 && fora(b) < 0.01 && Math.min(s(a), s(b)) >= -0.01 && Math.max(s(a), s(b)) <= L + 0.01;
}

const quant = (props: Record<string, number | string>, medida: string, q: number, memoria: string) => { props[`q:${medida}`] = q; props[`m:${medida}`] = memoria; };

// ------------------------------------------------------------------ montagem
export type Automaticos = { elementos: Elemento[]; avisos: Aviso[] };
const memo = new WeakMap<Geometria, Automaticos>();

/** Elementos gerados (com id "auto:") e os avisos técnicos do projeto inteiro. */
export function automaticosDo(projeto: Geometria): Automaticos {
  const guardado = memo.get(projeto);
  if (guardado) return guardado;
  const r = calcular(projeto);
  memo.set(projeto, r);
  return r;
}

export type TrechoSemApoio = { elementoId: string; pavimentoId: string; nome: string; partes: [Ponto, Ponto][]; comprimento: number };

/**
 * Paredes de alvenaria de um pavimento superior sem parede embaixo: o eixo da parede de cima
 * precisa cair dentro da espessura de uma parede do pavimento de baixo. Onde não cai, ela
 * fica sobre a laje e pede viga de apoio (ou o alinhamento com a parede de baixo).
 * Trechos de até 30 cm (encontros e pequenas diferenças de eixo) não contam.
 */
export function trechosSemApoio(projeto: Geometria): TrechoSemApoio[] {
  const pisos = pisosDe(projeto);
  const saida: TrechoSemApoio[] = [];
  const PASSO = 0.1;
  for (let k = 1; k < pisos.length; k++) {
    const baixo = paredesDaEdificacao(doPiso(projeto, pisos[k - 1].id));
    const cima = paredesEstruturais(doPiso(projeto, pisos[k].id));
    if (!cima.length) continue;
    const apoios = baixo.map((b) => ({ ts: trechosDe(b), meia: espessura(b) / 2 + 0.03 }));
    for (const w of cima) {
      const partes: [Ponto, Ponto][] = [];
      let solto = 0;
      // Trecho a trecho: um trecho solto não liga com o do lado por cima do canto.
      for (const t of trechosDe(w)) {
        const ts = [t];
        const L = comprimento(ts);
        const n = Math.max(2, Math.ceil(L / PASSO) + 1);
        let inicio: Ponto | null = null, ultimo: Ponto | null = null;
        for (let i = 0; i < n; i++) {
          const q = pontoNaPosicao(ts, Math.min(L, (i / (n - 1)) * L))?.ponto;
          if (!q) continue;
          const apoiado = apoios.some((a) => { const m = maisProximo(a.ts, q); return !!m && m.distancia <= a.meia; });
          if (!apoiado) { if (!inicio) inicio = q; ultimo = q; }
          if ((apoiado || i === n - 1) && inicio && ultimo) {
            const d = Math.hypot(ultimo[0] - inicio[0], ultimo[1] - inicio[1]);
            if (d > 0.3) { partes.push([inicio, ultimo]); solto += d; }
            inicio = null; ultimo = null;
          }
        }
      }
      if (partes.length) saida.push({ elementoId: w.id, pavimentoId: pisos[k].id, nome: w.nome ?? "Parede", partes, comprimento: solto });
    }
  }
  return saida;
}

/** Projeto com os elementos gerados e as escadas já com a altura até o pavimento de cima. */
export function comAutomaticos(projeto: Geometria): Geometria {
  const { elementos } = automaticosDo(projeto);
  const alturas = alturasDasEscadas(projeto);
  const soleira = configDe(projeto).estrutura.soleira;
  const pisos = pisosDe(projeto);
  const paredesTerreo = paredesDaEdificacao(doPiso(projeto, pisos[0].id));
  const doTerreo = (e: Elemento) => !projeto.pavimentos?.length || (e.pavimentoId ?? "terreo") === pisos[0].id;
  let mudou = false;
  const proprios = projeto.elementos.map((e) => {
    if (e.item === "escada" && alturas.has(e.id)) { mudou = true; return { ...e, props: { ...e.props, alturaAuto: alturas.get(e.id)! } }; }
    // Rampa do térreo: encosta na casa e vence a soleira.
    if (e.item === "rampa" && nova(e) && doTerreo(e)) {
      mudou = true;
      const r = rampaEncostada(e, paredesTerreo, soleira);
      // Pé da rampa sobre a calçada: começa na altura dela, sem degrau.
      const gr = geometriaDaRampa(r.pontos ?? [], { ...r.props, desnivelAuto: soleira });
      let base = 0;
      if (gr) {
        const meio: Ponto = gr.aoLongoDeX ? [gr.sobe === "x1" ? gr.x0 - 0.05 : gr.x1 + 0.05, (gr.y0 + gr.y1) / 2] : [(gr.x0 + gr.x1) / 2, gr.sobe === "y1" ? gr.y0 - 0.05 : gr.y1 + 0.05];
        const c = projeto.elementos.find((x) => x.item === "calcada" && x.situacao !== "remover" && doTerreo(x) && (x.pontos?.length ?? 0) >= 3 && pontoDentro(meio, x.pontos!));
        if (c) base = c.props.material === "intertravado" ? 0.08 : 0.06;
      }
      return { ...r, props: { ...r.props, desnivelAuto: soleira, baseAuto: base } };
    }
    return e;
  });
  return elementos.length || mudou ? { ...projeto, elementos: [...proprios, ...elementos] } : projeto;
}

const pisosDe = (projeto: Geometria): Pavimento[] => [...(projeto.pavimentos?.length ? projeto.pavimentos : [{ id: "terreo", nome: "Térreo", cota: 0 }])].sort((a, b) => a.cota - b.cota);
/** Sem lista de pavimentos, o desenho inteiro é um pavimento só (mesmo que venha de um andar de cima). */
const doPiso = (projeto: Geometria, id: string) => projeto.pavimentos?.length ? projeto.elementos.filter((e) => (e.pavimentoId ?? "terreo") === id) : projeto.elementos;

function alturasDasEscadas(projeto: Geometria): Map<string, number> {
  const pisos = pisosDe(projeto);
  const m = new Map<string, number>();
  pisos.forEach((p, k) => {
    const els = doPiso(projeto, p.id);
    const H = Math.max(0, ...paredesDaEdificacao(els).map(altura));
    const h = k < pisos.length - 1 ? pisos[k + 1].cota - p.cota : (H ? H + LAJE_LT / 100 : ALTURA_PADRAO_ESCADA);
    for (const e of els) if (e.item === "escada") m.set(e.id, Math.round(Math.max(0.3, h) * 1000) / 1000);
  });
  return m;
}

function calcular(projeto: Geometria): Automaticos {
  const cfg = configDe(projeto);
  const pisos = pisosDe(projeto);
  const elementos: Elemento[] = [];
  const avisos: Aviso[] = [];
  const g = gradeComum(projeto.elementos);
  const porPiso = pisos.map((p) => ({ piso: p, els: doPiso(projeto, p.id) }));
  const proj = porPiso.map(({ els }) => (g ? projecao(g, paredesDaEdificacao(els)) : null));
  const alturasEsc = alturasDasEscadas(projeto);
  const varios = porPiso.filter(({ els }) => paredesDaEdificacao(els).length).length > 1;
  const cel = g ? g.s * g.s : 0;
  const ultimoComParedes = proj.reduce((u, m, k) => (m ? k : u), -1);
  const semApoio = pisos.length > 1 ? trechosSemApoio(projeto) : [];

  porPiso.forEach(({ piso, els }, k) => {
    const paredes = paredesDaEdificacao(els);
    const H = paredes.length ? Math.max(...paredes.map(altura)) : 0;
    const acima = k < pisos.length - 1 ? proj[k + 1] : null;
    const m = proj[k];
    const vaosDe = (id: string) => els.filter((v) => v.hospedeiro === id && (v.item === "porta" || v.item === "janela" || v.item === "portao") && v.situacao !== "remover")
      .map((v) => ({ posicao: v.posicao ?? 0, largura: num(v.props.largura, v.item === "janela" ? 1.2 : 0.8) }));

    // ---------- avisos do pavimento
    if (paredes.length && els.some((e) => e.item === "piso") && H < 2.5 - 1e-6)
      avisos.push({ texto: `${piso.nome}: pé-direito de ${n2(H)} m. O mínimo usual para salas e quartos é 2,50 m.` });
    if (k > 0) for (const t of semApoio.filter((x) => x.pavimentoId === piso.id))
      avisos.push({ elementoId: t.elementoId, texto: `${piso.nome}: ${t.nome.toLowerCase()} com ${n2(t.comprimento)} m sem parede embaixo. Ela fica sobre a laje: alinhe com a parede do pavimento de baixo ou preveja uma viga de apoio.` });
    if (k > 0 && paredes.length && !porPiso.slice(0, k).some((q) => q.els.some((e) => e.item === "escada")))
      avisos.push({ texto: `${piso.nome}: não há escada chegando a este pavimento. Coloque uma escada no pavimento de baixo.` });

    // ---------- guarda-corpo no vão da escada que chega de baixo e não continua (último andar servido por ela)
    if (k > 0 && paredes.length) {
      const daqui = els.filter((e) => e.item === "escada" && e.pontos?.[0]);
      for (const e of porPiso[k - 1].els.filter((x) => x.item === "escada" && x.pontos?.[0])) {
        const p0 = e.pontos![0];
        if (daqui.some((d) => Math.hypot(d.pontos![0][0] - p0[0], d.pontos![0][1] - p0[1]) < 0.3)) continue;
        const ge = geometriaDaEscada(p0, e.rotacao ?? 0, { ...propsPadrao("escada"), ...e.props, alturaAuto: alturasEsc.get(e.id) ?? ALTURA_PADRAO_ESCADA });
        bordasDoVaoDaEscada(ge, p0, e.rotacao ?? 0, paredes).forEach((pts, i) => elementos.push({
          id: `auto:guardacorpo:escada:${e.id}:${i}`, item: "guardacorpo", situacao: "executar", pavimentoId: piso.id,
          nome: "Guarda-corpo do vão da escada (automático)", pontos: pts, fechado: false, props: { altura: 1.1 },
        }));
      }
    }

    // Laje pelo maior vão livre dos cômodos (lado menor de cada ambiente).
    const vao = m && g ? vaoDaLaje(g, m, els) : 0;
    const lt = vao <= 4 ? 12 : vao <= 5 ? 16 : vao <= 6 ? 20 : 25;
    const notaLaje = `vão livre de ${n2(vao)} m → laje de ${lt} cm`;
    if (vao > 6 && (acima || cfg.cobertura.estilo === "laje" || cfg.cobertura.lajeDeForro))
      avisos.push({ texto: `${piso.nome}: vão de ${n2(vao)} m na laje. Acima de 6 m, divida o ambiente com uma viga ou parede.` });

    // ---------- aterro interno até a soleira (só no pavimento mais baixo, quando o usuário não desenhou aterro)
    if (k === 0 && g && m && cfg.estrutura.soleira > 0.005 && !els.some((e) => e.item === "aterro")) {
      const sol = cfg.estrutura.soleira;
      contornos(g, m).filter((p) => areaDoPoligono(p) > 0.5).forEach((p, i) => {
        const a = areaDoPoligono(p);
        elementos.push({ id: `auto:aterro:${i}`, item: "aterro", situacao: "executar", pavimentoId: piso.id, nome: "Aterro interno até a soleira (automático)", pontos: p, fechado: true,
          props: { profundidade: sol, "m:volume": `${n2(a)} m² × ${n2(sol)} m de soleira = ${n2(a * sol)} m³` } });
      });
    }

    // ---------- laje entre pavimentos
    if (g && m && acima && !els.some((e) => e.item === "laje")) {
      const delta = pisos[k + 1].cota - piso.cota;
      const nivel = Math.max(0.5, delta - lt / 100);
      if (Math.abs(nivel - H) > 0.1)
        avisos.push({ texto: `${piso.nome}: as paredes têm ${n2(H)} m e a laje do pavimento de cima começa a ${n2(nivel)} m. Ajuste a altura das paredes ou a cota do pavimento de cima.` });
      const terraco = cfg.cobertura.partesBaixas === "terraco" || cfg.cobertura.modo === "manual";
      const regiao = terraco || cfg.cobertura.lajeDeForro ? uniao(m, acima) : acima;
      const furos = els.filter((e) => e.item === "escada" && e.pontos?.[0]).map((e) => geometriaDaEscada(e.pontos![0], e.rotacao ?? 0, { ...propsPadrao("escada"), ...e.props, alturaAuto: alturasEsc.get(e.id) ?? ALTURA_PADRAO_ESCADA }).contorno);
      const descoberta = menos(m, acima);
      const exposta = terraco ? contar(menos(regiao, acima)) * cel : 0;
      lajes(g, regiao, `auto:laje:${piso.id}`, piso, nivel, furos, exposta, `${piso.nome}: parte da laje fora do pavimento de cima (terraço)`, elementos, lt, notaLaje);
      if (exposta > 0.5) {
        // Terraço: guarda-corpo de 1,10 m nas bordas livres (NBR 14718), menos onde encosta nas paredes de cima.
        const cima = pisos[k + 1];
        const temProtecao = porPiso[k + 1].els.some((e) => (e.item === "muro" || e.item === "guardacorpo") && e.situacao !== "remover");
        if (!temProtecao) bordasLivres(g, menos(regiao, acima), acima).forEach((pts, i) => {
          elementos.push({ id: `auto:guardacorpo:${cima.id}:${i}`, item: "guardacorpo", situacao: "executar", pavimentoId: cima.id, nome: "Guarda-corpo do terraço (automático)", pontos: pts, fechado: false, props: { altura: 1.1 } });
        });
      }
      // Parte descoberta pelo andar de cima: telhado de 1 água encostado na parede de cima.
      if (!terraco && !els.some((e) => e.item === "telhado" && e.situacao !== "remover"))
        {
          // Janelas do andar de cima: o telhado encostado tem de passar por baixo do peitoril.
          const cimaEls = porPiso[k + 1].els;
          const janelas = cimaEls.filter((v) => v.item === "janela" && v.situacao !== "remover" && v.hospedeiro).flatMap((v) => {
            const host = cimaEls.find((h) => h.id === v.hospedeiro);
            const ts = host ? trechosDe(host) : [];
            const w = num(v.props?.largura, 1.2), c = v.posicao ?? 0;
            return [c - w / 2, c, c + w / 2].map((s) => pontoNaPosicao(ts, s)?.ponto).filter((q): q is Ponto => !!q)
              .map((q) => ({ p: q, peitoril: num(v.props?.peitoril, 1) }));
          });
          const alturaCima = Math.max(2.2, ...paredesDaEdificacao(cimaEls).map((w) => num(w.props?.altura, 2.8)));
          telhadosEncostados(g, descoberta, acima, piso, cfg.cobertura.lajeDeForro ? H + lt / 100 : H, cfg.cobertura, elementos, delta, janelas, alturaCima);
        }
    }

    // ---------- cobertura do último pavimento com paredes
    if (g && m && !acima && cfg.cobertura.modo === "automatica" && !els.some((e) => e.item === "telhado" && e.situacao !== "remover")) {
      const c = cfg.cobertura;
      let base = H;
      if (c.estilo === "laje" || c.lajeDeForro) {
        const exposta = c.estilo === "laje" ? contar(m) * cel : 0;
        lajes(g, m, `auto:cobertura:${piso.id}`, piso, H, [], exposta, `${piso.nome}: laje de cobertura`, elementos, lt, notaLaje);
        base = H + lt / 100;
      }
      const externos = contornos(g, m).filter((p) => areaDoPoligono(p) > 0);
      if (c.estilo === "telhado") {
        const rets = retangulos(g, m).map((r) => emMetros(g, r));
        const lista = aguas(rets);
        const telhadas: RetM[] = [];
        lista.forEach((a, i) => {
          const b = Math.max(0, c.beiral);
          const r = { x0: a.r.x0 - (a.aparada.x0 ? 0 : b), x1: a.r.x1 + (a.aparada.x1 ? 0 : b), y0: a.r.y0 - (a.aparada.y0 ? 0 : b), y1: a.r.y1 + (a.aparada.y1 ? 0 : b) };
          if (r.x1 - r.x0 < 0.6 || r.y1 - r.y0 < 0.6) return;
          const props: Record<string, number | string> = {
            ajuste: "livre", forma: c.forma, telha: c.telha, inclinacao: c.inclinacao, cumeeira: a.aoLongoDeX ? "x" : "y",
            altura: base, beiral: b, calha: c.calha,
            // Empenas fechadas em alvenaria (oitão), menos a ponta que morre dentro de outro telhado.
            oitoes: "sim",
          };
          const ini = a.aoLongoDeX ? a.aparada.x0 : a.aparada.y0, fim = a.aoLongoDeX ? a.aparada.x1 : a.aparada.y1;
          if (ini || fim) props.semEmpena = ini && fim ? "ambas" : ini ? "inicio" : "fim";
          // Distância da ponta aparada até o beiral do outro telhado: dali sai o rincão, e a água termina nele.
          if (ini && a.recuo.inicio) props.recuoInicio = r4(a.recuo.inicio + b);
          if (fim && a.recuo.fim) props.recuoFim = r4(a.recuo.fim + b);
          const pontos: Ponto[] = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
          const geoT = geometriaDoTelhado(pontos, props);
          if (!geoT) return;
          // Área projetada sem contar duas vezes onde os telhados se encontram.
          let celulas = 0;
          const passo = 0.05;
          for (let y = r.y0 + passo / 2; y < r.y1; y += passo) for (let x = r.x0 + passo / 2; x < r.x1; x += passo)
            if (!telhadas.some((t) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1)) celulas++;
          telhadas.push(r);
          const areaProjetada = celulas * passo * passo;
          props.areaProjetada = Math.round(areaProjetada * 100) / 100;
          if (a.encontros.length) {
            const V = geoT.V;
            const rinc = a.encontros.reduce((s) => s + 2 * (V / 2) * Math.sqrt(2 + geoT.i * geoT.i), 0);
            props.rincao = Math.round(rinc * 100) / 100;
            props["m:rincao"] = `${a.encontros.length * 2} rincões × ${n2(V / 2)} × √(2 + ${n2(geoT.i)}²) = ${n2(rinc)} m`;
            if (c.forma === "duas") {
              const sobra = a.encontros.reduce((s, x) => s + Math.max(0, (x.Vo - x.V) / 2), 0);
              props.cumeeiraReal = Math.round(Math.max(0, geoT.L - sobra) * 100) / 100;
              props["m:cumeeira"] = `Cumeeira até encontrar o outro telhado: ${n2(geoT.L)}${sobra ? ` − ${n2(sobra)}` : ""} = ${n2(Number(props.cumeeiraReal))} m`;
            }
          }
          elementos.push({ id: `auto:telhado:${piso.id}:${i}`, item: "telhado", situacao: "executar", pavimentoId: piso.id, nome: `Telhado ${i + 1} (automático)`, pontos, fechado: true, props });
        });
      } else {
        // Platibanda em volta e telhado de fibrocimento escondido (ou só a laje impermeabilizada).
        const esp = 0.15;
        const maxV = Math.max(0, ...retangulos(g, m).map((r) => { const q = emMetros(g, r); return Math.min(q.x1 - q.x0, q.y1 - q.y0); }));
        // Telhado de fibrocimento de 1 água a 15% (mínimo do fabricante) escondido: sobe 15% do vão e sobra 35 cm de borda.
        const hp = c.estilo === "platibanda" ? Math.max(0.8, Math.round((maxV * INCLINACAO_MINIMA.fibrocimento / 100 + 0.35) * 20) / 20) : 0.5;
        externos.forEach((p, i) => {
          const eixo = recuar(p, esp / 2);
          const L = perimetroDoPoligono(eixo), interno = perimetroDoPoligono(recuar(p, esp));
          const props: Record<string, number | string> = { altura: hp, espessura: esp, base };
          quant(props, "areaParede", L * hp, `${n2(L)} m × ${n2(hp)} m = ${n2(L * hp)} m²`);
          quant(props, "areaFaces", 2 * L * hp, `2 faces × ${n2(L)} m × ${n2(hp)} m = ${n2(2 * L * hp)} m²`);
          quant(props, "comprimento", L, `Topo da platibanda: ${n2(L)} m`);
          if (c.estilo === "platibanda") quant(props, "comprimentoReto", interno, `Encontro do telhado com a platibanda: ${n2(interno)} m`);
          elementos.push({ id: `auto:platibanda:${piso.id}:${i}`, item: "platibanda", situacao: "executar", pavimentoId: piso.id, nome: "Platibanda (automática)", pontos: eixo, fechado: true, props });
        });
        if (c.estilo === "platibanda") {
          retangulos(g, m).map((r) => emMetros(g, r)).forEach((q, i) => {
            const r = { x0: q.x0 + esp, y0: q.y0 + esp, x1: q.x1 - esp, y1: q.y1 - esp };
            if (r.x1 - r.x0 < 0.6 || r.y1 - r.y0 < 0.6) return;
            const pontos: Ponto[] = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
            elementos.push({ id: `auto:telhado:${piso.id}:${i}`, item: "telhado", situacao: "executar", pavimentoId: piso.id, nome: `Telhado embutido ${i + 1} (automático)`, pontos, fechado: true,
              props: { ajuste: "livre", forma: "uma", telha: "fibrocimento", inclinacao: INCLINACAO_MINIMA.fibrocimento, cumeeira: r.x1 - r.x0 >= r.y1 - r.y0 ? "x" : "y", altura: base, beiral: 0, calha: "nao", embutido: "sim" } });
          });
        }
      }
    }

    // ---------- estrutura
    const estruturais = paredesEstruturais(els);
    if (cfg.estrutura.ligada && estruturais.length) {
      const Hs = Math.max(...estruturais.map(altura));
      const nos = nosDaEstrutura(estruturais, vaosDe);
      // Pré-dimensionamento pelo número de pavimentos que o pilar sustenta (este e os de cima).
      const sustenta = porPiso.slice(k).filter((q) => paredesEstruturais(q.els).length).length;
      const C = sustenta >= 3 ? 0.5 : sustenta === 2 ? 0.4 : PILAR_COMPRIMENTO;
      const barra = sustenta >= 2 ? { n: sustenta >= 3 ? 6 : 4, kg: KG_12, d: "12,5" } : { n: 4, kg: KG_10, d: "10" };
      const hv = (L: number) => Math.min(0.6, Math.max(VIGA_ALTURA, Math.ceil(L / 12 / 0.05 - 1e-9) * 0.05));
      const vaosViga = vaosEntrePilares(estruturais, nos);
      const hMax = vaosViga.length ? Math.max(...vaosViga.map(hv)) : VIGA_ALTURA;
      // Pilar até o fundo da viga usual: uma viga mais alta num vão só não encurta todos os pilares.
      const hp = Math.max(0.5, Hs - VIGA_ALTURA);
      // Pilares
      const props: Record<string, number | string> = { altura: Hs, secao: C, giros: nos.map((n) => Math.round(n.giro)).join(";"), larguras: nos.map((n) => n.b).join(";") };
      const vol = nos.reduce((s, n) => s + n.b * C * hp, 0);
      const bMed = nos.length ? nos.reduce((s, n) => s + n.b, 0) / nos.length : 0.15;
      const forma = nos.reduce((s, n) => s + 2 * (n.b + C) * hp, 0);
      const longit = nos.length * barra.n * barra.kg * (Hs + 0.5);
      const nEst = Math.ceil(hp / 0.15) + 1;
      const compEst = 2 * (bMed - 0.05) + 2 * (C - 0.05) + 0.1;
      const estribos = nos.length * nEst * compEst * KG_5;
      props.dimensionamento = `Pré-dimensionamento: sustenta ${sustenta} pavimento${sustenta > 1 ? "s" : ""} → seção ${Math.round(bMed * 100)} × ${Math.round(C * 100)} cm, ${barra.n} barras Ø ${barra.d} mm`;
      quant(props, "volumeConcreto", vol, `${nos.length} pilares × ${n2(bMed)} × ${n2(C)} × ${n2(hp)} m = ${n2(vol)} m³`);
      quant(props, "areaForma", forma, `${nos.length} pilares × 2 × (${n2(bMed)} + ${n2(C)}) × ${n2(hp)} m = ${n2(forma)} m²`);
      quant(props, "acoLongitudinal", longit, `${nos.length} pilares × ${barra.n} barras Ø ${barra.d} mm × (${n2(Hs)} + 0,50 de arranque) m × ${n2(barra.kg)} kg/m = ${n2(longit)} kg`);
      quant(props, "acoEstribo", estribos, `${nos.length} pilares × ${nEst} estribos Ø 5 mm a cada 15 cm × ${n2(compEst)} m × 0,154 kg/m = ${n2(estribos)} kg`);
      if (nos.length) elementos.push({ id: `auto:pilares:${piso.id}`, item: "pilar", situacao: "executar", pavimentoId: piso.id, nome: `Pilares do ${piso.nome.toLowerCase()} (automático)`, pontos: nos.map((n) => n.p), props });
      // Vigas (cinta no topo das paredes)
      const { L } = comprimentoLiquido(estruturais);
      const vaos = estruturais.flatMap((e) => vaosDe(e.id));
      const somaVaos = vaos.reduce((s, v) => s + v.largura, 0);
      // Altura de cada viga: vão entre pilares / 12, de 30 a 60 cm.
      const somaSpans = vaosViga.reduce((a, b) => a + b, 0);
      const hMed = somaSpans ? vaosViga.reduce((a, b) => a + hv(b) * b, 0) / somaSpans : VIGA_ALTURA;
      const maiorVao = vaosViga.length ? Math.max(...vaosViga) : 0;
      const pv: Record<string, number | string> = { andares: varios ? "varios" : "um", paredes: estruturais.map((e) => e.id).join(";"), altura: Hs, alturaViga: hMax };
      pv.dimensionamento = `Pré-dimensionamento: maior vão entre pilares ${n2(maiorVao)} m → viga de ${Math.round(hMax * 100)} cm (vão/12, mínimo 30 cm)`;
      const vv = L * bMed * hMed, fv = L * 2 * hMed + somaVaos * bMed;
      const lv = 4 * KG_10 * L * 1.1, ev = (Math.ceil(L / 0.15) + estruturais.length) * (2 * (bMed - 0.05) + 2 * (hMed - 0.05) + 0.1) * KG_5;
      quant(pv, "volumeConcreto", vv, `${n2(L)} m × ${n2(bMed)} × ${n2(hMed)} m (altura média pelos vãos) = ${n2(vv)} m³`);
      quant(pv, "areaForma", fv, `laterais 2 × ${n2(hMed)} × ${n2(L)} m${somaVaos ? ` + fundo sobre os vãos ${n2(somaVaos)} × ${n2(bMed)} m` : ""} = ${n2(fv)} m²`);
      quant(pv, "acoLongitudinal", lv, `4 barras Ø 10 mm × ${n2(L)} m × 1,10 (emendas) × 0,617 kg/m = ${n2(lv)} kg`);
      quant(pv, "acoEstribo", ev, `estribos Ø 5 mm a cada 15 cm ao longo de ${n2(L)} m × 0,154 kg/m = ${n2(ev)} kg`);
      elementos.push({ id: `auto:vigas:${piso.id}`, item: "viga", situacao: "executar", pavimentoId: piso.id, nome: `Vigas do ${piso.nome.toLowerCase()} (automático)`, props: pv });
      // Fundação: só no pavimento mais baixo com paredes.
      const primeiro = proj.findIndex((x) => x);
      if (k === primeiro) {
        const pb: Record<string, number | string> = { paredes: estruturais.map((e) => e.id).join(";") };
        const vb = L * bMed * VIGA_ALTURA, fb = 2 * VIGA_ALTURA * L;
        const exc = cfg.estrutura.fundacao === "sapata" ? 0 : L * (bMed + 0.3) * 0.4;
        quant(pb, "volumeConcreto", vb, `${n2(L)} m × ${n2(bMed)} × ${n2(VIGA_ALTURA)} m = ${n2(vb)} m³`);
        quant(pb, "areaForma", fb, `2 laterais × ${n2(VIGA_ALTURA)} m × ${n2(L)} m = ${n2(fb)} m²`);
        if (exc) quant(pb, "escavacaoVolume", exc, `${n2(L)} m × (${n2(bMed)} + 0,30 de folga) × 0,40 m = ${n2(exc)} m³`);
        const lb = 4 * KG_10 * L * 1.1, eb = (Math.ceil(L / 0.2) + estruturais.length) * (2 * (bMed - 0.05) + 2 * (VIGA_ALTURA - 0.05) + 0.1) * KG_5;
        quant(pb, "acoLongitudinal", lb, `4 barras Ø 10 mm × ${n2(L)} m × 1,10 × 0,617 kg/m = ${n2(lb)} kg`);
        quant(pb, "acoEstribo", eb, `estribos Ø 5 mm a cada 20 cm ao longo de ${n2(L)} m × 0,154 kg/m = ${n2(eb)} kg`);
        elementos.push({ id: `auto:baldrame:${piso.id}`, item: "baldrame", situacao: "executar", pavimentoId: piso.id, nome: "Viga baldrame (automática)", props: pb });
        if (cfg.estrutura.fundacao === "sapata") {
          const ps: Record<string, number | string> = { paredes: pb.paredes };
          const v = L * 0.4 * 0.2, f = 2 * 0.2 * L, e = L * 0.7 * 0.6;
          const a = L * (4 * KG_8 * 1.1 + 5 * 0.35 * KG_8);
          quant(ps, "escavacaoVolume", e, `${n2(L)} m × 0,70 × 0,60 m (sapata e baldrame) = ${n2(e)} m³`);
          quant(ps, "areaForma", f, `2 laterais × 0,20 m × ${n2(L)} m = ${n2(f)} m²`);
          quant(ps, "volumeConcreto", v, `${n2(L)} m × 0,40 × 0,20 m = ${n2(v)} m³`);
          quant(ps, "acoLongitudinal", a, `${n2(L)} m × (4 barras Ø 8 mm × 1,10 + 5 barras de 0,35 m por metro) × 0,395 kg/m = ${n2(a)} kg`);
          elementos.push({ id: `auto:sapata:${piso.id}`, item: "sapata", situacao: "executar", pavimentoId: piso.id, nome: "Sapata corrida (automática)", props: ps });
        } else if (nos.length) {
          const prof = ESTACA_COMPRIMENTO + Math.min(3, sustenta - 1);
          const pe: Record<string, number | string> = { profundidade: prof, dimensionamento: `Pré-dimensionamento: ${sustenta} pavimento${sustenta > 1 ? "s" : ""} → estacas de ${n2(prof)} m (confirmar com a sondagem)` };
          const total = nos.length * prof;
          quant(pe, "comprimento", total, `${nos.length} estacas (uma por pilar) × ${n2(prof)} m = ${n2(total)} m`);
          elementos.push({ id: `auto:estacas:${piso.id}`, item: "estaca", situacao: "executar", pavimentoId: piso.id, nome: "Estacas (automáticas)", pontos: nos.map((n) => n.p), props: pe });
        }
      }
    }
    void ultimoComParedes;
    conferirPavimento(piso, els, avisos, k === 0 ? cfg.estrutura.soleira : null);
    if (g && m && cfg.acabamento.externo !== "nenhum") facesExternas(g, m, piso, els, cfg.acabamento, elementos);
  });
  // Bordas das lajes e oitões dos telhados gerados ficam com a cor da fachada.
  if (cfg.acabamento.externo !== "nenhum") for (const e of elementos) {
    if (e.item === "laje") e.props.corBorda = cfg.acabamento.cor;
    if (e.item === "telhado") e.props.corOitao = cfg.acabamento.cor;
  }
  // Quadro de distribuição: um por edificação quando há cômodos com elétrica; num prédio, um por unidade
  // (cômodos marcados com a mesma unidade, como os de cada apartamento).
  const comodos = projeto.elementos.filter((e) => e.item === "piso" && nova(e) && e.props.eletrica !== "nao" && (e.pontos?.length ?? 0) >= 3);
  const unidades = new Map<string, Elemento>();
  for (const c of comodos) { const u = String(c.props.unidade ?? ""); if (!unidades.has(u)) unidades.set(u, c); }
  [...unidades].forEach(([u, c], i) => elementos.push({
    id: i === 0 ? "auto:quadro" : `auto:quadro:${i}`, item: "quadro", situacao: "executar", pavimentoId: c.pavimentoId ?? pisos[0].id,
    nome: u ? `Quadro de distribuição · ${u} (automático)` : "Quadro de distribuição (automático)", pontos: [centroide(c.pontos!)], props: {},
  }));
  return { elementos: elementos.filter((e) => itemExiste(e.item)), avisos };
}

/** Telhado de 1 água sobre cada parte descoberta, com o lado alto contra o pavimento de cima e beiral nos outros lados. */
function telhadosEncostados(g: Grade, descoberta: Uint8Array, acima: Uint8Array, piso: Pavimento, base: number, c: ConfigCobertura, saida: Elemento[], delta: number, janelas: { p: Ponto; peitoril: number }[], alturaCima: number) {
  const { nx, ny } = g;
  const em = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && acima[j * nx + i] === 1;
  retangulos(g, descoberta).forEach((r, k) => {
    // Quanto de cada lado do retângulo encosta no pavimento de cima.
    const lados = {
      y0: Array.from({ length: r.i1 - r.i0 + 1 }, (_, d) => em(r.i0 + d, r.j0 - 1)).filter(Boolean).length,
      y1: Array.from({ length: r.i1 - r.i0 + 1 }, (_, d) => em(r.i0 + d, r.j1 + 1)).filter(Boolean).length,
      x0: Array.from({ length: r.j1 - r.j0 + 1 }, (_, d) => em(r.i0 - 1, r.j0 + d)).filter(Boolean).length,
      x1: Array.from({ length: r.j1 - r.j0 + 1 }, (_, d) => em(r.i1 + 1, r.j0 + d)).filter(Boolean).length,
    };
    const q = emMetros(g, r);
    const [lado, n] = (Object.entries(lados) as [keyof typeof lados, number][]).sort((a, b) => b[1] - a[1])[0];
    const b = Math.max(0, c.beiral);
    const encostado = n > 0;
    // Sem encostar em nada (ala separada), vira um telhado comum nas águas escolhidas.
    const x0 = q.x0 - (encostado && lado === "x0" ? 0 : b), x1 = q.x1 + (encostado && lado === "x1" ? 0 : b);
    const y0 = q.y0 - (encostado && lado === "y0" ? 0 : b), y1 = q.y1 + (encostado && lado === "y1" ? 0 : b);
    if (x1 - x0 < 0.6 || y1 - y0 < 0.6) return;
    const aoLongoDeX = encostado ? lado === "y0" || lado === "y1" : x1 - x0 >= y1 - y0;
    // O lado alto encosta na parede de cima e passa 10 cm abaixo do peitoril mais baixo das janelas
    // desse trecho (espaço do rufo). Sem janela no trecho, vai até 40 cm abaixo do teto de cima.
    // Se a inclinação da telha escolhida não couber, usa a colonial (25%) ou a termoacústica colorida.
    let inclinacao = c.inclinacao, telha = c.telha;
    let rufo = 0, notaRufo = "";
    if (encostado) {
      const linha = lado === "y0" ? q.y0 : lado === "y1" ? q.y1 : lado === "x0" ? q.x0 : q.x1;
      const naLinha = janelas.filter(({ p }) => aoLongoDeX
        ? Math.abs(p[1] - linha) < 0.4 && p[0] > x0 - 0.05 && p[0] < x1 + 0.05
        : Math.abs(p[0] - linha) < 0.4 && p[1] > y0 - 0.05 && p[1] < y1 + 0.05);
      const peitoril = naLinha.length ? Math.min(...naLinha.map((j) => j.peitoril)) : null;
      const limite = delta + (peitoril != null ? peitoril - 0.1 : alturaCima - 0.4);
      const vao = aoLongoDeX ? y1 - y0 : x1 - x0;
      const maxima = Math.floor(((limite - base) / Math.max(0.5, vao - b)) * 100);
      if (inclinacao > maxima) {
        inclinacao = Math.max(5, maxima);
        const minima = INCLINACAO_MINIMA[telha as TelhaTipo] ?? 30;
        if (inclinacao < minima) telha = (telha === "ceramica" || telha === "concreto") && inclinacao >= INCLINACAO_MINIMA.colonial ? "colonial" : "termoacustica";
      }
      rufo = n * g.s; // só o trecho que encosta de fato na parede de cima
      notaRufo = `Encontro do telhado com a parede de cima: ${n2(rufo)} m${peitoril != null ? ` (passa abaixo do peitoril de ${n2(peitoril)} m)` : ""}`;
    }
    const props: Record<string, number | string> = {
      ajuste: "livre", forma: encostado ? "uma" : c.forma, telha, inclinacao, cumeeira: aoLongoDeX ? "x" : "y",
      alto: lado === "y0" || lado === "x0" ? "inicio" : "fim", altura: base, beiral: b, calha: c.calha, areaProjetada: Math.round((x1 - x0) * (y1 - y0) * 100) / 100,
    };
    if (encostado) { props.encostado = "sim"; props["q:rufoEncosto"] = Math.round(rufo * 100) / 100; props["m:rufoEncosto"] = notaRufo; }
    saida.push({ id: `auto:telhado-baixo:${piso.id}:${k}`, item: "telhado", situacao: "executar", pavimentoId: piso.id, nome: `Telhado do ${piso.nome.toLowerCase()} ${k + 1} (automático)`,
      pontos: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fechado: true, props });
  });
}

// ------------------------------------------------------------------ acabamento externo
/** Pintura ou textura nas faces das paredes voltadas para fora da projeção do pavimento. */
function facesExternas(g: Grade, m: Uint8Array, piso: Pavimento, els: Elemento[], ac: ConfigAcabamento, saida: Elemento[]) {
  const naProjecao = (q: Ponto) => {
    const i = Math.floor((q[0] - g.x0) / g.s), j = Math.floor((q[1] - g.y0) / g.s);
    return i >= 0 && j >= 0 && i < g.nx && j < g.ny && m[j * g.nx + i] === 1;
  };
  for (const w of paredesDaEdificacao(els)) {
    const ts = trechosDe(w);
    const ja = new Set(els.filter((f) => (f.item === "pintura" || f.item === "revestimento") && f.hospedeiro === w.id && f.situacao !== "remover").map((f) => f.face ?? "A"));
    const esp = espessura(w);
    let acum = 0;
    const faixas: { face: "A" | "B"; de: number; ate: number }[] = [];
    for (const t of ts) {
      const L = comprimentoTrecho(t);
      const r = pontoNaPosicao(ts, acum + L / 2);
      if (r && L > 0.05) {
        const nrm: Ponto = [-r.tangente[1], r.tangente[0]];
        const lado = (sinal: number): Ponto => [r.ponto[0] + nrm[0] * sinal * (esp / 2 + 0.12), r.ponto[1] + nrm[1] * sinal * (esp / 2 + 0.12)];
        const foraA = !naProjecao(lado(1)), foraB = !naProjecao(lado(-1));
        if (foraA !== foraB) {
          const mp = maisProximo(ts, foraA ? lado(1) : lado(-1));
          const face: "A" | "B" = mp && mp.lado === 1 ? "A" : "B";
          const ult = faixas[faixas.length - 1];
          if (ult && ult.face === face && Math.abs(ult.ate - acum) < 1e-6) ult.ate = acum + L;
          else faixas.push({ face, de: acum, ate: acum + L });
        }
      }
      acum += L;
    }
    faixas.filter((f) => !ja.has(f.face)).forEach((f, i) => {
      saida.push({ id: `auto:externo:${w.id}:${i}`, item: "pintura", situacao: "executar", pavimentoId: piso.id, nome: ac.externo === "textura" ? "Textura externa (automática)" : "Pintura externa (automática)",
        hospedeiro: w.id, face: f.face, intervalo: [Math.round(f.de * 1000) / 1000, Math.round(f.ate * 1000) / 1000], props: { cor: ac.cor, material: ac.externo === "textura" ? "textura" : "fosco", de: 0, ate: 0 } });
    });
  }
}

// ------------------------------------------------------------------ conferências por norma
const USO: Record<string, { nome: string; area: number; janela: number }> = {
  sala: { nome: "Sala", area: 8, janela: 1 / 6 }, quarto: { nome: "Quarto", area: 6, janela: 1 / 6 },
  cozinha: { nome: "Cozinha", area: 4, janela: 1 / 8 }, servico: { nome: "Área de serviço", area: 2, janela: 1 / 8 },
  banheiro: { nome: "Banheiro", area: 1.5, janela: 1 / 8 },
};

/** Cômodos (área mínima, iluminação e ventilação) e escada atravessando parede. */
function conferirPavimento(piso: Pavimento, els: Elemento[], avisos: Aviso[], soleira: number | null) {
  const paredes = els.filter((e) => e.item === "parede" && e.situacao !== "remover");
  // Rampa do térreo: precisa encostar na casa e chegar numa porta.
  if (soleira != null) for (const e of els) {
    if (e.item !== "rampa" || !nova(e) || (e.pontos?.length ?? 0) !== 4) continue;
    const r = rampaEncostada(e, paredesDaEdificacao(els), soleira);
    if (r.props.encostada !== "sim") {
      if (paredesDaEdificacao(els).length) avisos.push({ texto: `${piso.nome}: a rampa está solta. Aproxime um lado dela de uma parede (até 80 cm) para ela se ligar à casa.`, elementoId: e.id });
      continue;
    }
    const xs = r.pontos!.map((q) => q[0]), ys = r.pontos!.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const lado = String(r.props.sobeAuto);
    const a: Ponto = lado === "x0" ? [x0, y0] : lado === "x1" ? [x1, y0] : lado === "y0" ? [x0, y0] : [x0, y1];
    const b: Ponto = lado === "x0" ? [x0, y1] : lado === "x1" ? [x1, y1] : lado === "y0" ? [x1, y0] : [x1, y1];
    const chegaNaPorta = els.some((d) => {
      if (d.item !== "porta" || d.situacao === "remover" || !d.hospedeiro) return false;
      const host = paredes.find((w) => w.id === d.hospedeiro);
      const q = host && pontoNaPosicao(trechosDe(host), d.posicao ?? 0);
      return !!q && distSeg(q.ponto, a, b) <= espessura(host!) / 2 + 0.15;
    });
    if (!chegaNaPorta) avisos.push({ texto: `${piso.nome}: a rampa chega numa parede sem porta. Leve a rampa até a porta ou coloque uma porta no fim dela.`, elementoId: e.id });
  }
  for (const c of els) {
    if (c.item !== "piso" || c.situacao === "remover" || (c.pontos?.length ?? 0) < 3) continue;
    const uso = USO[String(c.props.uso ?? "")];
    if (!uso) continue;
    const A = Math.abs(areaDoPoligono(c.pontos!));
    const nome = c.nome ? `${uso.nome} "${c.nome}"` : uso.nome;
    if (A < uso.area - 1e-6) avisos.push({ texto: `${piso.nome}: ${nome} com ${n2(A)} m². O usual nos códigos de obras é no mínimo ${n2(uso.area)} m².`, elementoId: c.id });
    // Janelas nas paredes que contornam o cômodo.
    let vao = 0;
    for (const j of els) {
      if (j.item !== "janela" || j.situacao === "remover" || !j.hospedeiro) continue;
      const host = paredes.find((w) => w.id === j.hospedeiro);
      if (!host) continue;
      const r = pontoNaPosicao(trechosDe(host), j.posicao ?? 0);
      if (!r) continue;
      const perto = c.pontos!.some((a, i) => { const b = c.pontos![(i + 1) % c.pontos!.length]; return distSeg(r.ponto, a, b) <= espessura(host) / 2 + 0.2; });
      if (perto) vao += num(j.props.largura, 1.2) * num(j.props.altura, 1.2);
    }
    const minimo = A * uso.janela;
    if (vao < minimo - 1e-6) {
      const fracao = uso.janela > 0.15 ? "1/6" : "1/8";
      avisos.push({ texto: `${piso.nome}: ${nome} com ${n2(vao)} m² de janela; para ${n2(A)} m² o mínimo usual é ${fracao} da área (${n2(minimo)} m²)${uso.nome === "Banheiro" ? " ou ventilação mecânica" : ""}.`, elementoId: c.id });
    }
  }
  for (const e of els) {
    if (e.item !== "escada" || !e.pontos?.[0] || e.situacao === "remover") continue;
    const contorno = geometriaDaEscada(e.pontos[0], e.rotacao ?? 0, { ...propsPadrao("escada"), ...e.props }).contorno;
    const encolhido = encolher(contorno, 0.06);
    const bate = paredes.some((w) => amostrarPercurso(trechosDe(w)).some((q, i, arr) => {
      if (i === arr.length - 1) return false;
      const b = arr[i + 1], L = Math.hypot(b[0] - q[0], b[1] - q[1]), n = Math.max(1, Math.ceil(L / 0.05));
      for (let t = 0; t <= n; t++) if (pontoDentro([q[0] + ((b[0] - q[0]) * t) / n, q[1] + ((b[1] - q[1]) * t) / n], encolhido)) return true;
      return false;
    }));
    if (bate) avisos.push({ texto: `${piso.nome}: a escada atravessa uma parede. Mova ou gire a escada.`, elementoId: e.id });
  }
}
const distSeg = (p: Ponto, a: Ponto, b: Ponto) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/**
 * Bordas livres do vão da escada no andar onde ela chega: tudo menos a saída do último lance e os lados
 * encostados numa parede. Volta as linhas do guarda-corpo (NBR 9077: 1,10 m).
 */
function bordasDoVaoDaEscada(ge: ReturnType<typeof geometriaDaEscada>, centro: Ponto, rotacao: number, paredes: Elemento[]): Ponto[][] {
  if (ge.forma === "helicoidal") return [];
  const [U, V] = ge.dimensoes, w = ge.largura;
  const rad = (rotacao * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
  const mundo = (u: number, v: number): Ponto => [r4(centro[0] + u * c - v * s), r4(centro[1] + u * s + v * c)];
  // Lados do contorno em (u, v) e o trecho de cada um por onde se chega ao andar.
  type Lado = { a: [number, number]; b: [number, number]; livre?: [number, number] };
  const lados: Lado[] = [
    { a: [-U / 2, -V / 2], b: [U / 2, -V / 2] }, { a: [U / 2, -V / 2], b: [U / 2, V / 2] },
    { a: [U / 2, V / 2], b: [-U / 2, V / 2] }, { a: [-U / 2, V / 2], b: [-U / 2, -V / 2] },
  ];
  const L = (l: Lado) => Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
  if (ge.forma === "reta") lados[1].livre = [0, V];
  else if (ge.forma === "L") lados[2].livre = [0, w];
  else lados[3].livre = [0, V - w - 0.1];
  const perto = (q: Ponto) => paredes.some((pw) => trechosDe(pw).some((t) => distSeg(q, t.a, t.b) <= espessura(pw) / 2 + 0.06));
  const saida: Ponto[][] = [];
  for (const l of lados) {
    const comp = L(l);
    const partes: [number, number][] = l.livre ? [[0, l.livre[0]], [l.livre[1], comp]] : [[0, comp]];
    for (const [t0, t1] of partes) {
      if (t1 - t0 < 0.1) continue;
      const em = (t: number) => mundo(l.a[0] + ((l.b[0] - l.a[0]) * t) / comp, l.a[1] + ((l.b[1] - l.a[1]) * t) / comp);
      const a = em(t0), b = em(t1), m = em((t0 + t1) / 2);
      if (perto(a) && perto(b) && perto(m)) continue;
      saida.push([a, b]);
    }
  }
  return saida;
}

/** Polígono encolhido em direção ao centroide (aproximação suficiente para a conferência). */
const encolher = (pts: Ponto[], d: number): Ponto[] => {
  const c = centroide(pts);
  return pts.map((q) => { const L = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1; return [q[0] - ((q[0] - c[0]) / L) * d, q[1] - ((q[1] - c[1]) / L) * d] as Ponto; });
};

/** Bordas de uma região que não encostam na região vizinha, como linhas abertas (para guarda-corpo). */
function bordasLivres(g: Grade, regiao: Uint8Array, vizinha: Uint8Array): Ponto[][] {
  const naVizinha = (q: Ponto) => {
    const i = Math.floor((q[0] - g.x0) / g.s), j = Math.floor((q[1] - g.y0) / g.s);
    return i >= 0 && j >= 0 && i < g.nx && j < g.ny && vizinha[j * g.nx + i] === 1;
  };
  const linhas: Ponto[][] = [];
  for (const laco of contornos(g, regiao)) {
    if (Math.abs(areaDoPoligono(laco)) < 0.5) continue;
    const n = laco.length;
    // A região fica à esquerda de cada aresta; a borda é livre se do lado de fora não houver a vizinha.
    const livre = laco.map((a, k) => {
      const b = laco[(k + 1) % n];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const fora: Ponto = [(a[0] + b[0]) / 2 + ((b[1] - a[1]) / L) * g.s * 1.5, (a[1] + b[1]) / 2 - ((b[0] - a[0]) / L) * g.s * 1.5];
      return !naVizinha(fora);
    });
    if (livre.every(Boolean)) { linhas.push([...laco, laco[0]]); continue; }
    const inicio = livre.findIndex((v, k) => v && !livre[(k - 1 + n) % n]);
    if (inicio < 0) continue;
    let atual: Ponto[] | null = null;
    for (let d = 0; d < n; d++) {
      const k = (inicio + d) % n;
      if (livre[k]) { if (!atual) atual = [laco[k]]; atual.push(laco[(k + 1) % n]); }
      else if (atual) { linhas.push(atual); atual = null; }
    }
    if (atual) linhas.push(atual);
  }
  return linhas.filter((l) => l.length >= 2);
}

function propsPadrao(item: string): Record<string, number | string> {
  const i = CATALOGO.find((x) => x.id === item);
  return Object.fromEntries((i?.props ?? []).map((p) => [p.chave, p.padrao]));
}

function lajes(g: Grade, regiao: Uint8Array, prefixo: string, piso: Pavimento, nivel: number, furosEscada: Ponto[][], exposta: number, motivo: string, saida: Elemento[], lt = LAJE_LT, nota = "") {
  const lacos = contornos(g, regiao);
  const externos = lacos.filter((p) => areaDoPoligono(p) > 0);
  const internos = lacos.filter((p) => areaDoPoligono(p) < 0).map((p) => p.slice().reverse());
  const areaTotal = externos.reduce((s, p) => s + areaDoPoligono(p), 0) || 1;
  externos.forEach((p, i) => {
    const furos = [...internos, ...furosEscada].filter((f) => f.length && pontoDentro(centroide(f), p));
    const parte = areaDoPoligono(p) / areaTotal;
    const props: Record<string, number | string> = { lt: String(lt), enchimento: "ceramica", nivel: Math.round(nivel * 1000) / 1000 };
    if (nota) props.dimensionamento = `Pré-dimensionamento: ${nota}`;
    if (exposta * parte > 0.5) { props.impermeabilizar = "sim"; props.areaExposta = Math.round(exposta * parte * 100) / 100; props["m:areaExposta"] = `${motivo}: ${n2(exposta * parte)} m²`; }
    saida.push({ id: `${prefixo}:${i}`, item: "laje", situacao: "executar", pavimentoId: piso.id, nome: `Laje ${piso.nome.toLowerCase()} (automática)`, pontos: p, fechado: true, furos, props });
  });
}
const centroide = (p: Ponto[]): Ponto => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
