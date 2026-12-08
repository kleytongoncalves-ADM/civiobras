import { describe, expect, it } from "vitest";
import { encontrosDasPontas } from "../src/servicos/planta/desenho";
import type { Elemento, Geometria } from "../src/servicos/planta/quantitativos";

const parede = (id: string, pontos: [number, number][], espessura = 0.15): Elemento => ({ id, item: "parede", situacao: "executar", pontos, props: { altura: 1, espessura } });
const geo = (...elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 20, profundidade: 20 }, manuais: [], elementos });

describe("encontro das pontas das paredes no 3D", () => {
  it("canto em L: uma passa até a face externa da outra e a outra encosta na face interna", () => {
    const r = encontrosDasPontas(geo(parede("a", [[0, 0], [5, 0]]), parede("b", [[5, 0], [5, 4]], 0.2)));
    expect(r.get("a")).toEqual([0, 0.1]); // passa meia espessura da outra (0,20 / 2)
    expect(r.get("b")).toEqual([-0.075, 0]); // encosta na face interna da primeira (0,15 / 2)
  });

  it("encontro em T: a parede que chega encosta na face da que continua", () => {
    const r = encontrosDasPontas(geo(parede("a", [[0, 0], [8, 0]]), parede("t", [[4, 0], [4, 3]])));
    expect(r.get("a")).toEqual([0, 0]);
    expect(r.get("t")).toEqual([-0.075, 0]);
  });

  it("parede que continua na mesma direção: uma termina onde a outra começa (sem fresta e sem sobrepor)", () => {
    const r = encontrosDasPontas(geo(parede("a", [[0, 0], [4, 0]]), parede("b", [[4, 0], [8, 0]])));
    expect(4 + r.get("a")![1]).toBeCloseTo(4 - r.get("b")![0], 6);
  });

  it("ponta solta fica como desenhada", () => {
    expect(encontrosDasPontas(geo(parede("a", [[0, 0], [4, 0]]))).get("a")).toEqual([0, 0]);
  });
});
