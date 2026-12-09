/**
 * Arranjo dos móveis de referência de um cômodo (só dão escala no 3D; não entram no orçamento).
 *
 * Cada peça é posta como numa casa de verdade:
 * - encostada numa parede que existe atrás dela (em cômodo integrado, o lado aberto não serve de encosto),
 *   afastada só a espessura do rodapé;
 * - sem ocupar o giro da porta nem a passagem do vão;
 * - peça alta não fica na frente de janela (o que encosta na parede tem de ficar abaixo do peitoril);
 * - sem encostar nas louças desenhadas (bacia com 40 cm livres de cada lado do eixo e 40 cm na frente;
 *   lavatório com 30 cm de cada lado do eixo e 40 cm na frente);
 * - com a área de uso livre na frente (porta do guarda-roupa, frente da bancada, entrada do box);
 * - nenhuma peça entra em outra.
 * Se uma peça não cabe em lugar nenhum com essas regras, ela não aparece (melhor do que aparecer errada).
 */
import { amostrarPercurso, maisProximo, pontoNaPosicao, type Ponto } from "./geometria";
import { espessuraDe } from "./desenho";
import { propsDe, trechosDe, vaosDe, type Elemento, type Geometria } from "./quantitativos";
import { FUNDO_DA_LOUCA } from "./loucas";

export type Ret = { x0: number; y0: number; x1: number; y1: number };
/** Para onde a frente da peça olha na planta (o fundo fica no lado oposto, encostado na parede). */
export type Frente = "+y" | "-y" | "+x" | "-x";
export type TipoMovel =
  | "camaCasal" | "camaSolteiro" | "criadoMudo" | "guardaRoupa" | "sofa3" | "mesaCentro" | "rackComTv"
  | "mesaJantar" | "bancadaComCuba" | "fogao4Bocas" | "geladeira" | "tanque" | "maquinaDeLavar" | "boxDeVidro" | "carro";

export type Colocacao = {
  tipo: TipoMovel;
  /** Largura da peça (ao longo da parede) e profundidade (para fora dela). */
  largura: number;
  profundidade: number;
  /** Pegada na planta (já girada). */
  ret: Ret;
  frente: Frente;
  /** Área livre exigida na frente da peça. */
  uso: Ret | null;
};

/** Medidas de fábrica (as mesmas de moveis3d.ts e dos modelos MOB-REF). */
const MEDIDA: Record<Exclude<TipoMovel, "guardaRoupa" | "bancadaComCuba">, [number, number]> = {
  camaCasal: [1.44, 1.96], camaSolteiro: [0.94, 1.96], criadoMudo: [0.46, 0.42], sofa3: [2.0, 0.9], mesaCentro: [0.8, 0.5],
  rackComTv: [1.6, 0.4], mesaJantar: [1.2, 1.5], fogao4Bocas: [0.51, 0.63], geladeira: [0.7, 0.72], tanque: [0.6, 0.55],
  maquinaDeLavar: [0.6, 0.66], boxDeVidro: [0.9, 0.9], carro: [1.92, 4.24],
};
/** Altura do que encosta na parede (para a regra da janela). */
const ALTURA_NA_PAREDE: Record<TipoMovel, number> = {
  camaCasal: 1.0, camaSolteiro: 1.0, criadoMudo: 0.57, guardaRoupa: 2.1, sofa3: 0.88, mesaCentro: 0, rackComTv: 1.24,
  mesaJantar: 0, bancadaComCuba: 1.0, fogao4Bocas: 0.9, geladeira: 1.8, tanque: 1.05, maquinaDeLavar: 0.85, boxDeVidro: 2.2, carro: 0,
};
/** Profundidade da área de uso livre na frente da peça. */
const USO: Record<TipoMovel, number> = {
  camaCasal: 0.5, camaSolteiro: 0.5, criadoMudo: 0.3, guardaRoupa: 0.55, sofa3: 0.35, mesaCentro: 0, rackComTv: 0.3,
  mesaJantar: 0, bancadaComCuba: 0.7, fogao4Bocas: 0.7, geladeira: 0.7, tanque: 0.6, maquinaDeLavar: 0.6, boxDeVidro: 0.6, carro: 0,
};

const EPS = 1e-6;
const area = (r: Ret) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
export const sobrepoe = (a: Ret, b: Ret, folga = 0) => a.x0 < b.x1 - folga && b.x0 < a.x1 - folga && a.y0 < b.y1 - folga && b.y0 < a.y1 - folga;
const contem = (fora: Ret, r: Ret) => r.x0 >= fora.x0 - 1e-4 && r.x1 <= fora.x1 + 1e-4 && r.y0 >= fora.y0 - 1e-4 && r.y1 <= fora.y1 + 1e-4;
const cortar = (r: Ret, c: Ret): Ret => ({ x0: Math.max(r.x0, c.x0), y0: Math.max(r.y0, c.y0), x1: Math.min(r.x1, c.x1), y1: Math.min(r.y1, c.y1) });

type Lado = "y0" | "y1" | "x0" | "x1";
const FRENTE_DO_LADO: Record<Lado, Frente> = { y0: "+y", y1: "-y", x0: "+x", x1: "-x" };

/** Pegada de uma peça encostada no lado `lado`, começando em `t` ao longo dele, com folga `g` da parede. */
function pegada(int: Ret, lado: Lado, t: number, w: number, d: number, g: number): Ret {
  switch (lado) {
    case "y0": return { x0: t, x1: t + w, y0: int.y0 + g, y1: int.y0 + g + d };
    case "y1": return { x0: t, x1: t + w, y0: int.y1 - g - d, y1: int.y1 - g };
    case "x0": return { y0: t, y1: t + w, x0: int.x0 + g, x1: int.x0 + g + d };
    case "x1": return { y0: t, y1: t + w, x0: int.x1 - g - d, x1: int.x1 - g };
  }
}
/** Faixa de profundidade `p` na frente da pegada. */
function naFrente(r: Ret, frente: Frente, p: number): Ret | null {
  if (p <= 0) return null;
  switch (frente) {
    case "+y": return { ...r, y0: r.y1, y1: r.y1 + p };
    case "-y": return { ...r, y1: r.y0, y0: r.y0 - p };
    case "+x": return { ...r, x0: r.x1, x1: r.x1 + p };
    case "-x": return { ...r, x1: r.x0, x0: r.x0 - p };
  }
}
const aoLongo = (lado: Lado) => (lado === "y0" || lado === "y1" ? "x" : "y");
const oposto: Record<Lado, Lado> = { y0: "y1", y1: "y0", x0: "x1", x1: "x0" };

type Janela = { lado: Lado; a: number; b: number; peitoril: number };

export type Comodo = {
  /** Faces internas das paredes (ou o contorno do piso onde não há parede). */
  int: Ret;
  /** Trechos de cada lado com parede atrás (intervalos ao longo do lado). */
  paredes: Record<Lado, [number, number][]>;
  janelas: Janela[];
  /** Giro e passagem das portas: nenhuma peça fica aí (a área de uso da peça pode cruzar). */
  portas: Ret[];
  /** Louças com as folgas de uso, escadas, rampas e piscinas: nada fica aí, nem a área de uso. */
  bloqueios: Ret[];
  /** Folga das peças até a parede (rodapé de 1,2 cm + 1 mm, ou 3 mm sem rodapé). */
  folga: number;
};

/** Lê o cômodo de um piso: faces internas, onde há parede, portas, janelas e louças. */
export function lerComodo(geo: Geometria, piso: Elemento): Comodo | null {
  const pts = amostrarPercurso(trechosDe(piso));
  if (pts.length < 3) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const caixa: Ret = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const pav = piso.pavimentoId ?? null;
  const paredesEl = geo.elementos.filter((w) => w.item === "parede" && w.situacao !== "remover" && (w.pavimentoId ?? null) === pav && (w.pontos?.length ?? 0) >= 2);
  // Face de parede mais próxima de q, voltada para dentro do cômodo no sentido `sentido` (perto do canto, a parede
  // perpendicular fica mais perto da sonda e não conta).
  const face = (q: Ponto, sentido: Ponto) => {
    let melhor: { ponto: Ponto; normal: Ponto; d: number } | null = null;
    for (const w of paredesEl) for (const tr of trechosDe(w)) {
      const r = maisProximo([tr], q);
      if (!r) continue;
      const d = Math.hypot(q[0] - r.ponto[0], q[1] - r.ponto[1]);
      if (d < 1e-6 || (melhor && d >= melhor.d)) continue;
      const n: Ponto = [(q[0] - r.ponto[0]) / d, (q[1] - r.ponto[1]) / d];
      if (n[0] * sentido[0] + n[1] * sentido[1] < 0.95) continue;
      const e = espessuraDe(w) / 2;
      melhor = { ponto: [r.ponto[0] + n[0] * e, r.ponto[1] + n[1] * e], normal: n, d: d - e };
    }
    return melhor;
  };
  const NORMAL: Record<Lado, Ponto> = { y0: [0, 1], y1: [0, -1], x0: [1, 0], x1: [-1, 0] };
  const int = { ...caixa };
  const paredes: Record<Lado, [number, number][]> = { y0: [], y1: [], x0: [], x1: [] };
  const coord = (lado: Lado) => (lado === "y0" ? caixa.y0 : lado === "y1" ? caixa.y1 : lado === "x0" ? caixa.x0 : caixa.x1);
  for (const lado of ["y0", "y1", "x0", "x1"] as Lado[]) {
    const eixo = aoLongo(lado);
    const [a0, a1] = eixo === "x" ? [caixa.x0, caixa.x1] : [caixa.y0, caixa.y1];
    const n = NORMAL[lado];
    const faces: number[] = [];
    let inicio: number | null = null;
    const passo = 0.05;
    for (let t = a0 + passo / 2; t < a1; t += passo) {
      // Sonda 30 cm para dentro do cômodo: a parede tem de estar no lado, até 25 cm dele, voltada para dentro.
      const c = coord(lado);
      const q: Ponto = eixo === "x" ? [t, c + n[1] * 0.3] : [c + n[0] * 0.3, t];
      const f = face(q, n);
      const ok = !!f && f.normal[0] * n[0] + f.normal[1] * n[1] > 0.95 && Math.abs((eixo === "x" ? f.ponto[1] : f.ponto[0]) - c) < 0.25;
      if (ok) faces.push(eixo === "x" ? f!.ponto[1] : f!.ponto[0]);
      if (ok && inicio === null) inicio = t - passo / 2;
      if (!ok && inicio !== null) { paredes[lado].push([inicio, t - passo / 2]); inicio = null; }
    }
    if (inicio !== null) paredes[lado].push([inicio, a1]);
    if (faces.length) {
      faces.sort((p, q) => p - q);
      const m = faces[Math.floor(faces.length / 2)];
      if (lado === "y0") int.y0 = Math.max(int.y0, m); else if (lado === "y1") int.y1 = Math.min(int.y1, m);
      else if (lado === "x0") int.x0 = Math.max(int.x0, m); else int.x1 = Math.min(int.x1, m);
    }
  }
  if (int.x1 - int.x0 < 0.5 || int.y1 - int.y0 < 0.5) return null;
  // Vãos nas paredes do cômodo.
  const janelas: Janela[] = [];
  const portas: Ret[] = [];
  const bloqueios: Ret[] = [];
  const ladoMaisPerto = (p: Ponto): { lado: Lado; d: number } => {
    const ds: [Lado, number][] = [["y0", Math.abs(p[1] - int.y0)], ["y1", Math.abs(p[1] - int.y1)], ["x0", Math.abs(p[0] - int.x0)], ["x1", Math.abs(p[0] - int.x1)]];
    ds.sort((a, b) => a[1] - b[1]);
    return { lado: ds[0][0], d: ds[0][1] };
  };
  for (const w of paredesEl) {
    for (const v of vaosDe(geo, w.id)) {
      const c = pontoNaPosicao(trechosDe(w), v.posicao);
      if (!c) continue;
      const p = c.ponto;
      if (p[0] < int.x0 - 0.4 || p[0] > int.x1 + 0.4 || p[1] < int.y0 - 0.4 || p[1] > int.y1 + 0.4) continue;
      const { lado, d } = ladoMaisPerto(p);
      if (d > espessuraDe(w) / 2 + 0.1) continue;
      const t = aoLongo(lado) === "x" ? p[0] : p[1];
      const a = t - v.largura / 2, b = t + v.largura / 2;
      if (v.el.item === "janela") { janelas.push({ lado, a, b, peitoril: v.base }); continue; }
      // Porta/portão: giro da folha (largura + 5 cm) e a passagem, nos dois sentidos possíveis do giro.
      const prof = v.largura + 0.05;
      const r = pegada(int, lado, a - 0.05, v.largura + 0.1, prof, 0);
      portas.push(cortar(r, int));
    }
  }
  // Louças desenhadas dentro do cômodo.
  for (const e of geo.elementos) {
    if ((e.item !== "bacia" && e.item !== "lavatorio") || !e.pontos?.[0] || (e.pavimentoId ?? null) !== pav || e.situacao === "remover") continue;
    const [px, py] = e.pontos[0];
    if (px < int.x0 - 0.3 || px > int.x1 + 0.3 || py < int.y0 - 0.3 || py > int.y1 + 0.3) continue;
    const fundo = FUNDO_DA_LOUCA[e.item];
    const frenteLouca = e.item === "bacia" ? 0.28 : 0.24;
    const meia = e.item === "bacia" ? 0.4 : 0.3; // folga lateral a partir do eixo
    // Retângulo local (x lateral, y para a frente), girado pela rotação da peça (0 = frente para +y).
    const ang = ((e.rotacao ?? 0) * Math.PI) / 180;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const cantos: Ponto[] = [[-meia, -fundo], [meia, -fundo], [meia, frenteLouca + 0.4], [-meia, frenteLouca + 0.4]];
    // Rotação horária na tela (y para baixo na planta): mesma convenção de rotacaoComFundoPara.
    const g = cantos.map(([x, y]): Ponto => [px + x * cos - y * sin, py + x * sin + y * cos]);
    const gx = g.map((q) => q[0]), gy = g.map((q) => q[1]);
    bloqueios.push(cortar({ x0: Math.min(...gx), x1: Math.max(...gx), y0: Math.min(...gy), y1: Math.max(...gy) }, int));
  }
  // Escadas, rampas e piscinas no mesmo pavimento ocupam o chão.
  for (const e of geo.elementos) {
    if (!["escada", "rampa", "piscina"].includes(e.item) || (e.pavimentoId ?? null) !== pav || (e.pontos?.length ?? 0) < 2) continue;
    const q = amostrarPercurso(trechosDe(e));
    const r = { x0: Math.min(...q.map((p) => p[0])) - 0.1, x1: Math.max(...q.map((p) => p[0])) + 0.1, y0: Math.min(...q.map((p) => p[1])) - 0.1, y1: Math.max(...q.map((p) => p[1])) + 0.1 };
    if (sobrepoe(r, int)) bloqueios.push(cortar(r, int));
  }
  const folga = propsDe(piso).rodape === "nao" ? 0.003 : 0.013;
  return { int, paredes, janelas, portas: portas.filter((b) => area(b) > EPS), bloqueios: bloqueios.filter((b) => area(b) > EPS), folga };
}

type Peca = { tipo: TipoMovel; w: number; d: number; precisaParede?: boolean; uso?: number };

class Arranjo {
  colocadas: Colocacao[] = [];
  readonly c: Comodo;
  constructor(c: Comodo) { this.c = c; }
  livre(r: Ret, uso: Ret | null, ignorar?: Colocacao[]) {
    const { int, bloqueios, portas } = this.c;
    if (!contem(int, r)) return false;
    if (bloqueios.some((b) => sobrepoe(r, b)) || portas.some((b) => sobrepoe(r, b))) return false;
    for (const o of this.colocadas) {
      if (ignorar?.includes(o)) continue;
      if (sobrepoe(r, o.ret)) return false;
      if (o.uso && sobrepoe(r, o.uso, 0.001)) return false;
      if (uso && sobrepoe(uso, o.ret, 0.001)) return false;
    }
    if (uso) {
      if (!contem(int, uso)) return false;
      // A área de uso pode cruzar o giro da porta, mas não as louças.
      if (bloqueios.some((b) => sobrepoe(uso, b))) return false;
    }
    return true;
  }
  /** Há parede atrás de todo o trecho [a, b] do lado? */
  temParede(lado: Lado, a: number, b: number) {
    return this.c.paredes[lado].some(([p, q]) => p <= a + 0.02 && q >= b - 0.02);
  }
  /** Peça alta não cobre janela: o que encosta na parede tem de ficar abaixo do peitoril. */
  livreDeJanela(lado: Lado, a: number, b: number, altura: number) {
    return !this.c.janelas.some((j) => j.lado === lado && j.a < b + 0.05 && a - 0.05 < j.b && altura > j.peitoril - 0.03);
  }
  /** Tenta pôr a peça encostada no lado; posições do centro para as pontas, de 5 em 5 cm. */
  encostar(p: Peca, lado: Lado, preferido?: number): Colocacao | null {
    const { int, folga } = this.c;
    const eixo = aoLongo(lado);
    const [a0, a1] = eixo === "x" ? [int.x0, int.x1] : [int.y0, int.y1];
    if (a1 - a0 < p.w) return null;
    const meio = preferido ?? (a0 + a1 - p.w) / 2;
    const candidatos = [meio];
    for (let k = 1; k * 0.05 <= a1 - a0; k++) candidatos.push(meio - k * 0.05, meio + k * 0.05);
    candidatos.push(a0, a1 - p.w);
    for (const t of candidatos) {
      if (t < a0 - EPS || t + p.w > a1 + EPS) continue;
      const r = pegada(int, lado, t, p.w, p.d, folga);
      const frente = FRENTE_DO_LADO[lado];
      const uso = naFrente(r, frente, p.uso ?? USO[p.tipo]);
      if (p.precisaParede !== false && !this.temParede(lado, t, t + p.w)) continue;
      if (!this.livreDeJanela(lado, t, t + p.w, ALTURA_NA_PAREDE[p.tipo])) continue;
      if (!this.livre(r, uso)) continue;
      const col: Colocacao = { tipo: p.tipo, largura: p.w, profundidade: p.d, ret: r, frente, uso };
      this.colocadas.push(col);
      return col;
    }
    return null;
  }
  /** Peça solta no meio (mesa): retângulo r já calculado. */
  soltar(p: Peca, r: Ret, frente: Frente): Colocacao | null {
    if (!this.livre(r, null)) return null;
    const col: Colocacao = { tipo: p.tipo, largura: p.w, profundidade: p.d, ret: r, frente, uso: null };
    this.colocadas.push(col);
    return col;
  }
  desfazer(...cs: (Colocacao | null)[]) { this.colocadas = this.colocadas.filter((c) => !cs.includes(c)); }
}

const LADOS: Lado[] = ["y0", "y1", "x0", "x1"];
const comprimento = (int: Ret, lado: Lado) => (aoLongo(lado) === "x" ? int.x1 - int.x0 : int.y1 - int.y0);
const fundoDoCanto = (int: Ret, lado: Lado) => (aoLongo(lado) === "x" ? int.y1 - int.y0 : int.x1 - int.x0);

/** Arranjo dos móveis de referência do cômodo de uso `uso` (quarto, sala, cozinha, servico, banheiro, garagem). */
export function arranjarComodo(geo: Geometria, piso: Elemento, uso: string): Colocacao[] {
  const c = lerComodo(geo, piso);
  if (!c) return [];
  return arranjar(c, uso);
}

export function arranjar(c: Comodo, uso: string): Colocacao[] {
  const A = new Arranjo(c);
  const { int } = c;
  const L = int.x1 - int.x0, P = int.y1 - int.y0;
  // Lados com mais parede primeiro (na dúvida, o mais comprido).
  const porParede = [...LADOS].sort((a, b) => {
    const pa = c.paredes[a].reduce((s, [p, q]) => s + q - p, 0), pb = c.paredes[b].reduce((s, [p, q]) => s + q - p, 0);
    return pb - pa || comprimento(int, b) - comprimento(int, a);
  });

  if (uso === "quarto" && Math.min(L, P) >= 2.0) {
    for (const lado of porParede) {
      if (fundoDoCanto(int, lado) < 1.96 + 0.5) continue;
      const casal = comprimento(int, lado) >= 2.6;
      const [w, d] = MEDIDA[casal ? "camaCasal" : "camaSolteiro"];
      const cama = A.encostar({ tipo: casal ? "camaCasal" : "camaSolteiro", w, d, uso: 0.5 }, lado);
      if (!cama) continue;
      // Criados-mudos dos dois lados da cabeceira, 5 cm afastados da cama.
      const [cw, cd] = MEDIDA.criadoMudo;
      const t0 = aoLongo(lado) === "x" ? cama.ret.x0 : cama.ret.y0, t1 = aoLongo(lado) === "x" ? cama.ret.x1 : cama.ret.y1;
      for (const t of [t0 - 0.05 - cw, t1 + 0.05]) {
        const r = pegada(int, lado, t, cw, cd, c.folga);
        if (A.temParede(lado, t, t + cw) && A.livreDeJanela(lado, t, t + cw, ALTURA_NA_PAREDE.criadoMudo) && A.livre(r, null))
          A.colocadas.push({ tipo: "criadoMudo", largura: cw, profundidade: cd, ret: r, frente: FRENTE_DO_LADO[lado], uso: null });
      }
      // Guarda-roupa: em outra parede, o maior que couber (0,90 a 2,40 m), com 55 cm livres na frente.
      let gr: Colocacao | null = null;
      for (let wg = 2.4; !gr && wg >= 0.9 - EPS; wg -= 0.1) {
        for (const outro of porParede) {
          if (outro === lado || comprimento(int, outro) < wg) continue;
          gr = A.encostar({ tipo: "guardaRoupa", w: Math.round(wg * 100) / 100, d: 0.566 }, outro);
          if (gr) break;
        }
      }
      break;
    }
  } else if (uso === "sala" && Math.min(L, P) >= 2.4) {
    // Sofá numa parede e o rack com a TV na parede oposta, de frente, a pelo menos 1,80 m.
    for (const lado of porParede) {
      if (fundoDoCanto(int, lado) < 0.9 + 1.8 + 0.4) continue;
      const sofa = A.encostar({ tipo: "sofa3", w: 2.0, d: 0.9 }, lado);
      if (!sofa) continue;
      const centro = aoLongo(lado) === "x" ? (sofa.ret.x0 + sofa.ret.x1) / 2 : (sofa.ret.y0 + sofa.ret.y1) / 2;
      const rack = A.encostar({ tipo: "rackComTv", w: 1.6, d: 0.4 }, oposto[lado], centro - 0.8);
      if (!rack) { A.desfazer(sofa); continue; }
      // Mesa de centro a 40 cm do sofá, se sobrarem 60 cm até o rack.
      const vao = fundoDoCanto(int, lado) - 2 * c.folga - 0.9 - 0.4;
      if (vao >= 0.4 + 0.5 + 0.6) {
        const r0 = naFrente(sofa.ret, sofa.frente, 0.9)!; // de 0 a 0,90 m na frente do sofá
        const eixo = aoLongo(lado);
        const r: Ret = eixo === "x"
          ? { x0: centro - 0.4, x1: centro + 0.4, y0: sofa.frente === "+y" ? r0.y0 + 0.4 : r0.y1 - 0.9, y1: sofa.frente === "+y" ? r0.y0 + 0.9 : r0.y1 - 0.4 }
          : { y0: centro - 0.4, y1: centro + 0.4, x0: sofa.frente === "+x" ? r0.x0 + 0.4 : r0.x1 - 0.9, x1: sofa.frente === "+x" ? r0.x0 + 0.9 : r0.x1 - 0.4 };
        // a pegada da mesa é 0,80 × 0,50 (largura ao longo do sofá)
        A.soltar({ tipo: "mesaCentro", w: 0.8, d: 0.5 }, r, sofa.frente);
      }
      break;
    }
  } else if (uso === "cozinha" && Math.max(L, P) >= 1.6) {
    // Linha de cozinha numa parede: geladeira, bancada com cuba e fogão, nessa ordem.
    feito: for (const lado of porParede) {
      const comp = comprimento(int, lado);
      for (const [gel, fog] of [[true, true], [false, true], [false, false]] as [boolean, boolean][]) {
        const resto = comp - (gel ? 0.72 : 0) - (fog ? 0.53 : 0);
        for (let wb = Math.min(3.2, resto); wb >= 1.2 - EPS; wb -= 0.1) {
          const wbr = Math.round(wb * 100) / 100;
          const total = (gel ? 0.72 : 0) + wbr + (fog ? 0.53 : 0);
          const eixo = aoLongo(lado);
          const [a0, a1] = eixo === "x" ? [int.x0, int.x1] : [int.y0, int.y1];
          for (let t = a0; t + total <= a1 + EPS; t += 0.05) {
            const feitas: (Colocacao | null)[] = [];
            let x = t, ok = true;
            if (gel) { const g = A.encostar({ tipo: "geladeira", w: 0.7, d: 0.72 }, lado, x); feitas.push(g); ok = !!g && Math.abs((eixo === "x" ? g.ret.x0 : g.ret.y0) - x) < 1e-6; x += 0.72; }
            if (ok) { const b = A.encostar({ tipo: "bancadaComCuba", w: wbr, d: 0.6 }, lado, x); feitas.push(b); ok = !!b && Math.abs((eixo === "x" ? b.ret.x0 : b.ret.y0) - x) < 1e-6; x += wbr + 0.02; }
            if (ok && fog) { const f = A.encostar({ tipo: "fogao4Bocas", w: 0.51, d: 0.63 }, lado, x); feitas.push(f); ok = !!f && Math.abs((eixo === "x" ? f.ret.x0 : f.ret.y0) - x) < 1e-6; }
            if (ok) break feito;
            A.desfazer(...feitas);
          }
        }
      }
    }
    // Mesa com 4 cadeiras no meio do que sobrar, se couber com 60 cm de passagem em volta.
    const [mw, md] = MEDIDA.mesaJantar;
    const cx = (int.x0 + int.x1) / 2, cy = (int.y0 + int.y1) / 2;
    for (const [dx, dy] of [[0, 0], [0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0], [0, 1], [0, -1]]) {
      const r = { x0: cx + dx - mw / 2, x1: cx + dx + mw / 2, y0: cy + dy - md / 2, y1: cy + dy + md / 2 };
      const comPassagem = { x0: r.x0 - 0.3, x1: r.x1 + 0.3, y0: r.y0 - 0.3, y1: r.y1 + 0.3 };
      if (contem(int, comPassagem) && A.livre(comPassagem, null) && A.soltar({ tipo: "mesaJantar", w: mw, d: md }, r, "+y")) break;
    }
  } else if (uso === "servico" && Math.max(L, P) >= 1.25) {
    for (const lado of porParede) {
      const eixo = aoLongo(lado);
      const [a0, a1] = eixo === "x" ? [int.x0, int.x1] : [int.y0, int.y1];
      let feito = false;
      for (let t = a0; t + 1.25 <= a1 + EPS && !feito; t += 0.05) {
        const tq = A.encostar({ tipo: "tanque", w: 0.6, d: 0.55 }, lado, t);
        const okT = !!tq && Math.abs((eixo === "x" ? tq.ret.x0 : tq.ret.y0) - t) < 1e-6;
        const mq = okT ? A.encostar({ tipo: "maquinaDeLavar", w: 0.6, d: 0.66 }, lado, t + 0.65) : null;
        const okM = !!mq && Math.abs((eixo === "x" ? mq.ret.x0 : mq.ret.y0) - (t + 0.65)) < 1e-6;
        if (okT && okM) feito = true; else A.desfazer(tq, mq);
      }
      if (feito) break;
    }
  } else if (uso === "banheiro" && Math.min(L, P) >= 1.2) {
    // Box de canto: duas paredes (fundo com o chuveiro e a lateral direita), longe da bacia e do lavatório.
    // Lado do fundo → lado da parede da direita (o modelo tem o vidro à esquerda e na frente).
    const DIREITA: Record<Lado, Lado> = { y0: "x1", x0: "y0", y1: "x0", x1: "y1" };
    feito: for (const tam of [0.9, 0.8]) {
      for (const lado of porParede) {
        const dir = DIREITA[lado];
        const eixo = aoLongo(lado);
        const [a0, a1] = eixo === "x" ? [int.x0, int.x1] : [int.y0, int.y1];
        // a direita do box fica na ponta do lado (y0→x1 é a ponta alta em x; x0→y0 a ponta baixa em y; ...)
        const pontaAlta = lado === "y0" || lado === "x1";
        const t = pontaAlta ? a1 - c.folga - tam : a0 + c.folga;
        const r = pegada(int, lado, t, tam, tam, c.folga);
        const frente = FRENTE_DO_LADO[lado];
        const usoBox = naFrente(r, frente, USO.boxDeVidro);
        const lateral = aoLongo(dir) === "x" ? [r.x0, r.x1] : [r.y0, r.y1];
        if (!A.temParede(lado, t, t + tam) || !A.temParede(dir, lateral[0], lateral[1])) continue;
        if (!A.livreDeJanela(lado, t, t + tam, ALTURA_NA_PAREDE.boxDeVidro)) continue;
        if (!A.livre(r, usoBox)) continue;
        A.colocadas.push({ tipo: "boxDeVidro", largura: tam, profundidade: tam, ret: r, frente, uso: usoBox });
        break feito;
      }
    }
  } else if (uso === "garagem") {
    // Carro no meio da vaga, no sentido do comprimento, com 60 cm livres dos lados para abrir a porta.
    const [w, l] = MEDIDA.carro;
    const aoLongoY = P >= L;
    const [cw, cl] = aoLongoY ? [w, l] : [l, w];
    const r = { x0: (int.x0 + int.x1 - cw) / 2, x1: (int.x0 + int.x1 + cw) / 2, y0: (int.y0 + int.y1 - cl) / 2, y1: (int.y0 + int.y1 + cl) / 2 };
    if (Math.min(L, P) >= w + 0.3 && Math.max(L, P) >= l + 0.2) A.soltar({ tipo: "carro", w, d: l }, r, aoLongoY ? "+y" : "+x");
  }
  return A.colocadas;
}

/** Posição e giro (em radianos, no eixo vertical do three.js) do grupo da peça montada com canto em (0,0) e frente +z. */
export function transformacao(col: Colocacao): { x: number; y: number; giro: number } {
  const r = col.ret;
  switch (col.frente) {
    case "+y": return { x: r.x0, y: r.y0, giro: 0 };
    case "-y": return { x: r.x1, y: r.y1, giro: Math.PI };
    case "+x": return { x: r.x0, y: r.y1, giro: Math.PI / 2 };
    case "-x": return { x: r.x1, y: r.y0, giro: -Math.PI / 2 };
  }
}
