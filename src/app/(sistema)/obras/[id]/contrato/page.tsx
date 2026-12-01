import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { FileSignature, Plus } from "lucide-react";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { dataCurta, moeda } from "@/lib/formato";
import { listarContratos, ROTULO_REGIME_EXECUCAO, rotuloContrato } from "@/servicos/contratos";
import { listarOrcamentos } from "@/servicos/orcamentos";
import { pode } from "@/servicos/permissoes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Contrato da obra" };

export default async function ContratoDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="contrato" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "contrato.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa contratos</b></div></>;
  const lista = await listarContratos(ator, { obraId: id });
  const aprovado = pode(ator, "orcamento.ver") ? (await listarOrcamentos(ator, { obraId: id, situacao: "aprovado" }))[0] : undefined;
  const podeCriar = pode(ator, "contrato.editar") && aprovado && !lista.some((k) => k.orcamentoId === aprovado.id && (k.situacao === "rascunho" || k.situacao === "vigente"));

  return (
    <>
      {cab}
      <div className="grade">
        {podeCriar && (
          <div className="barra-acoes">
            <Link href={`/contratos/novo?orcamento=${aprovado!.id}`} className="botao botao-primario" style={{ marginLeft: "auto" }}><Plus /> Novo contrato</Link>
          </div>
        )}
        {lista.length === 0 ? (
          <div className="vazio-guia">
            <FileSignature aria-hidden="true" />
            <b>Esta obra ainda não tem contrato</b>
            {aprovado ? (
              <>
                <span>O contrato sai do orçamento aprovado, com a planilha já preenchida. Falta informar número, empresa, vigência, gestor e fiscal.</span>
                {podeCriar && <Link href={`/contratos/novo?orcamento=${aprovado.id}`} className="botao botao-primario"><Plus /> Criar contrato</Link>}
              </>
            ) : (
              <>
                <span>O contrato é feito a partir do orçamento aprovado. Aprove o orçamento da obra primeiro.</span>
                <Link href={`/obras/${id}/orcamento`} className="botao botao-neutro">Ir para o orçamento</Link>
              </>
            )}
          </div>
        ) : (
          <div className="tabela-caixa surgir">
            <table className="tabela">
              <thead><tr><th>Contrato</th><th>Contratada</th><th>Regime</th><th>Vigência</th><th>Situação</th><th className="dir">Valor atual</th><th className="dir">Saldo</th></tr></thead>
              <tbody>
                {lista.map((k) => (
                  <tr key={k.id}>
                    <td><Link href={`/contratos/${k.id}`} className="forte">{rotuloContrato(k)}</Link></td>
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
                  <td colSpan={5} className="forte">{lista.length} contratos da obra{lista.some((k) => k.contratacaoId) ? " (contratação dividida em lotes)" : ""}</td>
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
