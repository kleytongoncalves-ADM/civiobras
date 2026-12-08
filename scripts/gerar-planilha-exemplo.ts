/**
 * Gera a planilha de exemplo (sintética + analítica do CREA-RJ Rio das Ostras) usada nos testes de importação,
 * para conferir a tela de importação à mão. Uso: npx tsx scripts/gerar-planilha-exemplo.ts saida.xlsx
 */
import { writeFileSync } from "node:fs";
import { ANALITICA, planilha, SINTETICA } from "../tests/dados/planilhas-importacao";

const saida = process.argv[2] ?? "planilha-exemplo.xlsx";
planilha({ "Orçamento Sintético": SINTETICA, "Analítico": ANALITICA }).then((b) => { writeFileSync(saida, b); console.log(saida); });
