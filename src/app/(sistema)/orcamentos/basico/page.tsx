import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { SemAcesso } from "@/componentes/SemAcesso";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { calcularBdi, bdiPadrao } from "@/servicos/calculo";
import { imoveisParaEscolher } from "@/servicos/imoveis";
import { listarObras } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { texto } from "@/lib/decimal";
import { FormBasico } from "./FormBasico";

export const metadata: Metadata = { title: "Orçamento básico" };

export default async function OrcamentoBasico({ searchParams }: { searchParams: Promise<{ imovel?: string; obra?: string }> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.editar")) return <SemAcesso modulo="a elaboração de orçamentos" />;
  const [imoveis, obras] = await Promise.all([q.imovel ? imoveisParaEscolher(ator) : Promise.resolve([]), q.obra ? listarObras(ator) : Promise.resolve([])]);
  const imovel = imoveis.find((i) => i.id === q.imovel && i.situacao === "ativo") ?? null;
  const obra = imovel ? null : obras.find((o) => o.id === q.obra) ?? null;
  const voltar = imovel ? `/imoveis/${imovel.id}?aba=orcamentos` : obra ? `/obras/${obra.id}/orcamento` : "/orcamentos";
  const bdi = texto(calcularBdi(bdiPadrao("edificacoes", false, new Date().getFullYear())));
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {imovel ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={voltar}>{imovel.nome}</Link></> : obra ? <><Link href="/obras">Obras</Link><span>/</span><Link href={voltar}>{obra.codigo}</Link></> : <Link href="/orcamentos">Orçamentos</Link>}
            <span>/</span><span>Orçamento básico</span>
          </div>
          <h1 className="titulo">Orçamento básico</h1>
          <p className="subtitulo">{imovel ? `Em ${imovel.nome}. ` : obra ? `Da obra ${obra.codigo}. ` : ""}Para estimar um serviço com poucos itens. Cada preço guarda de onde veio.</p>
        </div>
      </div>
      <FormBasico imovelId={imovel?.id ?? null} obraId={obra?.id ?? null} voltar={voltar} bdiPadrao={bdi.replace(".", ",")} />
    </>
  );
}
