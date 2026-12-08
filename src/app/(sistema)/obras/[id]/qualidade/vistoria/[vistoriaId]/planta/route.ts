import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { lerPlantaDaVistoria } from "@/servicos/vistoria";

export async function GET(_: Request, { params }: { params: Promise<{ vistoriaId: string }> }) {
  const { vistoriaId } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const f = await lerPlantaDaVistoria(comoAtor(u), vistoriaId);
  if (!f) return new Response("Planta não encontrada.", { status: 404 });
  return new Response(new Uint8Array(f.bytes), {
    // A planta da vistoria não muda depois de aberta.
    headers: { "Content-Type": f.mime, "Content-Length": String(f.bytes.length), "Cache-Control": "private, max-age=86400, immutable", "X-Content-Type-Options": "nosniff" },
  });
}
