import { describe, expect, it } from "vitest";
import { cortada, escalaQueCabe, esquadrias, pontoDoRotulo, quadroDeEsquadrias } from "../src/servicos/planta/desenho";
import { trechos, type Ponto } from "../src/servicos/planta/geometria";
import type { Elemento, Geometria } from "../src/servicos/planta/quantitativos";

const geo = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 20, profundidade: 30 }, elementos });
const parede = (id: string, pontos: Ponto[], props: Record<string, number | string> = {}): Elemento =>
  ({ id, item: "parede", situacao: "executar", pontos, flechas: [], props });
const vao = (id: string, item: string, hospedeiro: string, posicao: number, props: Record<string, number | string> = {}): Elemento =>
  ({ id, item, situacao: "executar", hospedeiro, posicao, props });

describe("Desenho técnico da planta", () => {
  it("numera esquadrias iguais com o mesmo código, na ordem de leitura", () => {
    const g = geo([
      parede("a", [[0, 0], [10, 0]]),
      parede("b", [[0, 5], [10, 5]]),
      vao("j-baixo", "janela", "b", 2, { largura: 1.2, altura: 1.2, peitoril: 1 }),
      vao("p1", "porta", "a", 1, { largura: 0.8, altura: 2.1 }),
      vao("j-cima", "janela", "a", 5, { largura: 1.2, altura: 1.2, peitoril: 1 }),
      vao("p2", "porta", "a", 8, { largura: 0.9, altura: 2.1 }),
      vao("j-alta", "janela", "b", 6, { largura: 0.6, altura: 0.6, peitoril: 1.6 }),
    ]);
    const cod = new Map(esquadrias(g).map((e) => [e.el.id, e.codigo]));
    expect(cod.get("p1")).toBe("P1");
    expect(cod.get("p2")).toBe("P2");
    expect(cod.get("j-cima")).toBe("J1");
    expect(cod.get("j-baixo")).toBe("J1");
    expect(cod.get("j-alta")).toBe("J2");
    const quadro = quadroDeEsquadrias(g);
    expect(quadro.find((q) => q.codigo === "J1")?.quantidade).toBe(2);
    expect(esquadrias(g).find((e) => e.el.id === "j-alta")?.rotulo).toBe("0,60×0,60/1,60");
  });

  it("parede alta é cortada pelo plano de 1,50 m; mureta fica em vista", () => {
    expect(cortada(parede("x", [[0, 0], [1, 0]], { altura: 2.8 }))).toBe(true);
    expect(cortada(parede("y", [[0, 0], [1, 0]], { altura: 1.0 }))).toBe(false);
  });

  it("escolhe a maior escala usual que cabe no papel", () => {
    expect(escalaQueCabe(12, 9, 250, 260)).toBe(50);
    expect(escalaQueCabe(20, 16, 250, 260)).toBe(100);
  });

  it("o rótulo do ambiente em L fica dentro da área, longe das bordas", () => {
    const L: Ponto[] = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6], [0, 0]];
    const [x, y] = pontoDoRotulo(trechos(L, []));
    const dentroDoL = (x > 0 && x < 6 && y > 0 && y < 2) || (x > 0 && x < 2 && y > 0 && y < 6);
    expect(dentroDoL).toBe(true);
  });
});
