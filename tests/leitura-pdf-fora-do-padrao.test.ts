/**
 * Desenho fora do padrão: paredes no mesmo traço fino dos móveis, camadas do CAD gravadas no PDF e planta sem
 * cotas nem escala escrita. Pranchas geradas por tests/fixtures/gerar-planta-traco-fino.py.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { camadasDoPdf, extrairFolha, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer } from "../src/servicos/planta/leitura-pdf/reconhecer";

const ler = async (arq: string) => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`tests/fixtures/${arq}`)), verbosity: 0 }).promise;
  const folha = await extrairFolha((await doc.getPage(1)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>, await camadasDoPdf(doc));
  return { folha, l: reconhecer(folha) };
};
const area = (l: ReturnType<typeof reconhecer>, n: string) => l.ambientes.find((a) => a.nome === n)?.area ?? NaN;

describe("desenho fora do padrão", () => {
  it("traço fino igual ao dos móveis: a cama (linha dupla solta) não vira parede; a porta sai pelo arco", async () => {
    const { l } = await ler("planta-traco-fino.pdf");
    expect(l.paredes.every((p) => p.espessura >= 0.1)).toBe(true);
    expect(l.aberturas.filter((a) => a.tipo === "porta").length).toBe(1);
    expect(area(l, "Quarto")).toBeCloseTo(3.73 * 5.7, 1);
  });
  it("camadas do CAD no PDF: só a camada de paredes vira parede (a bancada em linha dupla fica fora)", async () => {
    const { folha, l } = await ler("planta-camadas.pdf");
    expect(new Set(folha.tracos.map((t) => t.camada).filter(Boolean))).toEqual(new Set(["A-PAREDE", "A-MOBILIARIO"]));
    expect(l.notas.join(" ")).toMatch(/camada do desenho: A-PAREDE/);
    expect(area(l, "Sala")).toBeCloseTo(4.85 * 5.7, 1);
    const semCamada = (await ler("planta-traco-fino.pdf")).l;
    expect(l.paredes.length).toBe(semCamada.paredes.length - 1);
  });
  it("sem cotas e sem escala escrita: escala pela porta de 0,80 m, com aviso para conferir", async () => {
    const { l } = await ler("planta-sem-escala.pdf");
    expect(l.escala.metodo).toBe("portas");
    expect(l.escala.ptPorMetro!).toBeCloseTo(72 / 0.0254 / 50, 1);
    expect(l.avisos.join(" ")).toMatch(/largura das portas/);
    expect(area(l, "Quarto")).toBeCloseTo(3.73 * 5.7, 1);
  });
});
