import { describe, expect, it } from "vitest";
import { numeroDigitado } from "../src/lib/decimal";

describe("numeroDigitado", () => {
  it("aceita vírgula ou ponto como decimal e não multiplica por 10", () => {
    expect(numeroDigitado("12.5")).toBe(12.5);
    expect(numeroDigitado("12,5")).toBe(12.5);
    expect(numeroDigitado("1.234,56")).toBe(1234.56);
    expect(numeroDigitado(" 3 ")).toBe(3);
    expect(numeroDigitado("-0,15")).toBe(-0.15);
  });
  it("recusa texto que não é número", () => {
    expect(numeroDigitado("")).toBeNaN();
    expect(numeroDigitado("abc")).toBeNaN();
    expect(numeroDigitado("1,2,3")).toBeNaN();
  });
});
