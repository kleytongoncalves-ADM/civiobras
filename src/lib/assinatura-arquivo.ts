/**
 * Confere o começo do arquivo (assinatura) contra o tipo esperado.
 * A extensão e o tipo informado pelo navegador podem ser trocados por quem envia; o conteúdo, não.
 */
const comeca = (b: Buffer, bytes: number[], pos = 0) => bytes.every((v, i) => b[pos + i] === v);
const texto = (b: Buffer, n = 2048) => b.subarray(0, n).toString("latin1");

const ZIP = (b: Buffer) => comeca(b, [0x50, 0x4b, 0x03, 0x04]) || comeca(b, [0x50, 0x4b, 0x05, 0x06]);
const OLE = (b: Buffer) => comeca(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

const CONFERENCIAS: Record<string, (b: Buffer) => boolean> = {
  pdf: (b) => texto(b, 5) === "%PDF-",
  jpg: (b) => comeca(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => comeca(b, [0xff, 0xd8, 0xff]),
  png: (b) => comeca(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  webp: (b) => texto(b, 4) === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  zip: ZIP,
  xlsx: ZIP,
  docx: ZIP,
  xls: OLE,
  doc: OLE,
  dwg: (b) => /^AC10\d\d/.test(texto(b, 6)),
  ifc: (b) => /^﻿?\s*ISO-10303-21/.test(texto(b, 64).replace(/^\xEF\xBB\xBF/, "")),
  // DXF pode ser texto (começa pelo código de grupo 0 ou 999) ou binário.
  dxf: (b) => texto(b, 22) === "AutoCAD Binary DXF\r\n\x1a\0" || (/^\s*(0|999)\s*\r?\n/.test(texto(b, 64)) && !texto(b).includes("\0")),
};

/** true quando o conteúdo tem a assinatura do tipo indicado pela extensão. */
export function conteudoConfere(extensao: string, conteudo: Buffer): boolean {
  const f = CONFERENCIAS[extensao.toLowerCase()];
  return f ? f(conteudo) : false;
}

/** Tipo real de uma imagem, lido do conteúdo. null quando não é JPEG, PNG nem WebP. */
export function tipoDaImagem(conteudo: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (CONFERENCIAS.jpg(conteudo)) return "image/jpeg";
  if (CONFERENCIAS.png(conteudo)) return "image/png";
  if (CONFERENCIAS.webp(conteudo)) return "image/webp";
  return null;
}
