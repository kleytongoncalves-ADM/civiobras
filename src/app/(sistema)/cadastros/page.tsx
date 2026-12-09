import type { Metadata } from "next";
import { Building, Car, Landmark, Truck } from "lucide-react";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { Atalhos } from "@/componentes/Atalhos";

export const metadata: Metadata = { title: "Cadastros" };

export default async function Cadastros() {
  const ator = comoAtor(await exigirUsuario());
  const itens = [
    { href: "/imoveis", icone: Landmark, titulo: "Imóveis", texto: "Sedes, unidades e terrenos, com as obras, os custos e o histórico de cada um.", pode: pode(ator, "imovel.ver") },
    { href: "/contratos/empresas", icone: Building, titulo: "Empresas contratadas", texto: "Construtoras e prestadoras com CNPJ, contatos e os contratos de cada uma.", pode: pode(ator, "contrato.ver") },
    { href: "/suprimentos/fornecedores", icone: Truck, titulo: "Fornecedores", texto: "Fornecedores de materiais e serviços usados nas cotações e nas compras.", pode: pode(ator, "suprimentos.ver") },
    { href: "/veiculos", icone: Car, titulo: "Veículos", texto: "Frota própria e locada, com uso, abastecimento e manutenção.", pode: pode(ator, "veiculo.ver") },
  ].filter((e) => e.pode);
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Cadastros</h1>
          <p className="subtitulo">Dados de apoio usados em obras, contratos e cotações. Cada cadastro é feito uma vez e vale para todo o sistema.</p>
        </div>
      </div>
      <Atalhos itens={itens} vazio="Peça o acesso ao administrador do sistema." />
    </>
  );
}
