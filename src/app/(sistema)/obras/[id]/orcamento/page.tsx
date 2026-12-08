import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { Calculator, FileSpreadsheet, PencilRuler, Plus } from "lucide-react";
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { dataHora, mesAno, moeda } from "@/lib/formato";
import { listarEstudos } from "@/servicos/estudos-planta";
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
  const planta = pode(ator, "orcamento.ver") ? (await listarEstudos(ator, { obraId: id }))[0] : undefined;
  const linkPlanta = planta ? `/estudos/${planta.id}` : `/estudos?obra=${id}`;
  const rascunhos = lista.filter((o) => o.situacao === "rascunho");
  const editar = pode(ator, "orcamento.editar");

  return (
    <>
      <CabecalhoObra obra={obra} aba="orcamento" podeEditar={pode(ator, "obra.editar")} />
      {!pode(ator, "orcamento.ver") ? <div className="cartao vazio"><b>Seu perfil não acessa orçamentos</b></div> : (
        <div className="grade">
          <div className="barra-acoes">
            {vigente && <span className="cartao-sub">Em vigor: <Link href={`/orcamentos/${vigente.id}/nota`} className="forte">{rotuloOrcamento(vigente)} · {moeda(vigente.total)}</Link></span>}
            {(planta || pode(ator, "orcamento.editar")) && <Link href={linkPlanta} className="botao botao-neutro" style={{ marginLeft: "auto" }}><PencilRuler /> {planta ? "Continuar planta" : "Modo construção"}</Link>}
            {pode(ator, "orcamento.editar") && <Link href={`/orcamentos/importar?obra=${id}`} className="botao botao-neutro"><FileSpreadsheet /> Importar planilhas</Link>}
            {pode(ator, "orcamento.editar") && <Link href={`/orcamentos/novo?obra=${id}`} className="botao botao-primario"><Plus /> Novo orçamento</Link>}
          </div>
          {lista.length === 0 ? (
            <div className="vazio-guia">
              <Calculator aria-hidden="true" />
              <b>Esta obra ainda não tem orçamento</b>
              <span>Monte por assunto (o sistema sugere os serviços a partir das medidas da obra) ou de forma livre, escolhendo item por item nas bases SINAPI, SICRO e SCO-Rio.</span>
              {pode(ator, "orcamento.editar") && <Link href={`/orcamentos/novo?obra=${id}`} className="botao botao-primario"><Plus /> Criar orçamento</Link>}
            </div>
          ) : (
            <section id="versoes" className="grade surgir">
              {rascunhos.length > 1 && (
                <div className="aviso aviso-info">
                  <span><b>Escolher orçamento para continuar.</b> Esta obra tem {rascunhos.length} orçamentos em elaboração{vigente ? ` e o ${rotuloOrcamento(vigente)} em vigor` : ""}. Confira a data da última alteração e abra o que vai seguir; os demais podem ser cancelados na página de versões.</span>
                </div>
              )}
              <div className="tabela-caixa">
                <table className="tabela tabela-versoes">
                  <thead><tr><th>Orçamento</th><th>Base</th><th className="dir">Serviços</th><th>Última alteração</th><th>Situação</th><th>Contrato</th><th className="dir">Total</th><th><span className="so-leitor">Ação</span></th></tr></thead>
                  <tbody>
                    {lista.map((o) => (
                      <tr key={o.id} className={o.situacao === "substituido" || o.situacao === "cancelado" ? "linha-apagada" : undefined}>
                        <td><Link href={`/orcamentos/${o.id}`}><span className="forte">{o.nome}</span><br /><span className="fraco num">{rotuloOrcamento(o)}</span></Link></td>
                        <td>{ROTULO_FONTE[o.fonte]} {o.uf} · data-base {mesAno(o.mes)} · {ROTULO_REGIME[o.regime]}</td>
                        <td className="dir num">{o.itens}</td>
                        <td className="num">{dataHora(o.alteradoEm)}</td>
                        <td><EtiquetaOrcamento situacao={o.situacao} />{o === vigente && <small className="fraco"> referência da obra</small>}</td>
                        <td>{o.contratos?.length ? o.contratos.map((k, i) => <span key={k.id}>{i > 0 && ", "}<Link href={`/contratos/${k.id}`} className="num">{k.numero}</Link></span>) : "—"}</td>
                        <td className="dir num forte">{moeda(o.total)}</td>
                        <td className="dir">
                          {o.situacao === "rascunho" && editar
                            ? <Link href={o.itens ? `/orcamentos/${o.id}` : `/orcamentos/${o.id}/montar`} className="botao botao-neutro botao-pequeno">Continuar este</Link>
                            : <Link href={`/orcamentos/${o.id}`} className="botao botao-texto botao-pequeno">Abrir</Link>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
