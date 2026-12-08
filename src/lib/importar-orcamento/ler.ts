import ExcelJS from "exceljs";
import { endereco } from "./enderecos";
import type { Celula, Folha } from "./tipos";

/** Limites da leitura: protegem o servidor de arquivos gigantes ou malformados. */
export const LIMITE_ARQUIVO = 4 * 1024 * 1024;
const MAX_LINHAS = 20000;
const MAX_COLUNAS = 60;

export class ArquivoNaoLido extends Error {
  constructor(public arquivo: string, mensagem: string) {
    super(mensagem);
    this.name = "ArquivoNaoLido";
  }
}

const extensao = (nome: string) => nome.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
export const EXTENSOES_ACEITAS = ".xlsx,.xlsm,.csv";


const dataBr = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;

/** Valor de exibição da célula. Fórmula vale pelo último resultado gravado no arquivo; nada é recalculado nem executado. */
function valorDaCelula(v: ExcelJS.CellValue): { valor: Celula; semValor?: boolean } {
  if (v == null) return { valor: null };
  if (typeof v === "number") return { valor: Number.isFinite(v) ? v : null };
  if (typeof v === "string") return { valor: v.trim() === "" ? null : v.trim() };
  if (typeof v === "boolean") return { valor: v ? "VERDADEIRO" : "FALSO" };
  if (v instanceof Date) return { valor: dataBr(v) };
  if (typeof v === "object") {
    if ("formula" in v || "sharedFormula" in v) {
      const r = (v as { result?: unknown }).result;
      if (r == null || (typeof r === "object" && !(r instanceof Date))) return { valor: null, semValor: true };
      return valorDaCelula(r as ExcelJS.CellValue);
    }
    if ("richText" in v) return valorDaCelula((v as ExcelJS.CellRichTextValue).richText.map((t) => t.text).join(""));
    if ("text" in v) return valorDaCelula(String((v as { text: unknown }).text ?? ""));
    if ("error" in v) return { valor: null, semValor: true };
  }
  return { valor: null };
}

/** CSV com ponto e vírgula (padrão brasileiro) ou vírgula, com aspas. */
function lerCsv(texto: string): Celula[][] {
  const linhas = texto.replace(/^﻿/, "").split(/\r?\n/);
  const sep = (linhas.slice(0, 10).join("\n").match(/;/g)?.length ?? 0) >= (linhas.slice(0, 10).join("\n").match(/,/g)?.length ?? 0) / 2 ? ";" : ",";
  return linhas.slice(0, MAX_LINHAS).map((l) => {
    const out: Celula[] = []; let atual = ""; let aspas = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (aspas) {
        if (ch === '"' && l[i + 1] === '"') { atual += '"'; i++; } else if (ch === '"') aspas = false; else atual += ch;
      } else if (ch === '"') aspas = true;
      else if (ch === sep) { out.push(atual.trim() || null); atual = ""; } else atual += ch;
    }
    out.push(atual.trim() || null);
    return out.slice(0, MAX_COLUNAS);
  });
}

/**
 * Lê as abas de um arquivo de planilha. Aceita XLSX (e XLSM, sem executar macros) e CSV.
 * Células mescladas ficam só na célula principal. Fórmula sem resultado gravado é anotada pelo endereço.
 */
export async function lerArquivo(nome: string, bytes: Buffer): Promise<Folha[]> {
  const ext = extensao(nome);
  if (bytes.length === 0) throw new ArquivoNaoLido(nome, "Arquivo vazio.");
  if (bytes.length > LIMITE_ARQUIVO) throw new ArquivoNaoLido(nome, "Arquivo maior que 4 MB. Apague abas que não são do orçamento e envie de novo.");
  if (ext === "xls") throw new ArquivoNaoLido(nome, "Formato .xls antigo. Abra no Excel e salve como .xlsx.");
  if (ext === "ods") throw new ArquivoNaoLido(nome, "Formato .ods. Salve como .xlsx.");
  if (ext === "csv") {
    const linhas = lerCsv(bytes.toString("utf8"));
    return [{ arquivo: nome, aba: "CSV", linhas, semValor: [] }];
  }
  if (ext !== "xlsx" && ext !== "xlsm") throw new ArquivoNaoLido(nome, "Envie a planilha em .xlsx ou .csv.");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ArquivoNaoLido(nome, "O arquivo não é uma planilha .xlsx válida.");
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new ArquivoNaoLido(nome, "Não foi possível abrir a planilha. Confira se ela abre no Excel e salve de novo como .xlsx.");
  }
  const folhas: Folha[] = [];
  wb.eachSheet((ws) => {
    if (ws.state && ws.state !== "visible") return;
    const linhas: Celula[][] = [];
    const semValor: string[] = [];
    const total = Math.min(ws.rowCount, MAX_LINHAS);
    for (let r = 1; r <= total; r++) {
      const row = ws.getRow(r);
      const out: Celula[] = [];
      const n = Math.min(row.cellCount, MAX_COLUNAS);
      for (let c = 1; c <= n; c++) {
        const cell = row.getCell(c);
        if (cell.isMerged && cell.master && cell.master.address !== cell.address) { out.push(null); continue; }
        const { valor, semValor: sv } = valorDaCelula(cell.value);
        if (sv) semValor.push(endereco(r - 1, c - 1));
        out.push(valor);
      }
      while (out.length && out[out.length - 1] == null) out.pop();
      linhas.push(out);
    }
    folhas.push({ arquivo: nome, aba: ws.name, linhas, semValor });
  });
  if (!folhas.length) throw new ArquivoNaoLido(nome, "A planilha não tem abas visíveis.");
  return folhas;
}
