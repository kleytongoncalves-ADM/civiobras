import ExcelJS from "exceljs";

export type Linha = (string | number | null | { formula: string; result?: number })[];

export async function planilha(abas: Record<string, Linha[]>, mesclar: Record<string, string[]> = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [nome, linhas] of Object.entries(abas)) {
    const ws = wb.addWorksheet(nome);
    linhas.forEach((l) => ws.addRow(l.map((v) => (v && typeof v === "object" ? { formula: v.formula, result: v.result } : v))));
    for (const m of mesclar[nome] ?? []) ws.mergeCells(m);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// Planilha de referência no formato mais comum (cabeçalho com dados gerais, sintética com grupos, analítica com
// "Composição / Composição Auxiliar / Insumo"). Itens reais do orçamento do CREA-RJ Rio das Ostras.
export const SINTETICA: Linha[] = [
  ["PREFEITURA TESTE CIVIOBRAS"],
  ["Obra: UNIDADE CREA-RJ RIO DAS OSTRAS"],
  ["Bancos: SINAPI - 04/2026 - Rio de Janeiro (RJ) - Não desonerado", null, null, null, null, "BDI", 0.25],
  [],
  ["Item", "Código", "Banco", "Descrição", "Und", "Quant.", "Valor Unit", "Valor Unit com BDI", "Total"],
  ["1", null, null, "SERVIÇOS PRELIMINARES"],
  ["1.1", 103689, "SINAPI", "FORNECIMENTO E INSTALAÇÃO DE PLACA DE OBRA", "m²", 18, 512.63, 640.79, 11534.22],
  ["1.2", "97064", "SINAPI", "MONTAGEM E DESMONTAGEM DE ANDAIME TUBULAR", "m", 11, 43.44, 54.3, 597.3],
  ["1.3", "SBC 023100", "Próprio", "PROTEÇÃO DE PISO COM LONA", "m²", "301,01", "13,39", "16,74", "5.038,90"],
  ["2", null, null, "ALVENARIA E FECHAMENTO"],
  ["2.1", 103335, "SINAPI", "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 14X9X19", "m²", 361.6, 192.16, 240.2, 86856.32],
  ["2.2", "TC 05.15.0100", "SCO", "RETIRADA DE ENTULHO EM CAÇAMBA", "m³", 10, 139.05, 173.81, 1738.1],
  [],
  [null, null, null, "Total sem BDI", null, null, null, null, 84611.25],
  [null, null, null, "Total Geral", null, null, null, null, 105764.84],
];

export const ANALITICA: Linha[] = [
  ["Composições analíticas"],
  [null, "Código", "Banco", "Descrição", "Tipo", "Und", "Quant.", "Valor Unit", "Total"],
  ["Composição", 103689, "SINAPI", "FORNECIMENTO E INSTALAÇÃO DE PLACA DE OBRA", "Serviços", "m²", 1, 512.63, 512.63],
  ["Insumo", 4417, "SINAPI", "SARRAFO NAO APARELHADO", "Material", "M", 2, 5.5, 11],
  ["Insumo", 4813, "SINAPI", "PLACA DE OBRA EM CHAPA GALVANIZADA", "Material", "m²", 1, 450.53, 450.53],
  ["Insumo", 88262, "SINAPI", "CARPINTEIRO DE FORMAS COM ENCARGOS", "Mão de Obra", "H", 1.5, 34.07, 51.1],
  [null, null, null, "MO sem LS =>", null, null, null, null, 51.1],
  ["Composição", 103335, "SINAPI", "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 14X9X19", "Serviços", "m²", 1, 192.16, 192.16],
  ["Composição Auxiliar", 87292, "SINAPI", "ARGAMASSA TRAÇO 1:2:8", "Serviços", "m³", 0.0109, 600, 6.54],
  ["Insumo", 7271, "SINAPI", "BLOCO CERAMICO 14X9X19", "Material", "UN", 27.5, 1.9, 52.25],
  ["Insumo", 88309, "SINAPI", "PEDREIRO COM ENCARGOS", "Mão de Obra", "H", 2.5, 37.43, 93.58],
  ["Insumo", 88316, "SINAPI", "SERVENTE COM ENCARGOS", "Mão de Obra", "H", 1.6, 24.87, 39.79],
  [null, null, null, "Valor do BDI =>", null, null, null, null, 48.04],
];

