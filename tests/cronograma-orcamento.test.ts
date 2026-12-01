import { describe, expect, it } from "vitest";
import { mesDoPeriodo, mesesConsecutivos, mesesEntre, redistribuir, sugestaoDaObra } from "../src/servicos/cronograma-orcamento";

const soma = (r: Record<number, string>) => Object.values(r).reduce((s, v) => s + Number(v.replace(",", ".")), 0);

describe("cronograma estimado do orçamento", () => {
  it("sugere o prazo em meses pelas datas previstas da obra", () => {
    expect(mesesEntre("2027-02-01", "2028-01-31")).toBe(12);
    expect(mesesEntre("2027-02-15", "2027-02-20")).toBe(1);
    expect(sugestaoDaObra({ dataInicioPrevista: "2027-02-01", dataFimPrevista: "2028-01-31" })).toEqual({ inicio: "2027-02-01", periodos: 12, fim: "2028-01-31" });
    expect(sugestaoDaObra({ dataInicioPrevista: "2027-02-01", dataFimPrevista: null })).toBeNull();
  });

  it("redistribui de 10 para 12 meses mantendo a soma e o formato da curva", () => {
    const dez = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, "10"]));
    const doze = redistribuir(dez, 10, 12);
    expect(Object.keys(doze)).toHaveLength(12);
    expect(soma(doze)).toBeCloseTo(100, 6);
    // Distribuição uniforme continua uniforme: 100 ÷ 12 = 8,3333 por mês (arredondado a 4 casas).
    for (const v of Object.values(doze)) expect(Math.abs(Number(v.replace(",", ".")) - 100 / 12)).toBeLessThan(0.0002);
  });

  it("etapa concentrada no início continua no início ao esticar o prazo", () => {
    const r = redistribuir({ 1: "50", 2: "50" }, 10, 12);
    expect(soma(r)).toBeCloseTo(100, 6);
    expect(Math.max(...Object.keys(r).map(Number))).toBeLessThanOrEqual(3);
  });

  it("encurta de 12 para 10 sem perder percentual e etapa parcial mantém a soma", () => {
    const parcial = { 3: "20", 4: "20", 5: "20" };
    const r = redistribuir(parcial, 12, 10);
    expect(soma(r)).toBeCloseTo(60, 6);
  });

  it("converte períodos em meses do calendário", () => {
    expect(mesDoPeriodo("2027-11-10", "mes", 3)).toEqual({ chave: "2028-01", rotulo: "jan/28" });
    expect(mesDoPeriodo("2027-01-25", "semana", 2).chave).toBe("2027-02");
    expect(mesesConsecutivos(["2027-12", "2027-10"])).toEqual(["2027-10", "2027-11", "2027-12"]);
  });
});
