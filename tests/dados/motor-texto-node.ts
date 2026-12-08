/** Motor de texto para os testes: o mesmo tesseract.js do navegador, com o modelo português local. */
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { createWorker, PSM, type Worker } from "tesseract.js";
import type { ImagemRgba, TextoImagem } from "../../src/servicos/planta/leitura-pdf/raster";
import type { MotorTexto } from "../../src/servicos/planta/leitura-pdf/escaneada";

const png = (img: ImagemRgba) => {
  const c = createCanvas(img.largura, img.altura);
  const ctx = c.getContext("2d");
  const id = ctx.createImageData(img.largura, img.altura);
  id.data.set(img.dados);
  ctx.putImageData(id, 0, 0);
  return c.toBuffer("image/png");
};

export async function motorTextoNode(): Promise<MotorTexto & { encerrar(): Promise<void> }> {
  const dir = "node_modules/@tesseract.js-data/por/4.0.0_best_int";
  const w: Worker = await createWorker("por", 1, { langPath: dir, cachePath: dir, gzip: true, cacheMethod: "none", workerPath: path.resolve("tests/dados/tesseract-worker-simd.cjs") });
  let modo: PSM | null = null;
  const usar = async (m: PSM) => { if (modo !== m) { await w.setParameters({ tessedit_pageseg_mode: m }); modo = m; } };
  return {
    async linhas(img) {
      await usar(PSM.SPARSE_TEXT);
      const r = await w.recognize(png(img), {}, { blocks: true });
      const o: TextoImagem[] = [];
      for (const b of r.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) o.push({ texto: l.text.trim(), confianca: l.confidence, ...l.bbox });
      return o;
    },
    async linha(img) {
      await usar(PSM.SINGLE_LINE);
      const r = await w.recognize(png(img));
      return { texto: r.data.text, confianca: r.data.confidence };
    },
    encerrar: async () => { await w.terminate(); },
  };
}
