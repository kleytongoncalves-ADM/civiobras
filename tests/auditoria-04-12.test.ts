import { describe, expect, it } from "vitest";
import type { Ponto } from "../src/servicos/planta/geometria";
import { quantitativos, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";
import { comTotalPublicado, custoUnitario } from "../src/servicos/calculo";
import { custoAjustado } from "../src/servicos/precos";
import { dec, texto } from "../src/lib/decimal";

const geo = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 20, profundidade: 30 }, elementos });
const ret = (x0: number, y0: number, x1: number, y1: number): Ponto[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const parede = (id: string, pontos: Ponto[], props: Record<string, number | string> = {}): Elemento =>
  ({ id, item: "parede", situacao: "executar", pontos, props: { revestir: "2", ...props } });
const piso = (id: string, pontos: Ponto[], props: Record<string, number | string> = {}): Elemento =>
  ({ id, item: "piso", situacao: "executar", pontos, fechado: true, props: { contrapiso: "nao", rodape: "nao", eletrica: "nao", ...props } });
const porta = (id: string, largura: number, props: Record<string, number | string> = {}): Elemento =>
  ({ id, item: "porta", situacao: "executar", hospedeiro: "p1", posicao: 2, props: { largura, ...props } });
const lanc = (g: Geometria) => quantitativos(g).lancamentos;

describe("cobertura e pisos repetidos (casa 01)", () => {
  it("telhado copiado no mesmo lugar não soma", () => {
    const t = (id: string): Elemento => ({ id, item: "telhado", situacao: "executar", pontos: ret(0, 0, 8, 7), fechado: true, props: {} });
    const uma = lanc(geo([t("t1")])).filter((l) => l.elementoId === "t1");
    const oito = lanc(geo(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"].map(t)));
    expect(uma.length).toBeGreaterThan(0);
    for (const l of uma) {
      const soma = oito.filter((x) => x.regra === l.regra).reduce((s, x) => s + x.quantidade, 0);
      expect(soma).toBeCloseTo(l.quantidade, 6);
    }
  });

  it("fresta entre paredes não vira piso", () => {
    const r = quantitativos(geo([piso("f1", ret(0, 0, 9.5 / 2, 0.05))]));
    expect(r.lancamentos.filter((l) => l.regra === "piso")).toEqual([]);
    expect(r.avisos.some((a) => /fresta/i.test(a.texto))).toBe(true);
  });
});

describe("piso pela área do cômodo", () => {
  const cod = (l: number, acabamento = "ceramico") => lanc(geo([piso("f1", ret(0, 0, l, 2), { acabamento })])).find((x) => x.regra === "piso")!.codigo;
  it("cerâmico: menor que 5, de 5 a 10 e maior que 10 m²", () => {
    expect(cod(2)).toBe("87255");
    expect(cod(4)).toBe("87256");
    expect(cod(6)).toBe("87257");
  });
  it("porcelanato segue as mesmas faixas", () => {
    expect(cod(2, "porcelanato")).toBe("87261");
    expect(cod(4, "porcelanato")).toBe("87262");
    expect(cod(6, "porcelanato")).toBe("87263");
  });
});

describe("portas pela largura", () => {
  const codigos = (largura: number, props: Record<string, number | string> = {}) =>
    lanc(geo([parede("p1", [[0, 0], [5, 0]], { revestir: "0" }), porta("d1", largura, props)])).filter((l) => l.elementoId === "d1");
  it("kit de madeira de 70, 80 e 90 cm, e de 2 folhas acima disso", () => {
    expect(codigos(0.7).find((l) => l.regra === "porta")!.codigo).toBe("91330");
    expect(codigos(0.8).find((l) => l.regra === "porta")!.codigo).toBe("91332");
    expect(codigos(0.9).find((l) => l.regra === "porta")!.codigo).toBe("90844");
    expect(codigos(1.2).find((l) => l.regra === "porta")!.codigo).toBe("100700");
  });
  it("leva fechadura e verga com 30 cm de apoio de cada lado", () => {
    const ls = codigos(0.8);
    expect(ls.find((l) => l.regra === "fechadura")!.codigo).toBe("91306");
    expect(ls.find((l) => l.regra === "verga")!.quantidade).toBeCloseTo(1.4, 6);
    expect(codigos(0.8, { fechadura: "banheiro" }).find((l) => l.regra === "fechadura")!.codigo).toBe("90831");
    expect(codigos(0.8, { fechadura: "nenhuma" }).some((l) => l.regra === "fechadura")).toBe(false);
  });
});

describe("revestimento interno e de fachada", () => {
  it("face voltada para o cômodo leva chapisco interno; a de fora, chapisco e emboço de fachada", () => {
    // Paredes no sentido anti-horário: a face A (esquerda) olha para dentro do cômodo.
    const g = geo([
      parede("p1", [[0, 0], [4, 0]]), parede("p2", [[4, 0], [4, 3]]), parede("p3", [[4, 3], [0, 3]]), parede("p4", [[0, 3], [0, 0]]),
      piso("f1", ret(0, 0, 4, 3), { recuo: 0.075 }),
    ]);
    const ls = lanc(g).filter((l) => l.elementoId === "p1");
    const q = (r: string) => ls.filter((l) => l.regra === r).reduce((s, l) => s + l.quantidade, 0);
    expect(q("chapisco")).toBeCloseTo(4 * 2.8, 6);
    expect(q("chapiscoFachada")).toBeCloseTo(4 * 2.8, 6);
    expect(ls.find((l) => l.regra === "chapiscoFachada")!.codigo).toBe("87904");
    expect(ls.find((l) => l.regra === "massaFachada")!.codigo).toBe("87777");
  });
  it("sem cômodo desenhado, as duas faces seguem como internas", () => {
    const ls = lanc(geo([parede("p1", [[0, 0], [4, 0]])]));
    expect(ls.filter((l) => l.regra === "chapisco").reduce((s, l) => s + l.quantidade, 0)).toBeCloseTo(2 * 4 * 2.8, 6);
    expect(ls.some((l) => l.regra === "chapiscoFachada")).toBe(false);
  });
});

describe("custo publicado pela fonte oficial", () => {
  it("o total passa a ser o publicado e as parcelas continuam somando o total", () => {
    // 91332: a analítica recalculada dá 1.187,51; a Caixa publica 1.187,19.
    const cu = custoUnitario([
      { coeficiente: dec("10"), preco: dec("13.5751"), tipo: "material" },
      { coeficiente: dec("1"), preco: dec("469.58"), tipo: "mao_de_obra" },
      { coeficiente: dec("1"), preco: dec("582.18"), tipo: "material" },
    ], "arredondar");
    const p = comTotalPublicado(cu, dec("1187.19"));
    expect(texto(p.total)).toBe("1187.19");
    expect(texto(p.material + p.maoDeObra + p.equipamento)).toBe("1187.19");
  });
  it("na busca: usa o publicado, e sem publicado numa base que publica fica sem preço", () => {
    const base = { material: "20", mao_de_obra: "6.42", equipamento: "0", sem_preco: 0, insumos: 3 };
    expect(custoAjustado({ ...base, publicado: "30.10", exige_publicado: true }, "arredondar").custo).toBe("30.10");
    const sem = custoAjustado({ ...base, publicado: null, exige_publicado: true }, "arredondar");
    expect(sem.custo).toBeNull();
    expect(sem.semPreco).toBeGreaterThan(0);
    expect(custoAjustado({ ...base, publicado: null, exige_publicado: false }, "arredondar").custo).toBe("26.42");
  });
});
