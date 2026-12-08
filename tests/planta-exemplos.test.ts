import { describe, expect, it } from "vitest";
import { EXEMPLOS, exemploPorId } from "../src/servicos/planta/exemplos";
import { catalogoDoTipo, TIPOS_ESTUDO } from "../src/servicos/planta/catalogo";
import { validarGeometria } from "../src/servicos/estudos-planta";
import { quantitativos } from "../src/servicos/planta/quantitativos";
import { comAutomaticos } from "../src/servicos/planta/automaticos";

describe("estudos de exemplo", () => {
  it("há um exemplo de cada tipo de obra e um prédio de vários andares", () => {
    for (const t of TIPOS_ESTUDO) expect(EXEMPLOS.some((x) => x.tipo === t)).toBe(true);
    expect(new Set(EXEMPLOS.map((x) => x.id)).size).toBe(EXEMPLOS.length);
    expect(new Set(EXEMPLOS.map((x) => x.nome)).size).toBe(EXEMPLOS.length);
    expect(exemploPorId("predio")!.gerar().pavimentos!.length).toBe(4);
  });

  for (const ex of EXEMPLOS) {
    it(`${ex.id}: desenho válido, só itens do tipo e todo serviço com código`, () => {
      const geo = validarGeometria(ex.gerar());
      expect(geo.terreno.nome).toBe(ex.nome);
      const ids = new Set(catalogoDoTipo(ex.tipo).map((i) => i.id));
      expect(geo.elementos.filter((e) => !ids.has(e.item)).map((e) => e.item)).toEqual([]);
      const { lancamentos, avisos } = quantitativos(geo);
      expect(lancamentos.length).toBeGreaterThan(5);
      expect(lancamentos.filter((l) => l.quantidade > 0 && !l.codigo).map((l) => l.nome)).toEqual([]);
      // A casa de teste antiga tem janelas abaixo do mínimo de propósito (é usada para mostrar os avisos).
      if (ex.id !== "casa-piscina") expect(avisos.map((a) => a.texto)).toEqual([]);
    });
  }
});

describe("o que o prédio de exemplo pede do automático", () => {
  const g = comAutomaticos(exemploPorId("predio")!.gerar());
  it("guarda-corpo em volta do vão da escada no último andar, deixando a chegada livre", () => {
    const gc = g.elementos.filter((e) => e.id.startsWith("auto:guardacorpo:escada:"));
    expect(gc.length).toBeGreaterThan(0);
    expect(gc.every((e) => e.pavimentoId === "pav3")).toBe(true);
  });
  it("um quadro de distribuição por apartamento, mais o da área comum", () => {
    expect(g.elementos.filter((e) => e.id.startsWith("auto:quadro")).length).toBe(9);
  });
  it("telhado escondido na platibanda com a inclinação mínima do fibrocimento", () => {
    const telhados = g.elementos.filter((e) => e.item === "telhado");
    expect(telhados.length).toBeGreaterThan(0);
    for (const t of telhados) expect(Number(t.props.inclinacao)).toBeGreaterThanOrEqual(15);
  });
});
