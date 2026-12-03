/**
 * Rampa desenhada como retângulo: de que lado ela sobe, quanto sobe e em que comprimento.
 * O lado alto é o que encosta na edificação (calculado em automaticos.ts e guardado em props.sobeAuto);
 * o desnível, quando não informado, é o do piso da casa acima do terreno (props.desnivelAuto).
 */
import type { Ponto } from "./geometria";

export type LadoRampa = "x0" | "x1" | "y0" | "y1";
export type GeometriaRampa = { x0: number; x1: number; y0: number; y1: number; sobe: LadoRampa; aoLongoDeX: boolean; L: number; W: number; h: number; i: number;
  /** Altura do pé da rampa (sobre a calçada) e desnível vencido. */
  base: number; desnivel: number };

const lado = (v: unknown): LadoRampa | null => (v === "x0" || v === "x1" || v === "y0" || v === "y1" ? v : null);
const num = (v: unknown) => { const x = typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };

export function geometriaDaRampa(pontos: Ponto[], props: Record<string, number | string>): GeometriaRampa | null {
  if (pontos.length < 3) return null;
  const xs = pontos.map((q) => q[0]), ys = pontos.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sobe = lado(props.sobe) ?? lado(props.sobeAuto) ?? (x1 - x0 >= y1 - y0 ? "x1" : "y1");
  const aoLongoDeX = sobe === "x0" || sobe === "x1";
  const L = aoLongoDeX ? x1 - x0 : y1 - y0, W = aoLongoDeX ? y1 - y0 : x1 - x0;
  const informado = num(props.desnivel);
  const h = informado > 0 ? informado : num(props.desnivelAuto) || 0.15;
  const base = Math.max(0, Math.min(h - 0.01, num(props.baseAuto)));
  const desnivel = h - base;
  return { x0, x1, y0, y1, sobe, aoLongoDeX, L, W, h, i: L > 0 ? desnivel / L : 0, base, desnivel };
}

/** Face reta de parede: eixo, espessura e intervalo ao longo do eixo. */
type Face = { vertical: boolean; c: number; esp: number; a: number; b: number };

/**
 * Encosta a rampa na edificação: o lado do retângulo mais perto de uma face externa de parede
 * (até 0,80 m de folga) vai até essa face, e a rampa passa a subir para lá, vencendo a soleira.
 * Rampa já com lado escolhido (props.sobe) só é encostada daquele lado.
 */
export function rampaEncostada<T extends { pontos?: Ponto[]; props: Record<string, number | string> }>(rampa: T, paredes: { pontos?: Ponto[]; fechado?: boolean; props: Record<string, number | string> }[], soleira: number): T {
  const pts = rampa.pontos ?? [];
  if (pts.length !== 4) return rampa;
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // Só retângulo alinhado aos eixos.
  if (!pts.every((q) => (Math.abs(q[0] - x0) < 1e-3 || Math.abs(q[0] - x1) < 1e-3) && (Math.abs(q[1] - y0) < 1e-3 || Math.abs(q[1] - y1) < 1e-3))) return rampa;
  const faces: Face[] = [];
  for (const w of paredes) {
    const p = w.pontos ?? [];
    const n = w.fechado ? p.length : p.length - 1;
    const esp = num(w.props.espessura) || 0.15;
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if (Math.abs(a[0] - b[0]) < 1e-3) faces.push({ vertical: true, c: a[0], esp, a: Math.min(a[1], b[1]), b: Math.max(a[1], b[1]) });
      else if (Math.abs(a[1] - b[1]) < 1e-3) faces.push({ vertical: false, c: a[1], esp, a: Math.min(a[0], b[0]), b: Math.max(a[0], b[0]) });
    }
  }
  const sobreposto = (a: number, b: number, f: Face) => Math.min(b, f.b) - Math.max(a, f.a) >= Math.min(0.6, (b - a) * 0.5);
  const fixo = lado(rampa.props.sobe);
  let melhor: { lado: LadoRampa; folga: number; face: number } | null = null;
  const testar = (l: LadoRampa, folga: number, face: number) => {
    if (fixo && fixo !== l) return;
    if (folga < -0.3 || folga > 0.8) return;
    if (!melhor || Math.abs(folga) < Math.abs(melhor.folga)) melhor = { lado: l, folga, face };
  };
  for (const f of faces) {
    if (f.vertical && sobreposto(y0, y1, f)) {
      testar("x1", f.c - f.esp / 2 - x1, f.c - f.esp / 2);
      testar("x0", x0 - (f.c + f.esp / 2), f.c + f.esp / 2);
    } else if (!f.vertical && sobreposto(x0, x1, f)) {
      testar("y1", f.c - f.esp / 2 - y1, f.c - f.esp / 2);
      testar("y0", y0 - (f.c + f.esp / 2), f.c + f.esp / 2);
    }
  }
  const m = melhor as { lado: LadoRampa; folga: number; face: number } | null;
  if (!m) return rampa;
  if (m.lado === "x1") x1 = m.face; else if (m.lado === "x0") x0 = m.face; else if (m.lado === "y1") y1 = m.face; else y0 = m.face;
  if (x1 - x0 < 0.3 || y1 - y0 < 0.3) return rampa;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const novos: Ponto[] = pts.map((q) => [r3(Math.abs(q[0] - Math.min(...xs)) < 1e-3 ? x0 : x1), r3(Math.abs(q[1] - Math.min(...ys)) < 1e-3 ? y0 : y1)]);
  return { ...rampa, pontos: novos, props: { ...rampa.props, sobeAuto: m.lado, desnivelAuto: soleira, encostada: "sim" } };
}
