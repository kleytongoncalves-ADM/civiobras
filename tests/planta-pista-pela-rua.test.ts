import { describe, expect, it } from "vitest";
import { pistaEntre } from "../src/servicos/planta/rua-mapa";

const area = (p: [number, number][]) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;

describe("pista pela rua", () => {
  it("segue o eixo na largura da via: 100 m × 7 m = 700 m²", () => {
    const p = pistaEntre([[0, 0], [200, 0]], 7, 20, 120)!;
    expect(area(p)).toBeCloseTo(700, 3);
    expect(Math.min(...p.map((q) => q[0]))).toBeCloseTo(20, 6);
    expect(Math.max(...p.map((q) => q[1]))).toBeCloseTo(3.5, 6);
  });
  it("acompanha a curva da rua (não vira um retângulo em volta)", () => {
    const p = pistaEntre([[0, 0], [100, 0], [100, 100]], 10, 50, 150)!;
    // 50 m + 50 m de eixo em L, 10 m de largura: perto de 1.000 m², bem menos que a caixa de 105 × 105 m.
    expect(area(p)).toBeGreaterThan(950);
    expect(area(p)).toBeLessThan(1050);
  });
  it("trecho curto demais não cria pista", () => {
    expect(pistaEntre([[0, 0], [50, 0]], 7, 10, 10.2)).toBeNull();
  });
  it("cliques em qualquer ordem dão a mesma área", () => {
    expect(area(pistaEntre([[0, 0], [80, 0]], 6, 60, 10)!)).toBeCloseTo(300, 3);
  });
});
