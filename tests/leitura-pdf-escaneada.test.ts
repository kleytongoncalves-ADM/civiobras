/**
 * As mesmas oito pranchas do acervo, agora escaneadas (só imagem): o leitor do sistema desenha a folha, lê os
 * textos com o tesseract.js, transforma a imagem em linhas e segue pelo leitor geral. Valores do gabarito,
 * com a folga da leitura por imagem (as linhas terminam na face externa das linhas que cruzam).
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { createCanvas } from "@napi-rs/canvas";
import { extrairFolha, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "../src/servicos/planta/leitura-pdf/reconhecer";
import { folhaEscaneada, imagensDaFolha, lerFolhaEscaneada } from "../src/servicos/planta/leitura-pdf/escaneada";
import { motorTextoNode } from "./dados/motor-texto-node";

const casos = ["01-Edificacao", "02-Reforma", "03-Urbanizacao", "04-Pavimentacao", "05-Saneamento", "06-Drenagem", "07-Manutencao", "08-Outro"] as const;
const L = {} as Record<(typeof casos)[number], Leitura>;
const ESC = {} as Record<(typeof casos)[number], { escaneada: boolean; vetorial: boolean; ptPorMetro: number | null }>;
let motor: Awaited<ReturnType<typeof motorTextoNode>>;

beforeAll(async () => {
  motor = await motorTextoNode();
  for (const c of casos) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`tests/fixtures/acervo-escaneado/${c}.pdf`)), verbosity: 0 }).promise;
    const pg = await doc.getPage(1);
    const base = await extrairFolha(pg as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>);
    const desenhar = async (e: number) => {
      const vp = pg.getViewport({ scale: e });
      const cv = createCanvas(Math.round(vp.width), Math.round(vp.height));
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: ctx as never, viewport: vp, canvas: cv as never }).promise;
      return { largura: cv.width, altura: cv.height, dados: ctx.getImageData(0, 0, cv.width, cv.height).data };
    };
    L[c] = reconhecer(await lerFolhaEscaneada(base, ...(await imagensDaFolha(base, desenhar)), motor));
    const dv = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`tests/fixtures/acervo/${c}.pdf`)), verbosity: 0 }).promise;
    const fv = await extrairFolha((await dv.getPage(1)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>);
    ESC[c] = { escaneada: folhaEscaneada(base), vetorial: folhaEscaneada(fv), ptPorMetro: reconhecer(fv).escala.ptPorMetro ?? null };
  }
}, 300_000);
afterAll(async () => { await motor?.encerrar(); });

const linha = (l: Leitura, re: RegExp) => l.levantamento?.resumo.find((r) => re.test(r.descricao));
const perto = (v: number | undefined | null, alvo: number, folga = 0.02) => {
  expect(v).not.toBeNull();
  expect(Math.abs((v as number) - alvo) / alvo).toBeLessThanOrEqual(folga);
};

describe("todas as pranchas escaneadas", () => {
  it("são reconhecidas como imagem (e as vetoriais não)", () => {
    for (const c of casos) { expect(ESC[c].escaneada, c).toBe(true); expect(ESC[c].vetorial, c).toBe(false); }
  });
  it("calibram pelas cotas lidas na imagem, todas conferem, e a escala bate com a da prancha vetorial", () => {
    for (const c of casos) {
      const l = L[c];
      expect(l.escala.metodo, c).toBe("cotas");
      expect(l.cotas.length, c).toBeGreaterThanOrEqual(2);
      expect(l.cotas.every((x) => x.situacao === "confere"), c).toBe(true);
      perto(l.escala.ptPorMetro, ESC[c].ptPorMetro!, 0.005);
    }
  });
});

describe("pranchas por tipo de obra", () => {
  it("01 Edificação: quatro ambientes, varanda externa, 72 m² construídos, 4 portas P1 e 2 janelas J1", () => {
    const l = L["01-Edificacao"];
    perto(l.areaConstruida, 72);
    const amb = Object.fromEntries(l.ambientes.map((a) => [a.nome, a]));
    for (const [n, a] of [["Quarto 01", 17.28], ["Quarto 02", 17.28], ["Sala / Cozinha", 23.04], ["Banho", 11.52]] as const) perto(amb[n]?.area, a, 0.015);
    expect(amb["Varanda"]?.externo).toBe(true);
    perto(amb["Varanda"]?.area, 18);
    expect(l.aberturas.filter((a) => a.tipo === "porta" && a.etiqueta === "P1").length).toBe(4);
    expect(l.aberturas.filter((a) => a.tipo === "janela" && a.etiqueta === "J1").length).toBe(2);
  });
  it("02 Reforma: paredes e duas portas, sem símbolo solto nos cantos", () => {
    const l = L["02-Reforma"];
    expect(l.paredes.length).toBeGreaterThanOrEqual(6);
    expect(l.aberturas.filter((a) => a.tipo === "porta").length).toBe(2);
    expect(l.levantamento?.resumo.some((r) => r.grupo === "Peças") ?? false).toBe(false);
  });
  it("03 Urbanização: praça 288 m², dois canteiros, 4 árvores e 2 bancos", () => {
    const l = L["03-Urbanizacao"];
    perto(linha(l, /Praça.*total/)?.quantidade, 288);
    perto(linha(l, /^C1/)?.quantidade, 72);
    perto(linha(l, /^C2/)?.quantidade, 72);
    expect(linha(l, /Árvore/)?.quantidade).toBe(4);
    expect(linha(l, /Bancos/)?.quantidade).toBe(2);
  });
  it("04 Pavimentação: 300 m² e as três camadas", () => {
    const l = L["04-Pavimentacao"];
    perto(linha(l, /Área 1/)?.quantidade, 300);
    expect(linha(l, /Revestimento/)?.quantidade).toBe(15);
    expect(linha(l, /^Base/)?.quantidade).toBe(45);
    expect(linha(l, /Sub-base/)?.quantidade).toBe(60);
  });
  it("05 Saneamento: dois trechos de 30 m a 1%, profundidades e 3 PVs", () => {
    const l = L["05-Saneamento"];
    perto(linha(l, /PV-01 → PV-02/)?.quantidade, 30);
    perto(linha(l, /PV-02 → PV-03/)?.quantidade, 30);
    expect(l.levantamento!.resumo.filter((r) => /Declividade/.test(r.descricao)).map((r) => r.quantidade)).toEqual([1, 1]);
    expect(l.levantamento!.resumo.filter((r) => /Profundidade/.test(r.descricao)).map((r) => r.quantidade)).toEqual([2, 2.3, 2.6]);
    expect(linha(l, /Poço de visita/)?.quantidade).toBe(3);
  });
  it("06 Drenagem: pátio 720 m², T1/T2 22 m, T3 15 m, 2 bocas de lobo e 1 PV", () => {
    const l = L["06-Drenagem"];
    perto(linha(l, /Pátio/)?.quantidade, 720);
    perto(linha(l, /^T1/)?.quantidade, 22);
    perto(linha(l, /^T2/)?.quantidade, 22);
    perto(linha(l, /^T3/)?.quantidade, 15);
    expect(linha(l, /Bocas de lobo/)?.quantidade).toBe(2);
    expect(linha(l, /Poço de visita/)?.quantidade).toBe(1);
  });
  it("07 Manutenção: 3 luminárias mantidas, 3 a substituir, 108 W novos", () => {
    const l = L["07-Manutencao"];
    expect(linha(l, /mantido/)?.quantidade).toBe(3);
    expect(linha(l, /a substituir/)?.quantidade).toBe(3);
    expect(linha(l, /Potência/)?.quantidade).toBe(108);
  });
  it("08 Obra especial: tabuleiro 43,2 m², guarda-corpos de 18 m na borda, peça especial e 2 apoios", () => {
    const l = L["08-Outro"];
    perto(linha(l, /Tabuleiro/)?.quantidade, 43.2);
    const gc = l.levantamento!.resumo.filter((r) => /na borda de Tabuleiro/.test(r.descricao));
    expect(gc.length).toBe(2);
    for (const g of gc) perto(g.quantidade, 18);
    expect(linha(l, /Peça especial/)?.quantidade).toBe(1);
    expect(linha(l, /Apoios/)?.quantidade).toBe(2);
  });
});
