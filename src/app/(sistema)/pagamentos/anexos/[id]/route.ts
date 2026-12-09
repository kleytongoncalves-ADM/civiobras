import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { lerAnexoDoPagamento } from "@/servicos/lancamentos";

const NA_TELA = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

/** Comprovante anexado a um pagamento, para quem vê as medições do contrato. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const f = await lerAnexoDoPagamento(comoAtor(u), id);
  if (!f) return new Response("Arquivo não encontrado.", { status: 404 });
  const baixar = new URL(req.url).searchParams.has("baixar") || !NA_TELA.has(f.mime);
  const nome = f.nome.replace(/["\\\r\n]/g, "_");
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.bytes.length),
      "Content-Disposition": `${baixar ? "attachment" : "inline"}; filename="${nome.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      // O anexo não muda depois de enviado.
      "Cache-Control": "private, max-age=86400, immutable",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; plugin-types application/pdf",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
