const PROVEDORES_ABERTOS = new Set(["gmail.com", "hotmail.com", "outlook.com", "live.com", "yahoo.com", "yahoo.com.br", "bol.com.br", "uol.com.br", "terra.com.br", "icloud.com", "msn.com", "ig.com.br", "globo.com", "protonmail.com"]);

/** Mesmo e-mail, ou mesmo domínio próprio da empresa (não vale para provedores abertos como Gmail). */
export function emailDaMesmaEmpresa(email: string, conhecidos: (string | null | undefined)[]): boolean {
  const e = email.trim().toLowerCase();
  const dominio = e.split("@")[1] ?? "";
  return conhecidos.some((k) => {
    const x = (k ?? "").trim().toLowerCase();
    if (!x) return false;
    if (x === e) return true;
    const d = x.split("@")[1] ?? "";
    return !!d && d === dominio && !PROVEDORES_ABERTOS.has(d);
  });
}

/**
 * A conta da área do fornecedor representa esta empresa do órgão? Sim quando já foi ligada a ela, ou, ainda
 * sem ligação, quando algum e-mail da conta confere com o que o órgão cadastrou para a empresa.
 */
export function contaRepresentaEmpresa(contaId: string, emailsDaConta: string[], empresa: { email: string | null; contaId: string | null }): boolean {
  if (empresa.contaId) return empresa.contaId === contaId;
  return emailsDaConta.some((e) => emailDaMesmaEmpresa(e, [empresa.email]));
}
