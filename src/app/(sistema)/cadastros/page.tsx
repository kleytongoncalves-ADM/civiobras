import { redirect } from "next/navigation";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";

/** Mesmo destino da primeira aba permitida na navegação. */
export default async function Cadastros() {
  const ator = comoAtor(await exigirUsuario());
  const destino = [
    pode(ator, "imovel.ver") && "/imoveis",
    pode(ator, "veiculo.ver") && "/veiculos",
    pode(ator, "os.ver") && "/ordens-servico",
    pode(ator, "contrato.ver") && "/contratos/empresas",
    pode(ator, "suprimentos.ver") && "/suprimentos/fornecedores",
    pode(ator, "orcamento.ver") && "/comunicacoes",
  ].find(Boolean) || "/inicio";
  redirect(destino);
}
