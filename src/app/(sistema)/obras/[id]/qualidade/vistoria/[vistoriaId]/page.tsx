import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, CheckCircle2, FileText, Paperclip } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { EnviarFoto, Galeria } from "@/componentes/Fotos";
import Link from "@/componentes/Ligacao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora } from "@/lib/formato";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { rotuloNc } from "@/servicos/qualidade";
import { diaDaSemana } from "@/servicos/reuniao-selecao";
import { obterVistoria, ROTULO_SITUACAO_VISTORIA, rotuloVistoria, type PontoDaVistoria, type SituacaoVistoria, type Vistoria } from "@/servicos/vistoria";
import { EtiquetaGravidade, EtiquetaNc } from "../../../../../qualidade/Componentes";
import { AbasQualidade } from "../../AbasQualidade";
import { CabecalhoObra } from "../../../CabecalhoObra";
import { carregarObra } from "../../../carregar";
import { acaoConcluirResposta, acaoConcluirVistoria, acaoMarcarApresentacao, acaoRetirarPonto } from "../acoes";
import { MarcarPontos } from "../MarcarPontos";
import { DesenhoDaPlanta, proporcaoDaPlanta } from "../PlantaDaVistoria";
import { GradeParada, QuadroDaPlanta } from "../QuadroDaPlanta";
import { ResponderPonto } from "../ResponderPonto";
import "@/estilos/vistoria.css";

export const metadata: Metadata = { title: "Vistoria da obra" };
const COR: Record<SituacaoVistoria, string> = { em_andamento: "et-laranja", concluida: "et-azul", respondida: "et-verde" };

function Etapas({ v }: { v: Vistoria }) {
  const passo = v.situacao === "em_andamento" ? 0 : v.situacao === "concluida" ? 1 : 2;
  const classe = (i: number) => (i < passo || (i === 2 && passo === 2) ? "feita" : i === passo ? "atual" : undefined);
  return (
    <ol className="vis-etapas" style={{ marginTop: 12 }}>
      <li className={classe(0)}><b>A · Vistoria do inspetor</b>{v.concluidaEm ? `Concluída por ${v.concluidaPor} em ${dataHora(v.concluidaEm)}` : "Em andamento: marque os pontos na planta"}</li>
      <li className={classe(1)}><b>B · Resposta da contratada</b>{v.respondidaEm ? (v.pontos.length ? `Concluída por ${v.respondidaPor} em ${dataHora(v.respondidaEm)}` : "Sem pontos a responder")
        : passo === 0 ? "Abre depois que a vistoria for concluída" : `${v.pontos.filter((p) => p.respondidoEm).length} de ${v.pontos.length} pontos respondidos`}</li>
      <li className={classe(2)}><b>C · Relatório comparativo</b>{passo === 2 ? "Pronto para imprimir ou salvar em PDF" : "Sai sozinho quando A e B estiverem prontos"}</li>
    </ol>
  );
}

function Resposta({ p, base }: { p: PontoDaVistoria; base: string }) {
  return (
    <dl className="dados" style={{ marginTop: 6 }}>
      <div><dt>Causa</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.causa}</dd></div>
      <div><dt>Solução</dt><dd style={{ whiteSpace: "pre-wrap" }}>{p.solucao}</dd></div>
      {p.anexo && <div><dt>Planta anexada</dt><dd><a href={`${base}/anexo/${p.anexo.id}`} target="_blank" rel="noopener noreferrer" className="botao botao-texto" style={{ paddingLeft: 0 }}><Paperclip /> {p.anexo.nome}</a></dd></div>}
      <div><dt>Respondido por</dt><dd>{p.respondidoPor}{p.respondidoEm ? ` · ${dataHora(p.respondidoEm)}` : ""}</dd></div>
    </dl>
  );
}

export default async function PaginaDaVistoria({ params }: { params: Promise<{ id: string; vistoriaId: string }> }) {
  const { id, vistoriaId } = await params;
  const { ator, obra } = await carregarObra(id);
  let v: Vistoria;
  try {
    v = await obterVistoria(ator, vistoriaId);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  if (v.obra.id !== id) notFound();
  const base = `/obras/${id}/qualidade/vistoria`;
  const caminho = `${base}/${v.id}`;
  const emAndamento = v.situacao === "em_andamento";
  const marca = emAndamento && v.podeRegistrar;
  const responde = v.situacao === "concluida" && v.podeResponder;
  const faltam = v.pontos.filter((p) => !p.respondidoEm).length;
  const desenho = <DesenhoDaPlanta vistoria={v} />;
  const proporcao = proporcaoDaPlanta(v);
  const celulas = v.pontos.map((p) => ({ numero: p.numero, coluna: p.coluna, linha: p.linha }));

  return (
    <>
      <CabecalhoObra obra={obra} aba="qualidade" podeEditar={pode(ator, "obra.editar")} />
      <AbasQualidade obraId={id} ativa="vistoria" vistoriaLiberada />
      <div className="barra-acoes nao-imprimir" style={{ marginBottom: 12 }}>
        <Link href={base} className="botao botao-neutro" data-voltar><ArrowLeft /> Vistorias</Link>
        {v.situacao === "respondida" && <Link href={`${caminho}/comparativo`} className="botao botao-primario"><FileText /> Relatório comparativo</Link>}
      </div>
      <div className="grade">
        <section className="cartao">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <h2 className="cartao-titulo">{rotuloVistoria(v)} · {dataCurta(v.data)}</h2>
            <span className={`etiqueta ${COR[v.situacao]}`}>{ROTULO_SITUACAO_VISTORIA[v.situacao]}</span>
          </div>
          <p className="cartao-sub">Planta: {v.planta.nome} · grade de {v.colunas} × {v.linhas} quadros · aberta por {v.criadoPor}</p>
          {v.observacao && <p className="texto-relato">{v.observacao}</p>}
          <Etapas v={v} />
        </section>

        <section className="cartao" id="planta">
          <h2 className="cartao-titulo">Planta em grade</h2>
          <p className="cartao-sub">{v.pontos.length === 0 ? "Nenhum ponto marcado." : v.pontos.length === 1 ? "1 ponto com problema." : `${v.pontos.length} pontos com problema.`}</p>
          <div style={{ marginTop: 12 }}>
            {marca ? (
              <MarcarPontos obraId={id} vistoriaId={v.id} colunas={v.colunas} linhas={v.linhas} proporcao={proporcao} pontos={celulas} responsavel={v.contratada ?? "Contratada"} desenho={desenho} />
            ) : (
              <>
                <QuadroDaPlanta colunas={v.colunas} linhas={v.linhas} proporcao={proporcao} desenho={desenho}><GradeParada colunas={v.colunas} linhas={v.linhas} pontos={celulas} /></QuadroDaPlanta>
                <p className="vis-legenda"><span><i className="lg-marcado" /> Ponto com problema (o número leva à descrição)</span></p>
              </>
            )}
          </div>
        </section>

        <section className="cartao" id="pontos">
          <h2 className="cartao-titulo">Pontos da vistoria</h2>
          {v.pontos.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>{emAndamento ? "Clique num quadro da planta para marcar o primeiro ponto." : "A vistoria não encontrou problemas."}</p> : (
            <ul className="vis-pontos" style={{ marginTop: 12 }}>
              {v.pontos.map((p) => (
                <li key={p.id} id={`ponto-${p.numero}`} className="vis-ponto" data-ponto={p.numero}>
                  <div className="vis-ponto-topo">
                    <span className="vis-numero num">{p.numero}</span>
                    <b>Quadro {p.quadro}</b>
                    <EtiquetaGravidade g={p.gravidade} />
                    <Link href={`/nao-conformidades/${p.ncId}`} className="botao botao-texto">{rotuloNc({ numero: p.ncNumero })}</Link>
                    <EtiquetaNc situacao={p.ncSituacao} />
                  </div>
                  <p>{p.descricao}</p>
                  <span className="fraco">Responsável pela correção: {p.responsavel} · prazo {dataCurta(p.prazo)}</span>
                  <Galeria fotos={p.fotos} />
                  {marca && <div style={{ marginTop: 8 }}><EnviarFoto obraId={id} alvo={{ naoConformidadeId: p.ncId }} momento="antes" rotulo={p.fotos.length ? "Adicionar outra foto" : "Anexar foto"} caminho={caminho} /></div>}
                  {emAndamento && v.podeRetirar && (
                    <details className="detalhe-acao">
                      <summary>Retirar ponto</summary>
                      <FormAcao acao={acaoRetirarPonto.bind(null, id, p.id)} className="grade-form" style={{ marginTop: 10 }}>
                        <div className="campo c12"><label htmlFor={`motivo-${p.id}`}>Motivo</label><input id={`motivo-${p.id}`} name="motivo" className="entrada-texto" maxLength={300} required /></div>
                        <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Retirando…" confirmar={`Retirar o ponto ${p.numero}? A não conformidade dele será cancelada.`}>Retirar ponto</BotaoEnviar></div>
                      </FormAcao>
                    </details>
                  )}
                  {!emAndamento && (
                    <div className="vis-resposta" data-resposta={p.respondidoEm ? "respondido" : "pendente"}>
                      <h4>Resposta da contratada</h4>
                      {responde ? <ResponderPonto obraId={id} pontoId={p.id} causa={p.causa} solucao={p.solucao} anexo={p.anexo?.nome ?? null} />
                        : p.respondidoEm ? <Resposta p={p} base={base} /> : <span className="fraco">Aguardando a resposta.</span>}
                      {responde && p.respondidoEm && <span className="fraco">Salva por {p.respondidoPor} em {dataHora(p.respondidoEm)}.</span>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {v.retirados.length > 0 && (
            <details className="detalhe-acao">
              <summary>Pontos retirados ({v.retirados.length})</summary>
              <ul className="lista-simples">{v.retirados.map((p) => <li key={p.id}><b>Ponto {p.numero} · quadro {p.quadro}</b> · {p.descricao} · retirado: {p.retiradoMotivo}</li>)}</ul>
            </details>
          )}
        </section>

        {marca && (
          <section className="cartao" id="concluir">
            <h2 className="cartao-titulo">Concluir a vistoria</h2>
            <p className="cartao-sub">Depois de concluída, os pontos não mudam e a resposta da contratada é aberta.</p>
            <FormAcao acao={acaoConcluirVistoria.bind(null, id, v.id)} className="grade-form" style={{ marginTop: 10 }}>
              <div className="campo c12"><label htmlFor="parecer">Parecer do inspetor{v.pontos.length ? " (opcional)" : ""}</label>
                <textarea id="parecer" name="parecer" className="entrada-texto" rows={3} maxLength={2000} required={!v.pontos.length} defaultValue={v.parecer ?? ""} /></div>
              <div className="c12 rodape-form">
                <BotaoEnviar enviando="Concluindo…" confirmar={`Concluir a vistoria com ${v.pontos.length === 1 ? "1 ponto" : `${v.pontos.length} pontos`}? Depois disso não é possível marcar nem retirar pontos.`}><CheckCircle2 /> Concluir vistoria</BotaoEnviar>
              </div>
            </FormAcao>
          </section>
        )}
        {emAndamento && !v.podeRegistrar && <p className="ajuda">A resposta da contratada abre depois que o inspetor concluir a vistoria.</p>}
        {!emAndamento && v.parecer && (
          <section className="cartao"><h2 className="cartao-titulo">Parecer do inspetor</h2><p className="texto-relato">{v.parecer}</p></section>
        )}

        {responde && (
          <section className="cartao" id="concluir-resposta">
            <h2 className="cartao-titulo">Concluir a resposta</h2>
            <p className="cartao-sub">{faltam ? (faltam === 1 ? "Falta responder 1 ponto." : `Faltam ${faltam} pontos.`) : "Todos os pontos estão respondidos."} Com a resposta concluída, o relatório comparativo fica pronto e a resposta não muda mais.</p>
            <FormAcao acao={acaoConcluirResposta.bind(null, id, v.id)} style={{ marginTop: 10 }}>
              <BotaoEnviar enviando="Concluindo…" desativado={faltam > 0} confirmar="Concluir a resposta? Depois disso ela não pode ser alterada."><CheckCircle2 /> Concluir resposta</BotaoEnviar>
            </FormAcao>
          </section>
        )}
        {v.situacao === "concluida" && !v.podeResponder && <p className="ajuda">Quem responde: o representante da contratada, o engenheiro, a equipe de campo e a direção.</p>}

        {v.situacao === "respondida" && (
          <section className="cartao" id="comparativo">
            <h2 className="cartao-titulo">Relatório comparativo</h2>
            <p className="cartao-sub">A vistoria do inspetor e a resposta da contratada, ponto a ponto, lado a lado.</p>
            <div className="rodape-form" style={{ marginTop: 10 }}><Link href={`${caminho}/comparativo`} className="botao botao-primario"><FileText /> Abrir o relatório comparativo</Link></div>

            <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--linha)" }} id="apresentacao">
              <h3 className="cartao-titulo" style={{ fontSize: 15 }}>Reunião de apresentação</h3>
              {v.apresentacao ? (
                <dl className="dados" style={{ marginTop: 8 }}>
                  <div><dt>Data e hora</dt><dd className="num">{dataCurta(v.apresentacao.data)} ({diaDaSemana(v.apresentacao.data)}), às {v.apresentacao.hora}</dd></div>
                  {v.apresentacao.local && <div><dt>Local</dt><dd>{v.apresentacao.local}</dd></div>}
                  {v.apresentacao.link && <div><dt>Link</dt><dd><a href={v.apresentacao.link} target="_blank" rel="noopener noreferrer">{v.apresentacao.link}</a></dd></div>}
                  <div><dt>Marcada por</dt><dd>{v.apresentacao.por}</dd></div>
                </dl>
              ) : <p className="cartao-sub" style={{ marginTop: 6 }}>Opcional: marque a reunião em que o relatório será apresentado.</p>}
              {v.podeRegistrar && (
                <details className="detalhe-acao">
                  <summary className={v.apresentacao ? undefined : "botao botao-neutro botao-pequeno"}>{v.apresentacao ? "Remarcar" : <><CalendarClock /> Marcar reunião de apresentação</>}</summary>
                  <FormAcao acao={acaoMarcarApresentacao.bind(null, id, v.id)} className="grade-form" style={{ marginTop: 10 }}>
                    <div className="campo c3"><label htmlFor="ap-data">Data</label><input id="ap-data" name="data" type="date" className="entrada-texto" defaultValue={v.apresentacao?.data} required /></div>
                    <div className="campo c3"><label htmlFor="ap-hora">Hora</label><input id="ap-hora" name="hora" type="time" className="entrada-texto" defaultValue={v.apresentacao?.hora} required /></div>
                    <div className="campo c6"><label htmlFor="ap-local">Local</label><input id="ap-local" name="local" className="entrada-texto" maxLength={200} defaultValue={v.apresentacao?.local ?? ""} /></div>
                    <div className="campo c12"><label htmlFor="ap-link">Link da reunião on-line</label><input id="ap-link" name="link" type="url" className="entrada-texto" defaultValue={v.apresentacao?.link ?? ""} placeholder="https://" />
                      <small className="ajuda">Informe o local, o link ou os dois.</small></div>
                    <div className="c12 rodape-form"><BotaoEnviar enviando="Salvando…"><CalendarClock /> {v.apresentacao ? "Salvar nova data" : "Marcar reunião"}</BotaoEnviar></div>
                  </FormAcao>
                </details>
              )}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
