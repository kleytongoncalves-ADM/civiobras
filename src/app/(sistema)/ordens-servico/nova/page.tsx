import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { SemAcesso } from "@/componentes/SemAcesso";
import { listarImoveis } from "@/servicos/imoveis";
import { opcoesDaOS } from "@/servicos/ordens-servico";
import { FormOS } from "../FormOS";

export const metadata: Metadata = { title: "Nova ordem de serviço" };

type Busca = { imovel?: string; obra?: string; veiculo?: string; tipo?: string };

export default async function NovaOS({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "os.gerenciar")) return <SemAcesso modulo="a abertura de ordens de serviço" />;
  const [opcoes, imoveis] = await Promise.all([
    opcoesDaOS(ator, q.imovel ?? null),
    pode(ator, "imovel.ver") ? listarImoveis(ator, { situacao: "ativo" }) : Promise.resolve([]),
  ]);
  const doImovel = q.imovel ? imoveis.find((i) => i.id === q.imovel) ?? null : null;
  const voltar = doImovel ? `/imoveis/${doImovel.id}?aba=os` : "/ordens-servico";
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {doImovel ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={voltar}>{doImovel.nome}</Link></> : <Link href="/ordens-servico">Ordens de serviço</Link>}
            <span>/</span><span>Nova</span>
          </div>
          <h1 className="titulo">Nova ordem de serviço</h1>
        </div>
      </div>
      <FormOS id={null} voltar={voltar}
        iniciais={{ tipo: q.tipo ?? "manutencao", imovelId: doImovel?.id ?? "", obraId: q.obra ?? "", veiculoId: q.veiculo ?? "" }}
        opcoes={{ ...opcoes, imoveis: imoveis.map((i) => ({ id: i.id, nome: i.nome })) }} />
    </>
  );
}
