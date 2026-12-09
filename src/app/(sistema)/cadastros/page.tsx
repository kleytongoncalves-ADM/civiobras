import { redirect } from "next/navigation";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";

/** Cadastros não é mais uma página: cada cadastro fica no módulo a que pertence. Links antigos levam ao primeiro que a pessoa pode abrir. */
export default async function Cadastros() {
  const ator = comoAtor(await exigirUsuario());
  const destino = [
    pode(ator, "imovel.ver") && "/imoveis",
    pode(ator, "contrato.ver") && "/contratos/empresas",
    pode(ator, "suprimentos.ver") && "/suprimentos/fornecedores",
    pode(ator, "veiculo.ver") && "/veiculos",
  ].find(Boolean) || "/inicio";
  redirect(destino);
}
