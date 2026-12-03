import { describe, expect, it } from "vitest";
import { montarConjunto } from "../src/servicos/planta/conjuntos";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { quantitativos, type Geometria } from "../src/servicos/planta/quantitativos";

let n = 0;
const ctx = { novoId: () => `c${n++}`, situacao: "executar" as const, padrao: (id: string) => Object.fromEntries(itemDoCatalogo(id)!.props.map((p) => [p.chave, p.padrao])) };
const ret = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const geo = (els: ReturnType<typeof montarConjunto>): Geometria => ({ versao: 1, terreno: { largura: 30, profundidade: 30 }, elementos: els, config: { estrutura: { ligada: false } } });

describe("ambientes e conjuntos", () => {
  it("garagem: piso, três muros, muro da frente com portão e telhado", () => {
    const els = montarConjunto("conj-garagem", ret(2, 2, 8, 8), { piso: "cimento", cobertura: "telhado", fechamento: "muro", portao: "sim", frente: "baixo" }, ctx);
    expect(els.map((e) => e.item).sort()).toEqual(["calcada", "muro", "muro", "muro", "muro", "portao", "telhado"].sort());
    const portao = els.find((e) => e.item === "portao")!;
    expect(portao.posicao).toBeCloseTo(3);
    const q = quantitativos(geo(els));
    expect(q.lancamentos.some((l) => l.codigo === "100701")).toBe(true);
    expect(q.lancamentos.some((l) => l.codigo === "94992")).toBe(true);
  });
  it("banheiro: paredes, piso de banheiro, porta, janela alta, revestimento até o teto e louças dentro", () => {
    const els = montarConjunto("conj-banheiro", ret(0, 0, 2, 2.5), { revestimento: "inteira", frente: "baixo" }, ctx);
    const piso = els.find((e) => e.item === "piso")!;
    expect(piso.props.uso).toBe("banheiro");
    expect(els.find((e) => e.item === "janela")!.props.peitoril).toBe(1.6);
    for (const l of els.filter((e) => e.item === "bacia" || e.item === "lavatorio")) {
      const [x, y] = l.pontos![0];
      expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(2); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(2.5);
    }
    const q = quantitativos(geo(els));
    expect(q.lancamentos.filter((l) => l.codigo === "86932")).toHaveLength(1);
  });
  it("piscina com deck: deck em volta sem cobrir a água", () => {
    const els = montarConjunto("conj-piscina", ret(5, 5, 9, 13), { profundidade: 1.5, deck: 1 }, ctx);
    expect(els.filter((e) => e.item === "deck")).toHaveLength(4);
    const q = quantitativos(geo(els));
    const deck = q.lancamentos.filter((l) => l.codigo === "101746").reduce((t, l) => t + l.quantidade, 0);
    expect(deck).toBeCloseTo(6 * 10 - 4 * 8, 1);
  });
});
