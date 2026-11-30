/**
 * Calcula uma memória de cálculo simples, como "2 paredes × 12,5 m × 2,8 m" ou "(4 + 3,5) x 2".
 * Aceita vírgula decimal, ×, x, *, /, +, - e parênteses; palavras e unidades são ignoradas.
 * Devolve null quando o texto não forma uma conta clara (só texto, um número só, ou números soltos como "Sala 6: 2 x 3").
 */
export function calcularMemoria(texto: string): number | null {
  const limpo = texto
    .toLowerCase()
    .replace(/(\d)\.(\d{3})(?!\d)/g, "$1$2") // 1.250 -> 1250
    .replace(/,/g, ".")
    .replace(/[×x✕]/g, "*")
    .replace(/m[²³23]?(?![a-z])/g, " ") // unidades m, m², m³
    .replace(/[^0-9.+\-*/() ]/g, " ");
  const tokens = limpo.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!tokens || tokens.filter((t) => /[+\-*/]/.test(t)).length === 0) return null;
  let i = 0;
  const espiar = () => tokens[i];
  const fator = (): number => {
    const t = tokens[i++];
    if (t === "(") { const v = soma(); if (tokens[i++] !== ")") throw new Error(); return v; }
    if (t === "-") return -fator();
    const n = Number(t);
    if (!Number.isFinite(n)) throw new Error();
    return n;
  };
  const produto = (): number => {
    let v = fator();
    while (espiar() === "*" || espiar() === "/") {
      const op = tokens[i++];
      const d = fator();
      v = op === "/" ? v / d : v * d;
    }
    return v;
  };
  const soma = (): number => {
    let v = produto();
    while (espiar() === "+" || espiar() === "-") { const op = tokens[i++]; const d = produto(); v = op === "+" ? v + d : v - d; }
    return v;
  };
  try {
    const v = soma();
    if (i !== tokens.length || !Number.isFinite(v) || v <= 0) return null;
    return Math.round(v * 100) / 100;
  } catch {
    return null;
  }
}
