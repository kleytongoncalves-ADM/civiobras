import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { SemAcesso } from "@/componentes/SemAcesso";
import { FormImovel } from "../FormImovel";

export const metadata: Metadata = { title: "Novo imóvel" };

export default async function NovoImovel() {
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "imovel.gerenciar")) return <SemAcesso modulo="o cadastro de imóveis" />;
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/imoveis">Imóveis</Link><span>/</span><span>Novo</span></div>
          <h1 className="titulo">Novo imóvel</h1>
          <p className="subtitulo">Sede, unidade, inspetoria ou posto atendido pelas obras e orçamentos.</p>
        </div>
      </div>
      <FormImovel id={null} iniciais={{ uf: "RJ" }} cancelar="/imoveis" />
    </>
  );
}
