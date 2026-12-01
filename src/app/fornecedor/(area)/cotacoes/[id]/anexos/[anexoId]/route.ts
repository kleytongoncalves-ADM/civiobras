import { fornecedorAtual } from "@/lib/sessao";
import { anexoNaArea } from "@/servicos/fornecedores";
import { respostaDoAnexo } from "@/servicos/cotacao-negociacao";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; anexoId: string }> }) {
  const { id, anexoId } = await params;
  const f = await fornecedorAtual();
  if (!f) return new Response("Sessão encerrada.", { status: 401 });
  const a = await anexoNaArea(f, id, anexoId).catch(() => null);
  return a ? respostaDoAnexo(a) : new Response("Anexo não encontrado.", { status: 404 });
}
