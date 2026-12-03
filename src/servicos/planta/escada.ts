/**
 * Escada posicionada na planta: a partir da forma (reta, em L, em U ou helicoidal), da largura e da altura a vencer,
 * calcula espelho e piso pela fórmula de Blondel (63 a 65 cm), os degraus em planta, o volume de concreto,
 * a área de revestimento e o comprimento de corrimão. Mesma conta na planta, no 3D e no orçamento.
 */
import type { Ponto } from "./geometria";

export type FormaEscada = "reta" | "L" | "U" | "helicoidal";
export const ROTULO_FORMA_ESCADA: Record<FormaEscada, string> = { reta: "Reta", L: "Em L", U: "Em U", helicoidal: "Helicoidal" };

/** Altura padrão quando não há pavimento acima: pé-direito usual + laje. */
export const ALTURA_PADRAO_ESCADA = 2.92;
export const ESPELHO_MAXIMO = 0.18;

export type Degrau = { pontos: Ponto[]; topo: number; patamar?: boolean };
export type GeometriaEscada = {
  forma: FormaEscada;
  largura: number;
  altura: number;
  /** Número de espelhos, altura do espelho e profundidade do piso. */
  espelhos: number; espelho: number; piso: number;
  blondel: number;
  degraus: Degrau[];
  contorno: Ponto[];
  /** Linha da seta de subida, do primeiro degrau ao último. */
  seta: Ponto[];
  comprimentoInclinado: number;
  volume: number;
  areaRevestimento: number;
  corrimao: number;
  /** Dimensões do retângulo ocupado (ao longo da subida × de lado). */
  dimensoes: [number, number];
  avisos: string[];
};

const num = (v: unknown, padrao: number) => {
  const x = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) && x > 0 ? x : padrao;
};

export function geometriaDaEscada(
  centro: Ponto, rotacao: number, props: Record<string, number | string>,
): GeometriaEscada {
  const forma = (["reta", "L", "U", "helicoidal"].includes(String(props.forma)) ? props.forma : "reta") as FormaEscada;
  const largura = Math.min(3, Math.max(0.5, num(props.largura, 0.9)));
  const altura = Math.min(8, Math.max(0.3, num(props.altura, 0) || num(props.alturaAuto, ALTURA_PADRAO_ESCADA)));
  const espelhos = Math.max(2, Math.ceil(altura / ESPELHO_MAXIMO - 1e-9));
  const espelho = altura / espelhos;
  const piso = Math.min(0.32, Math.max(0.26, 0.64 - 2 * espelho));
  const blondel = 2 * espelho + piso;
  const T = espelhos - 1; // o último espelho chega ao piso de cima
  const avisos: string[] = [];
  const cm = (v: number) => (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  if (blondel < 0.63 - 1e-6 || blondel > 0.65 + 1e-6) avisos.push(`Escada fora da fórmula de Blondel: 2 × ${cm(espelho)} + ${cm(piso)} = ${cm(blondel)} cm (o usual é de 63 a 65 cm)`);
  if (largura < 0.8 - 1e-6) avisos.push(`Escada com ${cm(largura)} cm de largura: o mínimo usual é 80 cm`);

  const rad = (rotacao * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
  const mundo = (u: number, v: number): Ponto => [centro[0] + u * c - v * s, centro[1] + u * s + v * c];
  const ret = (u0: number, u1: number, v0: number, v1: number): Ponto[] => [mundo(u0, v0), mundo(u1, v0), mundo(u1, v1), mundo(u0, v1)];
  const degraus: Degrau[] = [];
  let seta: Ponto[] = [];
  let dims: [number, number];
  let lances: number[] = [];
  let patamares = 0;
  let bordaPatamar = 0;

  if (forma === "helicoidal") {
    const D = Math.max(1.2, 2 * largura + 0.15), R = D / 2, r0 = 0.075;
    const passo = (Math.PI * 2) / 13; // cerca de 28° por degrau
    for (let i = 0; i < T; i++) {
      const a0 = i * passo, a1 = (i + 1) * passo;
      const pts: Ponto[] = [];
      for (let k = 0; k <= 4; k++) { const a = a0 + ((a1 - a0) * k) / 4; pts.push(mundo(R * Math.cos(a), R * Math.sin(a))); }
      pts.push(mundo(r0 * Math.cos(a1), r0 * Math.sin(a1)), mundo(r0 * Math.cos(a0), r0 * Math.sin(a0)));
      degraus.push({ pontos: pts, topo: (i + 1) * espelho });
    }
    const rm = R * 0.62;
    seta = Array.from({ length: Math.min(T, 26) + 1 }, (_, k) => { const a = (k + 0.5) * passo * (T / Math.min(T, 26)); return mundo(rm * Math.cos(a), rm * Math.sin(a)); });
    dims = [D, D];
    const contorno = Array.from({ length: 24 }, (_, k) => mundo(R * Math.cos((k / 24) * Math.PI * 2), R * Math.sin((k / 24) * Math.PI * 2)));
    const helice = Math.hypot(T * passo * rm, altura);
    return {
      forma, largura, altura, espelhos, espelho, piso: passo * rm, blondel: 2 * espelho + passo * rm, degraus, contorno, seta,
      comprimentoInclinado: helice, volume: 0, areaRevestimento: 0, corrimao: helice, dimensoes: dims, avisos: avisos.filter((a) => !a.includes("Blondel")),
    };
  }

  if (forma === "reta") {
    const Lu = T * piso;
    const a = -Lu / 2, b = -largura / 2;
    for (let i = 0; i < T; i++) degraus.push({ pontos: ret(a + i * piso, a + (i + 1) * piso, b, b + largura), topo: (i + 1) * espelho });
    seta = [mundo(a + piso / 2, 0), mundo(a + Lu - piso / 2, 0)];
    dims = [Lu, largura];
    lances = [T];
  } else if (forma === "L") {
    const t1 = Math.ceil((T - 1) / 2), t2 = Math.max(0, T - 1 - t1);
    const U = t1 * piso + largura, V = largura + t2 * piso;
    const a = -U / 2, b = -V / 2;
    for (let i = 0; i < t1; i++) degraus.push({ pontos: ret(a + i * piso, a + (i + 1) * piso, b, b + largura), topo: (i + 1) * espelho });
    const up = a + t1 * piso;
    degraus.push({ pontos: ret(up, up + largura, b, b + largura), topo: (t1 + 1) * espelho, patamar: true });
    for (let j = 0; j < t2; j++) degraus.push({ pontos: ret(up, up + largura, b + largura + j * piso, b + largura + (j + 1) * piso), topo: (t1 + 2 + j) * espelho });
    seta = [mundo(a + piso / 2, b + largura / 2), mundo(up + largura / 2, b + largura / 2), mundo(up + largura / 2, b + V - piso / 2)];
    dims = [U, V];
    lances = [t1, t2];
    patamares = largura * largura;
    bordaPatamar = largura;
  } else {
    const g = 0.1;
    const t1 = Math.ceil((T - 1) / 2), t2 = Math.max(0, T - 1 - t1);
    const U = t1 * piso + largura, V = 2 * largura + g;
    const a = -U / 2, b = -V / 2;
    for (let i = 0; i < t1; i++) degraus.push({ pontos: ret(a + i * piso, a + (i + 1) * piso, b, b + largura), topo: (i + 1) * espelho });
    const up = a + t1 * piso;
    degraus.push({ pontos: ret(up, up + largura, b, b + V), topo: (t1 + 1) * espelho, patamar: true });
    for (let j = 0; j < t2; j++) degraus.push({ pontos: ret(up - (j + 1) * piso, up - j * piso, b + largura + g, b + V), topo: (t1 + 2 + j) * espelho });
    seta = [mundo(a + piso / 2, b + largura / 2), mundo(up + largura / 2, b + largura / 2), mundo(up + largura / 2, b + V - largura / 2), mundo(up - t2 * piso + piso / 2, b + V - largura / 2)];
    dims = [U, V];
    lances = [t1, t2];
    patamares = largura * V;
    bordaPatamar = 2 * largura + V;
  }

  const [U, V] = dims;
  const contorno = [mundo(-U / 2, -V / 2), mundo(U / 2, -V / 2), mundo(U / 2, V / 2), mundo(-U / 2, V / 2)];
  const inclinado = lances.reduce((soma, t) => soma + Math.hypot(t * piso, t * espelho), 0);
  // Laje de 12 cm sob cada lance + degraus (meio prisma de cada espelho) + patamares.
  const t = 0.12;
  const degrausVol = lances.reduce((soma, n) => soma + n * piso * espelho / 2, 0) * largura;
  const volume = largura * inclinado * t + degrausVol + patamares * t;
  const areaRevestimento = largura * (T - (patamares ? 1 : 0)) * piso + largura * espelhos * espelho + patamares;
  return {
    forma, largura, altura, espelhos, espelho, piso, blondel, degraus, contorno, seta,
    comprimentoInclinado: inclinado, volume, areaRevestimento, corrimao: inclinado + bordaPatamar, dimensoes: dims, avisos,
  };
}
