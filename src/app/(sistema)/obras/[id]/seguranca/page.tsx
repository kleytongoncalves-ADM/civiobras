import type { Metadata } from "next";
<<<<<<< HEAD
import Link from "next/link";
import { ClipboardCheck, FileSpreadsheet, FileText, HardHat, Plus } from "lucide-react";
=======
import Link from "@/componentes/Ligacao";
import { FileSpreadsheet, FileText, HardHat, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
>>>>>>> c13dcc0a5d81061718f9515a8ec14cdcc41df5aa
import { dataCurta } from "@/lib/formato";
import { pode } from "@/servicos/permissoes";
import { EPIS, painelSeguranca, ROTULO_OCORRENCIA, TIPOS_OCORRENCIA } from "@/servicos/seguranca";
import { FormEpi, FormOcorrencia, type PessoaDaObra } from "../../../qualidade/FormsSeguranca";
import { painelEquipes } from "@/servicos/equipes";
import { ListaInspecoes, NovaNc, TabelaNcs } from "../../../qualidade/Componentes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Segurança da obra" };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export default async function SegurancaDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="seguranca" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "seguranca.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa a segurança do trabalho</b></div></>;
  const p = await painelSeguranca(ator, id);
  const podeParalisar = pode(ator, "seguranca.encerrar") || ator.perfil === "fiscal";
  const equipe = pode(ator, "equipes.ver") ? (await painelEquipes(ator, id)).pessoas.filter((x) => x.ativa) : [];
  const pessoas: PessoaDaObra[] = equipe.map((x) => ({ nome: x.nome, funcao: x.funcao, empresa: x.empresa }));
  const comEpi = new Set(p.epis.map((e) => e.trabalhador.toLowerCase()));
  const semEpi = pessoas.filter((x) => !comEpi.has(x.nome.toLowerCase())).map((x) => x.nome);
  const ncs = p.qualidade.ncs.filter((n) => n.situacao === "aberta" || n.situacao === "corrigida");

  return (
    <>
      {cab}
      {p.podeRegistrar && (
        <div className="acoes-do-dia">
          <a href="#entrega-epi" className="botao botao-primario"><HardHat /> Registrar entrega de EPI</a>
          <a href="#inspecoes" className="botao botao-neutro"><ClipboardCheck /> Nova inspeção</a>
          <a href="#registrar-ocorrencia" className="botao botao-neutro"><Plus /> Registrar ocorrência</a>
        </div>
      )}
      <div className="seguranca-topo">
        <div className="contador-seguranca">
          <span>Dias sem acidente</span>
          <b className="num">{p.diasSemAcidente ?? "—"}</b>
          <span>{p.ultimoAcidente ? `Último em ${dataCurta(p.ultimoAcidente)}` : "Desde o início da obra"}</span>
        </div>
        <div className="indicadores" style={{ margin: 0 }}>
          <div className="indicador"><span>Acidentes</span><b className="num">{p.acidentes}</b><small>{p.afastamento} dias de afastamento</small></div>
          <div className="indicador"><span>Quase acidentes</span><b className="num">{p.quaseAcidentes}</b><small>{p.riscos} {p.riscos === 1 ? "risco grave" : "riscos graves"}</small></div>
          <div className={`indicador${p.vencidas ? " indicador-destaque" : ""}`}><span>Ações corretivas abertas</span><b className="num">{p.abertas}</b><small>{p.vencidas} com prazo vencido</small></div>
          <div className="indicador"><span>Não conformidades de segurança</span><b className="num">{ncs.length}</b><small>{p.horasParalisadas.toLocaleString("pt-BR")} h de frente paralisada</small></div>
        </div>
      </div>

      <div className="barra-acoes" style={{ margin: "18px 0 12px" }} id="ocorrencias">
        <h2 className="cartao-titulo">Ocorrências</h2>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Link href={`/obras/${id}/seguranca/relatorio`} className="botao botao-neutro botao-pequeno"><FileText /> Relatório</Link>
          <a href={`/obras/${id}/seguranca/excel`} className="botao botao-neutro botao-pequeno"><FileSpreadsheet /> Excel</a>
        </div>
      </div>
      <div className="grade">
        {p.ocorrencias.length === 0 ? <div className="cartao vazio"><b>Nenhuma ocorrência</b></div> : (
          <div className="tabela-caixa">
            <table className="tabela tabela-compacta">
              <thead><tr><th>Nº</th><th>Tipo</th><th>Data</th><th>O que aconteceu</th><th>Ação corretiva</th><th>Prazo</th><th>Situação</th></tr></thead>
              <tbody>
                {p.ocorrencias.map((o) => (
                  <tr key={o.id} className={o.vencida ? "linha-vencida" : ""}>
                    <td><Link href={`/seguranca/ocorrencias/${o.id}`} className="forte num">{o.numero}</Link></td>
                    <td><span className={`etiqueta ${o.tipo.startsWith("acidente") ? "et-vermelha" : o.tipo === "risco_grave" ? "et-laranja" : "et-neutra"}`}>{ROTULO_OCORRENCIA[o.tipo]}</span></td>
                    <td className="num sem-quebra">{dataCurta(o.data)}{o.hora ? ` ${o.hora}` : ""}</td>
                    <td style={{ minWidth: 220 }}>{o.descricao}<div className="fraco">{[o.local, o.envolvido, o.paralisacao ? `frente parada ${o.horasParalisadas} h` : null].filter(Boolean).join(" · ")}</div></td>
                    <td style={{ minWidth: 180 }}>{o.acaoCorretiva}<div className="fraco">{o.responsavel}</div></td>
                    <td className="num sem-quebra">{dataCurta(o.prazo)}</td>
                    <td><span className={`etiqueta ${o.situacao === "encerrada" ? "et-verde" : o.vencida ? "et-vermelha" : "et-laranja"}`}>{o.situacao === "encerrada" ? "Encerrada" : o.vencida ? "Vencida" : "Aberta"}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {p.podeRegistrar && (
          <details className="detalhe-acao">
            <summary>Registrar ocorrência</summary>
            <div id="registrar-ocorrencia"><FormOcorrencia obraId={id} tipos={TIPOS_OCORRENCIA.map((t) => ({ valor: t, rotulo: ROTULO_OCORRENCIA[t] }))} pessoas={pessoas} hoje={hoje()} podeParalisar={podeParalisar} /></div>
          </details>
        )}

        <div className="diario-colunas">
          <div id="inspecoes"><ListaInspecoes inspecoes={p.qualidade.inspecoes} obraId={id} area="seguranca" podeRegistrar={p.podeRegistrar} /></div>
          <section className="cartao" id="entrega-epi">
            <h2 className="cartao-titulo">Entrega de EPI</h2>
            {semEpi.length > 0 && <p className="cartao-sub" style={{ marginTop: 6 }}>Na equipe sem entrega registrada: <b>{semEpi.join(", ")}</b>.</p>}
            {p.podeRegistrar && <FormEpi obraId={id} epis={EPIS} pessoas={pessoas} hoje={hoje()} />}
            {p.epis.length === 0 ? <p className="cartao-sub" style={{ marginTop: 10 }}>Nenhuma entrega registrada.</p> : (
              <div className="tabela-caixa" style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
                <thead><tr><th>Data</th><th>Trabalhador</th><th>EPI</th><th>CA</th></tr></thead>
                <tbody>{p.epis.slice(0, 15).map((e) => <tr key={e.id}><td className="num">{dataCurta(e.data)}</td><td>{e.trabalhador}<div className="fraco">{e.funcao ?? ""}</div></td><td>{e.quantidade > 1 ? `${e.quantidade} × ` : ""}{e.epi}</td><td className="num">{e.ca ?? "—"}</td></tr>)}</tbody>
              </table></div>
            )}
          </section>
        </div>

        <h2 className="cartao-titulo" style={{ marginTop: 8 }} id="nao-conformidades">Não conformidades de segurança</h2>
        <TabelaNcs ncs={ncs} />
        {pode(ator, "seguranca.registrar") && <NovaNc obraId={id} area="seguranca" itens={p.qualidade.itens} hoje={hoje()} />}
      </div>
    </>
  );
}
