import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { SemAcesso } from "@/componentes/SemAcesso";
import { listarImoveis } from "@/servicos/imoveis";
import { FormVeiculo } from "../FormVeiculo";

export const metadata: Metadata = { title: "Novo veículo" };

export default async function NovoVeiculo({ searchParams }: { searchParams: Promise<{ imovel?: string }> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "veiculo.gerenciar")) return <SemAcesso modulo="o cadastro de veículos" />;
  const imoveis = (await listarImoveis(ator, { situacao: "ativo" })).map((i) => ({ id: i.id, nome: i.nome }));
  const fixo = q.imovel ? imoveis.find((i) => i.id === q.imovel) ?? null : null;
  const voltar = fixo ? `/imoveis/${fixo.id}?aba=veiculos` : "/veiculos";
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {fixo ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={voltar}>{fixo.nome}</Link></> : <Link href="/veiculos">Veículos</Link>}
            <span>/</span><span>Novo veículo</span>
          </div>
          <h1 className="titulo">Novo veículo</h1>
          {fixo && <p className="subtitulo">Fica lotado em {fixo.nome}.</p>}
        </div>
      </div>
      <FormVeiculo id={null} iniciais={{}} imoveis={imoveis} imovelFixo={fixo?.id ?? null} voltar={voltar} />
    </>
  );
}
