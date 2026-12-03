import { describe, expect, it } from "vitest";
import { ajustarTelhados, linhaDaFace, paralela } from "../src/servicos/planta/desenho";
import { trechosDe, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";

const parede = (id: string, pontos: [number, number][], fechado = false): Elemento =>
  ({ id, item: "parede", situacao: "executar", props: { altura: 2.8, espessura: 0.15 }, pontos, fechado } as Elemento);
const geo = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 20, profundidade: 20 }, elementos } as Geometria);
const perto = (p: number[], q: number[]) => { expect(p[0]).toBeCloseTo(q[0], 3); expect(p[1]).toBeCloseTo(q[1], 3); };

describe("faces de parede com cantos em esquadria", () => {
  it("contorno fechado: a linha de fora vai até o canto e a de dentro não cruza", () => {
    const ts = trechosDe(parede("p", [[0, 0], [4, 0], [4, 3], [0, 3]], true));
    const fora = paralela(ts, -0.1, undefined, true); // lado B (fora, sentido horário na tela)
    expect(fora).toHaveLength(5);
    perto(fora[0], [-0.1, -0.1]);
    perto(fora[1], [4.1, -0.1]);
    const dentro = paralela(ts, 0.1, undefined, true);
    perto(dentro[1], [3.9, 0.1]);
  });
  it("parede aberta em L: canto de fora estende, canto de dentro para no encontro", () => {
    const l = paralela(trechosDe(parede("p", [[0, 0], [4, 0], [4, 3]])), 0.1);
    expect(l).toHaveLength(3);
    perto(l[1], [3.9, 0.1]);
    const f = paralela(trechosDe(parede("p", [[0, 0], [4, 0], [4, 3]])), -0.1);
    perto(f[1], [4.1, -0.1]);
  });
  it("duas paredes separadas em L e em T: a face encontra a face da outra parede", () => {
    const a = parede("a", [[0, 0], [4, 0]]), b = parede("b", [[4, 0], [4, 3]]);
    const g = geo([a, b]);
    // Lado de dentro do L (y > 0): para na face interna de b (x = 4 − 0,075 − 0,025).
    const dentro = linhaDaFace(g, a, 0.1);
    perto(dentro[dentro.length - 1], [3.9, 0.1]);
    // Lado de fora: estende até a face externa de b.
    const fora = linhaDaFace(g, a, -0.1);
    perto(fora[fora.length - 1], [4.1, -0.1]);
    // T: c termina no meio de a; as duas faces param na face de a.
    const c = parede("c", [[2, 3], [2, 0]]);
    const t = linhaDaFace(geo([a, c]), c, 0.1);
    perto(t[t.length - 1], [2.1, 0.1]);
    const t2 = linhaDaFace(geo([a, c]), c, -0.1);
    perto(t2[t2.length - 1], [1.9, 0.1]);
  });
});

describe("telhado acompanha a edificação", () => {
  const tel = (props: Record<string, string | number> = {}): Elemento =>
    ({ id: "t", item: "telhado", situacao: "executar", props: { forma: "duas", beiral: 0.5, ...props }, pontos: [[1, 1], [9, 1], [9, 7], [1, 7]], fechado: true } as Elemento);
  it("vai até a face externa das paredes mais o beiral, na altura da parede", () => {
    const p = { ...parede("p", [[2, 2], [10, 2], [10, 8], [2, 8]], true), props: { altura: 3, espessura: 0.2 } } as Elemento;
    const g = ajustarTelhados(geo([p, tel()]));
    const t = g.elementos.find((e) => e.id === "t")!;
    expect(t.pontos).toEqual([[1.4, 1.4], [10.6, 1.4], [10.6, 8.6], [1.4, 8.6]]);
    expect(t.props!.altura).toBe(3);
    // Sem mudança, devolve a mesma geometria.
    expect(ajustarTelhados(g)).toBe(g);
  });
  it("desenho livre fica como foi desenhado", () => {
    const g = geo([parede("p", [[2, 2], [10, 2], [10, 8], [2, 8]], true), tel({ ajuste: "livre" })]);
    expect(ajustarTelhados(g)).toBe(g);
  });
});
