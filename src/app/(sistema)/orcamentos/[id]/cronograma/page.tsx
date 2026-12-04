import type { Metadata } from "next";
import { ArrowRightLeft, CalendarClock, Check } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, moeda, percentual } from "@/lib/formato";
import { mesDoPeriodo, redistribuir, sugestaoDaObra } from "@/servicos/cronograma-orcamento";
import { cronogramaDo, rotuloOrcamento, type OrcamentoCompleto } from "@/servicos/orcamentos";
import { obterObra } from "@/servicos/obras";
import { acaoAplicarSugestaoPrazo, acaoCronograma } from "../../acoes";
import { carregarOrcamento } from "../carregar";
import { EditorCronograma } from "./EditorCronograma";

export const metadata: Metadata = { title: "Cronograma físico-financeiro" };

/** Último dia do período `n` (meses) a partir do início. */
function terminoEmMeses(inicio: string, n: number) {
  const [a, m, d] = inicio.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m - 1 + n, d - 1));
  return fim.toISOString().slice(0, 10);
}

/** Cenário do cronograma com `n` períodos: desembolso por período, média linear e maior mês. */
function cenario(o: OrcamentoCompleto, n: number, pcts?: Map<string, Record<number, string>>) {
  const alt = pcts ? { ...o, periodos: n, etapas: o.etapas.map((e) => ({ ...e, percentuais: pcts.get(e.id) ?? {} })) } : o;
  const c = cronogramaDo(alt);
  const porPeriodo = c.porPeriodo.map(Number);
  return { porPeriodo, linear: Number(o.totais.total) / n, maior: Math.max(0, ...porPeriodo) };
}

export default async function Cronograma({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orcamento: o, editavel, ator } = await carregarOrcamento(id);
  const obra = o.obraId ? await obterObra(ator, o.obraId).catch(() => null) : null;
  const sugestao = sugestaoDaObra(obra);
  const salvo = !!o.inicio;
  const difere = !!sugestao && (sugestao.periodos !== o.periodos || o.unidadePeriodo !== "mes" || (salvo && o.inicio !== sugestao.inicio) || !salvo);
  const c = cronogramaDo(o);
  const rotulo = o.unidadePeriodo === "mes" ? "Mês" : "Semana";
  const periodos = Array.from({ length: o.periodos }, (_, i) => i + 1);
  const maior = Math.max(1, ...c.porPeriodo.map(Number));
  const total = Number(o.totais.total);
  const linear = total / o.periodos;
  const linearPct = 100 / o.periodos;
  const mes = (p: number) => (o.inicio ? mesDoPeriodo(o.inicio, o.unidadePeriodo, p).rotulo : null);
  const temValores = c.porPeriodo.some((v) => Number(v) > 0);

  // Comparação entre o prazo salvo e o prazo do cadastro da obra.
  let comparar: null | {
    atual: ReturnType<typeof cenario>; sugerido: ReturnType<typeof cenario>; linhas: number;
  } = null;
  if (sugestao && difere) {
    const novos = new Map(o.etapas.map((e) => [e.id, o.unidadePeriodo === "mes" ? redistribuir(e.percentuais, o.periodos, sugestao.periodos) : {}]));
    comparar = { atual: cenario(o, o.periodos), sugerido: cenario(o, sugestao.periodos, novos), linhas: Math.max(o.periodos, sugestao.periodos) };
  }
  const contratos = o.contratos ?? [];

  return (
    <div className="grade rel-paisagem">
      {sugestao && comparar && (
        <section className="cartao surgir" id="comparar-prazo">
          <h2 className="cartao-titulo"><CalendarClock /> Prazo do orçamento e prazo da obra</h2>
          <p className="cartao-sub">
            {salvo ? `O cronograma está salvo com ${o.periodos} ${o.unidadePeriodo === "mes" ? (o.periodos > 1 ? "meses" : "mês") : (o.periodos > 1 ? "semanas" : "semana")} e o cadastro da obra prevê ${sugestao.periodos} ${sugestao.periodos > 1 ? "meses" : "mês"}.`
              : `O cronograma ainda não foi salvo. O cadastro da obra prevê ${sugestao.periodos} ${sugestao.periodos > 1 ? "meses" : "mês"}.`}
          </p>
          <div className="cenarios-prazo">
            <div className="cenario-prazo">
              <h3>Salvo no orçamento</h3>
              <dl>
                <div><dt>Prazo</dt><dd className="num">{o.periodos} {o.unidadePeriodo === "mes" ? "meses" : "semanas"}</dd></div>
                <div><dt>Período</dt><dd className="num">{o.inicio ? `${dataCurta(o.inicio)} a ${o.unidadePeriodo === "mes" ? dataCurta(terminoEmMeses(o.inicio, o.periodos)) : "—"}` : "início não informado"}</dd></div>
                <div><dt>Média linear</dt><dd className="num">{moeda(comparar.atual.linear)} por {o.unidadePeriodo === "mes" ? "mês" : "semana"}</dd></div>
                <div><dt>Maior desembolso</dt><dd className="num">{temValores ? moeda(comparar.atual.maior) : "—"}</dd></div>
              </dl>
            </div>
            <div className="cenario-prazo cenario-sugerido">
              <h3>Sugestão pelo cadastro da obra</h3>
              <dl>
                <div><dt>Prazo</dt><dd className="num">{sugestao.periodos} meses</dd></div>
                <div><dt>Período</dt><dd className="num">{dataCurta(sugestao.inicio)} a {dataCurta(sugestao.fim)}</dd></div>
                <div><dt>Média linear</dt><dd className="num">{moeda(comparar.sugerido.linear)} por mês</dd></div>
                <div><dt>Maior desembolso</dt><dd className="num">{temValores && o.unidadePeriodo === "mes" ? moeda(comparar.sugerido.maior) : "—"}</dd></div>
              </dl>
            </div>
          </div>
          <details className="comparar-prazo">
            <summary><ArrowRightLeft /> Comparar mês a mês</summary>
            <div className="tabela-caixa" style={{ marginTop: 10 }}>
              <table className="tabela tabela-compacta">
                <thead><tr><th>Período</th><th className="dir">Salvo ({o.periodos})</th><th className="dir">Sugestão ({sugestao.periodos})</th><th className="dir">Linear da sugestão</th></tr></thead>
                <tbody>
                  {Array.from({ length: comparar.linhas }, (_, i) => (
                    <tr key={i}>
                      <td>{rotulo} {i + 1}{sugestao ? <small className="fraco"> · {mesDoPeriodo(sugestao.inicio, "mes", i + 1).rotulo}</small> : null}</td>
                      <td className="dir num">{i < o.periodos ? moeda(comparar.atual.porPeriodo[i]) : "—"}</td>
                      <td className="dir num">{i < sugestao.periodos ? (o.unidadePeriodo === "mes" ? moeda(comparar.sugerido.porPeriodo[i]) : "—") : "—"}</td>
                      <td className="dir num">{i < sugestao.periodos ? moeda(comparar.sugerido.linear) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr className="linha-total"><td>Total</td><td className="dir num">{moeda(total)}</td><td className="dir num">{moeda(total)}</td><td className="dir num">{moeda(total)}</td></tr></tfoot>
              </table>
            </div>
            <p className="ajuda" style={{ marginTop: 6 }}>Na sugestão, cada etapa mantém o formato da sua curva e a mesma soma, esticada ou encurtada para o novo prazo.</p>
          </details>
          {editavel && (
            <FormAcao acao={acaoAplicarSugestaoPrazo.bind(null, id)} style={{ marginTop: 12 }}
              confirmar={`Aplicar ${sugestao.periodos} meses a partir de ${dataCurta(sugestao.inicio)}? Os percentuais de cada etapa serão redistribuídos.`}>
              <BotaoEnviar className="botao botao-neutro" enviando="Aplicando…"><Check /> Aplicar sugestão</BotaoEnviar>
            </FormAcao>
          )}
        </section>
      )}

      {o.etapas.length === 0 ? <div className="cartao vazio"><b>Sem etapas</b>Lance as etapas e os itens na planilha.</div> : (
        <EditorCronograma
          key={`${o.periodos}-${o.unidadePeriodo}-${o.inicio ?? ""}`}
          acao={acaoCronograma.bind(null, id)} editavel={editavel}
          etapas={o.etapas.map((e) => ({ id: e.id, ordem: e.ordem, nome: e.nome, total: e.totais.total, percentuais: e.percentuais }))}
          periodos={o.periodos} unidade={o.unidadePeriodo} inicio={o.inicio ?? null}
        />
      )}

      <section className="cartao">
        <div className="barra-acoes" style={{ alignItems: "baseline" }}>
          <h3 className="cartao-titulo">Desembolso previsto</h3>
          <span className="legenda-linear"><i aria-hidden="true" /> Referência linear: {percentual(String(linearPct), 1)} por {o.unidadePeriodo === "mes" ? "mês" : "semana"}</span>
        </div>
        <p className="cartao-sub">
          Base: valor orçado do orçamento {rotuloOrcamento(o)}, {moeda(o.totais.total)} com BDI.
          {contratos.length > 0 && <> O cronograma contratual {contratos.length > 1 ? "dos contratos" : `do contrato ${contratos[0].numero}`} fica na <Link href={`/obras/${o.obraId}/cronograma`}>obra</Link>.</>}
        </p>
        <div className="barras-rolagem">
          <div className="curva">
            {periodos.map((p, i) => (
              <div key={p} className="curva-col">
                <span className="barra-num num">{percentual(c.pctPeriodo[i], 1)}</span>
                <div className="barra-trilho" style={{ position: "relative" }}>
                  <div className="barra-valor" style={{ height: `${(Number(c.porPeriodo[i]) / maior) * 100}%`, "--i": i } as React.CSSProperties} />
                  <i className="barra-linear" aria-hidden="true" style={{ bottom: `${Math.min(100, (linear / maior) * 100)}%` }} />
                </div>
                <span className="barra-rotulo">{mes(p) ?? `${rotulo} ${p}`}<br /><b className="num">{percentual(c.pctAcumulado[i], 1)}</b></span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="tabela-caixa">
        <table className="tabela tabela-compacta">
          <thead>
            <tr><th>Etapa</th><th className="dir">Total</th>{periodos.map((p) => <th key={p} className="dir">{rotulo} {p}{mes(p) ? <><br /><small className="fraco">{mes(p)}</small></> : null}</th>)}</tr>
          </thead>
          <tbody>
            {o.etapas.map((e, i) => (
              <tr key={e.id}>
                <td className="forte">{e.ordem}. {e.nome}{!c.linhas[i].fechada && e.itens.length > 0 && <> <span className="etiqueta et-vermelha">{percentual(c.linhas[i].soma)}</span></>}</td>
                <td className="dir num">{moeda(e.totais.total)}</td>
                {c.linhas[i].valores.map((v, j) => <td key={j} className="dir num">{Number(v) ? moeda(v) : "—"}</td>)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td className="forte">No período</td><td className="dir num forte">{moeda(o.totais.total)}</td>{c.porPeriodo.map((v, j) => <td key={j} className="dir num forte">{moeda(v)}</td>)}</tr>
            <tr><td className="forte">Acumulado</td><td />{c.acumulado.map((v, j) => <td key={j} className="dir num">{moeda(v)}<br /><span className="fraco">{percentual(c.pctAcumulado[j])}</span></td>)}</tr>
            <tr className="linha-linear"><td>Referência linear <small className="fraco">(total ÷ {o.periodos})</small></td><td />{periodos.map((p) => <td key={p} className="dir num">{moeda(linear)}</td>)}</tr>
            <tr className="linha-linear"><td>Diferença para a linear</td><td />{c.porPeriodo.map((v, j) => {
              const d = Number(v) - linear;
              return <td key={j} className={`dir num ${Math.abs(d) < 0.005 ? "" : d > 0 ? "laranja" : "fraco"}`}>{Math.abs(d) < 0.005 ? "—" : `${d > 0 ? "+" : "−"}${moeda(Math.abs(d))}`}</td>;
            })}</tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
