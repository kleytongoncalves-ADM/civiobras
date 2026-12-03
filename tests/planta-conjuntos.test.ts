import { describe, expect, it } from "vitest";
import { montarConjunto } from "../src/servicos/planta/conjuntos";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { quantitativos, type Geometria } from "../src/servicos/planta/quantitativos";

let n = 0;
const ctx = { novoId: () => `c${n++}`, situacao: "executar" as const, padrao: (id: string) => Object.fromEntries(itemDoCatalogo(id)!.props.map((p) => [p.chave, p.padrao])) };
const ret = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const geo = (els: ReturnType<typeof montarConjunto>): Geometria => ({ versao: 1, terreno: { largura: 30, profundidade: 30 }, elementos: els, config: { estrutura: { ligada: false } } });

describe("ambientes e conjuntos", () => {
  it("garagem com muros pintados: textura acrílica nas duas faces de cada muro", () => {
    const els = montarConjunto("conj-garagem", ret(2, 2, 8, 8), { piso: "cimento", cobertura: "nenhuma", fechamento: "muro", portao: "sim", frente: "baixo", pinturaMuro: "textura" }, ctx);
    const pint = els.filter((e) => e.item === "pintura");
    expect(pint).toHaveLength(8);
    expect(pint.every((e) => e.props.material === "textura")).toBe(true);
  });
  it("quarto: pintura interna e externa; tinta da cozinha não conta atrás da cerâmica", () => {
    const quarto = montarConjunto("conj-quarto", ret(0, 0, 3, 3), { frente: "baixo", pinturaExterna: "textura" }, ctx);
    expect(quarto.filter((e) => e.item === "pintura").map((e) => e.face).sort()).toEqual(["A", "B"]);
    const coz = montarConjunto("conj-cozinha", ret(0, 0, 3, 3), { frente: "baixo", pinturaExterna: "nao" }, ctx);
    const q = quantitativos(geo(coz));
    const tinta = coz.find((e) => e.item === "pintura")!;
    const selador = q.lancamentos.find((l) => l.elementoId === tinta.id && l.regra === "selador")!;
    const semDesconto = montarConjunto("conj-quarto", ret(0, 0, 3, 3), { frente: "baixo", pinturaExterna: "nao" }, ctx);
    const tintaQuarto = semDesconto.find((e) => e.item === "pintura")!;
    const seladorQuarto = quantitativos(geo(semDesconto)).lancamentos.find((l) => l.elementoId === tintaQuarto.id && l.regra === "selador")!;
    // A cozinha tem a faixa de 0,90 a 1,60 m revestida: a tinta fica menor que a do quarto do mesmo tamanho.
    expect(selador.quantidade).toBeLessThan(seladorQuarto.quantidade - 5);
  });
  it("cômodo encostado numa parede existente usa essa parede e não cria outra por cima", () => {
    const sala = montarConjunto("conj-sala", ret(0, 0, 4, 4), { frente: "baixo" }, ctx);
    const paredeSala = sala.find((e) => e.item === "parede")!;
    // Lado direito da sala (x = 4) é o lado esquerdo do quarto ao lado.
    const pts = paredeSala.pontos!;
    const paredes = pts.map((a, i) => ({ id: paredeSala.id, a, b: pts[(i + 1) % pts.length], inicio: [0, 4, 8, 12][i] }));
    const quarto = montarConjunto("conj-quarto", ret(4, 0, 7, 4), { frente: "esquerda" }, { ...ctx, paredes });
    const novas = quarto.filter((e) => e.item === "parede");
    expect(novas).toHaveLength(1);
    expect(novas[0].fechado).toBeFalsy();
    expect(novas[0].pontos).toHaveLength(4);
    // A porta do quarto (frente à esquerda) fica na parede da sala, no meio do lado compartilhado.
    const porta = quarto.find((e) => e.item === "porta")!;
    expect(porta.hospedeiro).toBe(paredeSala.id);
    expect(porta.posicao).toBeCloseTo(6);
  });
  it("garagem: piso, três muros, muro da frente com portão e telhado", () => {
    const els = montarConjunto("conj-garagem", ret(2, 2, 8, 8), { piso: "cimento", cobertura: "telhado", fechamento: "muro", portao: "sim", frente: "baixo", pinturaMuro: "nao" }, ctx);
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
