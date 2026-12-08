function letraColuna(n: number) {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}
/** Endereço da célula no padrão do Excel (A1), a partir da linha e coluna contadas de zero. */
export const endereco = (linha: number, coluna: number) => `${letraColuna(coluna + 1)}${linha + 1}`;
