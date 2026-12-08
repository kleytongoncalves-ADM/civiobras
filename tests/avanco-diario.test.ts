import { describe, expect, it } from "vitest";
import { avancoDaBarra, somarAvanco } from "../src/lib/avanco-diario";

describe("controle de avanço do diário, sem digitar número", () => {
  it("os botões somam 5, 10 e 25 pontos ao avanço e param em 100%", () => {
    expect(somarAvanco(28, 5)).toBe(33);
    expect(somarAvanco(28, 10)).toBe(38);
    expect(somarAvanco(28, 25)).toBe(53);
    expect(somarAvanco(33.3333, 5)).toBe(38.3333);
    expect(somarAvanco(90, 25)).toBe(100);
    expect(somarAvanco(0, -1)).toBe(0);
  });

  it("a barra anda de 1 em 1 e respeita o avanço anterior com casas decimais", () => {
    expect(avancoDaBarra(45, 28)).toBe(45);
    expect(avancoDaBarra(27, 28)).toBe(27); // abaixo do anterior: a tela pede justificativa
    expect(avancoDaBarra(33, 33.3333)).toBe(33.3333); // parar na marca do anterior não vira recuo de fração
    expect(avancoDaBarra(34, 33.3333)).toBe(34);
    expect(avancoDaBarra(32, 33.3333)).toBe(32);
    expect(avancoDaBarra(140, 10)).toBe(100);
    expect(avancoDaBarra(-3, 10)).toBe(0);
  });
});
