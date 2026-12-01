import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import Link from "@/componentes/Ligacao";
import { ErroDeRegra } from "@/lib/db";
import { moeda, paraCampo, quantidade, unidadeMedida } from "@/lib/formato";
import { contratacaoDoOrcamento, precosDaProposta } from "@/servicos/contratacoes";
import { pode } from "@/servicos/permissoes";
import { carregarOrcamento } from "../../carregar";
import { acaoSalvarPrecos } from "../acoes";

export const metadata: Metadata = { title: "Preços por item da proposta" };

export default async function PrecosPorItem({ params }: { params: Promise<{ id: string; proposta: string }> }) {
  const { id, proposta } = await params;
  const { ator } = await carregarOrcamento(id);
  const k = await contratacaoDoOrcamento(ator, id);
  if (!k) notFound();
  let d;
  try {
    d = await precosDaProposta(ator, k.id, proposta);
  } catch (e) {
    if (e instanceof ErroDeRegra) notFound();
    throw e;
  }
  const edita = k.situacao === "em_analise" && pode(ator, "cotacao.solicitar") && !d.proposta.peloPortal;
  const parcial = k.julgamento !== "global";
  const voltar = `/orcamentos/${id}/contratacao`;

  return (
    <section className="cartao">
      <div className="barra-acoes">
        <div>
          <h2 className="cartao-titulo">Preços por item · {d.proposta.empresaNome}</h2>
          <p className="cartao-sub">Total atual {moeda(d.proposta.valorTotal)}. {d.proposta.peloPortal ? "Preços enviados pela empresa pelo portal." : parcial
            ? `Adjudicação ${k.julgamento === "lote" ? "por lote" : "por item"}: deixe em branco o que a empresa não cotou. ${k.julgamento === "lote" ? "Ela só concorre no lote em que cotou todos os itens." : ""}`
            : "Os campos já trazem o preço da proposta; altere os itens que a empresa cotou com outro valor."}</p>
        </div>
        <Link href={voltar} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
      </div>
      <FormAcao acao={acaoSalvarPrecos.bind(null, id, k.id, proposta)} style={{ marginTop: 12 }}>
        <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta">
          <thead><tr><th>Item</th><th>Serviço</th><th className="dir">Quantidade</th><th className="dir">Preço de referência</th><th className="dir">Preço da proposta</th></tr></thead>
          {d.etapas.map((e) => (
            <tbody key={e.nome}>
              <tr className="linha-grupo"><td colSpan={5}><b>{e.nome}</b></td></tr>
              {e.itens.map((i) => (
                <tr key={i.id}>
                  <td className="num">{i.numero}</td>
                  <td>{i.descricao}</td>
                  <td className="dir num">{quantidade(i.quantidade)} {unidadeMedida(i.unidade)}</td>
                  <td className="dir num">{moeda(i.precoReferencia)}</td>
                  <td className="dir">
                    {edita
                      ? <input name={`p_${i.id}`} className="entrada-texto num" inputMode="decimal" defaultValue={i.preco == null ? "" : paraCampo(i.preco)} aria-label={`Preço do item ${i.numero}`} style={{ maxWidth: 140, marginLeft: "auto" }} required={!parcial} />
                      : <span className="num">{i.preco == null ? "Não cotado" : moeda(i.preco)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table></div>
        {edita && (
          <div className="rodape-form" style={{ marginTop: 14 }}>
            <Link href={voltar} className="botao botao-texto">Cancelar</Link>
            <BotaoEnviar enviando="Gravando…">Gravar preços</BotaoEnviar>
          </div>
        )}
      </FormAcao>
    </section>
  );
}
