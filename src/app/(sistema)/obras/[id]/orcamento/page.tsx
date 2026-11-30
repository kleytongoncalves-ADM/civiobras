import type { Metadata } from "next";
<<<<<<< HEAD
import Link from "next/link";
import { Calculator, Plus } from "lucide-react";
=======
import Link from "@/componentes/Ligacao";
import { Plus } from "lucide-react";
>>>>>>> c13dcc0a5d81061718f9515a8ec14cdcc41df5aa
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { dataHora, mesAno, moeda } from "@/lib/formato";
import { listarOrcamentos, rotuloOrcamento } from "@/servicos/orcamentos";
import { pode } from "@/servicos/permissoes";
import { ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Orçamento da obra" };

export default async function OrcamentoDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const lista = pode(ator, "orcamento.ver") ? await listarOrcamentos(ator, { obraId: id }) : [];
  const vigente = lista.find((o) => o.situacao === "aprovado");

  return (
    <>
      <CabecalhoObra obra={obra} aba="orcamento" podeEditar={pode(ator, "obra.editar")} />
      {!pode(ator, "orcamento.ver") ? <div className="cartao vazio"><b>Seu perfil não acessa orçamentos</b></div> : (
        <div className="grade">
          <div className="barra-acoes">
            {vigente && <span className="cartao-sub">Em vigor: <Link href={`/orcamentos/${vigente.id}/nota`} className="forte">{rotuloOrcamento(vigente)} · {moeda(vigente.total)}</Link></span>}
            {pode(ator, "orcamento.editar") && <Link href={`/orcamentos/novo?obra=${id}`} className="botao botao-primario" style={{ marginLeft: "auto" }}><Plus /> Novo orçamento</Link>}
          </div>
          {lista.length === 0 ? (
            <div className="vazio-guia">
              <Calculator aria-hidden="true" />
              <b>Esta obra ainda não tem orçamento</b>
              <span>Monte por assunto (o sistema sugere os serviços a partir das medidas da obra) ou de forma livre, escolhendo item por item nas bases SINAPI, SICRO e SCO-Rio.</span>
              {pode(ator, "orcamento.editar") && <Link href={`/orcamentos/novo?obra=${id}`} className="botao botao-primario"><Plus /> Criar orçamento</Link>}
            </div>
          ) : (
            <div className="tabela-caixa surgir">
              <table className="tabela">
                <thead><tr><th>Orçamento</th><th>Base</th><th>Criado</th><th>Situação</th><th className="dir">Total</th></tr></thead>
                <tbody>
                  {lista.map((o) => (
                    <tr key={o.id}>
                      <td><Link href={`/orcamentos/${o.id}`}><span className="forte">{o.nome}</span><br /><span className="fraco num">{rotuloOrcamento(o)}</span></Link></td>
                      <td>{ROTULO_FONTE[o.fonte]} {o.uf} {mesAno(o.mes)} · {ROTULO_REGIME[o.regime]}</td>
                      <td className="num">{dataHora(o.criadoEm)}</td>
                      <td><EtiquetaOrcamento situacao={o.situacao} /></td>
                      <td className="dir num forte">{moeda(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
