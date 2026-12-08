/** Tipos liberados em 08/12 à tarde: reservatório, ponte, passarela e recuperação estrutural. */
import { describe, expect, it } from "vitest";
import { quantitativos, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";
import { gruposDoTipo, liberado, tipoObra } from "../src/servicos/planta/tipos-obra";
import { FOTO_FERRAMENTA } from "../src/servicos/planta/imagens-catalogo";

const geo = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 100, profundidade: 100 }, elementos, manuais: [], config: { estrutura: { ligada: false, soleira: 0 } } });
const lanc = (els: Elemento[]) => quantitativos(geo(els)).lancamentos;

describe("tipos novos", () => {
  it("abrem com catálogo e foto em cada item", () => {
    for (const id of ["reservatorio", "ponte", "passarela", "recuperacao-estrutural"]) {
      const t = tipoObra(id)!;
      expect(liberado(t)).toBe(true);
      for (const g of gruposDoTipo(id)) for (const i of g.itens) expect(FOTO_FERRAMENTA[i], `${id}/${i}`).toBeTruthy();
    }
  });
});

describe("ponte", () => {
  it("tabuleiro de 30 m em 2 vãos de 15 m com 4 vigas", () => {
    const q = lanc([{ id: "t", item: "tabuleiro", situacao: "executar", pontos: [[0, 0], [30, 0]], props: { largura: 10, vao: 15, vigas: 4, alturaViga: 1.2, larguraViga: 0.4, espLaje: 0.2, taxaAco: 100 } }]);
    const por = (r: string) => q.find((l) => l.regra === r)!;
    // laje 30 × 10 × 0,2 = 60 m³; vigas 4 × 30 × 0,4 × 1,2 = 57,6 m³
    expect(por("concreto")).toMatchObject({ codigo: "sicro:1107904" });
    expect(por("concreto").quantidade).toBeCloseTo(117.6, 6);
    expect(por("aco").quantidade).toBeCloseTo(11760, 6);
    expect(por("lancamento").quantidade).toBe(8);
    expect(por("apoios").quantidade).toBeCloseTo(2 * 4 * 2 * 6, 6);
    expect(por("juntas").quantidade).toBeCloseTo(30, 6);
    expect(por("barreira")).toMatchObject({ codigo: "sicro:3713617" });
    expect(por("barreira").quantidade).toBeCloseTo(60, 6);
    expect(q.find((l) => l.regra === "guardacorpo")).toBeUndefined();
  });
  it("apoio com 2 pilares Ø 1 m × 6 m sobre estacas Ø 1 m × 12 m", () => {
    const q = lanc([{ id: "p", item: "pilarPonte", situacao: "executar", pontos: [[0, 0]], props: { quantidade: 2, diametro: 1, altura: 6, diametroEstaca: 1, comprimentoEstaca: 12 } }]);
    expect(q.find((l) => l.regra === "concreto")!.quantidade).toBeCloseTo(2 * Math.PI * 0.25 * 6, 3);
    expect(q.find((l) => l.regra === "estaca")!.quantidade).toBeCloseTo(2 * Math.PI * 0.25 * 12, 3);
  });
});

describe("passarela", () => {
  it("40 m com PL-25 viram 2 superestruturas e 2 lançamentos", () => {
    const q = lanc([{ id: "w", item: "passarela", situacao: "executar", pontos: [[0, 0], [40, 0]], props: { vao: "25", largura: 2, espPiso: 0.1 } }]);
    expect(q.find((l) => l.regra === "superestrutura")).toMatchObject({ codigo: "sicro:3806387", quantidade: 2 });
    expect(q.find((l) => l.regra === "lancamento")!.quantidade).toBe(2);
    expect(q.find((l) => l.regra === "piso")!.quantidade).toBeCloseTo(8, 6);
    expect(q.find((l) => l.regra === "guardacorpo")!.quantidade).toBeCloseTo(80, 6);
  });
});

describe("reservatório e recuperação estrutural", () => {
  it("caixa d'água e bomba pelo modelo escolhido", () => {
    const q = lanc([
      { id: "r", item: "reservatorio", situacao: "executar", pontos: [[0, 0]], props: { modelo: "fv10000" } },
      { id: "b", item: "bomba", situacao: "executar", pontos: [[3, 0]], props: { potencia: "3" } },
    ]);
    expect(q.find((l) => l.elementoId === "r")).toMatchObject({ codigo: "102619", quantidade: 1 });
    expect(q.find((l) => l.elementoId === "b")).toMatchObject({ codigo: "102118", quantidade: 1 });
  });
  it("reparo de 2 m² com 3 cm de argamassa e fissura de 4 m injetada", () => {
    const q = lanc([
      { id: "c", item: "reparoConcreto", situacao: "executar", pontos: [[0, 0], [2, 0], [2, 1], [0, 1]], fechado: true, props: { profundidade: 0.03, material: "argamassa", preparo: "manual" } },
      { id: "f", item: "fissura", situacao: "executar", pontos: [[0, 3], [4, 3]], props: { tratamento: "injecao", consumoSelagem: 0.25, consumoInjecao: 0.2, espacamento: 0.25 } },
    ]);
    const c = (r: string) => q.find((l) => l.elementoId === "c" && l.regra === r)!;
    expect(c("apicoamento")).toMatchObject({ codigo: "sicro:1600408" });
    expect(c("apicoamento").quantidade).toBeCloseTo(2, 6);
    expect(c("reparo")).toMatchObject({ codigo: "sicro:1109680" });
    expect(c("reparo").quantidade).toBeCloseTo(0.06, 6);
    const f = (r: string) => q.find((l) => l.elementoId === "f" && l.regra === r)!;
    expect(f("selagem").quantidade).toBeCloseTo(1, 6);
    expect(f("injecao").quantidade).toBeCloseTo(0.8, 6);
    expect(f("bicos").quantidade).toBe(17);
  });
});
