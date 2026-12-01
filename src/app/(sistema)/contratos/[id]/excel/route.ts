import { ErroDeRegra } from "@/lib/db";
import { responderPlanilha } from "@/lib/excel-modelo";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { obterContrato } from "@/servicos/contratos";
import { pastaDoContrato } from "@/servicos/pastas-execucao";
import { SemPermissao } from "@/servicos/permissoes";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  let k;
  try {
    k = await obterContrato(comoAtor(u), id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response(e.message, { status: 404 });
    throw e;
  }
  const wb = await pastaDoContrato(k, { orgao: u.orgaoNome, nome: u.nome });
  return responderPlanilha(wb, `contrato-${k.numero}.xlsx`);
}
