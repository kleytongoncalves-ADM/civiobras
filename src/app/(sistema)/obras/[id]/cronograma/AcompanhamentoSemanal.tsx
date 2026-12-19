import { AbrirRegistro } from "./AbrirRegistro";
import "./planejamento.css";
import {
  ArrowLeftRight, BookOpen, CalendarCheck, CalendarDays, Camera, ChartGantt, ChartNoAxesColumn, ChevronLeft, ChevronRight, Circle, CircleAlert, CircleCheck,
  FileText, Flag, Hash, Info, NotebookPen, Paperclip, Ruler, ShieldCheck, TriangleAlert,
} from "lucide-react";
import Link from "@/componentes/Ligacao";
import { dataCurta, numero, unidadeMedida } from "@/lib/formato";
import type { AcompanhamentoSemanal as Dados } from "@/servicos/acompanhamento-semanal";
import { AJUDA_MODO, ROTULO_MODO, ROTULO_STATUS, type ModoDoAvanco, type Nivel, type StatusPrazo } from "@/servicos/avanco-semanal";
import { diasEntre, somarDias } from "@/servicos/cpm";
import { RegistrarSemana } from "./RegistrarSemana";

type Estado = { erro?: string; ok?: string };
const CLASSE_STATUS: Record<StatusPrazo, string> = { no_prazo: "et-verde", atencao: "et-laranja", atrasado: "et-vermelha" };
const pct = (v: number, casas = 1) => `${numero(v, casas)}%`;
const curto = (iso: string) => dataCurta(iso).slice(0, 5);

function Status({ s }: { s: StatusPrazo }) {
  return <span className={`etiqueta ${CLASSE_STATUS[s]}`}>{ROTULO_STATUS[s]}</span>;
}

function IconeNivel({ n }: { n: Nivel }) {
  if (n === "ok") return <CircleCheck className="as-i-ok" aria-hidden="true" />;
  if (n === "sugestao") return <CircleAlert className="as-i-sugestao" aria-hidden="true" />;
  if (n === "atencao") return <TriangleAlert className="as-i-atencao" aria-hidden="true" />;
  return <Circle className="as-i-vazio" aria-hidden="true" />;
}

const COR_MODO: Record<ModoDoAvanco, string> = { calculado: "et-verde", informado: "et-laranja", medicao: "et-azul" };
function Modo({ m }: { m: ModoDoAvanco }) {
  return <span className={`etiqueta ${COR_MODO[m]}`} data-modo={m} title={AJUDA_MODO[m]}>{ROTULO_MODO[m]}</span>;
}

/** Recortes do mesmo cronograma. Uma atividade longa aparece em cada semana que atravessa. */
function MedioPrazo({ d, diarios }: { d: Dados; diarios: Map<string, string> }) {
  const opcoes = new Map(d.opcoes.map(o => [o.id, o]));
  const semData = d.linhas.filter(l => !l.marco && l.real < 100 && (!l.inicio || !l.fim));
  const abertas = d.linhas.filter(l => !l.marco && l.real < 100 && l.inicio && l.fim);
  const semanas = Array.from({ length: 4 }, (_, i) => {
    const inicio = somarDias(d.semana.inicio, i * 7);
    const fim = somarDias(inicio, 6);
    return {
      atual: i === 0, titulo: "Semana " + (i + 1), periodo: curto(inicio) + " – " + curto(fim),
      itens: abertas.filter(l => l.inicio! <= fim && l.fim! >= inicio),
    };
  });
  const vencidas = abertas.filter(l => l.fim! < d.semana.inicio);
  if (vencidas.length) semanas.unshift({ atual: false, titulo: "Atrasadas", periodo: "Antes de " + curto(d.semana.inicio), itens: vencidas });
  return (
    <section className="cr-plano" id="medio-prazo" aria-labelledby="cr-titulo">
      <h3 id="cr-titulo">Médio prazo · quatro semanas</h3>
      <p className="cartao-sub">Serviços em aberto em {dataCurta(d.semana.referencia)}. Um serviço pode aparecer em mais de uma semana.</p>
      <div className="cr-semanas" role="region" aria-label="Serviços por semana" tabIndex={0}>
        {semanas.map(({ titulo, periodo, itens, atual }) => (
          <section key={titulo} className={itens === vencidas ? "cr-vencidas" : undefined}>
            <header><b>{titulo} · {itens.length}</b><span>{periodo}</span></header>
            {!itens.length && <small>Sem serviços em aberto</small>}
            {itens.map((l, i) => {
              const opcao = opcoes.get(l.id);
              return (
                <article key={l.id} className={i >= 2 ? "cr-extra" : undefined}>
                  <div><span>{l.codigo}</span><small>Fim {curto(l.fim!)}</small></div>
                  <strong>{l.nome}</strong>
                  <small>Previsto {pct(l.planejado, 0)} · Real {pct(l.real, 0)}</small>
                  {diarios.has(l.id) && <Link href={diarios.get(l.id)!} className="cr-diario">Abrir diário da semana</Link>}
                  <progress aria-label={`Avanço de ${l.nome}`} value={l.real} max={100} />
                  <div><Status s={l.status} /></div>
                  {!!opcao?.pendentes.length && <small>Depende de {opcao.pendentes.join(", ")}</small>}
                  {d.podeRegistrar && opcao?.dia && opcao.grupo !== "concluida" && (itens === vencidas || atual) && (
                    opcao.registrada ? <small>Registrado nesta semana</small> : <AbrirRegistro id={l.id} nome={l.nome} />
                  )}
                </article>
              );
            })}
            {itens.length > 2 && <label><input type="checkbox" /> Mostrar todos ({itens.length})</label>}
          </section>
        ))}
      </div>
      {semData.length > 0 && <details>
        <summary>Serviços sem datas ({semData.length})</summary>
        <ul>{semData.map(l => <li key={l.id}>{l.codigo} · {l.nome}</li>)}</ul>
      </details>}
    </section>
  );
}

/**
 * Acompanhamento semanal da obra, nos seis blocos: registrar, avanço calculado, como alimentar, análise,
 * cronograma × andamento real e resumo da semana. Os números vêm do cronograma lido na data de referência da semana.
 */
export function AcompanhamentoSemanal({ d, obraId, caminho, parametros, todas, acao, podeVerDiario, podeVerMedicao, seletor }: {
  d: Dados; obraId: string;
  /** Escolha da obra, na página geral do cronograma. */
  seletor?: React.ReactNode;
  /** Endereço da página e parâmetros que precisam continuar nos links de semana (versão, obra). */
  caminho: string; parametros?: Record<string, string | undefined>;
  todas: boolean;
  acao: (estado: Estado, f: FormData) => Promise<Estado>;
  podeVerDiario: boolean; podeVerMedicao: boolean;
}) {
  const s = d.semana;
  const link = (extra: Record<string, string | undefined>, ancora = "", destino = caminho) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...parametros, ...extra })) if (v) q.set(k, v);
    const t = q.toString();
    return `${destino}${t ? `?${t}` : ""}${ancora}`;
  };
  const semanaAtual = s.atual ? undefined : s.inicio;
  const diarioDe = (x: Dados["registros"][number]) => {
    const q = new URLSearchParams({ semana: s.inicio, servico: x.id, atividade: x.atividadeId,
      origem: caminho === "/cronograma" ? "geral" : "obra" });
    if (parametros?.versao) q.set("versao", parametros.versao);
    if (todas) q.set("todas", "1");
    return `/diario/${x.diarioId}?${q}#servico-${x.id}`;
  };
  const diarios = new Map<string, string>();
  if (podeVerDiario) {
    for (const x of [...d.registros].sort((a,b) => a.data.localeCompare(b.data))) {
      diarios.set(x.atividadeId, diarioDe(x));
    }
  }
  const visiveis = todas ? d.linhas : d.linhas.filter((l) => l.foco);

  const total = diasEntre(d.escala.inicio, d.escala.fim) + 1;
  const pos = (iso: string) => `${(Math.min(total, Math.max(0, diasEntre(d.escala.inicio, iso))) / total) * 100}%`;
  const larg = (de: string, ate: string) => `${(Math.max(1, diasEntre(de, ate) + 1) / total) * 100}%`;
  const refVisivel = s.referencia >= d.escala.inicio && s.referencia <= d.escala.fim;
  const refPos = `calc(${pos(s.referencia)} + ${100 / total / 2}%)`;
  const r = d.resumo;
  const desvioCls = r.desvio < -2 ? "as-v-ruim" : r.desvio < -0.05 ? "as-v-atencao" : "as-v-bom";

  return (
    <section className="as cr-semanal" aria-labelledby="as-titulo">
      <div className="as-topo">
        <div>
          <h2 className="cartao-titulo" id="as-titulo">Acompanhamento semanal da obra</h2>
          <p className="cartao-sub">Compare o previsto com o executado.{d.podeRegistrar && " Registre o avanço da semana."}</p>
        </div>
        {seletor}
        <nav className="as-semana" aria-label="Semana">
          <Link href={link({ semana: s.anterior })} className="botao botao-neutro botao-pequeno" aria-label="Semana anterior" title="Semana anterior"><ChevronLeft /></Link>
          <span className="as-semana-atual"><CalendarDays aria-hidden="true" /> Semana: <b className="num">{curto(s.inicio)} a {dataCurta(s.fim)}</b></span>
          {s.proxima
            ? <Link href={link({ semana: s.proxima })} className="botao botao-neutro botao-pequeno" aria-label="Semana seguinte" title="Semana seguinte"><ChevronRight /></Link>
            : <span className="botao botao-neutro botao-pequeno as-desligado" aria-hidden="true"><ChevronRight /></span>}
          {!s.atual && <Link href={link({ semana: undefined })} className="botao botao-texto botao-pequeno">Semana atual</Link>}
        </nav>
      </div>

      <nav className="cr-atalhos" aria-label="Ações da semana">
        {d.podeRegistrar && <a className="botao botao-primario botao-pequeno" href="#acompanhar">Registrar avanço</a>}
        <a className="botao botao-neutro botao-pequeno" href="#andamento">Comparar previsto e realizado</a>
        {seletor && <Link className="botao botao-neutro botao-pequeno" href={link({ obra: undefined }, "#grafico", "/obras/" + obraId + "/cronograma")}>Ver Gantt</Link>}
      </nav>
      <MedioPrazo diarios={diarios} key={JSON.stringify([obraId, parametros?.versao, s.inicio])} d={d} />

      <div className="as-grade">
        <RegistrarSemana key={JSON.stringify([obraId, parametros?.versao, s.inicio])} acao={acao} opcoes={d.opcoes} semana={{ inicio: s.inicio, fim: s.fim }} podeRegistrar={d.podeRegistrar} podeAjustar={d.podeAjustar} motivo={d.motivoSemRegistro}>
          {podeVerDiario && (
            <section className="cartao surgir as-registros">
              <h3 className="as-titulo"><NotebookPen aria-hidden="true" /> Registros desta semana</h3>
              {d.registros.length === 0 ? <p className="cartao-sub">Nenhum registro nesta semana.</p> : (
                <ul>
                  {d.registros.map((x) => (
                    <li key={x.id} id={`registro-${x.id}`}>
                      <div className="as-registro-topo">
                        <b><span className="num">{x.codigo}</span> {x.nome}</b>
                        {x.avancoPct != null
                          ? <span className="etiqueta et-laranja num">{x.ajuste ? "Ajuste para " : ""}{numero(x.avancoPct, x.avancoPct % 1 ? 2 : 0)}% · Informado</span>
                          : x.quantidade != null ? <span className="etiqueta et-verde">Calculado</span> : null}
                      </div>
                      <span>
                        {[x.quantidade != null ? `${numero(x.quantidade, 2)} ${unidadeMedida(x.unidade ?? "")}` : null, x.local, x.descricao !== `${x.codigo} ${x.nome}` ? x.descricao : null].filter(Boolean).join(" · ") || "Sem descrição."}
                      </span>
                      {x.justificativa && <span className="as-registro-just">Justificativa: {x.justificativa}</span>}
                      <span className="as-registro-pe">
                        {podeVerDiario ? <Link href={diarioDe(x)}>Diário nº {x.diarioNumero}, de {curto(x.data)}</Link>
                          : <span>Diário nº {x.diarioNumero}, de {curto(x.data)}</span>}
                        <span className={`etiqueta ${x.assinado ? "et-verde" : "et-laranja"}`}>{x.assinado ? "Assinado" : "Em elaboração"}</span>
                        {x.fotos > 0 && <span className="as-registro-evid"><Camera aria-hidden="true" /> {x.fotos}</span>}
                        {x.anexos.map((a) => <a key={a.id} href={`/diario/anexos/${a.id}`} target="_blank" rel="noreferrer" className="as-registro-evid"><Paperclip aria-hidden="true" /> {a.nome}</a>)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </RegistrarSemana>

        <section className="cartao surgir as-bloco as-alimentar">
          <h2 className="as-titulo"><BookOpen aria-hidden="true" /> Como alimentar o sistema</h2>
          <ul className="as-lista">
            <li><NotebookPen aria-hidden="true" />{podeVerDiario ? <Link href={`/obras/${obraId}/diario?mes=${s.referencia.slice(0, 7)}#calendario`}>Diário de obra semanal</Link> : <span>Diário de obra semanal</span>}</li>
            <li><Ruler aria-hidden="true" />{podeVerMedicao ? <Link href={`/obras/${obraId}/medicoes`}>Medição física da atividade</Link> : <span>Medição física da atividade</span>}</li>
            <li><Camera aria-hidden="true" /><span>Fotos do serviço executado</span></li>
            <li><FileText aria-hidden="true" /><span>Boletim ou relatório de campo</span></li>
            <li><Hash aria-hidden="true" /><a href="#acompanhar">Quantidade executada da atividade</a></li>
            <li><TriangleAlert aria-hidden="true" />{podeVerDiario ? <Link href={`/obras/${obraId}/diario?mes=${s.referencia.slice(0, 7)}#calendario`}>Registro de impedimentos, retrabalho ou atraso</Link> : <span>Registro de impedimentos, retrabalho ou atraso</span>}</li>
            <li><ChartNoAxesColumn aria-hidden="true" /><a href="#andamento">Comparação com o cronograma planejado</a></li>
          </ul>
        </section>

        <section className="cartao surgir as-bloco as-analise">
          <h2 className="as-titulo"><ShieldCheck aria-hidden="true" /> Análise técnica e conformidade</h2>
          <p className="cartao-sub">O sistema cruza os registros da semana com o cronograma, as medições e as evidências.</p>
          <ul className="as-analise-lista">
            {d.analise.map((i) => (
              <li key={i.chave}>
                <IconeNivel n={i.nivel} />
                <span>
                  <b>{i.rotulo}
                    {i.nivel === "sugestao" && <span className="etiqueta et-laranja as-selo">Sugestão</span>}
                    {i.nivel === "atencao" && <span className="etiqueta et-vermelha as-selo">Atenção</span>}
                  </b>
                  <small>{i.detalhe}</small>
                </span>
              </li>
            ))}
          </ul>
          <p className="as-rodape"><Info aria-hidden="true" /><span>O sistema aponta inconsistências e orienta o complemento. A conferência técnica continua com o responsável pela obra.</span></p>
        </section>

        <section className="cartao surgir as-bloco as-andamento" id="andamento">
          <div className="as-andamento-topo">
            <h2 className="as-titulo"><ChartGantt aria-hidden="true" /> Cronograma x andamento real</h2>
            <span className="as-legenda-status">Status: <Status s="no_prazo" /><Status s="atencao" /><Status s="atrasado" /></span>
          </div>
          {visiveis.length === 0 ? <p className="cartao-sub" style={{ marginTop: 10 }}>Nenhuma atividade prevista, em andamento ou fora do prazo nesta semana.</p> : (
            <div className="as-tabela-caixa" tabIndex={0} role="region" aria-label="Cronograma e andamento real por atividade">
              <table className="as-tabela">
                <colgroup><col style={{ width: 180 }} /><col style={{ width: 86 }} /><col style={{ width: 86 }} /><col style={{ width: 76 }} /><col style={{ width: 76 }} /><col style={{ width: 96 }} /><col style={{ width: 100 }} /><col /></colgroup>
                <thead>
                  <tr>
                    <th>Atividade</th><th>Início</th><th>Fim</th><th className="dir">Plan. (%)</th><th className="dir">Real (%)</th><th>Executado</th><th>Status</th>
                    <th className="as-escala">
                      <div className="as-meses">
                        {d.meses.map((m) => <span key={m.indice} style={{ left: pos(m.inicio), width: larg(m.inicio, m.fim > d.escala.fim ? d.escala.fim : m.fim) }}>{d.meses.length > 9 ? m.rotulo.slice(0, 3) : m.rotulo}</span>)}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((l) => (
                    <tr key={l.id} className={l.registrada ? "as-linha-registrada" : undefined}>
                      <td><span className="as-atividade"><b className="num">{l.codigo}</b>{diarios.has(l.id) ? <Link className="cr-diario" href={diarios.get(l.id)!} title="Abrir diário desta atividade">{l.nome}</Link> : <span title={l.nome}>{l.nome}</span>}</span></td>
                      <td data-campo="Início" className="num">{l.inicio ? dataCurta(l.inicio) : "—"}</td>
                      <td data-campo="Fim" className="num">{l.fim ? dataCurta(l.fim) : "—"}</td>
                      <td data-campo="Previsto" className="dir num">{pct(l.planejado, 0)}</td>
                      <td data-campo="Realizado" className="dir num"><b>{pct(l.real, 0)}</b></td>
                      <td data-campo="Método">{l.modo ? <Modo m={l.modo} /> : <span className="fraco">—</span>}</td>
                      <td data-campo="Situação"><Status s={l.status} /></td>
                      <td className="as-trilho-celula">
                        {d.meses.map((m) => <i key={m.indice} className="as-grade-mes" style={{ left: pos(m.inicio) }} />)}
                        {refVisivel && <i className="as-ref" style={{ left: refPos }} />}
                        {l.inicio && l.fim && (l.marco
                          ? <span className={`as-marco${l.real >= 100 ? " as-marco-ok" : ""}`} style={{ left: pos(l.inicio) }} title={`${l.codigo} ${l.nome}: ${dataCurta(l.inicio)}`} />
                          : (
                            <span className={`as-barra as-barra-${l.status}`} style={{ left: pos(l.inicio), width: larg(l.inicio, l.fim) }}
                              title={`${l.codigo} ${l.nome}: ${dataCurta(l.inicio)} a ${dataCurta(l.fim)} · planejado ${pct(l.planejado, 0)} · real ${pct(l.real, 0)}`}>
                              {l.real > 0 && <b style={{ width: `${Math.min(100, l.real)}%` }} />}
                            </span>
                          ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="as-modos" data-modos={`${d.modos.calculado}/${d.modos.informado}/${d.modos.medicao}`}>
            <span><Modo m="calculado" /> <b className="num">{d.modos.calculado}</b> {d.modos.calculado === 1 ? "atividade" : "atividades"}: quantidade do diário dividida pela prevista do item.</span>
            <span><Modo m="informado" /> <b className="num">{d.modos.informado}</b> à mão: sem item do contrato, ajuste ou percentual lançado antes.</span>
            {d.modos.medicao > 0 && <span><Modo m="medicao" /> <b className="num">{d.modos.medicao}</b> com o percentual levado pela medição aprovada.</span>}
          </p>
          <div className="as-legenda">
            <span><i className="as-barra as-legenda-plan" /> Prazo planejado (cronograma)</span>
            <span><i className="as-barra as-legenda-real"><b style={{ width: "100%" }} /></i> Andamento real (executado)</span>
            <span><i className="as-marco as-legenda-marco" /> Marco</span>
            <span><i className="as-ref-legenda" /> Data de referência da semana ({curto(s.referencia)})</span>
            <span className="as-legenda-conta">
              {todas ? `${d.linhas.length} atividades.` : `${visiveis.length} de ${d.linhas.length} atividades: previstas para a semana, em andamento, fora do prazo ou registradas.`}{" "}
              {d.linhas.length > visiveis.length || todas ? <Link href={link({ semana: semanaAtual, todas: todas ? undefined : "1" }, "#andamento")} scroll>{todas ? "Ver só as da semana" : "Ver todas"}</Link> : null}
            </span>
          </div>
        </section>

        <section className="cartao surgir as-bloco as-resumo">
          <h2 className="as-titulo"><ChartNoAxesColumn aria-hidden="true" /> Resumo da semana</h2>
          <ul className="as-resumo-lista">
            <li><CalendarDays aria-hidden="true" /><span>Avanço planejado</span><b className="num">{pct(r.planejado)}</b></li>
            <li className={r.desvio < -2 ? undefined : "as-r-bom"}><CircleCheck aria-hidden="true" /><span>Avanço realizado</span><b className="num">{pct(r.realizado)}</b></li>
            <li className={desvioCls}><ArrowLeftRight aria-hidden="true" /><span>Desvio do cronograma</span><b className="num">{r.desvio > 0.05 ? "+" : ""}{numero(r.desvio, 1)} p.p.</b></li>
            <li><CalendarCheck aria-hidden="true" /><span>Prazo final previsto</span><b className="num">{dataCurta(r.prazoFinal)}</b></li>
            <li><Flag aria-hidden="true" /><span>Status geral da obra</span>{r.status ? <Status s={r.status} /> : <span className="etiqueta et-neutra">Não iniciada</span>}</li>
          </ul>
          <p className="as-rodape"><Info aria-hidden="true" /><span>{r.frase}{r.idp != null ? ` IDP ${numero(r.idp, 2)}.` : ""} Posição em {dataCurta(s.referencia)}.</span></p>
        </section>
      </div>
    </section>
  );
}
