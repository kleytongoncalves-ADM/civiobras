import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obterImovel, type Imovel } from "@/servicos/imoveis";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { SemAcesso } from "@/componentes/SemAcesso";
import { FormImovel } from "../../FormImovel";

export const metadata: Metadata = { title: "Editar imóvel" };

const br = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

export default async function EditarImovel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "imovel.gerenciar")) return <SemAcesso modulo="a edição de imóveis" />;
  let i: Imovel;
  try {
    i = await obterImovel(ator, id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={`/imoveis/${i.id}`}>{i.nome}</Link><span>/</span><span>Editar</span></div>
          <h1 className="titulo">Editar imóvel</h1>
        </div>
      </div>
      <FormImovel id={i.id} cancelar={`/imoveis/${i.id}`} iniciais={{
        nome: i.nome, tipo: i.tipo, codigo: i.codigo ?? "", municipio: i.municipio, uf: i.uf, endereco: i.endereco ?? "", cep: i.cep ? `${i.cep.slice(0, 5)}-${i.cep.slice(5)}` : "",
        latitude: br(i.latitude), longitude: br(i.longitude), observacao: i.observacao ?? "",
      }} />
    </>
  );
}
