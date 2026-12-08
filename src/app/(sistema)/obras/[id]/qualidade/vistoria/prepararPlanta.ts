"use client";
/**
 * Converte a planta escolhida (PDF ou imagem) numa imagem JPEG no navegador: a primeira folha do PDF, ou a
 * própria imagem, reduzida para o lado maior caber em `max` pixels. É essa imagem que recebe a grade.
 */
export type PlantaPronta = { blob: Blob; largura: number; altura: number; folhas: number };

type PdfJs = typeof import("pdfjs-dist");
let carregado: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  carregado ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
    return m;
  });
  return carregado;
}

const paraJpeg = (canvas: HTMLCanvasElement, qualidade: number) =>
  new Promise<Blob>((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error("Não foi possível ler a planta."))), "image/jpeg", qualidade));

export const ehPdf = (arquivo: Blob, nome = "") => arquivo.type === "application/pdf" || /\.pdf$/i.test(nome);

export async function prepararPlanta(arquivo: Blob, nome: string, max = 2400, qualidade = 0.86): Promise<PlantaPronta> {
  const canvas = document.createElement("canvas");
  let folhas = 1;
  if (ehPdf(arquivo, nome)) {
    const m = await pdfjs();
    const doc = await m.getDocument({
      data: new Uint8Array(await arquivo.arrayBuffer()),
      standardFontDataUrl: "/pdfjs/standard_fonts/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, wasmUrl: "/pdfjs/wasm/",
    }).promise;
    try {
      folhas = doc.numPages;
      const pagina = await doc.getPage(1);
      const base = pagina.getViewport({ scale: 1 });
      const vp = pagina.getViewport({ scale: max / Math.max(base.width, base.height) });
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pagina.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    } finally {
      await doc.destroy();
    }
  } else {
    const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const escala = Math.min(1, max / Math.max(bmp.width, bmp.height));
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
  }
  return { blob: await paraJpeg(canvas, qualidade), largura: canvas.width, altura: canvas.height, folhas };
}
