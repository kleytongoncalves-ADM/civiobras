import { describe, expect, it } from "vitest";
import { alinharComPontas } from "../src/servicos/planta/geometria";

describe("guias de alinhamento entre pontas", () => {
  const pontas: [number, number][] = [[0, 0], [0, 4], [5, 4]];
  it("alinha com a ponta da outra parede no mesmo y (fechar o quadrado)", () => {
    const r = alinharComPontas([5.03, 0.04], pontas, 0.1)!;
    expect(r.p[1]).toBe(0);
    expect(r.refs).toContainEqual([0, 0]);
  });
  it("alinha nos dois sentidos quando há referência para x e para y", () => {
    const r = alinharComPontas([4.96, 0.05], [[0, 0], [5, 4]], 0.1)!;
    expect(r.p).toEqual([5, 0]);
    expect(r.refs).toHaveLength(2);
  });
  it("respeita o eixo travado e ignora a própria ponta", () => {
    expect(alinharComPontas([0.02, 4.01], [[0, 4]], 0.1)).toBeNull();
    const r = alinharComPontas([5.04, 0.03], pontas, 0.1, 1)!;
    expect(r.p[1]).toBe(0.03);
    expect(r.p[0]).toBe(5);
  });
});
