import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { lerParteDoPdf } from "@/servicos/plantas-importadas";
import { SemPermissao } from "@/servicos/permissoes";

/** Uma parte do PDF original anexado ao estudo (?parte=0, 1, …), para a mesa de conferência. */
export async function GET(req: Request, { params }: { params: Promise<{ importacaoId: string }> }) {
  const { importacaoId } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const parte = Number(new URL(req.url).searchParams.get("parte") ?? "0");
  let bytes: Buffer | null;
  try {
    bytes = await lerParteDoPdf(comoAtor(u), importacaoId, parte);
  } catch (e) {
    if (e instanceof SemPermissao) return new Response("Sem permissão.", { status: 403 });
    throw e;
  }
  if (!bytes) return new Response("Arquivo não encontrado.", { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
