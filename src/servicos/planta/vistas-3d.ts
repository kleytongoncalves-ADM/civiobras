/**
 * Vistas fixas e giro da Vista 3D: onde a câmera fica para mostrar a obra inteira de cada lado.
 * Conta pura (sem three.js), para valer igual na tela e no teste.
 *
 * Eixos da cena: X = largura da planta, Y = altura, Z = profundidade. A frente do terreno é o lado de baixo
 * da planta (Z maior), o mesmo "lado da entrada" dos conjuntos prontos.
 */

export type Vetor = [number, number, number];
export type Caixa = { min: Vetor; max: Vetor };
export type VistaFixa = "frente" | "direita" | "fundos" | "esquerda";

/** Ângulo de cada vista, em graus, girando no sentido frente → direita → fundos → esquerda. */
export const ANGULO_DA_VISTA: Record<VistaFixa, number> = { frente: 0, direita: 90, fundos: 180, esquerda: 270 };
export const ROTULO_DA_VISTA: Record<VistaFixa, string> = { frente: "Frente", fundos: "Fundos", esquerda: "Esquerda", direita: "Direita" };

/** Elevação das vistas de fachada: quase de frente, só o bastante para o chão não virar uma linha. */
export const ELEVACAO_FACHADA = 8;
/** Elevação do giro: de cima o bastante para ler o volume da obra. */
export const ELEVACAO_GIRO = 24;
/** Folga em volta da obra no enquadramento (13%, a mesma da perspectiva inicial). */
export const FOLGA = 1.13;

const rad = (g: number) => (g * Math.PI) / 180;
const sub = (a: Vetor, b: Vetor): Vetor => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vetor, b: Vetor) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a: Vetor, b: Vetor): Vetor => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vetor): Vetor => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export const normalizarAngulo = (graus: number) => ((graus % 360) + 360) % 360;
export const centroDaCaixa = (c: Caixa): Vetor => [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2];

/** Direção do centro da obra até a câmera, pelo ângulo em volta da obra e pela elevação. */
export function eixoDaCamera(anguloGraus: number, elevacaoGraus: number): Vetor {
  const a = rad(anguloGraus), e = rad(elevacaoGraus);
  return unit([Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]);
}

function cantos(c: Caixa): Vetor[] {
  const out: Vetor[] = [];
  for (const x of [c.min[0], c.max[0]]) for (const y of [c.min[1], c.max[1]]) for (const z of [c.min[2], c.max[2]]) out.push([x, y, z]);
  return out;
}

/** Base da câmera (direita e cima) para um eixo de visada, com Y para cima. */
function base(eixo: Vetor) {
  const direita = unit(cruz([0, 1, 0], eixo));
  return { direita, cima: cruz(eixo, direita) };
}

/** Menor distância em que a caixa inteira cabe na tela, vista por esse eixo. */
export function distanciaParaEnquadrar(caixa: Caixa, eixo: Vetor, fovGraus: number, aspecto: number, folga = FOLGA): number {
  const centro = centroDaCaixa(caixa);
  const { direita, cima } = base(eixo);
  const tangente = Math.tan(rad(fovGraus / 2));
  let distancia = 6;
  for (const p of cantos(caixa)) {
    const o = sub(p, centro);
    distancia = Math.max(distancia, dot(o, eixo) + folga * Math.max(Math.abs(dot(o, cima)) / tangente, Math.abs(dot(o, direita)) / (tangente * Math.max(0.1, aspecto))));
  }
  return distancia;
}

export type Enquadramento = { alvo: Vetor; posicao: Vetor; distancia: number };

/** Câmera olhando para o centro da obra, do ângulo e da elevação pedidos, com a obra inteira na tela. */
export function enquadrar(caixa: Caixa, anguloGraus: number, elevacaoGraus: number, fovGraus: number, aspecto: number, distanciaFixa?: number): Enquadramento {
  const alvo = centroDaCaixa(caixa);
  const eixo = eixoDaCamera(anguloGraus, elevacaoGraus);
  const distancia = distanciaFixa ?? distanciaParaEnquadrar(caixa, eixo, fovGraus, aspecto);
  return { alvo, posicao: [alvo[0] + eixo[0] * distancia, alvo[1] + eixo[1] * distancia, alvo[2] + eixo[2] * distancia], distancia };
}

export const vistaFixa = (caixa: Caixa, vista: VistaFixa, fovGraus: number, aspecto: number) =>
  enquadrar(caixa, ANGULO_DA_VISTA[vista], ELEVACAO_FACHADA, fovGraus, aspecto);

/**
 * Distância única para a volta inteira: a maior entre todos os ângulos. Assim a obra não sai da tela
 * nem a câmera fica se aproximando e se afastando durante o giro.
 */
export function distanciaDoGiro(caixa: Caixa, elevacaoGraus: number, fovGraus: number, aspecto: number): number {
  let d = 0;
  for (let a = 0; a < 360; a += 5) d = Math.max(d, distanciaParaEnquadrar(caixa, eixoDaCamera(a, elevacaoGraus), fovGraus, aspecto));
  return d;
}

/** Ângulo (0 a 360) e elevação em que a câmera está em relação ao alvo. */
export function anguloDaCamera(posicao: Vetor, alvo: Vetor): { angulo: number; elevacao: number } {
  const o = sub(posicao, alvo);
  const plano = Math.hypot(o[0], o[2]);
  return { angulo: normalizarAngulo((Math.atan2(o[0], o[2]) * 180) / Math.PI), elevacao: (Math.atan2(o[1], plano) * 180) / Math.PI };
}

/** A caixa inteira aparece na tela desta câmera? (usado na conferência do enquadramento) */
export function cabeNaTela(caixa: Caixa, e: Enquadramento, fovGraus: number, aspecto: number): boolean {
  const eixo = unit(sub(e.posicao, e.alvo));
  const { direita, cima } = base(eixo);
  const tangente = Math.tan(rad(fovGraus / 2));
  return cantos(caixa).every((p) => {
    const o = sub(p, e.alvo);
    const profundidade = e.distancia - dot(o, eixo);
    if (profundidade <= 0) return false;
    return Math.abs(dot(o, cima)) <= profundidade * tangente + 1e-9 && Math.abs(dot(o, direita)) <= profundidade * tangente * aspecto + 1e-9;
  });
}
