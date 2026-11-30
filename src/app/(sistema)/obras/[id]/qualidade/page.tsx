import type { Metadata } from "next";
<<<<<<< HEAD
import Link from "next/link";
import { ClipboardCheck, FileSpreadsheet, FileText, FlaskConical, Plus } from "lucide-react";
import { dataCurta, numero, unidadeMedida } from "@/lib/formato";
=======
import Link from "@/componentes/Ligacao";
import { FileSpreadsheet, FileText, FlaskConical } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, numero, unidadeMedida, resumir } from "@/lib/formato";
>>>>>>> c13dcc0a5d81061718f9515a8ec14cdcc41df5aa
import { pode } from "@/servicos/permissoes";
import { painelQualidade, rotuloNc, TIPOS_ENSAIO } from "@/servicos/qualidade";
import { FormEnsaio } from "../../../qualidade/FormEnsaio";
import { ListaInspecoes, NovaNc, TabelaNcs } from "../../../qualidade/Componentes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Qualidade da obra" };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export default async function QualidadeDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="qualidade" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "qualidade.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa a qualidade</b></div></>;
  const p = await painelQualidade(ator, id);
  const ativas = p.ncs.filter((n) => n.situacao === "aberta" || n.situacao === "corrigida");
  const fechadas = p.ncs.filter((n) => n.situacao === "encerrada" || n.situacao === "cancelada");

  return (
    <>
      {cab}
      {p.podeRegistrar && (
        <div className="acoes-do-dia">
          <a href="#inspecoes" className="botao botao-primario"><ClipboardCheck /> Nova inspeção</a>
          <a href="#registrar-ensaio" className="botao botao-neutro"><FlaskConical /> Registrar ensaio</a>
          <a href="#nova-nc" className="botao botao-neutro"><Plus /> Abrir não conformidade</a>
        </div>
      )}
      <div className="indicadores">
        <div className={`indicador${p.abertas ? " indicador-destaque" : ""}`}><span>Não conformidades abertas</span><b className="num">{p.abertas}</b><small>{p.aguardando} aguardando verificação</small></div>
        <div className="indicador"><span>Prazo vencido</span><b className="num">{p.vencidas}</b><small>{p.impeditivas} travando medição</small></div>
        <div className="indicador"><span>Encerradas</span><b className="num">{p.encerradas}</b><small>{p.tempoMedio != null ? `${numero(p.tempoMedio, 1)} dias em média` : "—"}</small></div>
        <div className="indicador"><span>Conformidade nas inspeções</span><b className="num">{p.conformidade != null ? `${numero(p.conformidade, 0)}%` : "—"}</b><small>{p.inspecoes.length} inspeções · {p.ensaios.length} ensaios</small></div>
      </div>

      <div className="barra-acoes" style={{ marginBottom: 12 }} id="nao-conformidades">
        <h2 className="cartao-titulo">Não conformidades</h2>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href={`/obras/${id}/qualidade/relatorio`} className="botao botao-neutro botao-pequeno"><FileText /> Relatório</Link>
          <a href={`/obras/${id}/qualidade/excel`} className="botao botao-neutro botao-pequeno"><FileSpreadsheet /> Excel</a>
        </div>
      </div>
      <div className="grade">
        <TabelaNcs ncs={ativas} />
        {p.podeRegistrar && <div id="nova-nc"><NovaNc obraId={id} area="qualidade" itens={p.itens} hoje={hoje()} /></div>}
        {fechadas.length > 0 && (
          <details className="detalhe-acao"><summary>Encerradas e canceladas ({fechadas.length})</summary><div style={{ marginTop: 10 }}><TabelaNcs ncs={fechadas} /></div></details>
        )}

        <div className="diario-colunas">
          <div id="inspecoes"><ListaInspecoes inspecoes={p.inspecoes} obraId={id} area="qualidade" podeRegistrar={p.podeRegistrar} /></div>

          <section className="cartao">
            <h2 className="cartao-titulo">Ensaios</h2>
            {p.ensaios.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhum ensaio.</p> : (
              <div className="tabela-caixa" style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
                <thead><tr><th>Nº</th><th>Ensaio</th><th className="dir">Especificado</th><th className="dir">Resultado</th><th>Situação</th></tr></thead>
                <tbody>
                  {p.ensaios.map((e) => (
                    <tr key={e.id}>
                      <td className="num forte">{e.numero}</td>
                      <td>{e.tipo}<div className="fraco">{[e.local, e.itemNumero ? `item ${e.itemNumero}` : null, dataCurta(e.dataResultado)].filter(Boolean).join(" · ")}</div></td>
                      <td className="dir num sem-quebra">{e.criterio === "minimo" ? "≥" : "≤"} {Number(e.especificado).toLocaleString("pt-BR")} {unidadeMedida(e.unidade)}</td>
                      <td className="dir num sem-quebra forte">{Number(e.resultado).toLocaleString("pt-BR")} {unidadeMedida(e.unidade)}</td>
                      <td>{e.aprovado ? <span className="etiqueta et-verde">Aprovado</span>
                        : <Link href={`/nao-conformidades/${e.ncId}`} className="etiqueta et-vermelha">Reprovado · {e.ncNumero ? rotuloNc({ numero: e.ncNumero }) : "NC"}</Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
            {p.podeRegistrar && (
              <div id="registrar-ensaio" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--linha)" }}>
                <h3 className="cartao-titulo" style={{ fontSize: 15 }}>Registrar ensaio</h3>
                <FormEnsaio obraId={id} tipos={TIPOS_ENSAIO.map((t) => ({ ...t }))} itens={p.itens.map((i) => ({ id: i.id, numero: i.numero, descricao: i.descricao }))} hoje={hoje()} />
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
