import { describe, expect, it } from "vitest";
import { comprimentoDeBeiral, comprimentoDeCumeeira, geometriaDoTelhado } from "../src/servicos/planta/telhado";
import { medir, regrasAplicaveis } from "../src/servicos/planta/quantitativos";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";
import type { Elemento, Geometria } from "../src/servicos/planta/quantitativos";

const ret = (l: number, p: number): [number, number][] => [[0, 0], [l, 0], [l, p], [0, p]];
const telhado = (props: Record<string, string | number>): Elemento => ({ id: "t", item: "telhado", situacao: "executar", props, pontos: ret(12, 8), fechado: true } as Elemento);
const geo = (el: Elemento): Geometria => ({ versao: 1, terreno: { largura: 20, profundidade: 20 }, elementos: [el] } as Geometria);

describe("telhado", () => {
  it("2 águas: cumeeira no lado maior, altura pelo vão e beiral", () => {
    const g = geometriaDoTelhado(ret(12, 8), { forma: "duas", inclinacao: 30, altura: 2.8, beiral: 0.5 })!;
    expect(g.aoLongoDeX).toBe(true);
    expect(g.beiralAltura).toBeCloseTo(2.65);
    expect(g.topo).toBeCloseTo(2.65 + 0.3 * 4);
    expect(comprimentoDeCumeeira(g).q).toBeCloseTo(12);
    expect(comprimentoDeBeiral(g).q).toBeCloseTo(24);
  });
  it("4 águas: cumeeira encurtada e 4 espigões em verdadeira grandeza", () => {
    const g = geometriaDoTelhado(ret(12, 8), { forma: "quatro", inclinacao: 30, beiral: 0.5 })!;
    const esp = Math.sqrt(4 * 4 * 2 + (0.3 * 4) ** 2);
    expect(g.espigaoReal).toBeCloseTo(esp);
    expect(comprimentoDeCumeeira(g).q).toBeCloseTo(4 + 4 * esp);
  });
  it("área inclinada = projeção × √(1 + i²)", () => {
    const el = telhado({ forma: "duas", inclinacao: 30 });
    expect(medir(geo(el), el, "areaTelhado").q).toBeCloseTo(96 * Math.sqrt(1.09));
  });
  it("regras conforme forma e telha", () => {
    const item = itemDoCatalogo("telhado")!;
    const chaves = (p: Record<string, string>) => regrasAplicaveis(item, telhado(p)).map((r) => r.chave);
    expect(chaves({ forma: "duas", telha: "ceramica" })).toEqual(["trama", "telhamento", "cumeeira", "rincao", "oitao", "oitaoChapisco", "oitaoMassa"]);
    expect(chaves({ forma: "quatro", telha: "ceramica", calha: "sim" })).toEqual(["trama4", "telhamento4", "cumeeira4", "calha", "condutor", "rincao"]);
    expect(chaves({ forma: "uma", telha: "fibrocimento" })).toEqual(["tercas", "telhamento", "rincao", "oitao", "oitaoChapisco", "oitaoMassa"]);
  });
  it("mede os oitões das empenas e deixa de fora a ponta que entra em outro telhado", () => {
    const el = telhado({ forma: "duas", telha: "ceramica" });
    const duas = medir(geo(el), el, "areaOitao").q;
    expect(duas).toBeGreaterThan(0);
    const umaPonta = { ...el, props: { ...el.props, semEmpena: "fim" } };
    expect(medir(geo(umaPonta), umaPonta, "areaOitao").q).toBeCloseTo(duas / 2, 6);
    const livre = { ...el, props: { ...el.props, ajuste: "livre" } };
    expect(medir(geo(livre), livre, "areaOitao").q).toBe(0);
  });
  it("avisa inclinação abaixo do mínimo da telha", () => {
    const el = telhado({ forma: "duas", telha: "ceramica", inclinacao: 20 });
    expect(medir(geo(el), el, "areaTelhado").aviso).toMatch(/mínima de 30%/);
  });
});
