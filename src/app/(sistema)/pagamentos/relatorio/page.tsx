import type { Metadata } from "next";
import { Fragment } from "react";
import { notFound } from "next/navigation";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { dataCurta, dataHora, diaLocal, mesAno, moeda, juntar } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_RETENCAO, rotuloMedicao } from "@/servicos/medicoes";
import { consultaDoRecorte, descreverRecorte, painelPagamentos, referenciaDoPagamento, ROTULO_CRITERIO, vesperaDoInicio } from "@/servicos/pagamentos";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { pode } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Relatório de pagamentos" };

type Busca = { criterio?: string; de?: string; ate?: string; competencia?: string; obra?: string; contrato?: string; contratada?: string };

/** Obra, competência e contrato numa linha que só quebra entre as partes. */
const Partes = ({ p }: { p: (string | null | false | undefined)[] }) => (
  <span className="fraco num rel-partes">{p.filter(Boolean).map((x, i) => <Fragment key={i}>{i ? " · " : ""}<span>{x}</span></Fragment>)}</span>
);

export default async function RelatorioPagamentos({ searchParams }: { searchParams: Promise<Busca> }) {
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  const vc = vocabulario(await perfilDaEmpresa(ator));
  const ex = vc.pagamento === "recebimento";
  const W = ex ? { aPagar: "a receber", APagar: "A receber", Pago: "Recebido", pago: "recebido", falta: "Falta receber", Pagamentos: "Recebimentos" }
    : { aPagar: "a pagar", APagar: "A pagar", Pago: "Pago", pago: "pago", falta: "Falta pagar", Pagamentos: "Pagamentos" };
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
        <CabecalhoRelatorio orgao={u.orgaoNome} tipo="Relatório financeiro" titulo={`${W.Pagamentos}, retenções e saldo ${W.aPagar}`} subtitulo={recorte}
          selo={Number(t.aPagar) > 0 ? { texto: `${W.APagar} ${moeda(t.aPagar)}`, cor: "laranja" } : { texto: `Sem saldo ${W.aPagar}`, cor: "verde" }}
          dados={[["Critério", ROTULO_CRITERIO[r.criterio]], ["Recorte", recorte], ["Posição em", porCompetencia ? dataHora(new Date()) : fim], ["Emitido por", u.nome]]} />

        <Secao numero={n()} titulo="Resumo" descricao={porCompetencia
          ? "Serviços medidos na competência e tudo o que já foi pago, retido e recolhido por eles, em qualquer data."
          : "Pagamentos e recolhimentos com data no período, de qualquer competência, e a posição a pagar no fim do período."}>
          {porCompetencia ? (
            <Indicadores itens={[
              { rotulo: W.APagar, valor: moeda(t.aPagar), destaque: true, detalhe: `${t.medicoesAPagar} ${t.medicoesAPagar === 1 ? "medição" : "medições"} com saldo` },
              { rotulo: W.Pago, valor: moeda(t.pago), detalhe: `de ${moeda(t.liquido)} líquidos` },
              { rotulo: "Aprovado", valor: moeda(t.aprovado), detalhe: `medido ${moeda(t.medido)} · glosado ${moeda(t.glosado)}` },
              { rotulo: "Retido", valor: moeda(t.retido), detalhe: `recolhido ${moeda(t.recolhido)} · a recolher ${moeda(t.aRecolher)}` },
            ]} />
          ) : (
            <Indicadores itens={[
              { rotulo: "Pago no período", valor: moeda(t.pago), destaque: true, detalhe: `${p.pagamentos.length} ${p.pagamentos.length === 1 ? "pagamento" : "pagamentos"}` },
              { rotulo: "Tributos recolhidos", valor: moeda(t.recolhido), detalhe: `a recolher em ${fim}: ${moeda(t.aRecolher)}` },
              { rotulo: "Aprovado no período", valor: moeda(t.aprovado), detalhe: `medido ${moeda(t.medido)} · glosado ${moeda(t.glosado)}` },
              { rotulo: `${W.APagar} em ${fim}`, valor: moeda(t.aPagar), detalhe: `${t.medicoesAPagar} ${t.medicoesAPagar === 1 ? "medição" : "medições"} com saldo` },
            ]} />
          )}
          <p className="rel-secao-desc" style={{ marginTop: 10 }}>
            {porCompetencia
              ? <>Conferência: aprovado {moeda(t.aprovado)} − retido {moeda(t.retido)} = líquido {moeda(t.liquido)}; líquido − {W.pago} {moeda(t.pago)} = {W.aPagar} {moeda(t.aPagar)}.</>
              : <>Conferência: {W.aPagar} {vespera ? `em ${dataCurta(vespera)}` : "no início"} {moeda(t.aPagarInicio ?? "0")} + líquido aprovado {moeda(t.liquido)} − {W.pago} {moeda(t.pago)} = {W.aPagar} em {fim} {moeda(t.aPagar)}.</>}
          </p>
        </Secao>

        <Secao numero={n()} titulo={porCompetencia ? "Medições da competência" : "Medições aprovadas no período"}>
          {p.medicoes.length === 0 ? <p className="fraco">Nenhuma medição aprovada no recorte.</p> : (
            <table className="rel-tabela rel-densa">
              <thead><tr><th>Medição</th><th>{vc.empresa}</th><th>Aprovada</th><th className="dir">Medido</th><th className="dir">Glosado</th><th className="dir">Aprovado</th>
                <th className="dir">Retido</th><th className="dir">Líquido</th><th className="dir">{porCompetencia ? W.Pago : `${W.Pago} até ${fim}`}</th><th className="dir">Saldo</th></tr></thead>
              <tbody>{p.medicoes.map((m) => (
                <tr key={m.id}><td><b>{rotuloMedicao(m)}</b><br /><Partes p={[m.competencia && mesAno(m.competencia), m.obraCodigo, m.contratoNumero]} /></td>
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
          <Secao numero={n()} titulo={porCompetencia ? `Medições ${W.aPagar}` : `${W.APagar} em ${fim}`}>
            <table className="rel-tabela">
              <thead><tr><th>Medição</th><th>{vc.empresa}</th><th>Aprovada</th><th>Nota fiscal</th><th className="dir">Líquido</th><th className="dir">{W.Pago}</th><th className="dir">{W.falta}</th></tr></thead>
              <tbody>{p.aPagar.map((m) => (
                <tr key={m.id}><td><b>{rotuloMedicao(m)}</b><br /><span className="fraco num">{juntar(m.competencia && mesAno(m.competencia), m.obraCodigo, m.contratoNumero)}</span></td>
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
              <thead><tr><th>Retenção</th><th>Medição</th><th>{vc.empresa}</th><th className="dir">Valor</th><th>Situação</th></tr></thead>
              <tbody>{p.retencoes.map((x) => {
                const caucao = x.tipo === "caucao";
                const naPosicao = x.recolhidaEm && (porCompetencia || x.recolhidaEm <= r.fim);
                return (
                  <tr key={x.id}><td>{x.tipo === "outra" && x.descricao ? x.descricao : ROTULO_RETENCAO[x.tipo]}</td>
                    <td>{rotuloMedicao(x)}<br /><span className="fraco num">{juntar(x.competencia && mesAno(x.competencia), x.obraCodigo, x.contratoNumero)}</span></td>
                    <td>{x.empresaNome ?? "—"}</td><td className="dir num">{moeda(x.valor)}</td>
                    <td className="num">{naPosicao ? `${caucao ? "Devolvida" : "Recolhida"} em ${dataCurta(x.recolhidaEm)} · ${x.documento}` : `${caucao ? "Em garantia" : "A recolher"}${x.recolhidaEm ? `; ${caucao ? "devolvida" : "recolhida"} em ${dataCurta(x.recolhidaEm)}` : ""}`}</td></tr>
                );
              })}</tbody>
              <tfoot><tr><td colSpan={3}>Recolhido {moeda(t.recolhido)} · a recolher {moeda(t.aRecolher)} · caução em garantia {moeda(t.caucaoEmGarantia)}</td>
                <td className="dir num">{moeda(p.retencoes.reduce((a, x) => a + Number(x.valor), 0))}</td><td /></tr></tfoot>
            </table>
          )}
        </Secao>

        <Secao numero={n()} titulo={porCompetencia ? `${W.Pagamentos} destas medições` : `${W.Pagamentos} no período`}>
          {p.pagamentos.length === 0 ? <p className="fraco">Nenhum {vc.pagamento} no recorte.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Data</th><th>Referente a</th><th>{vc.empresa}</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th></tr></thead>
              <tbody>{p.pagamentos.map((g) => (
                <tr key={g.id}><td className="num">{dataCurta(g.data)}</td><td>{g.estornoDe ? `Estorno: ${g.estornoMotivo ?? ""}` : referenciaDoPagamento(g)}<br /><span className="fraco num">{juntar(g.competencia && mesAno(g.competencia), g.obraCodigo, g.contratoNumero)}</span></td>
                  <td>{g.empresaNome ?? "—"}</td><td>{g.empenho ?? "—"}</td><td>{g.ordemBancaria ?? "—"}</td><td className="dir num">{moeda(g.valor)}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={5}>Total {vc.pago.toLowerCase()}</td><td className="dir num">{moeda(p.pagamentos.reduce((a, g) => a + Number(g.valor), 0))}</td></tr></tfoot>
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
