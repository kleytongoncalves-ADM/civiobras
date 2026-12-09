import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { BarrasHorizontais, ColunasMensais, COR } from "@/componentes/relatorio/Graficos";
import { SemAcesso } from "@/componentes/SemAcesso";
import { dataCurta, dataHora, diaLocal, moeda, numero, percentual, juntar, obraRotulo } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { perfilDaEmpresa } from "@/servicos/empresa";
import { formatarDocumento } from "@/lib/documento";
import { fimDaExecucao, rotuloContrato, ROTULO_NATUREZA, ROTULO_REGIME_EXECUCAO, ROTULO_SITUACAO_CONTRATO } from "@/servicos/contratos";
import { detalheDoContrato, JANELA_RITMO, nomeDoMes } from "@/servicos/painel-contratos";
import { pode } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Ficha do contrato" };

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MES_LONGO = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const rotuloMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const mesLongo = (m: string) => `${MES_LONGO[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const SITUACAO_MEDICAO: Record<string, string> = { rascunho: "Em elaboração", atestada: "Atestada", aprovada: "Aprovada" };

/** Ficha completa do contrato, para imprimir ou salvar em PDF: valores, vigências, aditivos, medições, pagamentos e projeção. */
export default async function FichaDoContrato({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  const ex = (await perfilDaEmpresa(ator)).papel === "executora";
  if (!pode(ator, "contrato.ver")) return <SemAcesso modulo="os contratos" />;
  const d = await detalheDoContrato(ator, id);
  if (!d) notFound();
  const { linha: l } = d;
  const k = l.contrato;
  const hoje = diaLocal(new Date());
  const vigente = k.situacao === "vigente";
  const vigAtual = d.vigencias.find((v) => v.atual);
  const medido = Number(k.medido);
  const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
  const decorrido = vigAtual ? Math.min(100, Math.max(0, pct(Date.parse(hoje) - Date.parse(vigAtual.de), Date.parse(vigAtual.ate) - Date.parse(vigAtual.de) + 86_400_000))) : null;
  const mesesComPagamento = d.mensal.filter((m) => m.mes < hoje.slice(0, 7) && m.pago > 0);
  const mesesCompletos = d.mensal.filter((m) => m.mes < hoje.slice(0, 7) && m.mes >= (k.dataOrdemServico ?? k.dataAssinatura ?? "9999").slice(0, 7));
  const mediaMes = mesesCompletos.length ? mesesCompletos.reduce((s, m) => s + m.pago, 0) / mesesCompletos.length : null;
  const mesesFaltam = l.termino ? d.mensal.filter((m) => m.mes > hoje.slice(0, 7) && m.mes <= l.termino!.slice(0, 7)).length : 0;
  const gastoPrevisto = l.previsto != null ? l.saldoHoje - l.previsto : null;
  const acrescPct = Number(k.valorInicial) > 0 ? pct(Number(k.acrescimos), Number(k.valorInicial)) : 0;
  const assinados = d.aditivos.filter((a) => a.situacao === "assinado");
  const justificativas = [...d.aditivos.map((a) => ({ origem: `${a.numero}º aditivo${a.situacao === "assinado" ? "" : " (em tramitação)"}`, texto: a.justificativa })),
    ...(k.justificativaDiferencas ? [{ origem: "Diferenças entre proposta e orçamento", texto: k.justificativaDiferencas }] : [])];
  const graficoMensal = d.mensal.length <= 30;
  const linhasMes = d.mensal.map((m, i) => {
    const pagoAte = d.mensal.slice(0, i + 1).reduce((a, x) => a + x.pago, 0);
    const meds = d.medicoes.filter((x) => x.situacao === "aprovada" && x.fim.startsWith(m.mes));
    return { ...m, meds, saldo: l.valor - pagoAte, futuro: m.mes > hoje.slice(0, 7) };
  });

  const resumo: string[] = [];
  resumo.push(`${k.empresaNome ?? "Execução direta"}, ${rotuloContrato(k).toLowerCase()}${k.processo ? `, processo ${k.processo}` : ""}, assinado em ${dataCurta(k.dataAssinatura)}${d.vigencias.length > 1 ? `, com ${d.vigencias.length - 1} ${d.vigencias.length === 2 ? "prorrogação" : "prorrogações"} de vigência` : ""}.`);
  if (vigAtual) resumo.push(`A vigência atual vai de ${dataCurta(vigAtual.de)} a ${dataCurta(vigAtual.ate)}${decorrido != null ? ` (${numero(decorrido, 1)}% do tempo decorrido)` : ""}.`);
  resumo.push(`Valor atualizado ${moeda(l.valor)}; pago ${moeda(l.pago)} (${percentual(l.pctPago, 1)}) e saldo de ${moeda(l.saldoHoje)}.`);
  resumo.push(assinados.length ? `${assinados.length} ${assinados.length === 1 ? "aditivo assinado" : "aditivos assinados"}; acréscimos somam ${percentual(acrescPct, 1)} do valor original (limite de ${l.limiteAditivo}%).` : "O contrato não tem aditivo assinado.");
  if (vigente && l.previsto != null) resumo.push(l.acabaEm ? `No ritmo atual, o saldo acaba em ${nomeDoMes(l.acabaEm, hoje)}, antes do término: saldo previsto no fim de ${moeda(l.previsto)}.` : `Com o gasto previsto até o fim (${moeda(gastoPrevisto ?? 0)}), o saldo é suficiente: saldo previsto no fim de ${moeda(l.previsto)}.`);

  const conclusao: string[] = [];
  if (vigente) {
    conclusao.push(l.alertas.length ? `Pontos de atenção: ${l.alertas.map((a) => a.texto.toLowerCase()).join("; ")}.` : "Contrato sem risco pelos critérios do painel: vigência, saldo, cronograma e limite de aditivos.");
    if (l.fisico) conclusao.push(`Físico realizado de ${numero(l.fisico.realizado, 1)}% para ${numero(l.fisico.previsto, 1)}% previstos na linha de base.`);
  } else conclusao.push(`Contrato ${ROTULO_SITUACAO_CONTRATO[k.situacao].toLowerCase()}. Saldo não utilizado: ${moeda(l.saldoHoje)}.`);
  if (d.aPagar > 0) conclusao.push(`${moeda(d.aPagar)} em medições aprovadas aguardam pagamento.`);
  conclusao.push(d.aditivos.some((a) => a.situacao !== "assinado") ? "Há aditivo em tramitação, ainda não considerado nos valores." : "Nenhum aditivo em tramitação.");

  let s = 0;
  const n = () => ++s;

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">
        <Link href={`/contratos/${k.id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Abrir o contrato</Link>
        <BotaoImprimir rotulo="Imprimir ficha do contrato" />
      </div>
      <article className="rel">
        <CabecalhoRelatorio orgao={u.orgaoNome} tipo="Ficha do contrato · histórico completo" titulo={k.empresaNome ?? "Execução direta"} subtitulo={`${rotuloContrato(k)} · ${obraRotulo(k.obraCodigo, k.obraNome)}`}
          selo={vigente ? { texto: l.risco === "alto" ? "Risco alto" : l.risco === "medio" ? "Atenção" : "Sem risco", cor: l.risco === "alto" ? "vermelho" : l.risco === "medio" ? "laranja" : "verde" } : { texto: ROTULO_SITUACAO_CONTRATO[k.situacao], cor: "neutro" }}
          dados={[["Contrato", rotuloContrato(k)], ["Processo", k.processo ?? ""], ["Vigência atual", vigAtual ? `${dataCurta(vigAtual.de)} a ${dataCurta(vigAtual.ate)}` : ""], ["Posição em", dataHora(new Date())], ["Obra", obraRotulo(k.obraCodigo, k.obraNome)], ["Emitido por", u.nome]]} />

        <Secao numero={n()} titulo="Resumo executivo">
          <Indicadores itens={[
            { rotulo: "Valor atualizado", valor: moeda(l.valor), detalhe: `original ${moeda(k.valorInicial)}`, destaque: true },
            { rotulo: "Total pago", valor: moeda(l.pago), detalhe: `${d.pagamentos.length} ${d.pagamentos.length === 1 ? "pagamento" : "pagamentos"} · ${percentual(l.pctPago, 1)}` },
            { rotulo: "Saldo hoje", valor: moeda(l.saldoHoje), detalhe: `${percentual(pct(l.saldoHoje, l.valor), 1)} do valor` },
            { rotulo: "Média por mês", valor: mediaMes != null ? moeda(mediaMes) : "—", detalhe: mediaMes != null ? `${mesesCompletos.length} ${mesesCompletos.length === 1 ? "mês completo" : "meses completos"}` : "sem mês completo" },
            { rotulo: "Saldo previsto no fim", valor: l.previsto != null ? moeda(l.previsto) : "—", detalhe: l.acabaEm ? `acaba em ${nomeDoMes(l.acabaEm, hoje)}` : l.origemPrevisto === "cronograma" ? "pelo cronograma" : undefined },
          ]} />
          <ul className="rel-pontos">{resumo.map((x) => <li key={x}>{x}</li>)}</ul>
        </Secao>

        <Secao numero={n()} titulo="Identificação do contrato">
          <table className="rel-tabela rel-tabela-ficha">
            <tbody>
              <tr><th>{ex ? "Contratante" : "Contratada"}</th><td>{k.empresaNome ?? "Execução direta"}{k.empresaCnpj ? ` · ${formatarDocumento(k.empresaCnpj)}` : ""}</td></tr>
              <tr><th>Contrato</th><td>{rotuloContrato(k)} · {ROTULO_REGIME_EXECUCAO[k.regime]}</td></tr>
              <tr><th>Processo</th><td>{k.processo ?? "—"}</td></tr>
              <tr><th>Objeto</th><td>{k.objeto}</td></tr>
              <tr><th>Obra</th><td>{juntar(obraRotulo(k.obraCodigo, k.obraNome), ROTULO_NATUREZA[k.natureza])}</td></tr>
              <tr><th>Assinatura e ordem de serviço</th><td>{dataCurta(k.dataAssinatura)} · OS em {dataCurta(k.dataOrdemServico)}</td></tr>
              <tr><th>Prazo de execução</th><td>{k.prazoExecucaoDias ? `${k.prazoExecucaoDias} dias, até ${dataCurta(fimDaExecucao(k))}` : "—"}</td></tr>
              <tr><th>Vigência atual</th><td>{vigAtual ? `${dataCurta(vigAtual.de)} a ${dataCurta(vigAtual.ate)} · ${ROTULO_SITUACAO_CONTRATO[k.situacao].toLowerCase()}` : "—"}</td></tr>
              <tr><th>Gestor e fiscal</th><td>{k.gestorNome ?? "—"} · {k.fiscalNome ?? "—"}</td></tr>
              <tr><th>Data-base e reajuste</th><td>{dataCurta(k.dataBase)} · {k.indiceReajuste ?? "índice não informado"}</td></tr>
              <tr><th>Desconto da proposta</th><td>{percentual(Number(k.desconto), 2)}</td></tr>
            </tbody>
          </table>
        </Secao>

        <Secao numero={n()} titulo="Vigências e prorrogações" descricao="A vigência original e cada prorrogação assinada por aditivo. A linha destacada é a vigência atual.">
          {d.vigencias.length === 0 ? <p className="fraco">Vigência não informada no contrato.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Vigência</th><th>Origem</th><th className="dir">Dias</th><th className="dir">Pago no período (R$)</th></tr></thead>
              <tbody>{d.vigencias.map((v) => {
                const pagoV = d.pagamentos.filter((p) => p.data >= v.de && p.data <= v.ate).reduce((a, p) => a + p.valor, 0);
                return <tr key={v.de} className={v.atual ? "rel-linha-destaque" : undefined}><td className="num">{dataCurta(v.de)} a {dataCurta(v.ate)}</td><td>{v.rotulo}{v.atual ? " · atual" : ""}</td>
                  <td className="dir num">{numero((Date.parse(v.ate) - Date.parse(v.de)) / 86_400_000 + 1, 0)}</td><td className="dir num">{moeda(pagoV)}</td></tr>;
              })}</tbody>
            </table>
          )}
        </Secao>

        <Secao numero={n()} titulo="Alterações contratuais" descricao={`Aditivos de valor e prazo. Lei 14.133, art. 125: acréscimos até ${l.limiteAditivo}% do valor original${l.limiteAditivo === 50 ? " (reforma)" : ""}.`}>
          {d.aditivos.length === 0 ? <p className="fraco">Nenhuma alteração contratual registrada para este contrato.</p> : (
            <>
              <table className="rel-tabela">
                <thead><tr><th>Aditivo</th><th>Situação</th><th>Objeto</th><th className="dir">Acréscimo (R$)</th><th className="dir">Supressão (R$)</th><th className="dir">Prazo</th></tr></thead>
                <tbody>{d.aditivos.map((a) => (
                  <tr key={a.numero}><td className="num">{a.numero}º</td><td>{a.situacao === "assinado" ? `Assinado em ${dataCurta(a.dataAssinatura)}` : "Em tramitação"}</td><td>{a.objeto}</td>
                    <td className="dir num">{moeda(a.acrescimo)}</td><td className="dir num">{moeda(a.supressao)}</td><td className="dir num">{a.prazoDias ? `${a.prazoDias} dias` : "—"}{a.novaVigencia ? ` · até ${dataCurta(a.novaVigencia)}` : ""}</td></tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={3}>Assinados</td><td className="dir num">{moeda(k.acrescimos)}</td><td className="dir num">{moeda(k.supressoes)}</td><td className="dir num">{percentual(acrescPct, 1)} do original</td></tr></tfoot>
              </table>
            </>
          )}
          {d.reajuste > 0 && <p className="rel-nota-formula">Reajuste: {moeda(k.reajusteMedido)} já pago nas medições e {moeda(k.reajusteSaldo)} sobre o saldo{k.ultimoReajuste ? `, último em ${dataCurta(k.ultimoReajuste)}` : ""}.</p>}
        </Secao>

        <Secao numero={n()} titulo="Medições e pagamentos mês a mês" descricao="Medido = bruto das medições aprovadas com período terminando no mês. Pago = pagamentos registrados no mês. Saldo = valor atualizado menos o pago acumulado.">
          {linhasMes.length === 0 ? <p className="fraco">Sem datas de início para montar a linha do tempo.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Mês</th><th>Medição</th><th>Notas fiscais</th><th className="dir">Medido (R$)</th><th className="dir">Pago (R$)</th><th className="dir">Saldo no fim do mês (R$)</th></tr></thead>
              <tbody>{linhasMes.map((m, i) => (
                <tr key={m.mes} className={m.futuro ? "rel-linha-futura" : undefined}>
                  <td>{mesLongo(m.mes)}<small className="rel-mes-sub">mês {i + 1}{m.futuro ? " · ainda não chegou" : ""}</small></td>
                  <td>{m.meds.length ? m.meds.map((x) => `${x.numero}ª`).join(", ") : "—"}</td>
                  <td>{m.meds.map((x) => x.notas).filter(Boolean).join(", ") || "—"}</td>
                  <td className="dir num">{m.medido ? moeda(m.medido) : "—"}</td>
                  <td className="dir num">{m.pago ? moeda(m.pago) : "—"}</td>
                  <td className="dir num forte">{m.futuro ? "—" : moeda(m.saldo)}</td>
                </tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={3}>Total · {d.pagamentos.length} {d.pagamentos.length === 1 ? "pagamento" : "pagamentos"}</td><td className="dir num">{moeda(d.medicoes.filter((x) => x.situacao === "aprovada").reduce((a, x) => a + x.bruto, 0))}</td><td className="dir num">{moeda(l.pago)}</td><td className="dir num">{moeda(l.saldoHoje)}</td></tr></tfoot>
            </table>
          )}
          {mesesComPagamento.length > 0 && (graficoMensal
            ? <ColunasMensais titulo="Medido e pago por mês (R$)" sufixoTotal="no contrato" series={[{ rotulo: "Medido", cor: COR.bdi }, { rotulo: "Pago", cor: COR.maoDeObra }]}
                meses={d.mensal.map((m) => ({ rotulo: rotuloMes(m.mes), valores: [m.medido, m.pago] }))} />
            : <BarrasHorizontais titulo="Pago por ano (R$)" unidade="R$" casas={2} cor={COR.maoDeObra} itens={d.porAno.map((a) => ({ rotulo: a.ano, valor: a.valor }))} />)}
          {d.pagamentos.length > 0 && (
            <table className="rel-tabela" style={{ marginTop: 14 }}>
              <thead><tr><th>Data</th><th>Medição</th><th>Empenho</th><th>Liquidação</th><th>Ordem bancária</th><th className="dir">Valor (R$)</th></tr></thead>
              <tbody>{d.pagamentos.map((p, i) => <tr key={i}><td className="num">{dataCurta(p.data)}</td><td>{p.medicao}ª</td><td>{p.empenho ?? "—"}</td><td>{p.liquidacao ?? "—"}</td><td>{p.ordemBancaria ?? "—"}</td><td className="dir num">{moeda(p.valor)}</td></tr>)}</tbody>
            </table>
          )}
        </Secao>

        {d.medicoes.length > 0 && (
          <Secao numero={n()} titulo="Medições registradas" descricao="Líquido = bruto menos glosas e retenções.">
            <table className="rel-tabela">
              <thead><tr><th>Nº</th><th>Período</th><th>Situação</th><th className="dir">Bruto (R$)</th><th className="dir">Glosa (R$)</th><th className="dir">Retenção (R$)</th><th className="dir">Líquido (R$)</th><th className="dir">Pago (R$)</th></tr></thead>
              <tbody>{d.medicoes.map((m) => (
                <tr key={m.numero}><td className="num">{m.numero}ª</td><td className="num">{dataCurta(m.inicio)} a {dataCurta(m.fim)}</td><td>{SITUACAO_MEDICAO[m.situacao] ?? m.situacao}</td>
                  <td className="dir num">{moeda(m.bruto)}</td><td className="dir num">{moeda(m.glosa)}</td><td className="dir num">{moeda(m.retencao)}</td><td className="dir num">{moeda(m.liquido)}</td><td className="dir num">{moeda(m.pago)}</td></tr>
              ))}</tbody>
            </table>
          </Secao>
        )}

        {d.porAssunto.length > 0 && (
          <Secao numero={n()} titulo="Medido por assunto" descricao="Valor medido e aprovado por etapa da planilha contratual.">
            <table className="rel-tabela">
              <thead><tr><th>Assunto</th><th className="dir">No ano de {hoje.slice(0, 4)} (R$)</th><th className="dir">No contrato (R$)</th><th className="dir">Participação</th></tr></thead>
              <tbody>{d.porAssunto.map((x) => <tr key={x.assunto}><td>{x.assunto}</td><td className="dir num">{moeda(x.noAno)}</td><td className="dir num">{moeda(x.total)}</td><td className="dir num">{percentual(pct(x.total, medido), 1)}</td></tr>)}</tbody>
            </table>
          </Secao>
        )}

        <Secao numero={n()} titulo="Indicadores e projeção até o fim">
          <table className="rel-tabela rel-tabela-ficha">
            <tbody>
              <tr><th>Valor atualizado</th><td className="num">{moeda(l.valor)}</td></tr>
              <tr><th>Total pago</th><td className="num">{moeda(l.pago)} · {percentual(l.pctPago, 1)} do valor</td></tr>
              <tr><th>Saldo hoje</th><td className="num">{moeda(l.saldoHoje)}</td></tr>
              {decorrido != null && <tr><th>Tempo decorrido da vigência</th><td className="num">{percentual(decorrido, 1)}</td></tr>}
              <tr><th>Ritmo de pagamento</th><td className="num">{l.ritmoDia != null ? `${moeda(l.ritmoDia * 30.436875)} por mês (últimos ${JANELA_RITMO} dias ou desde o início)` : "sem histórico suficiente"}</td></tr>
              <tr><th>Média dos meses completos</th><td className="num">{mediaMes != null ? `${moeda(mediaMes)} · ${mesesCompletos.length} ${mesesCompletos.length === 1 ? "mês" : "meses"}` : "—"}</td></tr>
              <tr><th>Meses que faltam</th><td className="num">{vigente ? `${mesesFaltam} ${mesesFaltam === 1 ? "mês" : "meses"} (${numero(Math.max(0, l.diasTermino ?? 0), 0)} dias)` : "—"}</td></tr>
              <tr><th>Gasto previsto até o fim</th><td className="num">{gastoPrevisto != null && vigente ? moeda(gastoPrevisto) : "—"}</td></tr>
              <tr><th>Saldo previsto no fim da vigência</th><td className={`num forte${l.previsto != null && l.previsto < 0 ? " qc-negativo" : ""}`}>{l.previsto != null ? moeda(l.previsto) : "—"}</td></tr>
              {l.fisico && <tr><th>Físico realizado e previsto</th><td className="num">{numero(l.fisico.realizado, 1)}% de {numero(l.fisico.previsto, 1)}%</td></tr>}
            </tbody>
          </table>
          <p className="rel-nota-formula">
            {!vigente ? "Contrato fora da vigência: sem projeção."
              : l.previsto == null ? "Sem pagamentos há pelo menos 30 dias e sem cronograma com linha de base: não há base para projetar."
                : l.origemPrevisto === "cronograma" ? "Sem histórico de pagamento, a projeção usa o valor que falta executar pelo cronograma."
                  : `Saldo previsto = saldo hoje − ritmo de pagamento × dias até o término. ${l.acabaEm ? `O saldo acaba em ${nomeDoMes(l.acabaEm, hoje)}.` : "O saldo é suficiente até o término."}`}
          </p>
        </Secao>

        <Secao numero={n()} titulo="Justificativas registradas">
          {justificativas.length === 0 ? <p className="fraco">Nenhuma justificativa registrada para este contrato.</p>
            : <ul className="rel-pontos">{justificativas.map((j) => <li key={j.origem}><b>{j.origem}:</b> {j.texto}</li>)}</ul>}
        </Secao>

        <Secao numero={n()} titulo="Conclusão">
          <ul className="rel-pontos">{conclusao.map((x) => <li key={x}>{x}</li>)}</ul>
        </Secao>

        <Secao numero={n()} titulo="Metodologia e fontes">
          <ul className="rel-metodologia">
            <li><b>Valor atualizado:</b> valor original + acréscimos − supressões dos aditivos assinados + reajuste (pago nas medições e sobre o saldo), o mesmo da gestão de contratos.</li>
            <li><b>Pago e saldo:</b> soma dos pagamentos registrados nas medições. Saldo hoje = valor atualizado − pago.</li>
            <li><b>Projeção:</b> ritmo = pago nos últimos {JANELA_RITMO} dias (ou desde a ordem de serviço, se mais recente) ÷ dias do período; vale com pelo menos 30 dias de histórico. Sem isso, usa o que falta executar pela linha de base do cronograma.</li>
            <li><b>Risco:</b> alto com vigência vencida, saldo acabando antes do término, obra 20 pontos atrás do cronograma ou aditivos acima do limite; atenção com até 60 dias para o término, atraso de 10 pontos ou aditivos em 80% do limite.</li>
            <li><b>Fonte:</b> contrato, aditivos, medições, notas fiscais e pagamentos registrados no CiviObras.</li>
          </ul>
        </Secao>
        <RodapeRelatorio texto={`CiviObras · ${u.orgaoNome} · ficha do ${rotuloContrato(k).toLowerCase()} · ${k.empresaNome ?? "execução direta"} · gerado em ${dataHora(new Date())}`} />
      </article>
    </div>
  );
}
