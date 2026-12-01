import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import Link from "@/componentes/Ligacao";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { CurvaS } from "@/componentes/relatorio/Graficos";
import { dataCurta, dataHora, numero } from "@/lib/formato";
import { exigirUsuario } from "@/lib/sessao";
import { rotuloContrato } from "@/servicos/contratos";
import { diasEntre, periodos, type Periodo } from "@/servicos/cpm";
import { cronogramasDaObra, obterCronograma, ROTULO_SITUACAO_CRONO, type Atividade } from "@/servicos/cronogramas";
import { pode } from "@/servicos/permissoes";
import { tresCronogramas } from "@/servicos/tres-cronogramas";
import { carregarObra } from "../../carregar";

export const metadata: Metadata = { title: "Cronograma físico-financeiro" };

const pct = (v: number) => `${numero(v, 1)}%`;

/** Posição da barra dentro da janela do semestre, em percentual da largura. */
function barra(a: Atividade, ini: string, fim: string) {
  const total = diasEntre(ini, fim) + 1;
  const de = a.inicio! < ini ? ini : a.inicio!, ate = a.fim! > fim ? fim : a.fim!;
  const esquerda = (diasEntre(ini, de) / total) * 100;
  const largura = Math.max(0.6, ((diasEntre(de, ate) + 1) / total) * 100);
  return { esquerda, largura, continuaAntes: a.inicio! < ini, continuaDepois: a.fim! > fim };
}

export default async function RelatorioCronograma({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ versao?: string }> }) {
  const { id } = await params;
  const { versao } = await searchParams;
  const usuario = await exigirUsuario();
  const { ator, obra } = await carregarObra(id);
  if (!pode(ator, "cronograma.ver")) notFound();
  const { lista } = await cronogramasDaObra(ator, id);
  const escolhido = lista.find((c) => c.id === versao) ?? lista.find((c) => c.situacao === "linha_base") ?? lista[0];
  if (!escolhido) notFound();
  const c = await obterCronograma(ator, escolhido.id);

  const meses = periodos(c.inicio, c.termino, "mes");
  const semestres: Periodo[][] = [];
  for (let i = 0; i < meses.length; i += 6) semestres.push(meses.slice(i, i + 6));
  const datadas = c.atividades.filter((a) => a.inicio && a.fim);
  const linhaBase = c.situacao === "linha_base";
  const mensal = c.unidadePeriodo === "mes" ? c.curva : null;
  const tres = await tresCronogramas(ator, c, lista).catch(() => null);
  const v = (n: number | null) => (n == null || Math.abs(n) < 0.005 ? "—" : numero(n, 2));
  const somaT = (f: (l: NonNullable<typeof tres>["linhas"][number]) => number | null) => (tres?.linhas ?? []).reduce((s, l) => s + (f(l) ?? 0), 0);

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">
        <Link href={`/obras/${id}/cronograma?versao=${c.id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        <a href={`/obras/${id}/cronograma/excel?versao=${c.id}`} className="botao botao-neutro"><FileSpreadsheet /> Excel</a>
        <BotaoImprimir />
      </div>
      <article className="rel rel-paisagem">
        <CabecalhoRelatorio orgao={usuario.orgaoNome} tipo="Cronograma físico-financeiro" titulo={`Cronograma · ${obra.codigo}`} subtitulo={obra.nome}
          selo={{ texto: `${ROTULO_SITUACAO_CRONO[c.situacao]} · versão ${c.versao}`, cor: linhaBase ? "verde" : "laranja" }}
          dados={[
            ["Contrato", rotuloContrato({ numero: c.contratoNumero, regime: c.contratoRegime })],
            ["Período", `${dataCurta(c.inicio)} a ${dataCurta(c.termino)}`],
            ["Prazo", `${c.prazoDias} dias ${c.calendario === "uteis" ? "úteis" : "corridos"}`],
            ["Posição em", dataHora(new Date())],
          ]} />

        <Secao numero={1} titulo="Resumo">
          <Indicadores itens={[
            { rotulo: "Término previsto", valor: dataCurta(c.termino), destaque: true, detalhe: c.fimContrato ? `Prazo contratual até ${dataCurta(c.fimContrato)}` : undefined },
            { rotulo: "Atividades", valor: String(c.atividades.length), detalhe: `${c.criticas} no caminho crítico` },
            ...(linhaBase ? [
              { rotulo: "Previsto até hoje", valor: pct(c.indicadores.previstoPct) },
              { rotulo: "Realizado", valor: pct(c.indicadores.realizadoPct), detalhe: c.atrasadas ? `${c.atrasadas} ${c.atrasadas === 1 ? "atividade atrasada" : "atividades atrasadas"}` : "Nenhuma atividade atrasada" },
            ] : []),
          ]} />
          {c.curva.length > 1 && (
            <CurvaS titulo="Desembolso previsto por período (R$) e acumulado (%)"
              periodos={c.curva.map((p) => ({ rotulo: p.rotulo, valor: Math.round(p.previsto), acumulado: p.previstoPct }))} />
          )}
        </Secao>

        {semestres.map((sem, k) => {
          const ini = sem[0].inicio, fim = sem[sem.length - 1].fim;
          const ativas = datadas.filter((a) => a.inicio! <= fim && a.fim! >= ini);
          const hojeNaJanela = linhaBase && c.hoje >= ini && c.hoje <= fim ? (diasEntre(ini, c.hoje) / (diasEntre(ini, fim) + 1)) * 100 : null;
          return (
            <Secao key={ini} numero={k + 2} quebra titulo={`Atividades de ${sem[0].rotulo} a ${sem[sem.length - 1].rotulo}`}
              descricao="Barra laranja: caminho crítico. Seta: a atividade começa antes ou continua depois deste período.">
              {ativas.length === 0 ? <p className="fraco">Nenhuma atividade neste período.</p> : (
                <table className="rel-tabela rel-fixa rel-gantt">
                  <colgroup>
                    <col style={{ width: "5%" }} /><col style={{ width: "27%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} /><col style={{ width: "4%" }} />
                    {linhaBase && <col style={{ width: "5%" }} />}<col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Cód.</th><th>Atividade</th><th>Início</th><th>Fim</th><th className="dir">Dias</th>{linhaBase && <th className="dir">Feito</th>}
                      <th className="rel-gantt-meses"><div style={{ gridTemplateColumns: sem.map((m) => `${diasEntre(m.inicio, m.fim) + 1}fr`).join(" ") }}>{sem.map((m) => <span key={m.inicio}>{m.rotulo}</span>)}</div></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ativas.map((a) => {
                      const b = barra(a, ini, fim);
                      return (
                        <tr key={a.id}>
                          <td>{a.codigo}</td>
                          <td>{a.nome}</td>
                          <td className="num">{dataCurta(a.inicio!)}</td>
                          <td className="num">{dataCurta(a.fim!)}</td>
                          <td className="dir num">{a.duracao}</td>
                          {linhaBase && <td className="dir num">{a.duracao > 0 ? `${numero(a.avancoAtual, 0)}%` : ""}</td>}
                          <td className="rel-gantt-faixa">
                            <div style={{ backgroundSize: `${100 / sem.length}% 100%` }}>
                              {hojeNaJanela != null && <i className="rel-gantt-hoje" style={{ left: `${hojeNaJanela}%` }} />}
                              {a.duracao === 0
                                ? <b className="rel-gantt-marco" style={{ left: `${b.esquerda}%` }} />
                                : <b className={`rel-gantt-barra${a.critica ? " critica" : ""}${b.continuaAntes ? " antes" : ""}${b.continuaDepois ? " depois" : ""}`} style={{ left: `${b.esquerda}%`, width: `${Math.min(b.largura, 100 - b.esquerda)}%` }}>
                                    {linhaBase && a.avancoAtual > 0 && <u style={{ width: `${Math.min(100, a.avancoAtual)}%` }} />}
                                  </b>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Secao>
          );
        })}

        {tres?.contratual ? (
          <Secao numero={semestres.length + 2} quebra titulo="Quadro por mês: orçado, contratado e previsto"
            descricao={[
              tres.orcamento ? `Estimativa: valor orçado do orçamento ${tres.orcamento.rotulo}.` : "Estimativa do orçamento indisponível.",
              `Contratual: contrato ${tres.contratual.contrato}, versão ${tres.contratual.versao}${tres.contratual.situacao === "linha_base" ? " (linha de base)" : " (em elaboração)"}.`,
              tres.previsao ? `Previsão: realizado até ${dataCurta(tres.hoje)} e saldo distribuído conforme a linha de base.` : "Previsão depois da linha de base.",
              `Linear: valor contratual ÷ ${tres.contratual.meses} meses.`,
            ].join(" ")}>
            <table className="rel-tabela">
              <thead><tr><th>Mês</th><th className="dir">Orçamento (R$)</th><th className="dir">Contratual (R$)</th><th className="dir">Previsão (R$)</th><th className="dir">Realizado (R$)</th><th className="dir">Linear (R$)</th></tr></thead>
              <tbody>
                {tres.linhas.map((l) => (
                  <tr key={l.chave}><td>{l.rotulo}</td><td className="dir num">{v(l.orcamento)}</td><td className="dir num">{v(l.contratual)}</td><td className="dir num">{v(l.previsao)}</td><td className="dir num">{v(l.realizado)}</td><td className="dir num">{v(l.linear)}</td></tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td>Total</td><td className="dir num">{tres.orcamento ? numero(somaT((l) => l.orcamento), 2) : "—"}</td><td className="dir num">{numero(somaT((l) => l.contratual), 2)}</td><td className="dir num">{tres.previsao ? numero(somaT((l) => l.previsao), 2) : "—"}</td><td className="dir num">{tres.previsao ? numero(somaT((l) => l.realizado), 2) : "—"}</td><td className="dir num">{numero(somaT((l) => l.linear), 2)}</td></tr>
              </tfoot>
            </table>
          </Secao>
        ) : mensal && (
          <Secao numero={semestres.length + 2} quebra titulo="Quadro físico-financeiro por mês" descricao="Previsto pela distribuição das atividades no calendário do cronograma. Realizado pelo avanço físico registrado.">
            <table className="rel-tabela">
              <thead><tr><th>Mês</th><th className="dir">Previsto (R$)</th><th className="dir">Previsto acumulado</th><th className="dir">%</th>{linhaBase && <><th className="dir">Realizado (R$)</th><th className="dir">%</th></>}</tr></thead>
              <tbody>
                {mensal.map((p) => (
                  <tr key={p.inicio}>
                    <td>{p.rotulo}</td>
                    <td className="dir num">{numero(p.previsto, 2)}</td>
                    <td className="dir num">{numero(p.previstoAcumulado, 2)}</td>
                    <td className="dir num">{pct(p.previstoPct)}</td>
                    {linhaBase && <><td className="dir num">{p.realizado == null ? "—" : numero(p.realizado, 2)}</td><td className="dir num">{p.realizadoPct == null ? "—" : pct(p.realizadoPct)}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </Secao>
        )}
        <RodapeRelatorio texto={`Cronograma da obra ${obra.codigo}, versão ${c.versao}. Emitido por ${usuario.nome} em ${dataHora(new Date())}.`} />
      </article>
    </div>
  );
}
