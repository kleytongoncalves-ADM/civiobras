import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { FileSignature, Plus } from "lucide-react";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { dataCurta, moeda } from "@/lib/formato";
import { listarContratos, ROTULO_REGIME_EXECUCAO, ROTULO_TIPO_CONTRATO, rotuloContrato } from "@/servicos/contratos";
import { listarOrcamentos } from "@/servicos/orcamentos";
import { pode } from "@/servicos/permissoes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Contratos da obra" };

export default async function ContratoDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="contrato" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "contrato.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa contratos</b></div></>;
  const lista = await listarContratos(ator, { obraId: id });
  const aprovado = pode(ator, "orcamento.ver") ? (await listarOrcamentos(ator, { obraId: id, situacao: "aprovado" }))[0] : undefined;
  const editar = pode(ator, "contrato.editar");
  const podeCriar = editar && aprovado && !lista.some((k) => k.orcamentoId === aprovado.id && k.origem !== "cadastro" && (k.situacao === "rascunho" || k.situacao === "vigente"));
  const existente = `/contratos/novo?forma=existente&obra=${id}`;

  return (
    <>
      {cab}
      <div className="grade">
        {editar && lista.length > 0 && (
          <div className="barra-acoes">
            <Link href={existente} className={`botao ${podeCriar ? "botao-neutro" : "botao-primario"}`} style={{ marginLeft: "auto" }}><Plus /> Registrar contrato existente</Link>
            {podeCriar && <Link href={`/contratos/novo?orcamento=${aprovado!.id}`} className="botao botao-primario"><Plus /> Contrato do orçamento</Link>}
          </div>
        )}
        {lista.length === 0 ? (
          <div className="vazio-guia">
            <FileSignature aria-hidden="true" />
            <b>Esta obra ainda não tem contrato</b>
            <span>{aprovado
              ? "O contrato pode sair do orçamento aprovado, com a planilha já preenchida, ou ser registrado como foi assinado."
              : "Registre o contrato como foi assinado. Orçamento e planilha são opcionais."}</span>
            {editar && (
              <div className="barra-acoes" style={{ justifyContent: "center" }}>
                {podeCriar && <Link href={`/contratos/novo?orcamento=${aprovado!.id}`} className="botao botao-primario"><Plus /> Contrato do orçamento</Link>}
                <Link href={existente} className={`botao ${podeCriar ? "botao-neutro" : "botao-primario"}`}><Plus /> Registrar contrato existente</Link>
              </div>
            )}
          </div>
        ) : (
          <div className="tabela-caixa surgir">
            <table className="tabela">
              <thead><tr><th>Contrato</th><th>Tipo</th><th>Contratada</th><th>Regime</th><th>Vigência</th><th>Situação</th><th className="dir">Valor atual</th><th className="dir">Saldo</th></tr></thead>
              <tbody>
                {lista.map((k) => (
                  <tr key={k.id}>
                    <td><Link href={`/contratos/${k.id}`} className="forte">{rotuloContrato(k)}</Link><div className="fraco" style={{ maxWidth: 340 }}>{k.objeto}</div></td>
                    <td>{ROTULO_TIPO_CONTRATO[k.tipo]}</td>
                    <td>{k.empresaNome ?? "Equipe própria"}</td>
                    <td>{ROTULO_REGIME_EXECUCAO[k.regime]}</td>
                    <td className="num">{dataCurta(k.vigenciaFim)}</td>
                    <td><EtiquetaContrato situacao={k.situacao} /></td>
                    <td className="dir num forte">{moeda(k.valorAtual)}</td>
                    <td className="dir num">{moeda(k.saldo)}</td>
                  </tr>
                ))}
              </tbody>
              {lista.length > 1 && (
                <tfoot><tr>
                  <td colSpan={6} className="forte">{lista.length} contratos da obra{lista.filter((k) => k.contratacaoId).length > 1 ? ", parte da contratação dividida em lotes" : ""}</td>
                  <td className="dir num forte">{moeda(lista.filter((k) => k.situacao !== "rescindido").reduce((t, k) => t + Number(k.valorAtual), 0))}</td>
                  <td className="dir num forte">{moeda(lista.filter((k) => k.situacao !== "rescindido").reduce((t, k) => t + Number(k.saldo), 0))}</td>
                </tr></tfoot>
              )}
            </table>
          </div>
        )}
      </div>
    </>
  );
}
