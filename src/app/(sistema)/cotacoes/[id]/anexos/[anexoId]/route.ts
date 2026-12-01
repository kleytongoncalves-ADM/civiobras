import { ErroDeRegra } from "@/lib/db";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { anexoParaEquipe, respostaDoAnexo } from "@/servicos/cotacao-negociacao";
import { SemPermissao } from "@/servicos/permissoes";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; anexoId: string }> }) {
  const { id, anexoId } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  try {
    const f = await anexoParaEquipe(comoAtor(u), id, anexoId);
    return f ? respostaDoAnexo(f) : new Response("Anexo não encontrado.", { status: 404 });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response("Anexo não encontrado.", { status: 404 });
    throw e;
  }
}
