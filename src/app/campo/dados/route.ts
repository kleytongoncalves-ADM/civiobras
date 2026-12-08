import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { dadosParaCampo } from "@/servicos/diario-campo";
import { SemPermissao } from "@/servicos/permissoes";

export const dynamic = "force-dynamic";

/** Obras, atividades e rótulos que o aparelho guarda para lançar o diário sem internet. */
export async function GET() {
  const u = await usuarioAtual();
  if (!u) return Response.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const a = comoAtor(u);
  // Quem preenche o diário é definido por obra; sem obra liberada e sem o perfil padrão, o serviço recusa.
  try {
    const dados = await dadosParaCampo({ ...a, nome: u.nome, orgaoNome: u.orgaoNome });
    return Response.json(dados, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof SemPermissao) return Response.json({ erro: "Seu perfil não lança diário." }, { status: 403 });
    throw e;
  }
}
