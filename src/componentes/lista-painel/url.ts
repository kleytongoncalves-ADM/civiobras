/** Monta o endereço da página mantendo os filtros atuais e trocando só o que mudou (null ou "" tira o parâmetro). */
export function endereco(caminho: string, atuais: Record<string, string | undefined>, mudancas: Record<string, string | null | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...atuais, ...mudancas })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}
