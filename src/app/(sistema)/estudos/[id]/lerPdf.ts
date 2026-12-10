"use client";
/**
 * Leitura do PDF no navegador (PDF.js): o mesmo leitor geral dos testes, folha por folha,
 * e a renderização da folha para a mesa de conferência.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";
import { camadasDoPdf, extrairFolha, type FolhaPdf, type PaginaPdfJs } from "@/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "@/servicos/planta/leitura-pdf/reconhecer";
import { folhaEscaneada, imagensDaFolha, juntarComVetorial, lerFolhaEscaneada, plantaEmImagem, type EtapaEscaneada, type MotorTexto } from "@/servicos/planta/leitura-pdf/escaneada";
import type { ImagemRgba, TextoImagem } from "@/servicos/planta/leitura-pdf/raster";

type PdfJs = typeof import("pdfjs-dist");
let carregado: Promise<PdfJs> | null = null;
export function pdfjs(): Promise<PdfJs> {
  carregado ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    return m;
  });
  return carregado;
}

export async function hashDoArquivo(bytes: ArrayBuffer) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function abrirPdf(bytes: ArrayBuffer): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  return m.getDocument({
    data: new Uint8Array(bytes.slice(0)),
    standardFontDataUrl: "/pdfjs/standard_fonts/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, wasmUrl: "/pdfjs/wasm/",
  }).promise;
}

export type FolhaLida = { folha: FolhaPdf; leitura: Leitura };

/** Motor de texto no navegador: tesseract.js servido pelo próprio site (trabalhador, núcleo e modelo em /tesseract). */
type MotorNavegador = MotorTexto & { encerrar(): Promise<void> };
async function motorTexto(): Promise<MotorNavegador> {
  const { createWorker, PSM } = await import("tesseract.js");
  const w = await createWorker("por", 1, { workerPath: "/tesseract/worker.min.js", corePath: "/tesseract/tesseract-core-simd-lstm.wasm.js", langPath: "/tesseract", gzip: true, workerBlobURL: false });
  let modo: unknown = null;
  const usar = async (m: (typeof PSM)[keyof typeof PSM]) => { if (modo !== m) { await w.setParameters({ tessedit_pageseg_mode: m }); modo = m; } };
  const tela = (img: ImagemRgba) => {
    const c = document.createElement("canvas");
    c.width = img.largura; c.height = img.altura;
    c.getContext("2d")!.putImageData(new ImageData(Uint8ClampedArray.from(img.dados), img.largura, img.altura), 0, 0);
    return c;
  };
  return {
    async linhas(img) {
      await usar(PSM.SPARSE_TEXT);
      const r = await w.recognize(tela(img), {}, { blocks: true });
      const o: TextoImagem[] = [];
      for (const b of r.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) o.push({ texto: l.text.trim(), confianca: l.confidence, ...l.bbox });
      return o;
    },
    async linha(img) {
      await usar(PSM.SINGLE_LINE);
      const r = await w.recognize(tela(img));
      return { texto: r.data.text, confianca: r.data.confidence };
    },
    encerrar: async () => { await w.terminate(); },
  };
}

/**
 * Maior imagem desenhada para a leitura de texto: 300 dpi até o formato A2. Se o navegador não aceitar um
 * canvas desse tamanho (alguns celulares param em 16 milhões de pixels), a folha é desenhada menor.
 */
const MAX_PIXELS = [36_000_000, 16_000_000];

async function desenharImagem(pagina: Awaited<ReturnType<PDFDocumentProxy["getPage"]>>, escala: number): Promise<ImagemRgba> {
  const vp = pagina.getViewport({ scale: escala });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx || c.width !== Math.round(vp.width)) throw new Error("canvas indisponível");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await pagina.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
  const dados = ctx.getImageData(0, 0, c.width, c.height).data;
  c.width = c.height = 0;
  return { largura: Math.round(vp.width), altura: Math.round(vp.height), dados };
}

const ETAPAS: Record<EtapaEscaneada, string> = { texto: "lendo os textos", releitura: "conferindo as etiquetas", verticais: "lendo as cotas verticais", linhas: "transformando a imagem em linhas" };
export const AVISO_IMAGEM = "Folha escaneada, lida pela imagem: confira as medidas e os nomes sobre o original antes de aplicar.";

/**
 * Lê todas as folhas (até 500) com o leitor geral. Folha escaneada (só imagem) passa antes pela leitura da
 * imagem: textos pelo reconhecimento de caracteres e linhas pela imagem. `aoAvancar` recebe a folha atual.
 */
export async function lerFolhas(doc: PDFDocumentProxy, aoAvancar?: (n: number, total: number, etapa?: string) => void, escalas: Record<number, number> = {}): Promise<FolhaLida[]> {
  const m = await pdfjs();
  const total = Math.min(doc.numPages, 500);
  const r: FolhaLida[] = [];
  let motor: MotorNavegador | null = null;
  const camadas = await camadasDoPdf(doc);
  try {
    for (let n = 1; n <= total; n++) {
      aoAvancar?.(n, total);
      const pagina = await doc.getPage(n);
      let folha = await extrairFolha(pagina as unknown as PaginaPdfJs, m.OPS as unknown as Record<string, number>, camadas);
      let daImagem = false;
      const colada = plantaEmImagem(folha);
      if (folhaEscaneada(folha) || colada) {
        try {
          motor ??= await motorTexto();
          let imagens: [ImagemRgba, ImagemRgba] | null = null;
          for (const max of MAX_PIXELS) {
            try { imagens = await imagensDaFolha(folha, (e) => desenharImagem(pagina, e), max); break; } catch { /* canvas grande demais: tenta menor */ }
          }
          if (!imagens) throw new Error("folha grande demais");
          const lida = await lerFolhaEscaneada(folha, imagens[0], imagens[1], motor, (e) => aoAvancar?.(n, total, ETAPAS[e]));
          folha = colada ? juntarComVetorial(folha, lida, colada) : lida;
          daImagem = true;
        } catch { /* sem leitura da imagem: segue como folha escaneada, para o traçado assistido */ }
      }
      const leitura = reconhecer(folha, escalas[n] ? { ptPorMetro: escalas[n] } : {});
      if (daImagem) { leitura.lidaDaImagem = true; leitura.avisos.unshift(AVISO_IMAGEM); }
      r.push({ folha, leitura });
      // Devolve o controle ao navegador entre as folhas.
      await new Promise((ok) => setTimeout(ok, 0));
    }
  } finally { await motor?.encerrar(); }
  return r;
}

/**
 * Desenha a folha num canvas, na escala pedida (1 = pontos do PDF). Devolve `cancelar` para quando o zoom
 * muda antes de terminar: o PDF.js não aceita dois desenhos ao mesmo tempo no mesmo canvas.
 */
export function desenharFolha(doc: PDFDocumentProxy, numero: number, canvas: HTMLCanvasElement, escala: number) {
  let tarefa: { cancel: () => void } | null = null;
  let cancelado = false;
  const pronto = (async () => {
    const pagina = await doc.getPage(numero);
    if (cancelado) return;
    const vp = pagina.getViewport({ scale: escala });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(vp.width * dpr);
    canvas.height = Math.round(vp.height * dpr);
    canvas.style.width = `${vp.width}px`;
    canvas.style.height = `${vp.height}px`;
    const ctx = canvas.getContext("2d")!;
    const t = pagina.render({ canvas, canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
    tarefa = t;
    try { await t.promise; } catch (e) { if (!cancelado && (e as { name?: string })?.name !== "RenderingCancelledException") throw e; }
  })();
  return { pronto, cancelar: () => { cancelado = true; tarefa?.cancel(); } };
}
