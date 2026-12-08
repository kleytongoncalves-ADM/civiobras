import { ErroDeRegra } from "@/lib/db";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { arquivoDaImportacao } from "@/servicos/importacao-orcamento";
import { SemPermissao } from "@/servicos/permissoes";

/** Baixa de novo uma planilha enviada na importação. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; arquivoId: string }> }) {
  const { id, arquivoId } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  try {
    const a = await arquivoDaImportacao(ator, id, arquivoId);
    return new Response(new Uint8Array(a.bytes), {
      headers: {
        "content-type": a.mime, "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`, "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response("Arquivo não encontrado.", { status: 404 });
    throw e;
  }
}
