/**
 * Ambientes sem parede desenhada entre eles: duas etiquetas no mesmo espaço, frente de vidro e a linha traçada
 * na conferência ("Fechar ambiente"). Prancha gerada por tests/fixtures/gerar-planta-divisao.py.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { extrairFolha, type FolhaPdf, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type P } from "../src/servicos/planta/leitura-pdf/reconhecer";

const folhas: FolhaPdf[] = [];
beforeAll(async () => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync("tests/fixtures/planta-divisao.pdf")), verbosity: 0 }).promise;
  for (let n = 1; n <= doc.numPages; n++) folhas.push(await extrairFolha((await doc.getPage(n)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>));
});
const area = (l: ReturnType<typeof reconhecer>, nome: string) => l.ambientes.find((a) => a.nome === nome)?.area ?? NaN;

describe("ambientes sem parede entre eles", () => {
  it("duas etiquetas no mesmo espaço: divide onde as áreas escritas batem", () => {
    const l = reconhecer(folhas[0]);
    expect(l.ambientes.map((a) => a.nome).sort()).toEqual(["Cozinha", "Quarto", "Sala"]);
    expect(area(l, "Sala") + area(l, "Cozinha")).toBeCloseTo(7.85 * 3.7, 0);
    expect(Math.abs(area(l, "Sala") - 17.2) / 17.2).toBeLessThan(0.04);
    expect(Math.abs(area(l, "Cozinha") - 11.3) / 11.3).toBeLessThan(0.04);
    expect(l.paredes.length).toBe(5); // a divisão não vira parede
  });
  it("frente de vidro (feixe de linhas finas) fecha a sala e não vira parede", () => {
    const l = reconhecer(folhas[1]);
    expect(l.paredes.every((p) => p.espessura >= 0.1)).toBe(true);
    expect(area(l, "Reunião")).toBeGreaterThan(6.2);
    expect(area(l, "Reunião")).toBeLessThan(6.6);
  });
  it("linha traçada na conferência separa o ambiente e fica guardada nos ajustes", () => {
    const f = folhas[0];
    const s = reconhecer(f).escala.ptPorMetro!;
    // Paredes de cima e de baixo, em pt: a linha vai de uma à outra no meio do quarto (x = 9,5 m).
    const retos = f.tracos.filter((t) => t.preenchimento).map((t) => ({ xs: t.pontos.map((p) => p[0]), ys: t.pontos.map((p) => p[1]) }));
    const x0 = Math.min(...retos.flatMap((r) => r.xs)), y0 = Math.min(...retos.flatMap((r) => r.ys)), y1 = Math.max(...retos.flatMap((r) => r.ys));
    const lim: [P, P] = [[x0 + 9.5 * s, y0 + 0.2 * s], [x0 + 9.5 * s, y1 - 0.2 * s]];
    const l = reconhecer(f, { limites: [lim] });
    expect(l.ajustes?.limites).toEqual([lim]);
    const quarto = l.ambientes.find((a) => a.nome === "Quarto")!;
    expect(quarto.area).toBeGreaterThan(4.5);
    expect(quarto.area).toBeLessThan(6);
    expect(l.ambientes.length).toBe(4); // o pedaço separado fica como ambiente próprio
  });
});
