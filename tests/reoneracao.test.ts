import { describe, expect, it } from "vitest";
import { percentualReoneracao } from "../src/servicos/reoneracao";

describe("reoneração da folha", () => {
  it("sem mudança de encargos nem de BDI, não altera os preços", () => {
    expect(percentualReoneracao({ participacao: 40, encargosProposta: 90, encargosVigentes: 90, bdiProposta: 25, bdiVigente: 25 }).percentual).toBe(0);
  });
  it("combina o aumento dos encargos com a queda da CPRB no BDI", () => {
    // 40% de mão de obra; encargos de 90% para 100%; BDI de 25,00% para 23,50%.
    const r = percentualReoneracao({ participacao: 40, encargosProposta: 90, encargosVigentes: 100, bdiProposta: 25, bdiVigente: 23.5 });
    expect(r.fatorMo).toBeCloseTo(1 + 0.4 * 0.1 / 1.9, 10);
    expect(r.fatorBdi).toBeCloseTo(1.235 / 1.25, 10);
    expect(r.percentual).toBeCloseTo((r.fatorMo * r.fatorBdi - 1) * 100, 3);
    expect(r.percentual).toBeGreaterThan(0.8);
    expect(r.percentual).toBeLessThan(0.9);
  });
});
