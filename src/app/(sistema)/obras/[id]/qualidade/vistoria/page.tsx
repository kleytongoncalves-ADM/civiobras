import type { Metadata } from "next";
import { ArrowRight, Lock } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { dataCurta } from "@/lib/formato";
import { pode } from "@/servicos/permissoes";
import { painelDeVistorias, ROTULO_SITUACAO_VISTORIA, rotuloVistoria, type SituacaoVistoria } from "@/servicos/vistoria";
import { AbasQualidade } from "../AbasQualidade";
import { CabecalhoObra } from "../../CabecalhoObra";
import { carregarObra } from "../../carregar";
import { NovaVistoria } from "./NovaVistoria";
import "@/estilos/vistoria.css";

export const metadata: Metadata = { title: "Vistoria da obra" };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const COR: Record<SituacaoVistoria, string> = { em_andamento: "et-laranja", concluida: "et-azul", respondida: "et-verde" };

export default async function VistoriasDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="qualidade" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "qualidade.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa a qualidade</b></div></>;
  const p = await painelDeVistorias(ator, id);
  const podeAbrir = p.liberada && p.podeRegistrar && !p.emAndamento;

  return (
    <>
      {cab}
      <AbasQualidade obraId={id} ativa="vistoria" vistoriaLiberada={p.liberada} vistorias={p.vistorias.length} />
      <div className="grade">
        <section className="cartao">
          <h2 className="cartao-titulo">Vistoria da obra concluída</h2>
          <ol className="vis-etapas" style={{ marginTop: 12 }}>
            <li><b>A · Vistoria do inspetor</b>Marca na planta os quadros com problema, descreve e anexa a foto. Cada ponto abre uma não conformidade.</li>
            <li><b>B · Resposta da contratada</b>Com a vistoria concluída, o engenheiro da contratada informa a causa, a solução e anexa a planta de cada ponto.</li>
            <li><b>C · Relatório comparativo</b>Com A e B prontos, o relatório sai em PDF, com a vistoria e a resposta lado a lado.</li>
          </ol>
        </section>

        {!p.liberada && (
          <div className="cartao vazio" data-vistoria="travada">
            <Lock style={{ display: "block", width: 22, height: 22, margin: "0 auto 10px" }} aria-hidden />
            <b>A vistoria abre com a obra concluída ou em recebimento provisório</b>
            {p.vistorias.length ? "As vistorias já feitas continuam disponíveis para consulta." : "Registre a conclusão da obra na página Visão geral para liberar a vistoria."}
            {!p.vistorias.length && <Link href={`/obras/${id}#encerramento`} className="botao botao-texto">Ir para a conclusão da obra <ArrowRight /></Link>}
          </div>
        )}

        {p.vistorias.length > 0 && (
          <section className="cartao">
            <h2 className="cartao-titulo">Vistorias</h2>
            <div className="tabela-caixa" style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
              <thead><tr><th>Nº</th><th>Data</th><th>Planta</th><th className="dir">Pontos</th><th className="dir">Respondidos</th><th>Situação</th><th></th></tr></thead>
              <tbody>
                {p.vistorias.map((v) => (
                  <tr key={v.id}>
                    <td><Link href={`/obras/${id}/qualidade/vistoria/${v.id}`} className="forte sem-quebra num">{rotuloVistoria(v)}</Link></td>
                    <td className="num sem-quebra">{dataCurta(v.data)}</td>
                    <td>{v.plantaNome}<div className="fraco">{v.criadoPor}</div></td>
                    <td className="dir num">{v.pontos}</td>
                    <td className="dir num">{v.respondidos}</td>
                    <td><span className={`etiqueta ${COR[v.situacao]}`}>{ROTULO_SITUACAO_VISTORIA[v.situacao]}</span></td>
                    <td className="dir"><Link href={`/obras/${id}/qualidade/vistoria/${v.id}`} className="botao botao-texto">{v.situacao === "em_andamento" && p.podeRegistrar ? "Continuar" : v.situacao === "concluida" && p.podeResponder ? "Responder" : "Abrir"} <ArrowRight /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </section>
        )}

        {podeAbrir && (
          <section className="cartao" id="nova-vistoria">
            <h2 className="cartao-titulo">Nova vistoria</h2>
            <p className="cartao-sub">Escolha a planta e em quantos quadros ela será dividida. O inspetor marca os pontos na tela seguinte.</p>
            <NovaVistoria obraId={id} plantas={p.plantas} hoje={hoje()} />
          </section>
        )}
        {p.liberada && !podeAbrir && !p.emAndamento && <p className="ajuda">Quem abre a vistoria: direção, engenheiro e fiscal.</p>}
        {p.liberada && p.emAndamento && p.podeRegistrar && <p className="ajuda">Conclua a vistoria em andamento antes de abrir outra.</p>}
      </div>
    </>
  );
}
