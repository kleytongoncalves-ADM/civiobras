import Link from "@/componentes/Ligacao";
import type { Metadata } from "next";
import { FileSpreadsheet } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { numero, quantidade, unidadeMedida } from "@/lib/formato";
import { JORNADA, prazoEstimado, prazoRecomendado } from "@/servicos/prazo-estimado";
import { Dica } from "@/componentes/Dica";
import { acaoAplicarPrazo, acaoPrazoEstimado, acaoSequenciaUsual } from "../../acoes";
import { carregarOrcamento } from "../carregar";

export const metadata: Metadata = { title: "Prazo estimado" };

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;
const periodo = (n: number, u: "semana" | "mes") => `${n} ${u === "mes" ? (n === 1 ? "mês" : "meses") : n === 1 ? "semana" : "semanas"}`;
const rotuloJanela = (de: number, ate: number, u: "semana" | "mes") =>
  de === ate ? `${u === "mes" ? "Mês" : "Semana"} ${de}` : `${u === "mes" ? "Meses" : "Semanas"} ${de} a ${ate}`;

export default async function PrazoEstimado({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, editavel } = await carregarOrcamento(id);
  const p = await prazoEstimado(ator, id);
  const edita = editavel;
  const temServico = p.etapas.some((e) => e.linhas.length);
  const rec = prazoRecomendado(p.etapas, p.temDependencias, p.diasDaSequencia, p.unidade);

  if (!temServico) return <div className="cartao vazio"><b>Sem serviços</b>Inclua os serviços para estimar o prazo.</div>;

  return (
    <div className="grade">
      <section className="cartao">
        <h2 className="cartao-titulo">Prazo estimado dos serviços</h2>
        <p className="cartao-sub" style={{ marginTop: 6 }}>
          O prazo da obra é o do cronograma do orçamento. Os serviços de uma etapa correm juntos dentro do período dela, por isso as durações não se somam:
          a conta abaixo confere se cada serviço cabe no período da etapa. Duração = horas do ofício principal ÷ (pessoas × {JORNADA} h por dia), mais a espera técnica.
        </p>
        <p className="cartao-sub">Para simular outro prazo, ajuste os períodos no <Link className="botao-texto" href={`/orcamentos/${id}/cronograma`}>cronograma do orçamento</Link>. A equipe por ofício é estimada para cada serviço, considerando o tempo disponível e a espera técnica registrada.</p>
        <div className="indicadores" style={{ marginTop: 14 }}>
          <div className="indicador indicador-recomendado"><span>Prazo recomendado <Dica texto={rec.criterio === "sequencia" ? "Caminho crítico da sequência das etapas, com as equipes sugeridas para cada serviço." : "Etapas uma depois da outra, com as equipes sugeridas. Informe as dependências abaixo para sobrepor etapas e encurtar o prazo."} /></span><b className="num">{rec.dias > 0 ? periodo(rec.periodos, p.unidade) : "Sem base"}</b><small>{rec.dias > 0 ? <>{dias(rec.dias)} de trabalho{rec.criterio === "em_ordem" ? ", etapas em sequência" : ", pela sequência informada"}{p.semDuracao > 0 ? `, sem contar ${p.semDuracao} sem duração` : ""}</> : p.semDuracao > 0 ? "informe a duração dos serviços abaixo" : "só há itens medidos por tempo, que seguem o prazo da obra"}</small></div>
          <div className="indicador indicador-destaque"><span>Prazo da obra</span><b className="num">{periodo(p.periodos, p.unidade)}</b><small>pelo cronograma do orçamento, cerca de {dias(p.diasDoPrazo)} de trabalho</small></div>
          <div className="indicador"><span>Fora do período</span><b className="num">{p.fora}</b><small>{p.fora === 0 ? "todos os serviços cabem no período da etapa" : p.fora === 1 ? "serviço precisa de mais gente ou de mais prazo na etapa" : "serviços precisam de mais gente ou de mais prazo na etapa"}</small></div>
          <div className="indicador"><span>Mão de obra</span><b className="num">{numero(p.horas, 0)} h</b><small>todos os ofícios do orçamento</small></div>
          {p.semDuracao > 0 && <div className="indicador"><span>Sem duração</span><b className="num">{p.semDuracao}</b><small>{p.semDuracao === 1 ? "serviço sem mão de obra em horas" : "serviços sem mão de obra em horas"}; informe a duração</small></div>}
        </div>
      </section>

      {edita && (
        <FormAcao acao={acaoAplicarPrazo.bind(null, id)} className="cartao prazo-aplicar">
          <div className="prazo-texto">
            <h2 className="cartao-titulo">Ajustar o prazo do cronograma</h2>
            <p className="cartao-sub">{rec.dias > 0 ? "O recomendado já vem preenchido. Mude se precisar: " : "Informe o novo prazo: "}as etapas mantêm a mesma curva e a mesma soma na nova grade. A equipe técnica medida por mês acompanha o prazo.</p>
          </div>
          <div className="campo">
            <label htmlFor="periodos-rec">Prazo ({p.unidade === "mes" ? "meses" : "semanas"})</label>
            <input id="periodos-rec" name="periodos" className="entrada-texto num" inputMode="numeric" defaultValue={rec.dias > 0 ? rec.periodos : p.periodos} required />
          </div>
          <BotaoEnviar enviando="Ajustando…">Aplicar ao cronograma</BotaoEnviar>
        </FormAcao>
      )}

      {edita && p.etapas.some((e) => e.linhas.length && e.sugerida) && (
        <FormAcao acao={acaoSequenciaUsual.bind(null, id)} className="aviso aviso-info form-linha" style={{ justifyContent: "space-between" }}>
          <span>{p.etapas.filter((e) => e.linhas.length && e.sugerida).length === 1 ? "1 etapa está" : `${p.etapas.filter((e) => e.linhas.length && e.sugerida).length} etapas estão`} sem dependência. A sequência usual da obra aparece abaixo de cada campo; aplicar preenche só as vazias.</span>
          <BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="Aplicando…">Aplicar a sequência usual</BotaoEnviar>
        </FormAcao>
      )}

      <FormAcao acao={acaoPrazoEstimado.bind(null, id)} className="grade">
        <section className="cartao">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h2 className="cartao-titulo">Sequência das etapas</h2>
            <a href={`/orcamentos/${id}/prazo/excel`} className="botao botao-neutro botao-pequeno"><FileSpreadsheet /> Baixar em Excel</a>
          </div>
          <p className="cartao-sub" style={{ marginTop: 6 }}>
            Informe de quais etapas cada uma depende, pelo número: <b>2</b> começa depois do término da etapa 2; <b>3II+5</b> começa 5 dias depois do início da etapa 3.
            Separe com ponto e vírgula. A duração da etapa é a do serviço mais demorado.
          </p>
          {p.temDependencias && (
            <p className={p.diasDaSequencia > p.diasDoPrazo || p.conflitos ? "aviso aviso-erro" : "aviso aviso-ok"} style={{ marginTop: 10 }}>
              A sequência pede {dias(p.diasDaSequencia)} de trabalho e o cronograma tem cerca de {dias(p.diasDoPrazo)}.
              {p.diasDaSequencia > p.diasDoPrazo ? " Aumente as equipes, sobreponha etapas ou reveja o prazo do cronograma." : ""}
              {p.conflitos > 0 ? ` ${p.conflitos === 1 ? "1 dependência não está respeitada" : `${p.conflitos} dependências não estão respeitadas`} no cronograma.` : ""}
            </p>
          )}
          <div className="rolagem-x" style={{ marginTop: 10 }}>
            <table className="tabela tabela-compacta tabela-sequencia">
              <thead><tr><th>Etapa</th><th className="dir">Duração</th><th>Depende de</th><th className="dir">Início</th><th className="dir">Término</th><th className="dir">Folga</th><th>No cronograma</th></tr></thead>
              <tbody>
                {p.etapas.filter((e) => e.linhas.length).map((e) => (
                  <tr key={e.id}>
                    <td style={{ minWidth: 200 }}><span className="forte">{e.ordem}. {e.nome}</span>{e.critica && <> <span className="etiqueta et-laranja etiqueta-mini">crítica</span></>}</td>
                    <td className="dir num sem-quebra">{e.duracao ? dias(e.duracao) : "—"}</td>
                    <td>{edita
                      ? <input name={`depende_${e.id}`} className="entrada-texto num" style={{ width: 130 }} defaultValue={e.dependeDe} placeholder="nenhuma" aria-label={`Etapas de que a etapa ${e.ordem} depende`} />
                      : <span className="num">{e.dependeDe || "—"}</span>}
                      {e.sugerida && <small className="fraco num" style={{ display: "block", marginTop: 2 }}>Usual: {e.sugerida}</small>}</td>
                    <td className="dir num sem-quebra">{e.duracao ? `dia ${e.inicioDia}` : "—"}</td>
                    <td className="dir num sem-quebra">{e.duracao ? `dia ${e.terminoDia}` : "—"}</td>
                    <td className="dir num sem-quebra">{p.temDependencias && e.duracao ? dias(e.folga) : "—"}</td>
                    <td style={{ minWidth: 190 }}>{e.janela.definida ? rotuloJanela(e.janela.de, e.janela.ate, p.unidade) : <span className="fraco">Sem distribuição</span>}
                      {e.conflitos.map((x) => <span key={x} className="etiqueta et-vermelha etiqueta-mini" style={{ display: "block", marginTop: 4, whiteSpace: "normal" }}>{x}</span>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {p.etapas.filter((e) => e.linhas.length).map((e) => (
          <section key={e.id} className="cartao">
            <h2 className="cartao-titulo">{e.ordem}. {e.nome}</h2>
            <p className="cartao-sub num" style={{ marginTop: 4 }}>
              {e.janela.definida ? `${rotuloJanela(e.janela.de, e.janela.ate, p.unidade)} do cronograma` : "Etapa sem distribuição no cronograma; vale o prazo inteiro"} · {dias(e.janela.dias)} de trabalho
              {e.fora > 0 && <span className="etiqueta et-vermelha etiqueta-mini" style={{ marginLeft: 8 }}>{e.fora} fora do período</span>}
            </p>
            <div className="rolagem-x" style={{ marginTop: 10 }}>
              <table className="tabela tabela-compacta">
                <thead><tr><th>Serviço</th><th className="dir">Quantidade</th><th>Equipe por ofício</th><th className="dir">Horas</th><th className="dir">Pessoas</th><th className="dir">Espera (dias)</th><th className="dir">Duração informada</th><th className="dir">Duração</th></tr></thead>
                <tbody>
                  {e.linhas.map((l) => (
                    <tr key={l.itemId}>
                      <td style={{ minWidth: 240 }}><span className="forte num">{l.numero}</span> {l.descricao}</td>
                      <td className="dir num sem-quebra">{quantidade(l.quantidade)} {unidadeMedida(l.unidade)}</td>
                      <td style={{ minWidth: 150 }}>{l.oficio
                        ? <>{l.oficio.replace(/ COM ENCARGOS COMPLEMENTARES/i, "")}<br /><span className="fraco num">{numero(l.coeficiente, 4)} h por {unidadeMedida(l.unidade)}</span>
                          <details><summary>Ver profissionais</summary><ul>{l.oficios.map((f) => <li key={f.nome}>{f.nome.replace(/ COM ENCARGOS COMPLEMENTARES/i, "")} · {numero(f.horas, 1)} h{f.pessoas ? ` · ${f.pessoas} ${f.pessoas === 1 ? "pessoa" : "pessoas"}` : ""}</li>)}</ul></details></>
                        : <span className="fraco">{l.origem === "acompanha_prazo" ? "Medido por tempo" : "Sem mão de obra em horas"}</span>}</td>
                      <td className="dir num">{l.horas ? numero(l.horas, 1) : "—"}</td>
                      <td className="dir">{edita
                        ? <input name={`equipe_${l.itemId}`} className="entrada-texto num" inputMode="numeric" style={{ width: 64, textAlign: "right" }} defaultValue={l.equipeSalva ? l.equipe : ""} placeholder={l.horas ? String(l.equipe) : ""} aria-label={`Pessoas no serviço ${l.numero}`} disabled={!l.horas} />
                        : <span className="num">{l.horas ? l.equipe : "—"}</span>}</td>
                      <td className="dir">{edita
                        ? <input name={`espera_${l.itemId}`} className="entrada-texto num" inputMode="numeric" style={{ width: 64, textAlign: "right" }} defaultValue={l.esperaDias || ""} placeholder="0" aria-label={`Espera técnica do serviço ${l.numero}`} />
                        : <span className="num">{l.esperaDias || "—"}</span>}</td>
                      <td className="dir">{edita
                        ? <input name={`informada_${l.itemId}`} className="entrada-texto num" inputMode="numeric" style={{ width: 72, textAlign: "right" }} defaultValue={l.duracaoInformada ?? ""} aria-label={`Duração informada do serviço ${l.numero}`} />
                        : <span className="num">{l.duracaoInformada ?? "—"}</span>}</td>
                      <td className="dir num forte sem-quebra">{l.dias != null ? dias(l.dias) : l.origem === "acompanha_prazo" ? <span className="fraco" style={{ fontWeight: 500 }}>todo o prazo</span> : <span className="fraco">Informe</span>}
                        {l.origem === "informada" && <><br /><span className="fraco" style={{ fontWeight: 500 }}>informada</span></>}
                        {l.cabe === false && <><br /><span className="etiqueta et-vermelha etiqueta-mini">{l.equipeParaCaber ? `cabe com ${l.equipeParaCaber} pessoas` : "passa do período da etapa"}</span></>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        {edita && <div className="rodape-form"><BotaoEnviar enviando="Salvando…">Salvar premissas</BotaoEnviar></div>}
      </FormAcao>
    </div>
  );
}
