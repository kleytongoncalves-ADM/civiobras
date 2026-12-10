/**
 * Planta colada como imagem numa prancha com moldura e carimbo vetoriais: a imagem é lida como folha escaneada
 * (textos e linhas pela imagem) e o carimbo continua com os textos exatos do PDF. Prancha gerada por
 * tests/fixtures/gerar-planta-colada.py com a imagem da prancha 01 do acervo escaneado.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { createCanvas } from "@napi-rs/canvas";
import { extrairFolha, type FolhaPdf, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "../src/servicos/planta/leitura-pdf/reconhecer";
import { folhaEscaneada, imagensDaFolha, juntarComVetorial, lerFolhaEscaneada, plantaEmImagem } from "../src/servicos/planta/leitura-pdf/escaneada";
import { motorTextoNode } from "./dados/motor-texto-node";

let base: FolhaPdf, folha: FolhaPdf, l: Leitura, semImagem: Leitura;
let motor: Awaited<ReturnType<typeof motorTextoNode>>;
beforeAll(async () => {
  motor = await motorTextoNode();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync("tests/fixtures/planta-colada.pdf")), verbosity: 0 }).promise;
  const pg = await doc.getPage(1);
  base = await extrairFolha(pg as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>);
  const desenhar = async (e: number) => {
    const vp = pg.getViewport({ scale: e });
    const cv = createCanvas(Math.round(vp.width), Math.round(vp.height));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: ctx as never, viewport: vp, canvas: cv as never }).promise;
    return { largura: cv.width, altura: cv.height, dados: ctx.getImageData(0, 0, cv.width, cv.height).data };
  };
  semImagem = reconhecer(base);
  const caixa = plantaEmImagem(base)!;
  folha = juntarComVetorial(base, await lerFolhaEscaneada(base, ...(await imagensDaFolha(base, desenhar)), motor), caixa);
  l = reconhecer(folha);
}, 300_000);
afterAll(async () => { await motor?.encerrar(); });

const perto = (v: number | undefined | null, alvo: number, folga = 0.02) => { expect(v).not.toBeNull(); expect(Math.abs((v as number) - alvo) / alvo).toBeLessThanOrEqual(folga); };

describe("planta colada como imagem", () => {
  it("é reconhecida pela imagem grande sem desenho vetorial sobre ela (a folha não é toda escaneada)", () => {
    expect(folhaEscaneada(base)).toBe(false);
    expect(plantaEmImagem(base)).not.toBeNull();
    expect(semImagem.paredes.length).toBe(0); // sem ler a imagem, não há o que medir
  });
  it("lê a planta da imagem como se fosse vetorial: escala, área construída e ambientes", () => {
    expect(l.escala.metodo).toBe("cotas");
    perto(l.areaConstruida, 72);
    const amb = Object.fromEntries(l.ambientes.map((a) => [a.nome, a]));
    for (const [n, a] of [["Quarto 01", 17.28], ["Quarto 02", 17.28], ["Sala / Cozinha", 23.04], ["Banho", 11.52]] as const) perto(amb[n]?.area, a, 0.015);
  });
  it("o carimbo fica com os textos exatos do PDF", () => {
    expect(folha.textos.some((t) => t.texto === "PROJETO: RESIDENCIA PADRAO")).toBe(true);
    expect(folha.textos.some((t) => t.texto === "01/01")).toBe(true);
  });
});
