import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { CalendarRange, CircleAlert, CopyPlus, FileSignature, FileSpreadsheet, Lock, Plus, Printer, Save, Trash2, TriangleAlert } from "lucide-react";
import { acompanhamentoDaSemana } from "@/servicos/acompanhamento-semanal";
import { semanaDe } from "@/servicos/avanco-semanal";
import { hoje } from "@/servicos/campo";
import { CurvaSComparada } from "@/componentes/CurvaSComparada";
import { EtiquetaCronograma } from "@/componentes/Etiquetas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { GanttObra } from "./GanttObra";
import { dataCurta, dataHora, moeda, numero, paraCampo, unidadeMedida } from "@/lib/formato";
import { assinaturaDoPlano, recursosDoPlano, cronogramasDaObra, obterCronograma } from "@/servicos/cronogramas";
import { tresCronogramas } from "@/servicos/tres-cronogramas";
import { AcompanhamentoSemanal } from "./AcompanhamentoSemanal";
import { TresCronogramas } from "./TresCronogramas";
import { pode } from "@/servicos/permissoes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";
import { acaoReprogramar, acaoAtividade, acaoAvanco, acaoConfiguracao, acaoCriarCronograma, acaoLinhaBase, acaoNovaAtividade, acaoNovaVersao, acaoRegistrarSemana } from "./acoes";

/** "03/11 a 17/12/2026" quando o ano é o mesmo, para caber no cartão. */
function periodoCurto(ini: string, fim: string) {
  if (!ini || !fim) return "—";
  return ini.slice(0, 4) === fim.slice(0, 4) ? `${dataCurta(ini).slice(0, 5)} a ${dataCurta(fim)}` : `${dataCurta(ini)} a ${dataCurta(fim)}`;
}

export const metadata: Metadata = { title: "Cronograma da obra" };

const pct = (v: number | null | undefined, casas = 1) => (v == null ? "—" : `${numero(v, casas)}%`);

export default async function CronogramaDaObra({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ versao?: string; semana?: string; todas?: string }> }) {
  const { id } = await params;
  const { versao, semana: semanaPedida, todas } = await searchParams;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="cronograma" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "cronograma.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa o cronograma</b></div></>;

  const { lista, semCronograma } = await cronogramasDaObra(ator, id);
  const editar = pode(ator, "cronograma.editar");
  const escolhido = lista.find((c) => c.id === versao) ?? lista.find((c) => c.situacao === "linha_base") ?? lista[0];

  const formCriar = editar && semCronograma.length > 0 && (
    <section className="cartao surgir" id="novo-cronograma">
      <h2 className="cartao-titulo">Novo cronograma</h2>
      <p className="cartao-sub" style={{ marginTop: 4 }}>O sistema cria uma atividade para cada item da planilha do contrato, na ordem das etapas. Depois é só ajustar durações e dependências.</p>
      <FormAcao acao={acaoCriarCronograma.bind(null, id)} className="grade-form" style={{ marginTop: 14 }}>
        <div className="campo c6"><label htmlFor="contratoId">Contrato</label>
          <select id="contratoId" name="contratoId" className="entrada-texto" required>
            {semCronograma.map((k) => <option key={k.id} value={k.id}>{k.rotulo}{k.situacao === "rascunho" ? " (em elaboração)" : ""}</option>)}
          </select>
        </div>
        <div className="campo c2"><label htmlFor="inicio">Início</label><input id="inicio" name="inicio" type="date" className="entrada-texto" /><small className="ajuda">Em branco, usa a ordem de serviço.</small></div>
        <div className="campo c2"><label htmlFor="calendario">Dias</label>
          <select id="calendario" name="calendario" className="entrada-texto" defaultValue="uteis"><option value="uteis">Úteis</option><option value="corridos">Corridos</option></select>
          <small className="ajuda">Úteis pula fins de semana e feriados.</small>
        </div>
        <div className="campo c2"><label htmlFor="unidadePeriodo">Períodos</label>
          <select id="unidadePeriodo" name="unidadePeriodo" className="entrada-texto" defaultValue="semana"><option value="semana">Semanas</option><option value="mes">Meses</option></select>
          <small className="ajuda">Colunas da curva S e do desembolso.</small>
        </div>
        <div className="c12 rodape-form"><BotaoEnviar enviando="Gerando…"><Plus /> Gerar a partir da planilha contratual</BotaoEnviar></div>
      </FormAcao>
    </section>
  );

  if (!escolhido) {
    return (
      <>
        {cab}
        <ComoFunciona area="cronograma" />
        <div className="grade">
          {formCriar || (
            <div className="vazio-guia">
              <CalendarRange aria-hidden="true" />
              <b>Esta obra ainda não tem cronograma</b>
              <span>O cronograma é gerado a partir da planilha de um contrato. Primeiro cadastre o contrato da obra a partir do orçamento aprovado.</span>
              <Link href={`/obras/${id}/contrato`} className="botao botao-neutro">Ir para o contrato</Link>
            </div>
          )}
        </div>
      </>
    );
  }

  // Na linha de base, a página mostra a semana escolhida: a atual, com os números de hoje, ou uma semana passada, como estava no domingo dela.
  const semana = semanaDe(semanaPedida, hoje());
  const c = await obterCronograma(ator, escolhido.id, escolhido.situacao === "linha_base" ? semana.referencia : undefined);
  const tres = await tresCronogramas(ator, c, lista).catch(() => null);
  const rascunho = c.situacao === "rascunho";
  const base = c.situacao === "linha_base";
  const acompanhamento = base ? await acompanhamentoDaSemana(ator, c, semana) : null;
  const naData = c.referencia === c.hoje ? "hoje" : `em ${dataCurta(c.referencia).slice(0, 5)}`;
  const podeEditar = rascunho && editar;
  const assinatura = assinaturaDoPlano(c);
  const rascunhoAtual = lista.find(v => v.situacao === "rascunho");
  const estoura = c.fimContrato && c.termino > c.fimContrato;
  const totalItens = c.itensContrato.reduce((s, i) => s + Number(i.total), 0);
  const distribuidoPct = totalItens ? c.itensContrato.reduce((s, i) => s + Number(i.total) * Math.min(100, i.distribuido), 0) / totalItens : 100;
  const ultimosAvancos = c.atividades.flatMap((a) => a.avancos.map((v) => ({ ...v, codigo: a.codigo, nome: a.nome, unidade: a.itemUnidade }))).sort((x, y) => (x.data < y.data ? 1 : -1)).slice(0, 8);

  return (
    <>
      {cab}
      <ComoFunciona area="cronograma" />
      <div className="grade cr-obra">
        <div className="barra-acoes">
          <div className="chips">
            {lista.map((v) => (
              <Link key={v.id} href={`/obras/${id}/cronograma?versao=${v.id}`} className={`chip ${v.id === c.id ? "chip-ativo" : ""}`}>
                Versão {v.versao} <small>{v.situacao === "linha_base" ? "linha de base" : v.situacao === "rascunho" ? "em elaboração" : "substituída"}</small>
              </Link>
            ))}
          </div>
          <div className="barra-acoes" style={{ marginLeft: "auto" }}>
            {pode(ator, "contrato.ver") && <Link href={`/contratos/${c.contratoId}`} className="botao botao-neutro"><FileSignature /> Contrato {c.contratoNumero}</Link>}
            <Link href={`/obras/${id}/cronograma/relatorio?versao=${c.id}`} className="botao botao-neutro"><Printer /> Imprimir</Link>
            <a href={`/obras/${id}/cronograma/excel?versao=${c.id}`} className="botao botao-neutro"><FileSpreadsheet /> Excel</a>
            {rascunho && pode(ator, "cronograma.linha_base") && (
              <FormAcao acao={acaoLinhaBase.bind(null, id, c.id)} confirmar="Gravar a linha de base? Depois dela, o cronograma só muda por nova versão." mostrarOk={false}>
                <BotaoEnviar enviando="Gravando…" className="botao botao-primario"><Lock /> Gravar linha de base</BotaoEnviar>
              </FormAcao>
            )}
          </div>
        </div>

        <details className="go-indicadores"><summary>Prazo e desempenho · {periodoCurto(c.inicio, c.termino)} · {c.criticas} atividades críticas</summary>
        <div className="indicadores">
          <div className="indicador surgir" style={{ "--i": 0 } as React.CSSProperties}>
            <span>Início e término</span><b className="num indicador-periodo">{periodoCurto(c.inicio, c.termino)}</b>
            <small className="num">{c.calendario === "uteis" ? `${c.prazoDias} dias úteis · ${c.diasCorridos} dias corridos` : `${c.diasCorridos} dias corridos`}</small>
          </div>
          <div className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}>
            <span>Caminho crítico</span><b className="num">{c.criticas} de {c.atividades.length}</b><small>atividades sem folga</small>
          </div>
          <div className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties}>
            <span>Avanço físico {naData}</span><b className="num">{base ? pct(c.indicadores.realizadoPct) : "—"}</b>
            <small className="num">{base ? `previsto ${pct(c.indicadores.previstoPct)}` : "após a linha de base"}</small>
          </div>
          <div className={`indicador surgir ${base && c.indicadores.idp != null && c.indicadores.idp < 0.95 ? "" : "indicador-destaque"}`} style={{ "--i": 3 } as React.CSSProperties}>
            <span>Desempenho de prazo (IDP)</span><b className="num">{base && c.indicadores.idp != null ? numero(c.indicadores.idp, 2) : "—"}</b>
            <small>{base ? (c.indicadores.idp == null ? "obra não iniciada" : c.indicadores.idp >= 1 ? "no prazo ou adiantada" : c.indicadores.idp >= 0.95 ? "atraso leve" : "atrasada") : "após a linha de base"}{base && c.atrasadas > 0 ? ` · ${c.atrasadas} atividade${c.atrasadas > 1 ? "s" : ""} atrasada${c.atrasadas > 1 ? "s" : ""}` : ""}</small>
          </div>
        </div>

        </details>
        {c.pendencias.length > 0 && <div className="aviso aviso-info"><CircleAlert /><span>Para gravar a linha de base: {c.pendencias.join(" ")}</span></div>}
        {estoura && <div className="aviso aviso-erro"><TriangleAlert /><span>O término previsto ({dataCurta(c.termino)}) passa do fim do prazo contratual ({dataCurta(c.fimContrato)}).</span></div>}

        <nav className="partes-pagina" aria-label="Partes do cronograma">
          {podeEditar && <a href="#montar">Montar: atividades e distribuição</a>}
          {acompanhamento?.podeRegistrar && <a href="#acompanhar">Registrar avanço da semana</a>}
          {base && <a href="#andamento">Cronograma x andamento real</a>}
          <a href="#grafico">Gantt</a>
          {acompanhamento && <a href="#medio-prazo">Médio prazo</a>}
          <a href="#curva-s">Curva S</a>
          {tres && <a href="#tres-cronogramas">Orçado, contratado e previsto</a>}
        </nav>

        <section className="surgir" id="grafico">
          <div className="barra-acoes" style={{ marginBottom: 10 }}>
            <h2 className="cartao-titulo">Cronograma</h2>
            <span style={{ display: "flex", gap: 8, alignItems: "center", marginLeft: "auto" }}>
              <EtiquetaCronograma situacao={c.situacao} />
              {c.linhaBaseEm && <span className="cartao-sub">por {c.linhaBasePor} em <span className="num">{dataHora(c.linhaBaseEm)}</span></span>}
            </span>
          </div>
          <GanttObra key={c.id + assinatura} tarefas={c.atividades.map(({ id, codigo, nome, duracao, predecessoras, avancoAtual, atrasada, inicio, fim }) =>
            ({ id, codigo, nome, duracao, predecessoras, avancoAtual, atrasada, inicio, fim }))}
            recursos={await recursosDoPlano(ator, c.id)} semana={semana.inicio}
            registraveis={acompanhamento?.podeRegistrar ? acompanhamento.opcoes.filter(o => o.dia).map(o => o.id) : []}
            inicio={c.inicio} hoje={c.referencia} contrato={c.fimContrato} calendario={c.calendario} feriados={c.feriados}
            salvar={podeEditar ? acaoReprogramar.bind(null, id, c.id, assinatura) : undefined}
            novaVersao={base && editar ? (rascunhoAtual ? `/obras/${id}/cronograma?versao=${rascunhoAtual.id}#grafico` : pode(ator, "cronograma.linha_base") ? "#nova-versao" : undefined) : undefined} />
          {c.motivo && <p className="cartao-sub" style={{ marginTop: 8 }}>Motivo da versão {c.versao}: {c.motivo}</p>}
        </section>

        {acompanhamento && (
          <AcompanhamentoSemanal d={acompanhamento} obraId={id} caminho={`/obras/${id}/cronograma`} parametros={{ versao, semana: semana.atual ? undefined : semana.inicio, todas: todas ? "1" : undefined }}
            todas={!!todas} acao={acaoRegistrarSemana.bind(null, ator.id, id, c.id, semana.inicio)} podeVerDiario={pode(ator, "diario.ver")} podeVerMedicao={pode(ator, "medicao.ver")} />
        )}

        {base && (pode(ator, "cronograma.avanco") || ultimosAvancos.length > 0) && (
          <details className="cartao as-correcao" id="conferencia">
            <summary>Conferência e correção do avanço <small>sem passar pelo diário, com justificativa</small></summary>
            <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", alignItems: "start", marginTop: 14 }}>
              {pode(ator, "cronograma.avanco") && (
                <section>
                  <h3 className="cartao-titulo" id="registrar-avanco">Lançar avanço direto no cronograma</h3>
                  <p className="cartao-sub" style={{ marginTop: 4 }}>O registro da semana e o diário de obra já alimentam o cronograma. Use este quadro só para conferências e correções. O valor lançado aqui fica marcado como Informado, e as quantidades dos próximos diários somam sobre ele.</p>
                  <FormAcao acao={acaoAvanco.bind(null, id, c.id)} className="grade-form" style={{ marginTop: 14 }} limpar>
                    <div className="campo c12"><label htmlFor="av-at">Atividade</label>
                      <select id="av-at" name="atividadeId" className="entrada-texto" required>
                        {c.atividades.filter((a) => a.duracao > 0 && a.avancoAtual < 100).map((a) => (
                          <option key={a.id} value={a.id}>{a.codigo} · {a.nome} ({numero(a.avancoAtual, 0)}% executado)</option>
                        ))}
                      </select>
                    </div>
                    <div className="campo c6"><label htmlFor="av-data">Data</label><input id="av-data" name="data" type="date" className="entrada-texto" defaultValue={c.hoje} max={c.hoje} required /></div>
                    <div className="campo c6"><label htmlFor="av-pct">Executado acumulado (%)</label><input id="av-pct" name="percentual" className="entrada-texto num" inputMode="decimal" required /><small className="ajuda">Quanto da atividade já está pronto, somando tudo até a data.</small></div>
                    <div className="campo c12"><label htmlFor="av-just">Justificativa</label><input id="av-just" name="justificativa" className="entrada-texto" required placeholder="Conferência em campo, boletim, foto" /></div>
                    <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Registrando…"><Plus /> Registrar</BotaoEnviar></div>
                  </FormAcao>
                </section>
              )}
              {ultimosAvancos.length > 0 && (
                <section>
                  <h3 className="cartao-titulo">Últimos avanços no cronograma</h3>
                  <ul className="lista-simples">
                    {ultimosAvancos.map((v, i) => (
                      <li key={i}>
                        <b className="num">{dataCurta(v.data)}</b> · {v.codigo} {v.nome}: <span className="num">{numero(v.percentual, v.percentual % 1 ? 2 : 0)}%</span>{" "}
                        <span className={`etiqueta ${v.calculado ? "et-verde" : v.origem === "medicao" ? "et-azul" : "et-laranja"}`}>{v.calculado ? "Calculado" : v.origem === "medicao" ? "Medição" : "Informado"}</span>
                        {v.calculado && v.quantidadeAcumulada != null && v.quantidadePrevista != null
                          ? <> · <span className="num">{numero(v.quantidadeAcumulada, 2)} de {numero(v.quantidadePrevista, 2)} {unidadeMedida(v.unidade)}</span></> : null}
                        {" "}· {v.justificativa}{v.por ? ` (${v.por})` : ""}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </details>
        )}
        <section className="cartao surgir" id="curva-s">
          <h2 className="cartao-titulo">Curva S física e financeira</h2>
          <CurvaSComparada titulo="Avanço acumulado previsto e realizado" pontos={c.curva.map((p) => ({ rotulo: p.rotulo, previsto: p.previsto, previstoPct: p.previstoPct, realizadoPct: p.realizadoPct }))} />
          <div className="tabela-caixa" style={{ marginTop: 12 }}>
            <table className="tabela tabela-compacta">
              <thead><tr><th>Período</th><th>Datas</th><th className="dir">Previsto (R$)</th><th className="dir">Previsto acum.</th><th className="dir">Realizado (R$)</th><th className="dir">Realizado acum.</th></tr></thead>
              <tbody>
                {c.curva.map((p) => (
                  <tr key={p.indice}>
                    <td>{p.rotulo}</td><td className="num">{dataCurta(p.inicio)} a {dataCurta(p.fim)}</td>
                    <td className="dir num">{moeda(p.previsto)}</td><td className="dir num">{pct(p.previstoPct)}</td>
                    <td className="dir num">{p.realizado == null ? "—" : moeda(p.realizado)}</td><td className="dir num">{pct(p.realizadoPct)}</td>
                  </tr>
                ))}
                <tr className="linha-total"><td colSpan={2}>Total</td><td className="dir num">{moeda(c.indicadores.total)}</td><td className="dir num">100,0%</td><td className="dir num">{base ? moeda(c.indicadores.va) : "—"}</td><td className="dir num">{base ? pct(c.indicadores.realizadoPct) : "—"}</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        {tres && <TresCronogramas d={tres} />}

        {podeEditar && (
          <>
            <section className="cartao surgir" id="montar" key={assinatura}>
              <h2 className="cartao-titulo">Atividades</h2>
              <p className="cartao-sub" style={{ marginTop: 4 }}>Ajuste a duração em dias e diga o que precisa terminar antes (predecessoras). Grave cada linha no botão ao lado.</p>
              <ul className="cartao-sub lista-ajuda">
                <li><b>Predecessoras:</b> código da atividade anterior e o tipo. TI = começa quando a outra termina (o mais comum), II = começam juntas, TT = terminam juntas. Some dias de folga com + ou tire com −. Exemplo: <span className="num">1.2; 1.3II+2</span>.</li>
                <li><b>Parcela %:</b> quanto do item da planilha esta atividade executa. Um item dividido em duas atividades fica, por exemplo, 60% e 40%.</li>
              </ul>
              <div className="atividades-edicao">
                <div className="atividade-linha atividade-cabecalho" aria-hidden="true">
                  <span>Código</span><span>Atividade</span><span>Dias</span><span>Predecessoras</span><span>Item da planilha</span><span>Parcela %</span><span />
                </div>
                {[...c.atividades].sort((x, y) => x.ordem - y.ordem).map((a) => (
                  <FormAcao key={a.id} acao={acaoAtividade.bind(null, id, c.id, a.id)} className="atividade-linha" mostrarOk={false}>
                    <input name="codigo" className="entrada-texto num" defaultValue={a.codigo} aria-label="Código" required />
                    <input name="nome" className="entrada-texto" defaultValue={a.nome} aria-label="Atividade" required />
                    <input name="duracao" type="number" min={0} className="entrada-texto num" defaultValue={a.duracao} aria-label="Duração em dias" required />
                    <input name="predecessoras" className="entrada-texto num" defaultValue={a.predecessorasTexto} aria-label="Predecessoras" />
                    <select name="itemServicoId" className="entrada-texto" defaultValue={a.itemServicoId ?? ""} aria-label="Item da planilha">
                      <option value="">Sem item (marco ou apoio)</option>
                      {c.itensContrato.map((i) => <option key={i.id} value={i.id}>{i.numero} · {i.descricao}</option>)}
                    </select>
                    <input name="parcela" className="entrada-texto num" inputMode="decimal" defaultValue={paraCampo(a.parcela)} aria-label="Parcela do item" />
                    <span className="atividade-acoes">
                      <BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="…" name="acao" value="salvar" ariaLabel={`Salvar ${a.codigo}`} title="Salvar"><Save /></BotaoEnviar>
                      <BotaoEnviar className="botao botao-texto botao-pequeno" enviando="…" name="acao" value="remover" ariaLabel={`Remover ${a.codigo}`} title="Remover" confirmar={`Remover a atividade ${a.codigo}?`}><Trash2 /></BotaoEnviar>
                    </span>
                  </FormAcao>
                ))}
                <FormAcao acao={acaoNovaAtividade.bind(null, id, c.id)} className="atividade-linha atividade-nova" limpar mostrarOk={false}>
                  <input name="codigo" className="entrada-texto num" placeholder="1.10" aria-label="Código" required />
                  <input name="nome" className="entrada-texto" placeholder="Nova atividade" aria-label="Atividade" required />
                  <input name="duracao" type="number" min={0} className="entrada-texto num" placeholder="1" aria-label="Duração em dias" required />
                  <input name="predecessoras" className="entrada-texto num" placeholder="1.9" aria-label="Predecessoras" />
                  <select name="itemServicoId" className="entrada-texto" defaultValue="" aria-label="Item da planilha">
                    <option value="">Sem item (marco ou apoio)</option>
                    {c.itensContrato.map((i) => <option key={i.id} value={i.id}>{i.numero} · {i.descricao}</option>)}
                  </select>
                  <input name="parcela" className="entrada-texto num" inputMode="decimal" defaultValue="100" aria-label="Parcela do item" />
                  <span className="atividade-acoes"><BotaoEnviar className="botao botao-primario botao-pequeno" enviando="…" ariaLabel="Incluir atividade" title="Incluir"><Plus /></BotaoEnviar></span>
                </FormAcao>
              </div>
            </section>

            <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))" }}>
              <section className="cartao surgir" id="distribuicao">
                <h2 className="cartao-titulo">Distribuição dos itens</h2>
                <p className="cartao-sub" style={{ marginTop: 4 }}>Distribuído <b className="num">{numero(distribuidoPct, 1)}%</b> do valor do contrato. Para gravar a linha de base, todos os itens precisam chegar a 100%.</p>
                <div className="trilho-progresso" aria-hidden style={{ marginTop: 8 }}><i style={{ width: `${Math.min(100, distribuidoPct)}%` }} /></div>
                <div className="tabela-caixa" style={{ marginTop: 12 }}>
                  <table className="tabela tabela-compacta">
                    <thead><tr><th>Item</th><th>Descrição</th><th className="dir">Valor</th><th className="dir">Distribuído</th></tr></thead>
                    <tbody>
                      {[...c.itensContrato].sort((x, y) => Number(x.distribuido === 100) - Number(y.distribuido === 100)).map((i) => (
                        <tr key={i.id}>
                          <td className="num">{i.numero}</td><td>{i.descricao}</td><td className="dir num">{moeda(i.total)}</td>
                          <td className="dir">{i.distribuido === 100 ? <span className="num">100%</span> : <span className="etiqueta et-laranja">{numero(i.distribuido, 2)}%</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="cartao surgir">
                <h2 className="cartao-titulo">Calendário</h2>
                <FormAcao acao={acaoConfiguracao.bind(null, id, c.id)} className="grade-form" style={{ marginTop: 14 }} mostrarOk={false}>
                  <div className="campo c12"><label htmlFor="cfg-inicio">Início</label><input id="cfg-inicio" name="inicio" type="date" className="entrada-texto" defaultValue={c.inicio} required /></div>
                  <div className="campo c6"><label htmlFor="cfg-cal">Dias</label>
                    <select id="cfg-cal" name="calendario" className="entrada-texto" defaultValue={c.calendario}><option value="uteis">Úteis (sem fins de semana e feriados)</option><option value="corridos">Corridos</option></select>
                  </div>
                  <div className="campo c6"><label htmlFor="cfg-per">Períodos</label>
                    <select id="cfg-per" name="unidadePeriodo" className="entrada-texto" defaultValue={c.unidadePeriodo}><option value="semana">Semanas</option><option value="mes">Meses</option></select>
                  </div>
                  <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Recalculando…"><Save /> Salvar e recalcular</BotaoEnviar></div>
                </FormAcao>
              </section>
            </div>
          </>
        )}


        {base && pode(ator, "cronograma.linha_base") && !lista.some((v) => v.situacao === "rascunho") && (
          <section className="cartao surgir" id="nova-versao">
            <h2 className="cartao-titulo">Nova versão do cronograma</h2>
            <p className="cartao-sub" style={{ marginTop: 4 }}>Use depois de um aditivo de prazo ou de serviços, ou de um replanejamento. A linha de base atual fica guardada no histórico.</p>
            <FormAcao acao={acaoNovaVersao.bind(null, id, c.id)} className="form-linha" style={{ marginTop: 12 }}>
              <input name="motivo" className="entrada-texto" placeholder="Motivo (aditivo de prazo, paralisação, replanejamento)" aria-label="Motivo" required style={{ flex: 1, minWidth: 240 }} />
              <BotaoEnviar className="botao botao-neutro" enviando="Criando…"><CopyPlus /> Criar versão</BotaoEnviar>
            </FormAcao>
          </section>
        )}

        {formCriar}
      </div>
    </>
  );
}
