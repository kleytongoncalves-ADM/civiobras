/**
 * Telhado desenhado como área (projeção da cobertura, já com o beiral).
 * A partir do retângulo envolvente, da forma (1, 2 ou 4 águas), da inclinação e da direção da cumeeira,
 * calcula a geometria usada na planta, no 3D e nos quantitativos.
 */
import type { Ponto } from "./geometria";

export type FormaTelhado = "uma" | "duas" | "quatro";
export type TelhaTipo = "ceramica" | "colonial" | "concreto" | "fibrocimento" | "metalica" | "termoacustica";

/** Inclinação mínima usual de cada telha, em % (catálogos dos fabricantes e NBR 15310 para cerâmicas). */
export const INCLINACAO_MINIMA: Record<TelhaTipo, number> = { ceramica: 30, colonial: 25, concreto: 30, fibrocimento: 15, metalica: 5, termoacustica: 5 };
export const ROTULO_TELHA: Record<TelhaTipo, string> = {
  ceramica: "Cerâmica portuguesa", colonial: "Cerâmica colonial", concreto: "Concreto", fibrocimento: "Fibrocimento 6 mm", metalica: "Aço 0,5 mm", termoacustica: "Termoacústica 30 mm",
};
export const ROTULO_FORMA: Record<FormaTelhado, string> = { uma: "1 água", duas: "2 águas", quatro: "4 águas" };

export type GeometriaTelhado = {
  x0: number; y0: number; x1: number; y1: number;
  forma: FormaTelhado;
  /** Cumeeira paralela a x (true) ou a y. */
  aoLongoDeX: boolean;
  /** Inclinação (fração: 0,30 = 30%). */
  i: number;
  /** Alturas: apoio no respaldo das paredes, borda do beiral e topo (cumeeira), em metros. */
  base: number; beiralAltura: number; topo: number;
  /** Largura do beiral, além da face externa das paredes. */
  beiral: number;
  /** Comprimento ao longo da cumeeira e vão perpendicular a ela. */
  L: number; V: number;
  cumeeira: [Ponto, Ponto] | null;
  espigoes: [Ponto, Ponto][];
  /** Comprimento real (inclinado) de cada espigão. */
  espigaoReal: number;
  /** Setas de caimento: ponto de saída, direção (unitária) no plano. */
  caimentos: { p: Ponto; d: Ponto }[];
  /** Fator de inclinação √(1 + i²). */
  fator: number;
  /** 1 água: lado alto no fim do vão (t = V, padrão) ou no início (t = 0). */
  altoNoFim: boolean;
};

export function geometriaDoTelhado(pontos: Ponto[], props: Record<string, number | string>): GeometriaTelhado | null {
  if (pontos.length < 2) return null;
  const xs = pontos.map((p) => p[0]), ys = pontos.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const lx = x1 - x0, ly = y1 - y0;
  if (lx < 0.1 || ly < 0.1) return null;
  const forma = (["uma", "duas", "quatro"].includes(String(props.forma)) ? props.forma : "duas") as FormaTelhado;
  const dir = String(props.cumeeira ?? "auto");
  const aoLongoDeX = dir === "x" ? true : dir === "y" ? false : lx >= ly;
  const i = Math.max(0.02, Number(props.inclinacao ?? 30) / 100);
  const base = Number(props.altura ?? 2.8);
  const L = aoLongoDeX ? lx : ly, V = aoLongoDeX ? ly : lx;
  // O telhado apoia no respaldo (altura das paredes); o beiral desce além da parede na mesma inclinação.
  const beiral = Math.max(0, Math.min(Number(props.beiral ?? 0.5), V / 2 - 0.05, L / 2 - 0.05));
  const beiralAltura = base - i * beiral;
  const fator = Math.sqrt(1 + i * i);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  // Ponto no sistema da cumeeira: s ao longo dela, t no vão (0..V).
  const P = (s: number, t: number): Ponto => (aoLongoDeX ? [x0 + s, y0 + t] : [x0 + t, y0 + s]);
  const ao = (dx: number, dy: number): Ponto => (aoLongoDeX ? [dx, dy] : [dy, dx]);
  let cumeeira: [Ponto, Ponto] | null = null;
  let espigoes: [Ponto, Ponto][] = [];
  let topo = base;
  let caimentos: { p: Ponto; d: Ponto }[] = [];
  const altoNoFim = String(props.alto ?? "fim") !== "inicio";
  if (forma === "uma") {
    topo = beiralAltura + i * V;
    caimentos = [{ p: [cx, cy], d: ao(0, altoNoFim ? -1 : 1) }];
  } else if (forma === "duas") {
    topo = beiralAltura + (i * V) / 2;
    cumeeira = [P(0, V / 2), P(L, V / 2)];
    caimentos = [{ p: P(L / 2, V / 4), d: ao(0, -1) }, { p: P(L / 2, (3 * V) / 4), d: ao(0, 1) }];
  } else {
    // 4 águas com todas as águas na mesma inclinação: espigões a 45° em planta.
    const m = Math.min(V / 2, L / 2);
    topo = beiralAltura + i * m;
    const a = P(m, V / 2), b = P(L - m, V / 2);
    cumeeira = L - 2 * m > 0.01 ? [a, b] : null;
    espigoes = [[P(0, 0), a], [P(0, V), a], [P(L, 0), b], [P(L, V), b]];
    caimentos = [
      { p: P(L / 2, V / 4), d: ao(0, -1) }, { p: P(L / 2, (3 * V) / 4), d: ao(0, 1) },
      { p: P(m / 2, V / 2), d: ao(-1, 0) }, { p: P(L - m / 2, V / 2), d: ao(1, 0) },
    ];
  }
  const espigaoReal = espigoes.length ? Math.hypot(espigoes[0][1][0] - espigoes[0][0][0], espigoes[0][1][1] - espigoes[0][0][1], topo - beiralAltura) : 0;
  return { x0, y0, x1, y1, forma, aoLongoDeX, i, base, beiralAltura, beiral, topo, L, V, cumeeira, espigoes, espigaoReal, caimentos, fator, altoNoFim };
}

/** Comprimento de cumeeira (2 águas) ou de cumeeira + espigões (4 águas), em metros reais. */
export function comprimentoDeCumeeira(g: GeometriaTelhado) {
  if (g.forma === "uma") return { q: 0, memoria: "Telhado de 1 água não tem cumeeira" };
  if (g.forma === "duas") return { q: g.L, memoria: `Cumeeira = ${fmt(g.L)} m` };
  const c = g.cumeeira ? Math.hypot(g.cumeeira[1][0] - g.cumeeira[0][0], g.cumeeira[1][1] - g.cumeeira[0][1]) : 0;
  const q = c + 4 * g.espigaoReal;
  return { q, memoria: `Cumeeira ${fmt(c)} m + 4 espigões × ${fmt(g.espigaoReal)} m = ${fmt(q)} m` };
}

/** Beirais que recebem calha: lados baixos das águas. */
export function comprimentoDeBeiral(g: GeometriaTelhado) {
  if (g.forma === "uma") return { q: g.L, memoria: `Lado baixo = ${fmt(g.L)} m` };
  if (g.forma === "duas") return { q: 2 * g.L, memoria: `2 beirais × ${fmt(g.L)} m = ${fmt(2 * g.L)} m` };
  const q = 2 * (g.L + g.V);
  return { q, memoria: `Contorno 2 × (${fmt(g.L)} + ${fmt(g.V)}) = ${fmt(q)} m` };
}

const fmt = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Retângulo envolvente de um contorno. */
function envolvente(pontos: Ponto[]) {
  const xs = pontos.map((p) => p[0]), ys = pontos.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/**
 * Quanto do menor dos dois contornos fica dentro do outro (0 a 1), pelo retângulo envolvente.
 * Dois telhados acima de 0,9 estão no mesmo lugar: na obra real só um deles existe.
 */
export function fracaoSobreposta(a: Ponto[], b: Ponto[]): number {
  if (a.length < 3 || b.length < 3) return 0;
  const r = envolvente(a), s = envolvente(b);
  const w = Math.min(r.x1, s.x1) - Math.max(r.x0, s.x0), h = Math.min(r.y1, s.y1) - Math.max(r.y0, s.y0);
  if (w <= 0 || h <= 0) return 0;
  const menor = Math.min((r.x1 - r.x0) * (r.y1 - r.y0), (s.x1 - s.x0) * (s.y1 - s.y0));
  return menor > 0 ? Math.min(1, (w * h) / menor) : 0;
}
