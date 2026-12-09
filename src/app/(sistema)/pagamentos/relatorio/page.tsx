import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { dataCurta, dataHora, diaLocal, mesAno, moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_RETENCAO, rotuloMedicao } from "@/servicos/medicoes";
import { consultaDoRecorte, descreverRecorte, painelPagamentos, referenciaDoPagamento, ROTULO_CRITERIO, vesperaDoInicio } from "@/servicos/pagamentos";
import { pode } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Relatório de pagamentos" };

type Busca = { criterio?: string; de?: string; ate?: string; competencia?: string; obra?: string; contrato?: string; contratada?: string };

export default async function RelatorioPagamentos({ searchParams }: { searchParams: Promise<Busca> }) {
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  if (!pode(ator, "medicao.ver")) notFound();
  const q = await searchParams;
  const p = await painelPagamentos(ator, { criterio: q.criterio, de: q.de, ate: q.ate, competencia: q.competencia, obraId: q.obra, contratoId: q.contrato, empresaId: q.contratada });
  const { totais: t, recorte: r } = p;
  const porCompetencia = r.criterio === "competencia";
  const consulta = consultaDoRecorte(r);
  const recorte = descreverRecorte(p);
  const fim = dataCurta(r.fim);
  const vespera = vesperaDoInicio(r);
  const somaPago = p.medicoes.reduce((s, m) => s + Number(m.pago), 0);
  const somaFalta = p.medicoes.reduce((s, m) => s + Number(m.falta), 0);
  let s = 0;
  const n = () => ++s;

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">
        <Link href={`/pagamentos${consulta ? `?${consulta}` : ""}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        <a href={`/pagamentos/excel${consulta ? `?${consulta}` : ""}`} className="botao botao-neutro"><FileSpreadsheet /> Excel</a>
        <BotaoImprimir />
      </div>
      <article className="rel rel-paisagem">
        <CabecalhoRelatorio orgao={u.orgaoNome} tipo="Relatório financeiro" titulo="Pagamentos, retenções e saldo a pagar" subtitulo={recorte}
          selo={Number(t.aPagar) > 0 ? { texto: `A pagar ${moeda(t.aPagar)}`, cor: "laranja" } : { texto: "Sem saldo a pagar", cor: "verde" }}
          dados={[["Critério", ROTULO_CRITERIO[r.criterio]], ["Recorte", recorte], ["Posição em", porCompetencia ? dataHora(new Date()) : fim], ["Emitido por", u.nome]]} />

        <Secao numero={n()} titulo="Resumo" descricao={porCompetencia
          ? "Serviços medidos na competência e tudo o que já foi pago, retido e recolhido por eles, em qualquer data."
          : "Pagamentos e recolhimentos com data no período, de qualquer competência, e a posição a pagar no fim do período."}>
          {porCompetencia ? (
            <Indicadores itens={[
              { rotulo: "A pagar", valor: moeda(t.aPagar), destaque: true, detalhe: `${t.medicoesAPagar} ${t.medicoesAPagar === 1 ? "medição" : "medições"} com saldo` },
              { rotulo: "Pago", valor: moeda(t.pago), detalhe: `de ${moeda(t.liquido)} líquidos` },
              { rotulo: "Aprovado", valor: moeda(t.aprovado), detalhe: `medido ${moeda(t.medido)} · glosado ${moeda(t.glosado)}` },
              { rotulo: "Retido", valor: moeda(t.retido), detalhe: `recolhido ${moeda(t.recolhido)} · a recolher ${moeda(t.aRecolher)}` },
            ]} />
          ) : (
            <Indicadores itens={[
              { rotulo: "Pago no período", valor: moeda(t.pago), destaque: true, detalhe: `${p.pagamentos.length} ${p.pagamentos.length === 1 ? "pagamento" : "pagamentos"}` },
              { rotulo: "Tributos recolhidos", valor: moeda(t.recolhido), detalhe: `a recolher em ${fim}: ${moeda(t.aRecolher)}` },
              { rotulo: "Aprovado no período", valor: moeda(t.aprovado), detalhe: `medido ${moeda(t.medido)} · glosado ${moeda(t.glosado)}` },
              { rotulo: `A pagar em ${fim}`, valor: moeda(t.aPagar), detalhe: `${t.medicoesAPagar} ${t.medicoesAPagar === 1 ? "medição" : "medições"} com saldo` },
            ]} />
          )}
          <p className="rel-secao-desc" style={{ marginTop: 10 }}>
            {porCompetencia
              ? <>Conferência: aprovado {moeda(t.aprovado)} − retido {moeda(t.retido)} = líquido {moeda(t.liquido)}; líquido − pago {moeda(t.pago)} = a pagar {moeda(t.aPagar)}.</>
              : <>Conferência: a pagar {vespera ? `em ${dataCurta(vespera)}` : "no início"} {moeda(t.aPagarInicio ?? "0")} + líquido aprovado {moeda(t.liquido)} − pago {moeda(t.pago)} = a pagar em {fim} {moeda(t.aPagar)}.</>}
          </p>
        </Secao>

        <Secao numero={n()} titulo={porCompetencia ? "Medições da competência" : "Medições aprovadas no período"}>
          {p.medicoes.length === 0 ? <p className="fraco">Nenhuma medição aprovada no recorte.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Medição</th><th>Contratada</th><th>Aprovada</th><th className="dir">Medido</th><th className="dir">Glosado</th><th className="dir">Aprovado</th>
                <th className="dir">Retido</th><th className="dir">Líquido</th><th className="dir">{porCompetencia ? "Pago" : `Pago até ${fim}`}</th><th className="dir">Saldo</th></tr></thead>
              <tbody>{p.medicoes.map((m) => (
                <tr key={m.id}><td><b>{rotuloMedicao(m)}</b><br /><span className="fraco num">{mesAno(m.competencia)} · {m.obraCodigo} · {m.contratoNumero}</span></td>
                  <td>{m.empresaNome ?? "—"}</td><td className="num">{dataCurta(diaLocal(m.aprovadaEm))}</td>
                  <td className="dir num">{moeda(m.medido)}</td><td className="dir num">{moeda(m.glosado)}</td><td className="dir num">{moeda(m.aprovado)}</td>
                  <td className="dir num">{moeda(m.retido)}</td><td className="dir num">{moeda(m.liquido)}</td><td className="dir num">{moeda(m.pago)}</td><td className="dir num">{moeda(m.falta)}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={3}>Total</td><td className="dir num">{moeda(t.medido)}</td><td className="dir num">{moeda(t.glosado)}</td><td className="dir num">{moeda(t.aprovado)}</td>
                <td className="dir num">{moeda(t.retido)}</td><td className="dir num">{moeda(t.liquido)}</td><td className="dir num">{moeda(somaPago)}</td><td className="dir num">{moeda(somaFalta)}</td></tr></tfoot>
            </table>
          )}
        </Secao>

        {p.aPagar.length > 0 && (
          <Secao numero={n()} titulo={porCompetencia ? "Medições a pagar" : `A pagar em ${fim}`}>
            <table className="rel-tabela">
              <thead><tr><th>Medição</th><th>Contratada</th><th>Aprovada</th><th>Nota fiscal</th><th className="dir">Líquido</th><th className="dir">Pago</th><th className="dir">Falta pagar</th></tr></thead>
              <tbody>{p.aPagar.map((m) => (
                <tr key={m.id}><td><b>{rotuloMedicao(m)}</b><br /><span className="fraco num">{mesAno(m.competencia)} · {m.obraCodigo} · {m.contratoNumero}</span></td>
                  <td>{m.empresaNome ?? "—"}</td><td className="num">{dataCurta(diaLocal(m.aprovadaEm))}</td><td>{m.notaFiscal ?? "Falta registrar"}</td>
                  <td className="dir num">{moeda(m.liquido)}</td><td className="dir num">{moeda(m.pago)}</td><td className="dir num">{moeda(m.falta)}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={6}>Total a pagar</td><td className="dir num">{moeda(t.aPagar)}</td></tr></tfoot>
            </table>
          </Secao>
        )}

        <Secao numero={n()} titulo={porCompetencia ? "Retenções destas medições" : `Retenções recolhidas no período e pendentes em ${fim}`}>
          {p.retencoes.length === 0 ? <p className="fraco">Nenhuma retenção no recorte.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Retenção</th><th>Medição</th><th>Contratada</th><th className="dir">Valor</th><th>Situação</th></tr></thead>
              <tbody>{p.retencoes.map((x) => {
                const caucao = x.tipo === "caucao";
                const naPosicao = x.recolhidaEm && (porCompetencia || x.recolhidaEm <= r.fim);
                return (
                  <tr key={x.id}><td>{x.tipo === "outra" && x.descricao ? x.descricao : ROTULO_RETENCAO[x.tipo]}</td>
                    <td>{rotuloMedicao(x)}<br /><span className="fraco num">{mesAno(x.competencia)} · {x.obraCodigo} · {x.contratoNumero}</span></td>
                    <td>{x.empresaNome ?? "—"}</td><td className="dir num">{moeda(x.valor)}</td>
                    <td className="num">{naPosicao ? `${caucao ? "Devolvida" : "Recolhida"} em ${dataCurta(x.recolhidaEm)} · ${x.documento}` : `${caucao ? "Em garantia" : "A recolher"}${x.recolhidaEm ? `; ${caucao ? "devolvida" : "recolhida"} em ${dataCurta(x.recolhidaEm)}` : ""}`}</td></tr>
                );
              })}</tbody>
              <tfoot><tr><td colSpan={3}>Recolhido {moeda(t.recolhido)} · a recolher {moeda(t.aRecolher)} · caução em garantia {moeda(t.caucaoEmGarantia)}</td>
                <td className="dir num">{moeda(p.retencoes.reduce((a, x) => a + Number(x.valor), 0))}</td><td /></tr></tfoot>
            </table>
          )}
        </Secao>

        <Secao numero={n()} titulo={porCompetencia ? "Pagamentos destas medições" : "Pagamentos no período"}>
          {p.pagamentos.length === 0 ? <p className="fraco">Nenhum pagamento no recorte.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Data</th><th>Medição</th><th>Contratada</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th></tr></thead>
              <tbody>{p.pagamentos.map((g) => (
                <tr key={g.id}><td className="num">{dataCurta(g.data)}</td><td>{referenciaDoPagamento(g)}<br /><span className="fraco num">{mesAno(g.competencia)} · {g.obraCodigo} · {g.contratoNumero}</span></td>
                  <td>{g.empresaNome ?? "—"}</td><td>{g.empenho ?? "—"}</td><td>{g.ordemBancaria ?? "—"}</td><td className="dir num">{moeda(g.valor)}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={5}>Total pago</td><td className="dir num">{moeda(p.pagamentos.reduce((a, g) => a + Number(g.valor), 0))}</td></tr></tfoot>
            </table>
          )}
        </Secao>

        <Secao numero={n()} titulo="Metodologia">
          <ul className="rel-metodologia">
            <li><b>Competência:</b> mês em que termina o período da medição. Por competência, o pago e o recolhido incluem todos os registros dessas medições, em qualquer data.</li>
            <li><b>Data do pagamento:</b> pagamentos e recolhimentos com data no período, de qualquer competência. As medições do período são as aprovadas nele; o saldo a pagar e o a recolher são os do fim do período.</li>
            <li><b>Valores:</b> aprovado = medido + reajuste − glosado; líquido = aprovado − retenções (tributos e caução); a pagar = líquido − pago.</li>
            <li><b>Recorte:</b> medições aprovadas de contratos com contratada, nas obras do seu acesso. Execução direta não gera pagamento.</li>
          </ul>
        </Secao>
        <RodapeRelatorio texto={`CiviObras · ${u.orgaoNome} · pagamentos · ${recorte} · gerado em ${dataHora(new Date())}`} />
      </article>
    </div>
  );
}
