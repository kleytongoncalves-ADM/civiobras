/** Tipos de obra liberados em 08/12: redes de água e esgoto, sinalização, iluminação, paradas e taludes. */
import { describe, expect, it } from "vitest";
import { quantitativos, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";
import { gruposDoTipo, liberado, tipoObra, TIPOS_OBRA } from "../src/servicos/planta/tipos-obra";
import { FOTO_FERRAMENTA } from "../src/servicos/planta/imagens-catalogo";

const geo = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 80, profundidade: 80 }, elementos, manuais: [], config: { estrutura: { ligada: false, soleira: 0 } } });

describe("tipos liberados", () => {
  it("abrem com catálogo próprio e foto em cada item", () => {
    for (const id of ["redes-via", "agua", "esgoto", "sinalizacao", "iluminacao", "paradas", "taludes"]) {
      const t = tipoObra(id)!;
      expect(liberado(t)).toBe(true);
      for (const g of gruposDoTipo(id)) for (const i of g.itens) expect(FOTO_FERRAMENTA[i], `${id}/${i}`).toBeTruthy();
    }
  });
  it("só ficam em preparação os que dependem de projeto estrutural próprio", () => {
    expect(TIPOS_OBRA.filter((t) => !liberado(t)).map((t) => t.id).sort()).toEqual(["passarela", "ponte", "recuperacao-estrutural", "reservatorio"]);
  });
});

describe("rede de água", () => {
  it("30 m de DN 75 classe 15: assentamento, tubo PBA, vala e reaterro", () => {
    const g = geo([{ id: "a", item: "redeAgua", situacao: "executar", pontos: [[0, 0], [30, 0]], props: { diametro: "75", classe: "15", largura: 0.6, profundidade: 1 } }]);
    const q = quantitativos(g).lancamentos;
    const por = (regra: string) => q.find((l) => l.regra === regra);
    expect(por("assentamento")).toMatchObject({ codigo: "97125" });
    expect(por("assentamento")!.quantidade).toBeCloseTo(30, 6);
    expect(por("tubo15")).toMatchObject({ codigo: "i:sinapi:36376" });
    expect(por("tubo12")).toBeUndefined();
    expect(por("vala")!.quantidade).toBeCloseTo(18, 6);
  });
});

describe("rede de esgoto e sinalização", () => {
  it("esgoto DN 200 em PVC de parede maciça e poço de visita pré-moldado com tampão", () => {
    const g = geo([
      { id: "e", item: "redeEsgoto", situacao: "executar", pontos: [[0, 0], [40, 0]], props: { diametro: "200", largura: 0.8, profundidade: 1.5 } },
      { id: "pv", item: "pvEsgoto", situacao: "executar", pontos: [[40, 0]], props: { tipo: "premoldado" } },
    ]);
    const q = quantitativos(g).lancamentos;
    expect(q.find((l) => l.regra === "tubo" && l.elementoId === "e")).toMatchObject({ codigo: "90696" });
    expect(q.filter((l) => l.elementoId === "pv").map((l) => l.codigo).sort()).toEqual(["98410", "i:sinapi:6243"]);
  });
  it("faixa pintada pela área e tacha por unidade", () => {
    const g = geo([
      { id: "f", item: "faixaPintada", situacao: "executar", pontos: [[0, 0], [20, 0], [20, 0.1], [0, 0.1]], fechado: true, props: { tipo: "acrilica" } },
      { id: "t", item: "tacha", situacao: "executar", pontos: [[5, 0]], props: { tipo: "bi" } },
    ]);
    const q = quantitativos(g).lancamentos;
    expect(q.find((l) => l.elementoId === "f")).toMatchObject({ codigo: "sicro:5213401" });
    expect(q.find((l) => l.elementoId === "f")!.quantidade).toBeCloseTo(2, 6);
    expect(q.find((l) => l.elementoId === "t")).toMatchObject({ codigo: "sicro:5219605", quantidade: 1 });
  });
});

describe("base de preços única", () => {
  it("o modo fica guardado no estudo e só aceita 'unica'", async () => {
    const { validarGeometria } = await import("../src/servicos/estudos-planta");
    const base = { versao: 1, terreno: { largura: 10, profundidade: 10 }, elementos: [], manuais: [] };
    expect(validarGeometria({ ...base, bases: { modo: "unica" } }).bases?.modo).toBe("unica");
    expect(validarGeometria({ ...base, bases: { modo: "qualquer" } }).bases?.modo).toBeUndefined();
  });
});
