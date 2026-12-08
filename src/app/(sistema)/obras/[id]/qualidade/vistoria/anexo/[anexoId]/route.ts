import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { lerAnexoDaResposta } from "@/servicos/vistoria";

/** Planta anexada à resposta de um ponto. Com ?previa, devolve a imagem usada no relatório comparativo. */
export async function GET(req: Request, { params }: { params: Promise<{ anexoId: string }> }) {
  const { anexoId } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const previa = new URL(req.url).searchParams.has("previa");
  const f = await lerAnexoDaResposta(comoAtor(u), anexoId, previa);
  if (!f) return new Response("Arquivo não encontrado.", { status: 404 });
  const nome = f.nome.replace(/["\\\r\n]/g, "_");
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.bytes.length),
      "Content-Disposition": `inline; filename="${nome.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      // A resposta pode trocar o anexo enquanto está aberta: sem cache longo.
      "Cache-Control": "private, no-cache",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; plugin-types application/pdf",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
