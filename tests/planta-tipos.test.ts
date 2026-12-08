import { describe, expect, it } from "vitest";
import { categoriasDoTipo, catalogoDoTipo, TIPOS_ESTUDO, DESCRICAO_TIPO_ESTUDO } from "../src/servicos/planta/catalogo";
import { casaExemplo } from "../src/servicos/planta/casa-exemplo";
import { comAutomaticos } from "../src/servicos/planta/automaticos";

describe("catálogo por tipo de obra", () => {
  const ids = (t: Parameters<typeof catalogoDoTipo>[0]) => catalogoDoTipo(t).map((i) => i.id);
  it("cada tipo tem descrição e categorias próprias", () => {
    for (const t of TIPOS_ESTUDO) {
      expect(DESCRICAO_TIPO_ESTUDO[t].length).toBeGreaterThan(20);
      expect(categoriasDoTipo(t).length).toBeGreaterThan(2);
    }
  });
  it("drenagem não mostra pintura nem cômodos; mostra tubo e caixa", () => {
    expect(ids("drenagem")).toEqual(expect.arrayContaining(["tubo", "caixa"]));
    expect(ids("drenagem")).not.toContain("pintura");
    expect(ids("drenagem").some((i) => i.startsWith("conj-"))).toBe(false);
  });
  it("manutenção não levanta casa nova nem piscina", () => {
    expect(ids("manutencao")).toEqual(expect.arrayContaining(["pintura", "telhado", "tubo"]));
    expect(ids("manutencao").some((i) => i.startsWith("conj-") || i === "piscina")).toBe(false);
  });
  it("reforma interna não tem área externa nem terreno", () => {
    for (const x of ["muro", "calcada", "piscina", "escavacao", "telhado"]) expect(ids("reforma")).not.toContain(x);
  });
  it("construção livre reúne tudo", () => {
    for (const t of TIPOS_ESTUDO) for (const i of ids(t)) expect(ids("livre")).toContain(i);
  });
});

describe("telhado da casa de teste", () => {
  it("tem telhado automático e o braço mais estreito morre no mais largo", () => {
    const g = comAutomaticos(casaExemplo());
    const telhados = g.elementos.filter((e) => e.item === "telhado");
    expect(telhados.length).toBeGreaterThan(1);
    const largura = (e: (typeof telhados)[number]) => {
      const xs = e.pontos!.map((p) => p[0]), ys = e.pontos!.map((p) => p[1]);
      const lx = Math.max(...xs) - Math.min(...xs), ly = Math.max(...ys) - Math.min(...ys);
      return e.props.cumeeira === "x" ? ly : lx;
    };
    for (const t of telhados.filter((e) => Number(e.props.rincao ?? 0) > 0)) {
      const outros = telhados.filter((o) => o !== t && o.props.cumeeira !== t.props.cumeeira);
      expect(outros.some((o) => largura(o) >= largura(t) - 1e-6)).toBe(true);
    }
  });
});

import { encostarNaParede, rotacaoComFundoPara } from "../src/servicos/planta/loucas";
describe("louças encostadas na parede", () => {
  const parede = { id: "p", item: "parede", situacao: "executar", props: { espessura: 0.15 }, pontos: [[0, 0], [4, 0]] } as never;
  it("encosta a bacia na face e vira a frente para o cômodo", () => {
    const r = encostarNaParede([parede], "bacia", [2, 0.9])!;
    expect(r.ponto[0]).toBeCloseTo(2, 6);
    expect(r.ponto[1]).toBeCloseTo(0.075 + 0.36, 6);
    expect(r.rotacao).toBe(0); // fundo para -y (a parede está acima)
    const doOutroLado = encostarNaParede([parede], "lavatorio", [1, -0.5])!;
    expect(doOutroLado.ponto[1]).toBeCloseTo(-(0.075 + 0.22), 6);
    expect(doOutroLado.rotacao).toBe(180);
  });
  it("longe de parede não mexe", () => {
    expect(encostarNaParede([parede], "bacia", [2, 3])).toBeNull();
  });
  it("rotação pelo sentido do fundo", () => {
    expect(rotacaoComFundoPara([1, 0])).toBe(90);
    expect(rotacaoComFundoPara([-1, 0])).toBe(270);
  });
});
