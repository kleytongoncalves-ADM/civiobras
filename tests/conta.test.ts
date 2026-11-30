import { describe, expect, it } from "vitest";
import { calcularMemoria } from "../src/lib/conta";

describe("calcularMemoria", () => {
  it("calcula contas com vírgula decimal, × e unidades", () => {
    expect(calcularMemoria("2 paredes × 12,5 m × 2,8 m")).toBe(70);
    expect(calcularMemoria("(4 + 3,5) x 2")).toBe(15);
    expect(calcularMemoria("1.250,50 m2 / 2")).toBe(625.25);
  });
  it("não inventa conta onde não há", () => {
    expect(calcularMemoria("Sala 6: 18,00 m²")).toBeNull();
    expect(calcularMemoria("Sala 6: 2 x 3")).toBeNull();
    expect(calcularMemoria("Salas 5 e 6, duas faces")).toBeNull();
    expect(calcularMemoria("12,5")).toBeNull();
    expect(calcularMemoria("2 - 5")).toBeNull();
  });
});
