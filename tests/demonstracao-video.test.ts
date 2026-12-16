import { existsSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import dados from "../src/componentes/demonstracao/capitulos.json";

describe("demonstração em vídeo", () => {
  it("tem os 21 capítulos do roteiro narrado, em ordem, sem buracos e nas seis partes", () => {
    expect(dados.capitulos).toHaveLength(21);
    expect(new Set(dados.capitulos.map((c) => c.parte)).size).toBe(6);
    let fim = 0;
    for (const c of dados.capitulos) {
      expect(c.inicio).toBeCloseTo(fim, 1);
      expect(c.fim - c.inicio).toBeGreaterThan(6);
      expect(c.legendas.length).toBeGreaterThan(0);
      for (const l of c.legendas) {
        expect(l.texto.trim()).not.toBe("");
        expect(l.inicio).toBeGreaterThanOrEqual(c.inicio - 0.01);
        expect(l.fim).toBeLessThanOrEqual(c.fim + 0.01);
      }
      fim = c.fim;
    }
    expect(dados.duracao).toBeCloseTo(fim, 1);
    expect(dados.duracao).toBeGreaterThanOrEqual(270);
    expect(dados.duracao).toBeLessThanOrEqual(300);
  });

  it("o vídeo cabe no limite de arquivo estático da hospedagem", () => {
    const arquivo = "public/demonstracao/demonstracao.mp4";
    expect(existsSync(arquivo)).toBe(true);
    expect(statSync(arquivo).size).toBeLessThan(25 * 1024 * 1024);
    expect(existsSync("public/demonstracao/capa.jpg")).toBe(true);
    expect(existsSync("public/demonstracao/legendas.srt")).toBe(true);
  });
});
