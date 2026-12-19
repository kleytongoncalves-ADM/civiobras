import { enderecoDaArea } from "./lib/areas-civi";
import { NextResponse, type NextRequest } from "next/server";

const PUBLICAS = ["/login", "/login/codigo", "/plataforma/entrar", "/fornecedor/cadastro", "/privacidade", "/cookies", "/termos", "/api/saude", "/robots.txt", "/demonstracao"];

/**
 * Política de conteúdo: só roda script do próprio sistema, liberado por um código novo a cada página.
 * Estilos embutidos ficam liberados porque as telas usam o atributo style.
 */
function politica(nonce: string) {
  const dev = process.env.NODE_ENV !== "production";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' blob: data: https://server.arcgisonline.com https://overpass-api.de https://overpass.private.coffee https://maps.mail.ru${dev ? " ws: wss:" : ""}`,
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "frame-src 'self' blob:",
    "manifest-src 'self'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Arquivos enviados por usuários saem com política própria, mais fechada, definida na rota. */
const comPoliticaPropria = (caminho: string) => caminho.includes("/documentos/arquivo/");

// Primeira barreira: sem cookie de sessão, nem chega às páginas internas.
// A conferência real da sessão acontece no servidor, em cada página e ação.
// A área da plataforma (/plataforma) tem sessão própria, separada da do sistema.
function decidir(request: NextRequest): NextResponse | null {
  const caminho = request.nextUrl.pathname;
  if (PUBLICAS.includes(caminho)) return null;
  // Página do fornecedor: aberta só pelo link individual do convite, conferido no servidor.
  if (caminho.startsWith("/cotacao/") || caminho.startsWith("/convite/")) return null;
  // Recuperação de senha do fornecedor: o link do e-mail é conferido no servidor.
  if (caminho === "/fornecedor/esqueci" || caminho.startsWith("/fornecedor/nova-senha/")) return null;
  // Monitor de erros: só aceita quem tem sessão em uma das três áreas; sem sessão, descarta em silêncio.
  if (caminho === "/api/erros") {
    const comSessao = ["civiobra_sessao", "civiobra_fornecedor", "civiobra_plataforma"].some((c) => request.cookies.has(c));
    return comSessao ? null : new NextResponse(null, { status: 204 });
  }
  // Tarefas agendadas: conferidas pela chave no servidor.
  if (caminho.startsWith("/api/tarefas/")) return null;
  // Área do fornecedor: sessão própria, separada da do contratante.
  if (caminho === "/fornecedor" || caminho.startsWith("/fornecedor/")) {
    if (!request.cookies.has("civiobra_fornecedor")) return NextResponse.redirect(new URL("/login?perfil=fornecedor", request.url));
    return null;
  }
  const daPlataforma = caminho === "/plataforma" || caminho.startsWith("/plataforma/");
  if (daPlataforma) {
    if (!request.cookies.has("civiobra_plataforma")) return NextResponse.redirect(new URL("/plataforma/entrar", request.url));
    return null;
  }
  if (!request.cookies.has("civiobra_sessao")) return NextResponse.redirect(new URL("/login", request.url));
  return null;
}

export function proxy(request: NextRequest) {
  const desvio = decidir(request);
  if (desvio) return desvio;
  // Só navegação de documentos. Ações, exportações e requisições internas mantêm seu destino.
  if (request.method === "GET" && !request.headers.has("rsc") &&
      (request.headers.get("sec-fetch-dest") === "document" || request.headers.get("accept")?.includes("text/html"))) {
    const origem = request.nextUrl.pathname + request.nextUrl.search;
    const destino = enderecoDaArea(origem);
    if (destino !== origem) return NextResponse.redirect(new URL(destino, request.url));
  }
  if (comPoliticaPropria(request.nextUrl.pathname)) return NextResponse.next();
  const nonce = btoa(crypto.randomUUID());
  const csp = politica(nonce);
  const cabecalhos = new Headers(request.headers);
  cabecalhos.set("x-nonce", nonce);
  cabecalhos.set("Content-Security-Policy", csp);
  const resposta = NextResponse.next({ request: { headers: cabecalhos } });
  resposta.headers.set("Content-Security-Policy", csp);
  return resposta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|marca/|icon.png|apple-icon.png|opengraph-image.png|manifest.webmanifest|favicon.ico|sw.js|demonstracao/).*)"],
};
