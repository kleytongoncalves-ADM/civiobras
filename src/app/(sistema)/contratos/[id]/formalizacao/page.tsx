import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, RotateCcw } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import Link from "@/componentes/Ligacao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora, moeda, quantidade, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { conferenciaDoContrato } from "@/servicos/contratacoes";
import { obterContrato, ROTULO_ORIGEM, rotuloContrato } from "@/servicos/contratos";
import { reunioesDoContrato } from "@/servicos/formalizacao";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { acaoJustificarDiferencas, acaoPendenciaDaReuniao, acaoResolverPendencia, acaoReuniao } from "../../acoes";

export const metadata: Metadata = { title: "Formalização do contrato" };

const dias = (n: number | null) => (n ? `${n} dias` : "—");

export default async function Formalizacao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  let k, conf, reunioes;
  try {
    k = await obterContrato(ator, id);
    [conf, reunioes] = await Promise.all([conferenciaDoContrato(ator, id), reunioesDoContrato(ator, id)]);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const edita = pode(ator, "contrato.editar");
  const rascunho = k.situacao === "rascunho";
  const temProposta = conf.totalProposta != null;
  const etapas = [...new Set(conf.linhas.map((l) => l.etapa))];
  const colunas = temProposta ? 9 : 7;

  return (
    <>
      <div className="cabecalho nao-imprimir">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/contratos">Contratos</Link><span>/</span>
            <Link href={`/contratos/${id}`} className="num">{rotuloContrato(k)}</Link>
          </div>
          <h1 className="titulo">Formalização do contrato</h1>
          <p className="subtitulo">Conferência entre o orçamento, a proposta aceita e o contrato, e a reunião de formalização.</p>
        </div>
        <div className="barra-acoes">
          <Link href={`/contratos/${id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        </div>
      </div>

      <div className="indicadores">
        <div className="indicador"><span>Orçamento de referência</span><b className="num">{moeda(conf.totalOrcamento)}</b><small className="num">Prazo previsto da obra: {dias(conf.prazoObra)}</small></div>
        <div className="indicador"><span>Proposta aceita</span><b className="num">{temProposta ? moeda(conf.totalProposta) : "—"}</b>
          <small>{temProposta ? <>{conf.empresaProposta} · <span className="num">{dias(conf.prazoProposta)}</span></> : "Contrato cadastrado direto do orçamento"}</small></div>
        <div className="indicador indicador-destaque"><span>Contrato</span><b className="num">{moeda(conf.totalContrato)}</b><small className="num">Prazo de execução: {dias(conf.prazoContrato)}</small></div>
        <div className="indicador"><span>Origem</span><b>{ROTULO_ORIGEM[conf.origem]}</b>
          {conf.contratacaoId && <small><Link href={`/orcamentos/${k.orcamentoId}/contratacao`}>Registro {String(conf.contratacaoNumero).padStart(3, "0")}</Link></small>}</div>
      </div>

      <section className="cartao" style={{ marginBottom: 18 }}>
        <h2 className="cartao-titulo">Diferenças</h2>
        {conf.diferencas.length === 0 ? <p className="cartao-sub">Quantidades, preços e prazo do contrato conferem com {temProposta ? "a proposta aceita" : "o orçamento"}.</p> : (
          <>
            <ul className="lista-simples">{conf.diferencas.map((d) => <li key={d}>{d}</li>)}</ul>
            {rascunho && edita ? (
              <FormAcao acao={acaoJustificarDiferencas.bind(null, id)} className="grade-form" style={{ marginTop: 12 }}>
                <div className="campo c12"><label htmlFor="justificativa">Justificativa das diferenças</label>
                  <textarea id="justificativa" name="justificativa" rows={2} className="entrada-texto" defaultValue={conf.justificativa ?? ""} required /></div>
                <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Salvando…">Salvar justificativa</BotaoEnviar></div>
              </FormAcao>
            ) : <p style={{ marginTop: 10 }}><b>Justificativa:</b> {conf.justificativa ?? "não registrada"}</p>}
          </>
        )}
      </section>

      <h2 className="cartao-titulo nao-imprimir" style={{ marginBottom: 10 }}>Reunião de formalização</h2>
      {edita && (
        <details className="detalhe-acao nao-imprimir" style={{ marginBottom: 12 }} open={reunioes.length === 0 && rascunho}>
          <summary>Registrar reunião</summary>
          <FormAcao acao={acaoReuniao.bind(null, id, null)} className="grade-form" style={{ marginTop: 12 }} limpar rascunho={`reuniao:${id}`}>
            <div className="campo c3"><label htmlFor="r-data">Data</label><input id="r-data" name="data" type="date" className="entrada-texto" required /></div>
            <div className="campo c9"><label htmlFor="r-local">Local</label><input id="r-local" name="local" className="entrada-texto" /></div>
            <div className="campo c12"><label htmlFor="r-part">Participantes</label><textarea id="r-part" name="participantes" rows={2} className="entrada-texto" required placeholder="Nome e função, um por linha" /></div>
            <div className="campo c6"><label htmlFor="r-pauta">Pauta</label><textarea id="r-pauta" name="pauta" rows={3} className="entrada-texto" /></div>
            <div className="campo c6"><label htmlFor="r-ata">Ata</label><textarea id="r-ata" name="ata" rows={3} className="entrada-texto" /></div>
            <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…">Registrar reunião</BotaoEnviar></div>
          </FormAcao>
        </details>
      )}
      {reunioes.length === 0 ? <div className="cartao vazio nao-imprimir"><b>Nenhuma reunião registrada</b><span>A reunião é opcional. Use para registrar participantes, ata e pendências antes do início.{k.contratacaoId && pode(ator, "orcamento.ver") ? <> A data com o fornecedor é marcada em <Link href={`/orcamentos/${k.orcamentoId}/contratacao#reuniao`} className="botao-texto">Contratação</Link>.</> : null}</span></div> : (
        <div className="grade">
          {reunioes.map((r) => (
            <section key={r.id} className="cartao">
              <h3 className="cartao-titulo">Reunião de {dataCurta(r.data)}{r.local ? ` · ${r.local}` : ""}</h3>
              <p className="cartao-sub">Registrada por {r.registradaPor ?? "—"}</p>
              <dl className="dados" style={{ marginTop: 10 }}>
                <div><dt>Participantes</dt><dd style={{ whiteSpace: "pre-line" }}>{r.participantes}</dd></div>
                {r.pauta && <div><dt>Pauta</dt><dd style={{ whiteSpace: "pre-line" }}>{r.pauta}</dd></div>}
                {r.ata && <div><dt>Ata</dt><dd style={{ whiteSpace: "pre-line" }}>{r.ata}</dd></div>}
              </dl>
              <h4 className="cartao-titulo" style={{ fontSize: 14, margin: "14px 0 6px" }}>Pendências</h4>
              {r.pendencias.length === 0 ? <p className="cartao-sub">Nenhuma pendência.</p> : (
                <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta tabela-cabe">
                  <thead><tr><th>Pendência</th><th>Responsável</th><th>Prazo</th><th>Situação</th>{edita && <th className="nao-imprimir" />}</tr></thead>
                  <tbody>
                    {r.pendencias.map((p) => (
                      <tr key={p.id}>
                        <td>{p.descricao}</td><td>{p.responsavel ?? "—"}</td><td className="num">{p.prazo ? dataCurta(p.prazo) : "—"}</td>
                        <td>{p.resolvidaEm ? <span className="etiqueta et-verde">Resolvida</span> : <span className="etiqueta et-laranja">Aberta</span>}
                          {p.resolvidaEm && <><br /><span className="fraco">{p.resolvidaPor} · {dataHora(p.resolvidaEm)}</span></>}</td>
                        {edita && (
                          <td className="dir nao-imprimir">
                            <FormAcao acao={acaoResolverPendencia.bind(null, id, p.id, !p.resolvidaEm)} mostrarOk={false}>
                              <BotaoEnviar className="botao botao-texto" enviando="…">{p.resolvidaEm ? <><RotateCcw /> Reabrir</> : <><Check /> Resolver</>}</BotaoEnviar>
                            </FormAcao>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              )}
              {edita && (
                <FormAcao acao={acaoPendenciaDaReuniao.bind(null, id, r.id)} className="grade-form nao-imprimir" style={{ marginTop: 12 }} limpar mostrarOk={false}>
                  <div className="campo c6"><label htmlFor={`pd-${r.id}`}>Nova pendência</label><input id={`pd-${r.id}`} name="descricao" className="entrada-texto" required /></div>
                  <div className="campo c3"><label htmlFor={`pr-${r.id}`}>Responsável</label><input id={`pr-${r.id}`} name="responsavel" className="entrada-texto" /></div>
                  <div className="campo c3"><label htmlFor={`pz-${r.id}`}>Prazo</label><input id={`pz-${r.id}`} name="prazo" type="date" className="entrada-texto" /></div>
                  <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Incluindo…">Incluir pendência</BotaoEnviar></div>
                </FormAcao>
              )}
            </section>
          ))}
        </div>
      )}
      <details className="cartao" style={{ marginTop: 18 }} open={conf.linhas.some((l) => l.difere)}>
        <summary className="cartao-titulo" style={{ cursor: "pointer" }}>Conferência item a item ({conf.linhas.length} itens)</summary>
        <div className="rolagem-x" tabIndex={0} style={{ marginTop: 10 }}><table className="tabela tabela-compacta conf">
          <thead>
            <tr><th rowSpan={2}>Item</th><th rowSpan={2}>Serviço</th><th colSpan={3} className="conf-grupo">Orçamento de referência</th>
              {temProposta && <th colSpan={2} className="conf-grupo">Proposta aceita</th>}<th colSpan={2} className="conf-grupo">Contrato</th></tr>
            <tr><th className="dir conf-inicio">Quantidade</th><th className="dir">Preço</th><th className="dir">Total</th>
              {temProposta && <><th className="dir conf-inicio">Preço</th><th className="dir">Total</th></>}
              <th className="dir conf-inicio">Preço</th><th className="dir">Total</th></tr>
          </thead>
          {etapas.map((e) => (
            <tbody key={e}>
              <tr className="linha-grupo"><td colSpan={colunas}><b>{e}</b></td></tr>
              {conf.linhas.filter((l) => l.etapa === e).map((l) => (
                <tr key={l.numero} className={l.difere ? "conf-difere" : undefined}>
                  <td className="num">{l.numero}</td><td>{l.descricao}</td>
                  <td className="dir num conf-inicio">{quantidade(l.quantidadeOrcamento)} {unidadeMedida(l.unidade)}</td><td className="dir num">{moeda(l.precoOrcamento)}</td><td className="dir num">{moeda(l.totalOrcamento)}</td>
                  {temProposta && <><td className="dir num conf-inicio">{moeda(l.precoProposta)}</td><td className="dir num">{moeda(l.totalProposta)}</td></>}
                  <td className="dir num conf-inicio">{l.precoContrato ? moeda(l.precoContrato) : "Fora do contrato"}</td><td className="dir num">{l.totalContrato ? moeda(l.totalContrato) : "—"}</td>
                </tr>
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr className="linha-total"><td colSpan={4}>Total</td><td className="dir num">{moeda(conf.totalOrcamento)}</td>
              {temProposta && <><td /><td className="dir num">{moeda(conf.totalProposta)}</td></>}
              <td /><td className="dir num">{moeda(conf.totalContrato)}</td></tr>
          </tfoot>
        </table></div>
      </details>
    </>
  );
}
