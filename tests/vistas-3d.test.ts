import { describe, expect, it } from "vitest";
import {
  ANGULO_DA_VISTA, anguloDaCamera, cabeNaTela, centroDaCaixa, distanciaDoGiro, ELEVACAO_GIRO, enquadrar, vistaFixa, type Caixa, type VistaFixa,
} from "../src/servicos/planta/vistas-3d";

// Sobrado de 10 × 6 m de base e 7 m de altura, num terreno de 12 × 30 m (frente = Z maior).
const obra: Caixa = { min: [1, 0, 12], max: [11, 7, 18] };
const FOV = 42;

describe("vistas fixas e giro da Vista 3D", () => {
  it("cada botão põe a câmera do lado certo, olhando o centro da obra", () => {
    const c = centroDaCaixa(obra);
    const lado: Record<VistaFixa, (p: number[]) => boolean> = {
      frente: (p) => p[2] > obra.max[2] && Math.abs(p[0] - c[0]) < 1e-6,
      fundos: (p) => p[2] < obra.min[2] && Math.abs(p[0] - c[0]) < 1e-6,
      direita: (p) => p[0] > obra.max[0] && Math.abs(p[2] - c[2]) < 1e-6,
      esquerda: (p) => p[0] < obra.min[0] && Math.abs(p[2] - c[2]) < 1e-6,
    };
    for (const v of Object.keys(lado) as VistaFixa[]) {
      const e = vistaFixa(obra, v, FOV, 16 / 9);
      expect(e.alvo).toEqual(c);
      expect(lado[v](e.posicao), v).toBe(true);
      expect(e.posicao[1]).toBeGreaterThan(c[1]); // um pouco acima, nunca abaixo do chão
      expect(Math.round(anguloDaCamera(e.posicao, e.alvo).angulo) % 360).toBe(ANGULO_DA_VISTA[v]);
    }
  });

  it("a obra inteira cabe na tela em cada vista, no computador e no celular em pé", () => {
    for (const aspecto of [16 / 9, 4 / 3, 375 / 560]) {
      for (const v of ["frente", "fundos", "esquerda", "direita"] as const) {
        expect(cabeNaTela(obra, vistaFixa(obra, v, FOV, aspecto), FOV, aspecto), `${v} em ${aspecto.toFixed(2)}`).toBe(true);
      }
    }
  });

  it("o giro completa a volta com a mesma distância e sem tirar a obra da tela", () => {
    for (const aspecto of [16 / 9, 375 / 560]) {
      const d = distanciaDoGiro(obra, ELEVACAO_GIRO, FOV, aspecto);
      for (let a = 0; a <= 360; a += 5) {
        const e = enquadrar(obra, a, ELEVACAO_GIRO, FOV, aspecto, d);
        expect(e.distancia).toBe(d);
        expect(cabeNaTela(obra, e, FOV, aspecto), `${a}° em ${aspecto.toFixed(2)}`).toBe(true);
      }
      const inicio = enquadrar(obra, 0, ELEVACAO_GIRO, FOV, aspecto, d).posicao;
      const fim = enquadrar(obra, 360, ELEVACAO_GIRO, FOV, aspecto, d).posicao;
      fim.forEach((x, i) => expect(x).toBeCloseTo(inicio[i], 9));
    }
  });

  it("obra comprida (rua de 300 m) também fica inteira na tela", () => {
    const rua: Caixa = { min: [0, 0, 0], max: [300, 0.3, 14] };
    for (const v of ["frente", "fundos", "esquerda", "direita"] as const) expect(cabeNaTela(rua, vistaFixa(rua, v, FOV, 16 / 9), FOV, 16 / 9)).toBe(true);
    const d = distanciaDoGiro(rua, ELEVACAO_GIRO, FOV, 16 / 9);
    for (let a = 0; a < 360; a += 15) expect(cabeNaTela(rua, enquadrar(rua, a, ELEVACAO_GIRO, FOV, 16 / 9, d), FOV, 16 / 9)).toBe(true);
  });
});
