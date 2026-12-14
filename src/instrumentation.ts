/**
 * Erros do servidor vistos por usuários reais (páginas, ações e rotas) vão para o monitor de erros.
 * Os mesmos erros continuam aparecendo nos registros da hospedagem.
 */
export async function onRequestError(
  erro: unknown,
  pedido: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
  contexto: { routerKind: string; routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV === "test") return;
  const trabalho = registrar(erro, pedido, contexto);
  // Na Cloudflare, o que não termina antes da resposta é cortado: o registro precisa ser declarado com waitUntil.
  const cf = (globalThis as unknown as Record<symbol, { ctx?: { waitUntil(p: Promise<unknown>): void } } | undefined>)[Symbol.for("__cloudflare-context__")];
  cf?.ctx?.waitUntil(trabalho);
  await trabalho;
}

async function registrar(
  erro: unknown,
  pedido: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
  contexto: { routerKind: string; routePath: string; routeType: string },
) {
  try {
    const { registrarErro } = await import("./servicos/erros");
    const { usuarioDaSessao } = await import("./servicos/auth");
    const cookies = String(pedido.headers.cookie ?? "");
    const token = /(?:^|;\s*)civiobra_sessao=([^;]+)/.exec(cookies)?.[1];
    const usuario = token ? await usuarioDaSessao(decodeURIComponent(token)).catch(() => null) : null;
    const e = erro instanceof Error ? erro : new Error(String(erro));
    const digest = (e as Error & { digest?: string }).digest;
    // Redirecionamento e "não encontrado" do próprio Next não são erros.
    if (digest && /^NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(digest)) return;
    await registrarErro({
      origem: "servidor",
      mensagem: `${e.message} · ${contexto.routeType} ${contexto.routePath}`,
      pilha: `${digest ? `código ${digest}\n` : ""}${e.stack ?? ""}`,
      pagina: pedido.path,
      usuarioId: usuario?.id ?? null,
      orgaoId: usuario?.orgaoId ?? null,
    });
  } catch {}
}
