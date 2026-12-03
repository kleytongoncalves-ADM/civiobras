import { describe, expect, it } from "vitest";
import { automaticosDo, trechosSemApoio } from "../src/servicos/planta/automaticos";
import type { Elemento, Geometria } from "../src/servicos/planta/quantitativos";
import type { Ponto } from "../src/servicos/planta/geometria";

const parede = (id: string, pontos: Ponto[], extra: Partial<Elemento> = {}): Elemento => ({ id, item: "parede", situacao: "executar", pontos, props: {}, ...extra });
const pav = [{ id: "terreo", nome: "Térreo", cota: 0 }, { id: "sup", nome: "Superior", cota: 2.92 }];
const casa = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 30, profundidade: 30 }, elementos, pavimentos: pav });
const baixo = parede("t", [[0, 0], [10, 0], [10, 8], [0, 8]], { fechado: true });

describe("parede do andar de cima sem apoio", () => {
  it("parede sobre a parede de baixo está apoiada", () => {
    expect(trechosSemApoio(casa([baixo, parede("s", [[0, 0], [10, 0]], { pavimentoId: "sup" })]))).toEqual([]);
  });
  it("aceita pequena diferença de eixo dentro da espessura da parede de baixo", () => {
    expect(trechosSemApoio(casa([baixo, parede("s", [[0, 0.05], [10, 0.05]], { pavimentoId: "sup" })]))).toEqual([]);
  });
  it("marca o trecho que fica sobre a laje e avisa", () => {
    // Parede de cima no meio do vão (x = 6), sem parede embaixo, só as pontas encostam nas paredes de baixo.
    const g = casa([baixo, parede("s", [[6, 0], [6, 8]], { pavimentoId: "sup", nome: "Parede do quarto" })]);
    const r = trechosSemApoio(g);
    expect(r).toHaveLength(1);
    expect(r[0].comprimento).toBeGreaterThan(7.5);
    expect(r[0].comprimento).toBeLessThan(8);
    const aviso = automaticosDo(g).avisos.find((a) => a.elementoId === "s");
    expect(aviso?.texto).toContain("sem parede embaixo");
  });
  it("drywall e o térreo não entram", () => {
    expect(trechosSemApoio(casa([baixo, parede("s", [[6, 0], [6, 8]], { pavimentoId: "sup", props: { material: "drywall" } })]))).toEqual([]);
    expect(trechosSemApoio(casa([baixo, parede("t2", [[6, 0], [6, 8]])]))).toEqual([]);
  });
});
