/** Grade da planta da vistoria: funções puras, usadas no servidor e no navegador. */
export const GRADE = { colunasMin: 2, colunasMax: 26, linhasMin: 2, linhasMax: 40 } as const;
const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Nome do quadro, como numa prancha: coluna em letra, linha em número ("C4"). */
export function rotuloDoQuadro(coluna: number, linha: number) {
  return `${LETRAS[coluna - 1] ?? "?"}${linha}`;
}

/** Grade sugerida para a proporção da planta: quadros quase quadrados, com `maior` divisões no lado maior. */
export function gradeSugerida(largura: number, altura: number, maior = 10): { colunas: number; linhas: number } {
  const limitar = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v)));
  if (!(largura > 0) || !(altura > 0)) return { colunas: maior, linhas: maior };
  return largura >= altura
    ? { colunas: limitar(maior, GRADE.colunasMin, GRADE.colunasMax), linhas: limitar((maior * altura) / largura, GRADE.linhasMin, GRADE.linhasMax) }
    : { colunas: limitar((maior * largura) / altura, GRADE.colunasMin, GRADE.colunasMax), linhas: limitar(maior, GRADE.linhasMin, GRADE.linhasMax) };
}
