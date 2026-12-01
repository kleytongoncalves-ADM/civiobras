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

export default async function Prazo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ atividade?: string; dias?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  const diasSim = Number(sp.dias);
  let k, q, erroSim: string | null = null;
  try {
    k = await obterContrato(ator, id);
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
  const i = q.impacto;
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

      {q.atividades.length > 0 && (
        <section className="cartao" style={{ marginBottom: 18 }}>
          <h2 className="cartao-titulo">Simular atraso</h2>
          <p className="cartao-sub">Recalcula o caminho crítico com a atividade parada pelos dias informados. Nada é gravado.</p>
          <form method="get" className="obras-busca" style={{ marginTop: 12, padding: 0 }}>
            <div className="campo obras-busca-termo">
              <label htmlFor="sim-atividade">Atividade</label>
              <select id="sim-atividade" name="atividade" className="entrada-texto" defaultValue={sp.atividade ?? ""} required>
                <option value="" disabled>Escolha a atividade</option>
                {q.atividades.map((t) => <option key={t.id} value={t.id}>{t.codigo} · {t.nome}{t.critica ? " (crítica)" : t.folga > 0 ? ` (folga de ${dias(t.folga)})` : ""}</option>)}
              </select>
            </div>
            <div className="campo" style={{ flex: "0 1 150px" }}>
              <label htmlFor="sim-dias">Dias parados</label>
              <input id="sim-dias" name="dias" type="number" min={1} max={3650} className="entrada-texto num" defaultValue={sp.dias ?? ""} required />
            </div>
            <div className="filtros-acoes"><button className="botao botao-neutro">Simular</button></div>
          </form>
          {erroSim && <p className="aviso aviso-erro" style={{ marginTop: 12 }}>{erroSim}</p>}
          {i && (
            <div style={{ marginTop: 14 }}>
              <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta tabela-cabe">
                <tbody>
                  <tr><td>Atividade</td><td className="dir">{i.atividade.codigo} · {i.atividade.nome}</td></tr>
                  <tr><td>Folga da atividade</td><td className="dir num">{i.folgaAntes === 0 ? "Sem folga" : `${dias(i.folgaAntes)}, ${i.folgaConsumida === i.dias ? "suficiente para absorver a parada" : "toda consumida"}`}</td></tr>
                  <tr><td>Entrega prevista hoje</td><td className="dir num">{dataCurta(i.terminoAntes)}</td></tr>
                  <tr className="linha-total"><td>Entrega com a parada</td><td className="dir num">{dataCurta(i.terminoDepois)}{i.atrasoDias > 0 ? ` · atraso de ${dias(i.atrasoDias)}` : " · sem atraso"}</td></tr>
                </tbody>
              </table></div>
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
        <section className="cartao" style={{ marginBottom: 18 }}>
          <h2 className="cartao-titulo">Pedir prorrogação</h2>
          <FormAcao acao={acaoSolicitarPrazo.bind(null, id)} className="grade-form" style={{ marginTop: 12 }} limpar>
            {i && i.atrasoDias > 0 && <input type="hidden" name="atividadeId" value={i.atividade.id} />}
            {i && i.atrasoDias > 0 && <input type="hidden" name="diasParados" value={i.dias} />}
            <div className="campo c3"><label htmlFor="pp-dias">Dias solicitados</label>
              <input id="pp-dias" name="diasSolicitados" type="number" min={1} max={3650} className="entrada-texto num" defaultValue={i && i.atrasoDias > 0 ? i.atrasoCorridos : ""} required /></div>
            <div className="campo c12"><label htmlFor="pp-just">Justificativa</label>
              <textarea id="pp-just" name="justificativa" className="entrada-texto" rows={3} required
                defaultValue={i && i.atrasoDias > 0 ? `Parada de ${dias(i.dias)} na atividade ${i.atividade.codigo} ${i.atividade.nome}. A entrega passa de ${dataCurta(i.terminoAntes)} para ${dataCurta(i.terminoDepois)}.` : ""} /></div>
            <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…">Registrar pedido</BotaoEnviar></div>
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
              <p className="cartao-sub">{p.solicitante} · {dataHora(p.criadoEm)}{p.atividadeCodigo ? ` · atividade ${p.atividadeCodigo} ${p.atividadeNome}${p.diasParados ? `, ${dias(p.diasParados)} parados` : ""}` : ""}</p>
              <p style={{ marginTop: 8, whiteSpace: "pre-line" }}>{p.justificativa}</p>
              {p.parecer && <p style={{ marginTop: 8 }}><b>Parecer:</b> {p.parecer}<br /><span className="fraco">{p.decididoPor} · {p.decididoEm && dataHora(p.decididoEm)}</span></p>}
              {p.situacao === "em_analise" && decide && (
                <FormAcao acao={acaoDecidirPrazo.bind(null, id, p.id)} className="grade-form" style={{ marginTop: 12 }}>
                  <div className="campo c3"><label htmlFor={`d-${p.id}`}>Decisão</label>
                    <select id={`d-${p.id}`} name="decisao" className="entrada-texto" defaultValue="deferir"><option value="deferir">Deferir</option><option value="indeferir">Indeferir</option></select></div>
                  <div className="campo c3"><label htmlFor={`c-${p.id}`}>Dias concedidos</label>
                    <input id={`c-${p.id}`} name="diasConcedidos" type="number" min={1} max={p.diasSolicitados} className="entrada-texto num" defaultValue={p.diasSolicitados} /></div>
                  <div className="campo c6"><label htmlFor={`p-${p.id}`}>Parecer</label><input id={`p-${p.id}`} name="parecer" className="entrada-texto" required /></div>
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
