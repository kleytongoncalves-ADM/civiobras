import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { proximoCodigoObra } from "@/servicos/obras";
import { imoveisParaEscolher } from "@/servicos/imoveis";
import { FormObra } from "../FormObra";

export const metadata: Metadata = { title: "Nova obra" };

export default async function NovaObra({ searchParams }: { searchParams: Promise<{ imovel?: string; andamento?: string }> }) {
  const { imovel, andamento } = await searchParams;
  const emAndamento = andamento === "1";
  const u = await exigirUsuario();
  if (!pode(comoAtor(u), "obra.criar")) {
    return (
      <div className="cartao vazio">
        <b>Seu perfil não cadastra obras</b>
        Quem pode cadastrar: direção, engenheiro responsável e administrativo. Peça o acesso ao administrador do sistema.
      </div>
    );
  }
  const imoveis = await imoveisParaEscolher(comoAtor(u));
  const fixo = imoveis.find((i) => i.id === imovel && i.situacao === "ativo") ?? null;
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {fixo ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={`/imoveis/${fixo.id}`}>{fixo.nome}</Link></> : <Link href="/obras">Obras</Link>}
            <span>/</span><span>Nova obra</span>
          </div>
          <h1 className="titulo">{emAndamento ? "Obra em andamento" : fixo ? "Nova obra no imóvel" : "Nova obra livre"}</h1>
          <p className="subtitulo">{emAndamento ? "Passo 1 de 3: dados da obra. Depois vêm a data de corte e os contratos, sem refazer orçamento nem contratação."
            : fixo ? `A obra fica vinculada a ${fixo.nome}.` : "A obra nasce sem imóvel. Você pode vincular depois, em Editar obra."}</p>
        </div>
      </div>
      <FormObra id={null} iniciais={{ uf: "RJ", codigo: await proximoCodigoObra(comoAtor(u)), municipio: fixo?.municipio ?? "" }}
        cancelar={emAndamento ? "/comecar" : fixo ? `/imoveis/${fixo.id}` : "/obras"} imovelFixo={fixo} emAndamento={emAndamento} />
    </>
  );
}
