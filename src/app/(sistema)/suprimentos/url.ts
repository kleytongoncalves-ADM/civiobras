/** Endereço com os filtros atuais trocados (valor vazio ou null remove o parâmetro). */
export function comFiltros(caminho: string, atuais: Record<string, string | undefined>, mudancas: Record<string, string | null | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...atuais, ...mudancas })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}
