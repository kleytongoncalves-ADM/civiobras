import { notFound } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { SemPermissao } from "@/servicos/permissoes";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obterObra } from "@/servicos/obras";
import { faseDeUmaObra } from "@/servicos/panorama-obras";
import { pendenciasDaObra } from "@/servicos/pendencias-obra";
import { saldoAbertoDaObra } from "@/servicos/saldo-obra-concluida";

/** Carrega a obra respeitando o acesso do usuário. Fora do acesso, responde "não encontrada". */
export async function carregarObra(id: string) {
  const ator = comoAtor(await exigirUsuario());
  try {
    const [obra, fase, pendencias, saldoAberto] = await Promise.all([
      obterObra(ator, id),
      faseDeUmaObra(ator, id).catch(() => null),
      pendenciasDaObra(ator, id).catch((e) => { console.error("Pendências da obra", e); return {}; }),
      saldoAbertoDaObra(ator, id).catch((e) => { console.error("Saldo em aberto da obra", e); return null; }),
    ]);
    return { ator, obra: { ...obra, fase: fase ? { chave: fase.fase, proximo: fase.proximo } : null, pendencias, saldoAberto } };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
}
