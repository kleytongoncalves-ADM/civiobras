/** Contas do controle de avanço do diário (botões de soma e barra deslizante). Puras, para o teste. */

const limitar = (v: number) => Math.min(100, Math.max(0, v));
const quatroCasas = (v: number) => Math.round(v * 10000) / 10000;

/** Soma pontos percentuais ao avanço, sem passar de 100 nem ficar abaixo de zero. */
export function somarAvanco(atual: number, pontos: number): number {
  return quatroCasas(limitar(atual + pontos));
}

/**
 * Valor escolhido na barra, que anda de 1 em 1. O avanço anterior pode ter casas decimais
 * (33,33%, vindo de uma medição): parar a barra na marca dele devolve o próprio anterior,
 * para não virar um recuo de fração sem querer.
 */
export function avancoDaBarra(posicao: number, anterior: number): number {
  const p = limitar(Math.round(posicao));
  return p === Math.round(anterior) || p === Math.floor(anterior) ? quatroCasas(limitar(anterior)) : p;
}
