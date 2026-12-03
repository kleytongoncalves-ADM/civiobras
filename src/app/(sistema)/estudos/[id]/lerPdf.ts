"use client";
/**
 * Leitura do PDF no navegador (PDF.js): o mesmo leitor geral dos testes, folha por folha,
 * e a renderização da folha para a mesa de conferência.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";
import { extrairFolha, type FolhaPdf, type PaginaPdfJs } from "@/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "@/servicos/planta/leitura-pdf/reconhecer";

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

/** Lê todas as folhas (até 500) com o leitor geral. `aoAvancar` recebe a folha atual. */
export async function lerFolhas(doc: PDFDocumentProxy, aoAvancar?: (n: number, total: number) => void, escalas: Record<number, number> = {}): Promise<FolhaLida[]> {
  const m = await pdfjs();
  const total = Math.min(doc.numPages, 500);
  const r: FolhaLida[] = [];
  for (let n = 1; n <= total; n++) {
    aoAvancar?.(n, total);
    const pagina = await doc.getPage(n);
    const folha = await extrairFolha(pagina as unknown as PaginaPdfJs, m.OPS as unknown as Record<string, number>);
    r.push({ folha, leitura: reconhecer(folha, escalas[n] ? { ptPorMetro: escalas[n] } : {}) });
    // Devolve o controle ao navegador entre as folhas.
    await new Promise((ok) => setTimeout(ok, 0));
  }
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
