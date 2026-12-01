import { ErroDeRegra } from "@/lib/db";
import { responderPlanilha } from "@/lib/excel-modelo";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { obterMedicao } from "@/servicos/medicoes";
import { pastaDaMedicao } from "@/servicos/pastas-execucao";
import { SemPermissao } from "@/servicos/permissoes";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  let m;
  try {
    m = await obterMedicao(comoAtor(u), id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response(e.message, { status: 404 });
    throw e;
  }
  const wb = await pastaDaMedicao(m, { orgao: u.orgaoNome, nome: u.nome });
  return responderPlanilha(wb, `medicao-${String(m.numero).padStart(2, "0")}-contrato-${m.contratoNumero.replace(/[^\w-]+/g, "-")}.xlsx`);
}
