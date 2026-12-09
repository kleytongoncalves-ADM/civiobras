import Link from "@/componentes/Ligacao";
import { FileText, Plus } from "lucide-react";
import { EtiquetaAditivo } from "@/componentes/Etiquetas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, dataHora, moeda, percentual } from "@/lib/formato";
import { fundamentosDoAditivo, ROTULO_RERRATIFICACAO, ROTULO_REVISAO, rotuloAditivo, rotuloRevisao, type Alteracoes as Dados, type Rerratificacao } from "@/servicos/aditivos";
import { INDICES } from "@/servicos/contratos";
import { aplicacaoDoContrato } from "@/servicos/fundamentos";
import { VerFundamento } from "@/componentes/VerFundamento";
import { acaoDecidirRerratificacao, acaoNovoAditivo, acaoRerratificacao, acaoRevisao } from "../../aditivos/acoes";
import { OQueAconteceu } from "./OQueAconteceu";
import type { BaseReoneracao } from "@/servicos/reoneracao";

const hojeSp = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

function Medidor({ rotulo, usado, limite, valor, saldo }: { rotulo: string; usado: number; limite: number; valor: string; saldo: string }) {
  const pct = limite > 0 ? Math.min(100, (usado / limite) * 100) : 0;
  return (
    <div className="medidor-limite">
      <div className="medidor-topo"><span>{rotulo}</span><b className="num">{percentual(usado, 2)} de {limite}%</b></div>
      <div className={`trilho-progresso${pct >= 90 ? " trilho-alerta" : ""}`} aria-hidden><i style={{ width: `${pct}%` }} /></div>
      <small className="num">{moeda(valor)} usados · disponível {moeda(saldo)}</small>
    </div>
  );
}

export function Alteracoes({ d, rerratificacoes = [], podeDecidir = false, reoneracao = null }: {
  d: Dados; rerratificacoes?: Rerratificacao[]; podeDecidir?: boolean; reoneracao?: BaseReoneracao | null;
}) {
  const k = d.contrato;
  const aberto = d.aditivos.find((a) => a.situacao === "rascunho");
  const pode = k.situacao !== "rascunho" && d.podeElaborarRerratificacao;
  return (
    <section className="cartao surgir" id="aditivos" style={{ minWidth: 0 }}>
      <div className="barra-acoes">
        <h2 className="cartao-titulo">Alterações do contrato</h2>
        <span className="cartao-sub" style={{ marginLeft: "auto" }}>{d.limiteLegal ? "Base dos limites" : "Base dos percentuais"}: valor inicial atualizado {moeda(d.base)}</span>
      </div>

      <div className="limites-aditivo">
        {d.limiteLegal ? <>
          <Medidor rotulo="Acréscimos" usado={d.acrescimoPct} limite={d.limiteAcrescimoPct} valor={k.acrescimos} saldo={d.saldoAcrescimo} />
          <Medidor rotulo="Supressões" usado={d.supressaoPct} limite={25} valor={k.supressoes} saldo={d.saldoSupressao} />
        </> : <>
          <div className="medidor-limite"><div className="medidor-topo"><span>Acréscimos</span><b className="num">{percentual(d.acrescimoPct, 2)}</b></div><small className="num">{moeda(k.acrescimos)} · sem limite legal (setor privado)</small></div>
          <div className="medidor-limite"><div className="medidor-topo"><span>Supressões</span><b className="num">{percentual(d.supressaoPct, 2)}</b></div><small className="num">{moeda(k.supressoes)} · sem limite legal (setor privado)</small></div>
        </>}
        <div className="medidor-limite">
          <div className="medidor-topo"><span>Reajuste acumulado</span><b className="num">{percentual(d.reajustePct, 2)}</b></div>
          <small className="num">
            {k.regime === "direta" ? "Execução direta, sem reajuste" : d.proximoReajuste ? `Próximo reajuste a partir de ${dataCurta(d.proximoReajuste)}` : "Sem data-base"}
            {k.indiceReajuste ? ` · ${k.indiceReajuste}` : ""}
          </small>
        </div>
      </div>

      {k.situacao !== "rascunho" && (
        <OQueAconteceu
          aplicacao={aplicacaoDoContrato(k.natureza)}
          acaoAditivo={acaoNovoAditivo.bind(null, k.id)}
          aditivoAberto={aberto ? { href: `/aditivos/${aberto.id}`, rotulo: rotuloAditivo(aberto) } : null}
          fundamentos={fundamentosDoAditivo(k.natureza)}
          prazoHref={`/contratos/${k.id}/prazo`}
          podeElaborar={d.podeElaborar}
          podeReajustar={d.podeRegistrarRevisao}
          hoje={hojeSp()}
          reoneracao={reoneracao}
          reajuste={
            <FormAcao acao={acaoRevisao.bind(null, k.id)} className="grade-form" limpar confirmar="Registrar o reajuste por apostila? Os preços do contrato passam a valer com o novo índice a partir da data informada.">
              <input type="hidden" name="tipo" value="reajuste" />
              <div className="campo c6"><label htmlFor="rj-ind">Índice</label>
                <input id="rj-ind" name="indice" className="entrada-texto" list="indices" required defaultValue={k.indiceReajuste ?? "INCC-DI"} />
                <datalist id="indices">{INDICES.map((i) => <option key={i} value={i} />)}</datalist>
              </div>
              <div className="campo c6"><label htmlFor="rj-ini">Novos preços a partir de</label><input id="rj-ini" name="inicio" type="date" className="entrada-texto" required defaultValue={d.proximoReajuste ?? ""} /></div>
              <div className="campo c6"><label htmlFor="rj-base">Número-índice da data-base</label><input id="rj-base" name="indiceBase" className="entrada-texto num" inputMode="decimal" required /></div>
              <div className="campo c6"><label htmlFor="rj-atual">Número-índice atual</label><input id="rj-atual" name="indiceAtual" className="entrada-texto num" inputMode="decimal" required /></div>
              <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><Plus /> Registrar reajuste por apostila</BotaoEnviar></div>
            </FormAcao>
          }
          rerratificacao={pode ? <a href="#rerratificacoes" className="botao botao-neutro">Registrar rerratificação</a> : null}
        />
      )}

      <h3 className="subtitulo-secao">Termos aditivos</h3>
      {d.aditivos.length === 0 ? <p className="cartao-sub">Nenhum aditivo.</p> : (
        <div className="tabela-caixa">
          <table className="tabela tabela-compacta">
            <thead><tr><th>Termo</th><th>Objeto</th><th>Situação</th><th className="dir">Acréscimo</th><th className="dir">Supressão</th><th className="dir">Prazo</th><th className="dir">Preços</th><th>Nova vigência</th><th>Assinatura</th></tr></thead>
            <tbody>
              {d.aditivos.map((a) => (
                <tr key={a.id} className={a.situacao === "cancelado" ? "linha-apagada" : ""}>
                  <td><Link href={`/aditivos/${a.id}`} className="forte sem-quebra">{rotuloAditivo(a)}</Link></td>
                  <td>{a.objeto}</td>
                  <td><EtiquetaAditivo situacao={a.situacao} /></td>
                  <td className="dir num">{Number(a.acrescimo) ? moeda(a.acrescimo) : "—"}</td>
                  <td className="dir num">{Number(a.supressao) ? moeda(a.supressao) : "—"}</td>
                  <td className="dir num">{a.prazoDias ? `+${a.prazoDias} dias` : "—"}</td>
                  <td className="dir num">{a.reequilibrioPercentual ? <span title="Reequilíbrio econômico-financeiro">{percentual(a.reequilibrioPercentual, 4)}</span> : "—"}</td>
                  <td className="num">{dataCurta(a.novaVigencia)}</td>
                  <td className="num">{dataCurta(a.dataAssinatura)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="subtitulo-secao">Revisões de preço</h3>
      <p className="cartao-sub">Reajuste previsto no contrato é registrado por apostila. Reequilíbrio econômico-financeiro vem do termo aditivo que o formalizou.</p>
      {d.revisoes.length === 0 ? <p className="cartao-sub">Nenhuma revisão de preço.</p> : (
        <div className="tabela-caixa">
          <table className="tabela tabela-compacta">
            <thead><tr><th>Instrumento</th><th>Tipo</th><th>Base de cálculo</th><th className="dir">Percentual</th><th>Início</th><th className="dir">Acumulado</th><th className="dir">Impacto no saldo</th><th /></tr></thead>
            <tbody>
              {d.revisoes.map((r) => {
                const legado = r.tipo === "reequilibrio" && r.instrumento === "apostila";
                return (
                  <tr key={r.id} className={legado ? "instrumento-legado" : undefined}>
                    <td className="forte sem-quebra">{rotuloRevisao(r)}</td>
                    <td>{ROTULO_REVISAO[r.tipo]}{legado && <><br /><span className="etiqueta etiqueta-mini et-laranja" title="Registrado como apostila antes da correção. O reequilíbrio é formalizado por termo aditivo.">Formalizar por termo aditivo</span></>}</td>
                    <td>{r.tipo === "reajuste" ? <span className="num">{r.indice}: {Number(r.indiceBase).toLocaleString("pt-BR")} → {Number(r.indiceAtual).toLocaleString("pt-BR")}</span> : r.documento}</td>
                    <td className="dir num">{percentual(r.percentual, 4)}</td>
                    <td className="num">{dataCurta(r.inicio)}</td>
                    <td className="dir num">{percentual((Number(r.fatorAcumulado) - 1) * 100, 4)}</td>
                    <td className="dir num">{moeda(r.valorImpacto)}</td>
                    <td>{r.aditivoId
                      ? <Link href={`/aditivos/${r.aditivoId}/termo`} className="botao botao-neutro botao-pequeno"><FileText /> Termo aditivo</Link>
                      : <Link href={`/apostilamentos/${r.id}`} className="botao botao-neutro botao-pequeno"><FileText /> Apostila</Link>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <VerFundamento ids={["art136", "art124-II-d", "art92-p3", "lei10192"]} rotulo="Ver fundamento: apostila e termo aditivo" />

      <h3 className="subtitulo-secao" id="rerratificacoes">Rerratificações</h3>
      <p className="cartao-sub">Correção de erro material em contrato, aditivo ou apostilamento. Não muda valor, prazo nem quantidade; o texto original fica guardado.</p>
      {rerratificacoes.map((r) => (
        <div key={r.id} className="rerrat">
          <div className="barra-acoes">
            <b>{String(r.numero).padStart(2, "0")}ª rerratificação · {r.documento}</b>
            <span className={`etiqueta ${r.situacao === "aprovada" ? "et-verde" : r.situacao === "recusada" ? "et-vermelha" : "et-azul"}`}>{ROTULO_RERRATIFICACAO[r.situacao]}</span>
          </div>
          <p className="fraco">{r.solicitante} · {dataHora(r.criadoEm)}</p>
          <div className="rerrat-textos">
            <div><small>Onde se lê</small><p>{r.textoOriginal}</p></div>
            <div><small>Leia-se</small><p>{r.textoCorrigido}</p></div>
          </div>
          <p><b>Motivo:</b> {r.motivo}</p>
          {r.pontosRatificados && <p><b>Ficam ratificados:</b> {r.pontosRatificados}</p>}
          {r.tocaValores && <p className="aviso aviso-info" style={{ marginTop: 6 }}><span>A correção altera objeto, valor, prazo ou quantidade. Avalie o instrumento cabível: aditivo ou apostilamento.</span></p>}
          {r.parecer && <p><b>Parecer:</b> {r.parecer} <span className="fraco">· {r.decididoPor}{r.decididoEm ? `, ${dataHora(r.decididoEm)}` : ""}</span></p>}
          {r.situacao === "em_analise" && podeDecidir && (
            <FormAcao acao={acaoDecidirRerratificacao.bind(null, k.id, r.id)} className="form-linha" style={{ marginTop: 8 }}>
              <select name="decisao" className="entrada-texto" style={{ width: "auto" }} aria-label="Decisão" defaultValue={r.tocaValores ? "recusar" : "aprovar"}><option value="aprovar">Aprovar</option><option value="recusar">Recusar</option></select>
              <input name="parecer" className="entrada-texto" placeholder="Parecer" aria-label="Parecer" style={{ flex: 1, minWidth: 160 }} />
              <BotaoEnviar className="botao botao-neutro" enviando="Gravando…">Gravar decisão</BotaoEnviar>
            </FormAcao>
          )}
        </div>
      ))}
      {pode && (
        <details className="detalhe-acao" style={{ marginTop: 12 }}>
          <summary>Registrar rerratificação</summary>
          <FormAcao acao={acaoRerratificacao.bind(null, k.id)} className="grade-form" style={{ marginTop: 10 }} limpar>
            <div className="campo c6"><label htmlFor="rr-doc">Documento corrigido</label><input id="rr-doc" name="documento" className="entrada-texto" required placeholder="Contrato, cláusula 3ª" /></div>
            <div className="campo c6"><label htmlFor="rr-mot">Motivo</label><input id="rr-mot" name="motivo" className="entrada-texto" required placeholder="Erro de digitação no CNPJ" /></div>
            <div className="campo c6"><label htmlFor="rr-orig">Onde se lê</label><textarea id="rr-orig" name="textoOriginal" className="entrada-texto" rows={3} required /></div>
            <div className="campo c6"><label htmlFor="rr-corr">Leia-se</label><textarea id="rr-corr" name="textoCorrigido" className="entrada-texto" rows={3} required /></div>
            <div className="campo c12"><label htmlFor="rr-rat">Pontos ratificados</label><input id="rr-rat" name="pontosRatificados" className="entrada-texto" placeholder="As demais cláusulas permanecem inalteradas" /></div>
            <label className="c12" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" name="tocaValores" /> A correção altera objeto, valor, prazo ou quantidade</label>
            <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><Plus /> Registrar</BotaoEnviar></div>
          </FormAcao>
        </details>
      )}
    </section>
  );
}
