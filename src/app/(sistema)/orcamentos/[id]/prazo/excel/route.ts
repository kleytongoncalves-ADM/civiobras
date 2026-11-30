import { ErroDeRegra } from "@/lib/db";
import { responderPlanilha } from "@/lib/excel-modelo";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { pastaDoPrazoEstimado } from "@/servicos/pasta-prazo";
import { SemPermissao } from "@/servicos/permissoes";
import { prazoEstimado } from "@/servicos/prazo-estimado";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  let p;
  try {
    p = await prazoEstimado(comoAtor(u), id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response(e.message, { status: 404 });
    throw e;
  }
  const wb = await pastaDoPrazoEstimado(p, { orgao: u.orgaoNome, nome: u.nome });
  return responderPlanilha(wb, `prazo-estimado-${p.orcamento.rotulo.replace(/[^\w.-]+/g, "-")}.xlsx`);
}
