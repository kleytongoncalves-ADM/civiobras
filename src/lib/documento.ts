/** CPF e CNPJ: dígitos verificadores, formatação e máscara. Funções puras, usadas no navegador e no servidor. */
export const soDigitos = (v: string) => (v ?? "").replace(/\D/g, "");

function digito(d: string, pesos: number[]) {
  const r = pesos.reduce((t, p, i) => t + p * Number(d[i]), 0) % 11;
  return r < 2 ? 0 : 11 - r;
}

export function cpfValido(v: string) {
  const d = soDigitos(v);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  return digito(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[9]) && digito(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[10]);
}

export function cnpjValido(v: string) {
  const d = soDigitos(v);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  return digito(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && digito(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

/** CPF (11 dígitos) ou CNPJ (14 dígitos) com dígitos verificadores certos. */
export const documentoValido = (v: string) => cpfValido(v) || cnpjValido(v);

export function formatarDocumento(v: string) {
  const d = soDigitos(v);
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

/** Máscara enquanto digita: até 11 dígitos vira CPF, depois CNPJ. */
export function mascaraDocumento(v: string, tipo?: "cpf" | "cnpj") {
  const d = soDigitos(v).slice(0, tipo === "cpf" ? 11 : 14);
  if (tipo === "cpf" || (!tipo && d.length <= 11)) {
    return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1-$2");
  }
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
}

/** CPF como a Receita publica no quadro de sócios: só do 4º ao 9º dígito (***.456.789-**). */
export const cpfParcial = (v: string) => { const d = soDigitos(v); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : ""; };

export const mascaraCep = (v: string) => soDigitos(v).slice(0, 8).replace(/^(\d{5})(\d)/, "$1-$2");

/** Telefone brasileiro com DDD: fixo (10 números) ou celular (11, começando por 9). */
export function telefoneValido(v: string): boolean {
  const t = soDigitos(v);
  if (!/^[1-9][1-9]/.test(t)) return false;
  return t.length === 10 ? /^[2-5]/.test(t.slice(2)) : t.length === 11 && t[2] === "9";
}
export const mascaraTelefone = (v: string) => {
  const t = soDigitos(v).slice(0, 11);
  if (t.length <= 2) return t.length ? `(${t}` : "";
  const resto = t.slice(2), corte = t.length === 11 ? 5 : 4;
  return `(${t.slice(0, 2)}) ${resto.length > corte ? `${resto.slice(0, corte)}-${resto.slice(corte)}` : resto}`;
};
