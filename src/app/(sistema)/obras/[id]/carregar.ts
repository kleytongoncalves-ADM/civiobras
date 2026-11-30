import { notFound } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { SemPermissao } from "@/servicos/permissoes";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obterObra } from "@/servicos/obras";
import { faseDeUmaObra } from "@/servicos/panorama-obras";

/** Carrega a obra respeitando o acesso do usuário. Fora do acesso, responde "não encontrada". */
export async function carregarObra(id: string) {
  const ator = comoAtor(await exigirUsuario());
  try {
    const [obra, fase] = await Promise.all([obterObra(ator, id), faseDeUmaObra(ator, id).catch(() => null)]);
    return { ator, obra: { ...obra, fase: fase ? { chave: fase.fase, proximo: fase.proximo } : null } };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
}
