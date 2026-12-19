import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, FilePlus2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import Link from "@/componentes/Ligacao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_MOTIVO, type Motivo } from "@/servicos/campo";
import { obterContrato, rotuloContrato } from "@/servicos/contratos";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { quadroDePrazo, ROTULO_PEDIDO, type SituacaoPedido } from "@/servicos/prazos";
import { acaoDecidirPrazo, acaoPrepararAditivo, acaoSolicitarPrazo } from "./acoes";

export const metadata: Metadata = { title: "Prazo do contrato" };

const COR: Record<SituacaoPedido, string> = { em_analise: "et-azul", deferido: "et-verde", indeferido: "et-vermelha" };
const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

export default async function Prazo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ atividade?: string; dias?: string; pedir?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  let diasSim = Number(sp.dias);
  let k, q, erroSim: string | null = null;
  try {
    k = await obterContrato(ator, id);
    // Vindo do diário: a atividade chega sem os dias, que saem das paralisações registradas para ela.
    if (sp.atividade && !(Number.isInteger(diasSim) && diasSim > 0)) {
      const g0 = (await quadroDePrazo(ator, id)).grupos.find((g) => g.atividade?.id === sp.atividade);
      if (g0) diasSim = g0.dias;
    }
    try {
      q = await quadroDePrazo(ator, id, { atividadeId: sp.atividade, dias: Number.isInteger(diasSim) && diasSim > 0 ? diasSim : null });
    } catch (e) {
      if (!(e instanceof ErroDeRegra)) throw e;
      erroSim = e.message;
      q = await quadroDePrazo(ator, id);
    }
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const solicita = pode(ator, "aditivo.elaborar") && k.situacao === "vigente";
  const decide = pode(ator, "aditivo.assinar");
  const verDiario = pode(ator, "diario.ver");
  const i = q.impacto;
  // Paralisações da atividade simulada, usadas como evidência do pedido.
  const grupo = i ? q.grupos.find((g) => g.atividade?.id === i.atividade.id) ?? null : null;
  const evid = grupo ? grupo.ocorrencias.filter((o) => !o.pedido) : [];
  const remanejos = [...new Set(evid.map((o) => o.remanejamento).filter(Boolean))];
  const justificativaPadrao = i && i.atrasoDias > 0
    ? [
      `Parada de ${dias(i.dias)} na atividade ${i.atividade.codigo} ${i.atividade.nome}${evid.length ? `, registrada no diário em ${evid.map((o) => dataCurta(o.data)).join(", ")}` : ""}.`,
      grupo ? `Motivo: ${grupo.motivos.map((m) => (ROTULO_MOTIVO[m as Motivo] ?? m).toLowerCase()).join(", ")}.` : "",
      remanejos.length ? `Equipe remanejada: ${remanejos.join("; ")}.` : "",
      `A etapa passa a terminar em ${dataCurta(i.fimAtividadeDepois)} (antes ${dataCurta(i.fimAtividadeAntes)}) e a entrega da obra passa de ${dataCurta(i.terminoAntes)} para ${dataCurta(i.terminoDepois)}.`,
    ].filter(Boolean).join(" ")
    : "";
  const desvio = q.fimContratual && q.previsaoAtual ? Math.round((Date.parse(q.previsaoAtual) - Date.parse(q.fimContratual)) / 864e5) : null;

  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/contratos">Contratos</Link><span>/</span>
            <Link href={`/contratos/${id}`} className="num">{rotuloContrato(k)}</Link>
          </div>
          <h1 className="titulo">Prazo do contrato</h1>
          <p className="subtitulo">O prazo contratual só muda com aditivo assinado. A previsão acompanha o cronograma.</p>
        </div>
        <div className="barra-acoes">
          <Link href={`/contratos/${id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        </div>
      </div>

      <div className="indicadores">
        <div className="indicador"><span>Prazo original</span><b className="num">{q.prazoOriginalDias != null ? dias(q.prazoOriginalDias) : "—"}</b></div>
        <div className="indicador"><span>Prazo contratual vigente</span><b className="num">{q.prazoVigenteDias != null ? dias(q.prazoVigenteDias) : "—"}</b>
          {q.fimContratual && <small className="num">Termina em {dataCurta(q.fimContratual)}</small>}</div>
        <div className="indicador indicador-destaque"><span>Previsão do cronograma</span><b className="num">{q.previsaoAtual ? dataCurta(q.previsaoAtual) : "—"}</b>
          {desvio != null && desvio !== 0 && <small className="num">{dias(Math.abs(desvio))} {desvio > 0 ? "depois" : "antes"} do prazo contratual</small>}
          {!q.cronograma && <small>Contrato sem cronograma</small>}</div>
        <div className="indicador"><span>Dias com paralisação no diário</span><b className="num">{q.paradas.reduce((s, p) => s + p.dias, 0)}</b>
          {q.paradas.length > 0 && <small>{q.paradas.map((p) => `${ROTULO_MOTIVO[p.motivo as Motivo] ?? p.motivo}: ${p.dias}`).join(" · ")}</small>}</div>
      </div>

      {q.grupos.length > 0 && (
        <section className="cartao" id="paradas" style={{ marginBottom: 18 }}>
          <h2 className="cartao-titulo">Paralisações registradas no diário</h2>
          <p className="cartao-sub">Agrupadas pela atividade atingida. Simule o impacto ou peça prorrogação com as datas como evidência.</p>
          <div className="rolagem-x" tabIndex={0} style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
            <thead><tr><th>Atividade</th><th>Motivo</th><th>Datas no diário</th><th className="dir">Dias</th><th className="dir">Horas</th><th /></tr></thead>
            <tbody>
              {q.grupos.map((g) => (
                <tr key={g.chave} className={g.atividade && g.atividade.id === sp.atividade ? "linha-hoje" : undefined}>
                  <td>{g.atividade ? <>{g.atividade.codigo} · {g.atividade.nome}{g.atividade.critica ? <small className="fraco"> · crítica</small> : g.atividade.folga > 0 ? <small className="fraco"> · folga de {dias(g.atividade.folga)}</small> : null}</> : <span className="fraco">Sem atividade informada</span>}
                    {[...new Set(g.ocorrencias.map((o) => o.remanejamento).filter(Boolean))].map((r) => <small key={r} className="fraco" style={{ display: "block" }}>Equipe remanejada: {r}</small>)}</td>
                  <td>{g.motivos.map((m) => ROTULO_MOTIVO[m as Motivo] ?? m).join(", ")}</td>
                  <td>{g.ocorrencias.map((o, n) => <span key={o.id}>{n > 0 && ", "}{verDiario ? <Link href={`/diario/${o.diarioId}`} className="num">{dataCurta(o.data).slice(0, 5)}</Link> : <span className="num">{dataCurta(o.data).slice(0, 5)}</span>}{o.pedido ? <small className="fraco"> (pedido {String(o.pedido).padStart(2, "0")})</small> : null}</span>)}</td>
                  <td className="dir num">{g.dias}</td>
                  <td className="dir num">{String(g.horas).replace(".", ",")}</td>
                  <td className="dir" style={{ whiteSpace: "nowrap" }}>
                    {g.atividade ? <>
                      <Link href={`/contratos/${id}/prazo?atividade=${g.atividade.id}&dias=${g.dias}#simulacao`} className="botao botao-texto botao-pequeno">Simular impacto</Link>
                      {solicita && <Link href={`/contratos/${id}/prazo?atividade=${g.atividade.id}&dias=${g.dias}&pedir=1#pedir`} className="botao botao-texto botao-pequeno">Solicitar prorrogação</Link>}
                    </> : <small className="fraco">Informe a atividade no diário para simular</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}

      {q.atividades.length > 0 && (
        <section className="cartao" id="simulacao" style={{ marginBottom: 18 }}>
          <h2 className="cartao-titulo">Simular impacto no cronograma</h2>
          <p className="cartao-sub">Recalcula o caminho crítico com a atividade parada pelos dias informados, considerando dependências e folgas. Nada é gravado.</p>
          <form method="get" className="obras-busca" style={{ marginTop: 12, padding: 0 }}>
        <input type="hidden" name="secao" value="prazo" />
            <div className="campo obras-busca-termo">
              <label htmlFor="sim-atividade">Atividade</label>
              <select id="sim-atividade" name="atividade" className="entrada-texto" defaultValue={sp.atividade ?? ""} required>
                <option value="" disabled>Escolha a atividade</option>
                {q.atividades.map((t) => <option key={t.id} value={t.id}>{t.codigo} · {t.nome}{t.critica ? " (crítica)" : t.folga > 0 ? ` (folga de ${dias(t.folga)})` : ""}</option>)}
              </select>
            </div>
            <div className="campo" style={{ flex: "0 1 150px" }}>
              <label htmlFor="sim-dias">Dias parados</label>
              <input id="sim-dias" name="dias" type="number" min={1} max={3650} className="entrada-texto num" defaultValue={Number.isInteger(diasSim) && diasSim > 0 ? diasSim : ""} required />
            </div>
            <div className="filtros-acoes"><button className="botao botao-neutro">Simular</button></div>
          </form>
          {erroSim && <p className="aviso aviso-erro" style={{ marginTop: 12 }}>{erroSim}</p>}
          {i && (
            <div style={{ marginTop: 14 }}>
              <div className="impacto-prazo">
                <div>
                  <h3>Impacto na etapa</h3>
                  <p><b>{i.atividade.codigo} · {i.atividade.nome}</b></p>
                  <p className="num">Termina em {dataCurta(i.fimAtividadeDepois)} <span className="fraco">(antes {dataCurta(i.fimAtividadeAntes)})</span></p>
                  <p className="fraco">{i.folgaAntes === 0 ? `Sem folga: os ${dias(i.dias)} passam para as atividades seguintes.` : `Folga de ${dias(i.folgaAntes)}${i.folgaConsumida === i.dias ? ", suficiente para absorver a parada." : `, toda consumida; sobram ${dias(i.dias - i.folgaConsumida)}.`}`}</p>
                </div>
                <div className={i.atrasoDias > 0 ? "impacto-atraso" : "impacto-ok"}>
                  <h3>Impacto na obra</h3>
                  <p className="num">Entrega em <b>{dataCurta(i.terminoDepois)}</b> <span className="fraco">(antes {dataCurta(i.terminoAntes)})</span></p>
                  <p className="num"><b>{i.atrasoDias > 0 ? `Atraso de ${dias(i.atrasoDias)} ${q.cronograma ? "de trabalho" : ""}, ${dias(i.atrasoCorridos)} corridos` : "Sem atraso na entrega"}</b></p>
                  <p className="fraco">{i.dias} {i.dias === 1 ? "dia parado vira" : "dias parados viram"} {i.atrasoDias === 0 ? "nenhum dia" : dias(i.atrasoDias)} de atraso na entrega.</p>
                </div>
              </div>
              {i.afetadas.length > 0 && (
                <>
                  <h3 className="cartao-titulo" style={{ fontSize: 14, margin: "14px 0 6px" }}>Atividades que mudam de data</h3>
                  <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta tabela-cabe">
                    <thead><tr><th>Atividade</th><th className="dir">Término previsto</th><th className="dir">Com a parada</th></tr></thead>
                    <tbody>{i.afetadas.map((t) => <tr key={t.codigo}><td>{t.codigo} · {t.nome}</td><td className="dir num">{dataCurta(t.fimAntes)}</td><td className="dir num forte">{dataCurta(t.fimDepois)}</td></tr>)}</tbody>
                  </table></div>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {solicita && (
        <section className="cartao" id="pedir" style={{ marginBottom: 18 }}>
          <h2 className="cartao-titulo">Solicitar prorrogação</h2>
          {i && i.atrasoDias > 0
            ? <p className="cartao-sub">Preenchido com a simulação acima{evid.length ? ` e ${evid.length} ${evid.length === 1 ? "registro" : "registros"} do diário como evidência` : ""}. Confira antes de registrar.</p>
            : i ? <p className="cartao-sub">A simulação não mostra atraso na entrega. Se ainda assim houver motivo para pedir prazo, descreva abaixo; {evid.length ? "a simulação e os registros do diário seguem" : "a simulação segue"} junto com o pedido.</p>
            : <p className="cartao-sub">Simule o impacto antes para preencher o pedido com as datas e o atraso calculado.</p>}
          <FormAcao key={`${i?.atividade.id ?? ""}-${i?.dias ?? ""}`} acao={acaoSolicitarPrazo.bind(null, id)} className="grade-form" style={{ marginTop: 12 }} limpar>
            {i && <input type="hidden" name="atividadeId" value={i.atividade.id} />}
            {i && <input type="hidden" name="diasParados" value={i.dias} />}
            {i && evid.length > 0 && <input type="hidden" name="ocorrencias" value={evid.map((o) => o.id).join(",")} />}
            <div className="campo c3"><label htmlFor="pp-dias">Dias solicitados</label>
              <input id="pp-dias" name="diasSolicitados" type="number" min={1} max={3650} className="entrada-texto num" defaultValue={i && i.atrasoDias > 0 ? i.atrasoCorridos : ""} required />
              {i && i.atrasoDias > 0 && <small className="ajuda">Atraso calculado: {dias(i.atrasoCorridos)} corridos.</small>}</div>
            <div className="campo c12"><label htmlFor="pp-just">Justificativa</label>
              <textarea id="pp-just" name="justificativa" className="entrada-texto" rows={4} required defaultValue={justificativaPadrao} /></div>
            <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><FilePlus2 /> Registrar pedido</BotaoEnviar></div>
          </FormAcao>
        </section>
      )}

      <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>Pedidos de prazo</h2>
      {q.pedidos.length === 0 ? <div className="cartao vazio"><b>Nenhum pedido de prazo</b></div> : (
        <div className="grade">
          {q.pedidos.map((p) => (
            <section key={p.id} className="cartao">
              <div className="barra-acoes">
                <h3 className="cartao-titulo">Pedido {String(p.numero).padStart(2, "0")} · {dias(p.diasSolicitados)}</h3>
                <span className={`etiqueta ${COR[p.situacao]}`}>{ROTULO_PEDIDO[p.situacao]}{p.diasConcedidos ? `: ${dias(p.diasConcedidos)}` : ""}</span>
              </div>
              <p className="cartao-sub">{p.solicitante} · {dataHora(p.criadoEm)}{p.atividadeCodigo ? ` · atividade ${p.atividadeCodigo} ${p.atividadeNome}${p.diasParados ? `, ${dias(p.diasParados)} ${p.diasParados === 1 ? "parado" : "parados"}` : ""}` : ""}</p>
              <dl className="pedido-prazo-dados">
                {p.impacto && <div><dt>Impacto na etapa</dt><dd className="num">{p.impacto.atividade.codigo} termina em {dataCurta(p.impacto.atividade.fimDepois)} (antes {dataCurta(p.impacto.atividade.fimAntes)})</dd></div>}
                {p.impacto && <div><dt>Impacto na obra</dt><dd className="num">{p.impacto.obra.atrasoDias > 0 ? `entrega de ${dataCurta(p.impacto.obra.terminoAntes)} para ${dataCurta(p.impacto.obra.terminoDepois)}, ${dias(p.impacto.obra.atrasoCorridos)} corridos` : "sem atraso na entrega"} <span className="fraco">· cronograma versão {p.impacto.cronograma.versao}</span></dd></div>}
                <div><dt>Prazo solicitado</dt><dd className="num">{dias(p.diasSolicitados)}</dd></div>
                <div><dt>Prazo concedido</dt><dd className="num">{p.situacao === "em_analise" ? "em análise" : p.diasConcedidos ? dias(p.diasConcedidos) : "nenhum (indeferido)"}</dd></div>
                {p.evidencias.length > 0 && <div><dt>Evidências</dt><dd>{p.evidencias.map((e, n) => <span key={e.id}>{n > 0 && ", "}{verDiario ? <Link href={`/diario/${e.diarioId}`} className="num">diário de {dataCurta(e.data)}</Link> : <span className="num">diário de {dataCurta(e.data)}</span>}</span>)}</dd></div>}
              </dl>
              <p style={{ marginTop: 8, whiteSpace: "pre-line" }}>{p.justificativa}</p>
              {p.parecer && <p style={{ marginTop: 8 }}><b>Análise e decisão:</b> {p.parecer}{p.documentoDecisao ? <> <span className="fraco">· documento:</span> {p.documentoDecisao}</> : null}<br /><span className="fraco">{p.decididoPor} · {p.decididoEm && dataHora(p.decididoEm)}</span></p>}
              {p.situacao === "em_analise" && decide && (
                <FormAcao acao={acaoDecidirPrazo.bind(null, id, p.id)} className="grade-form" style={{ marginTop: 12 }}>
                  <div className="campo c3"><label htmlFor={`d-${p.id}`}>Decisão</label>
                    <select id={`d-${p.id}`} name="decisao" className="entrada-texto" defaultValue="deferir"><option value="deferir">Deferir</option><option value="indeferir">Indeferir</option></select></div>
                  <div className="campo c3"><label htmlFor={`c-${p.id}`}>Dias concedidos</label>
                    <input id={`c-${p.id}`} name="diasConcedidos" type="number" min={1} max={p.diasSolicitados} className="entrada-texto num" defaultValue={p.diasSolicitados} /></div>
                  <div className="campo c6"><label htmlFor={`doc-${p.id}`}>Documento da decisão</label><input id={`doc-${p.id}`} name="documento" className="entrada-texto" placeholder="Ex.: Parecer técnico 12/2026, processo 1234/2026" /></div>
                  <div className="campo c12"><label htmlFor={`p-${p.id}`}>Análise</label><textarea id={`p-${p.id}`} name="parecer" className="entrada-texto" rows={2} required placeholder="Conferência das evidências, do impacto calculado e do dia concedido" /></div>
                  <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Gravando…">Gravar decisão</BotaoEnviar></div>
                </FormAcao>
              )}
              {p.situacao === "deferido" && (
                p.aditivoId && p.aditivoSituacao !== "cancelado"
                  ? <p style={{ marginTop: 10 }}><Link href={`/aditivos/${p.aditivoId}`} className="forte">{p.aditivoNumero}º termo aditivo</Link> <span className="fraco">· {p.aditivoSituacao === "assinado" ? "assinado, prazo já vigente" : "em elaboração, prazo ainda não mudou"}</span></p>
                  : solicita && (
                    <FormAcao acao={acaoPrepararAditivo.bind(null, id, p.id)} mostrarOk={false} style={{ marginTop: 10 }}>
                      <BotaoEnviar enviando="Preparando…"><FilePlus2 /> Preparar aditivo de prazo</BotaoEnviar>
                    </FormAcao>
                  )
              )}
            </section>
          ))}
        </div>
      )}
    </>
  );
}
