import { describe, expect, it } from "vitest";
import { calcularEquipe, CONJUNTOS, FUNCOES, mesesDoPrazo, porteSugerido } from "../src/servicos/equipe-tecnica";

describe("equipe técnica", () => {
  it("mensalista entra em meses e horista em horas", () => {
    const l = calcularEquipe([{ chave: "eng-pleno", pessoas: 0.5, meses: 6 }, { chave: "tec-seg", pessoas: 1, meses: 6 }, { chave: "mestre", pessoas: 0, meses: 6 }], 176, { "eng-pleno": 27000, "tec-seg": 60 });
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ quantidade: 3, memoria: "dedicação 0,5 × 6 meses", total: 81000 });
    expect(l[1]).toMatchObject({ quantidade: 1056, memoria: "1 pessoa × 6 meses × 176 h/mês", total: 63360 });
  });
  it("sem preço não soma", () => {
    expect(calcularEquipe([{ chave: "vigia", pessoas: 2, meses: 1 }], 176, {})[0]).toMatchObject({ quantidade: 2, memoria: "2 pessoas × 1 mês", total: null });
  });
  it("prazo em semanas vira meses e porte pelo valor", () => {
    expect(mesesDoPrazo(12, "mes")).toBe(12);
    expect(mesesDoPrazo(26, "semana")).toBe(6);
    expect(porteSugerido(800_000)).toBe("pequena");
    expect(porteSugerido(4_500_000)).toBe("media");
    expect(porteSugerido(25_000_000)).toBe("grande");
  });
  it("conjuntos só usam funções conhecidas e códigos SINAPI distintos", () => {
    const chaves = new Set(FUNCOES.map((f) => f.chave));
    for (const c of CONJUNTOS) for (const k of Object.keys(c.quantidades)) expect(chaves.has(k as never)).toBe(true);
    expect(new Set(FUNCOES.map((f) => f.codigo)).size).toBe(FUNCOES.length);
  });
});
