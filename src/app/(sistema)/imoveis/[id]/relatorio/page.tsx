import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { BarrasHorizontais, ColunasMensais, COR } from "@/componentes/relatorio/Graficos";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora, moeda, numero, percentual } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { conteudoDoImovel, financeiroDoImovel, periodoPedido, ROTULO_SITUACAO_IMOVEL, ROTULO_TIPO_IMOVEL } from "@/servicos/imoveis";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { ROTULO_SITUACAO, rotuloIntervencao, type Situacao } from "@/servicos/rotulos";
import { EscolherPeriodo } from "./EscolherPeriodo";
import { SemAcesso } from "@/componentes/SemAcesso";

export const metadata: Metadata = { title: "Relatório do imóvel" };

const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (m: string) => `${MES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const ROTULO_ORC: Record<string, string> = { rascunho: "Em elaboração", aprovado: "Aprovado", cancelado: "Cancelado", substituido: "Substituído" };
/** Até 24 meses o gráfico é mensal; acima disso, por ano. */
const MESES_NO_GRAFICO = 24;

export default async function RelatorioImovel({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ de?: string; ate?: string; mes?: string; ano?: string }>;
}) {
  const { id } = await params;
  const busca = await searchParams;
  const pedido = periodoPedido(busca);
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  if (!pode(ator, "imovel.ver")) return <SemAcesso modulo="os imóveis" />;
  let dados: Awaited<ReturnType<typeof conteudoDoImovel>>, f: Awaited<ReturnType<typeof financeiroDoImovel>>;
  try {
    [dados, f] = await Promise.all([conteudoDoImovel(ator, id), financeiroDoImovel(ator, id, pedido)]);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const { imovel: i, obras } = dados;
  const t = f.totais;
  const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
  const local = [i.endereco, i.cep ? `CEP ${i.cep.slice(0, 5)}-${i.cep.slice(5)}` : null, `${i.municipio} / ${i.uf}`].filter(Boolean).join(" · ");
  const periodoTexto = f.periodo ? `${dataCurta(f.periodo.de)} a ${dataCurta(f.periodo.ate)} (${numero(f.periodo.dias, 0)} dias)` : "Sem lançamentos";
  const emAndamento = obras.filter((o) => ["contratada", "em_execucao", "paralisada"].includes(o.situacao)).length;
  const comFinanceiro = f.verFinanceiro && f.obras.some((o) => o.contratos > 0);
  const graficoMensal = f.mensal.length <= MESES_NO_GRAFICO;
  const maiorAno = f.anual.reduce<(typeof f.anual)[number] | null>((m, a) => (!m || a.pago > m.pago ? a : m), null);
  const maiorMes = f.mensal.reduce<(typeof f.mensal)[number] | null>((m, a) => (!m || a.pago > m.pago ? a : m), null);
  const qs = new URLSearchParams(Object.entries(
    pedido.modo === "mes" ? { mes: busca.mes ?? "" } : pedido.modo === "ano" ? { ano: busca.ano ?? "" } : { de: busca.de ?? "", ate: busca.ate ?? "" },
  ).filter(([, v]) => v)).toString();
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const tI = f.porIntervencao.reduce((s, l) => ({ obras: s.obras + l.obras, orcado: s.orcado + l.orcado, contratado: s.contratado + l.contratado,
    medido: s.medido + l.medidoNoPeriodo, pago: s.pago + l.pagoNoPeriodo }), { obras: 0, orcado: 0, contratado: 0, medido: 0, pago: 0 });

  // Fatos do resumo: só o que os números mostram.
  const pontos: string[] = [];
  pontos.push(`${obras.length} ${obras.length === 1 ? "obra" : "obras"} no imóvel, ${emAndamento} em andamento, e ${f.orcamentos.length} ${f.orcamentos.length === 1 ? "orçamento ativo" : "orçamentos ativos"}.`);
  if (comFinanceiro) {
    pontos.push(`Contratado ${moeda(t.contratado)}; medido ${moeda(t.medido)} (${percentual(pct(t.medido, t.contratado), 1)}) e pago ${moeda(t.pago)}.`);
    if (t.aPagar > 0) pontos.push(`${moeda(t.aPagar)} em medições aprovadas aguardam pagamento.`);
    if (f.medias && f.periodo) pontos.push(`No período, o imóvel custou em média ${moeda(f.medias.dia)} por dia, ${moeda(f.medias.mes)} por mês e ${moeda(f.medias.ano)} por ano${f.medias.anoProjetado ? " (projeção anual, o período tem menos de um ano)" : ""}.`);
    if (maiorMes && maiorMes.pago > 0 && f.mensal.length > 1) pontos.push(`Mês com maior desembolso: ${rotuloMes(maiorMes.mes)}, com ${moeda(maiorMes.pago)} (${percentual(pct(maiorMes.pago, f.noPeriodo.pago), 1)} do pago no período).`);
  }
  if (t.orcado > 0) pontos.push(`${t.orcamentosAprovados} ${t.orcamentosAprovados === 1 ? "orçamento aprovado soma" : "orçamentos aprovados somam"} ${moeda(t.orcado)}.`);
  let s = 0;
  const n = () => ++s;

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">
        <Link href={`/imoveis/${i.id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        <BotaoImprimir />
        <a href={`/imoveis/${i.id}/relatorio/excel${qs ? `?${qs}` : ""}`} className="botao botao-neutro"><FileSpreadsheet /> Excel</a>
      </div>
      {f.verFinanceiro && (
        <EscolherPeriodo key={qs} inicial={pedido.modo} hoje={hoje}
          valores={{ mes: busca.mes ?? "", ano: busca.ano ?? "", de: pedido.modo === "intervalo" ? f.periodo?.de ?? busca.de ?? "" : "", ate: pedido.modo === "intervalo" ? f.periodo?.ate ?? busca.ate ?? "" : "" }} />
      )}
      <article className="rel">
        <CabecalhoRelatorio orgao={u.orgaoNome} tipo="Relatório do imóvel" titulo={i.nome} subtitulo={`${ROTULO_TIPO_IMOVEL[i.tipo]} · ${i.municipio} / ${i.uf}`}
          selo={{ texto: ROTULO_SITUACAO_IMOVEL[i.situacao], cor: i.situacao === "ativo" ? "verde" : "neutro" }}
          dados={[["Endereço", local], ["Período apurado", periodoTexto], ["Obras", String(obras.length)], ["Identificação", i.codigo ?? ""], ["Posição em", dataHora(new Date())], ["Emitido por", u.nome]]} />

        <Secao numero={n()} titulo="Resumo executivo">
          {comFinanceiro && <Indicadores itens={[
            { rotulo: "Contratado", valor: moeda(t.contratado), destaque: true },
            { rotulo: "Medido", valor: moeda(t.medido), detalhe: `${percentual(pct(t.medido, t.contratado), 1)} do contratado` },
            { rotulo: "Pago", valor: moeda(t.pago), detalhe: `${percentual(pct(t.pago, t.medido), 1)} do medido` },
            { rotulo: "A pagar", valor: moeda(t.aPagar) },
            { rotulo: "Saldo a medir", valor: moeda(t.saldo) },
          ]} />}
          <ul className="rel-pontos">{pontos.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="rel-nota-formula" data-escopo>Entram só os gastos registrados no CiviObras. Água, luz e pessoal ficam de fora.</p>
          {!f.verFinanceiro && <p className="fraco">Seu perfil não consulta contratos e medições; o relatório mostra obras e orçamentos.</p>}
        </Secao>

        {f.verFinanceiro && (
          <Secao numero={n()} titulo="Custo médio do imóvel — R$"
            descricao="Quanto foi pago nas obras do imóvel, dividido pelo tempo do período apurado. Mostra o peso do imóvel no orçamento do órgão.">
            {f.medias && f.periodo ? (
              <>
                <Indicadores itens={[
                  { rotulo: "Pago no período", valor: moeda(f.noPeriodo.pago), detalhe: `${f.noPeriodo.pagamentos} ${f.noPeriodo.pagamentos === 1 ? "pagamento" : "pagamentos"}`, destaque: true },
                  { rotulo: "Custo médio por dia", valor: moeda(f.medias.dia), detalhe: `${numero(f.periodo.dias, 0)} dias corridos` },
                  { rotulo: "Custo médio por mês", valor: moeda(f.medias.mes), detalhe: f.medias.mesProjetado ? "projeção: período menor que um mês" : `${numero(f.periodo.dias / (365.2425 / 12), 1)} meses` },
                  { rotulo: "Custo médio por ano", valor: moeda(f.medias.ano), detalhe: f.medias.anoProjetado ? "projeção: período menor que um ano" : `${numero(f.periodo.dias / 365.2425, 2)} anos` },
                ]} />
                <p className="rel-nota-formula">Custo por dia = pago ÷ dias corridos do período. Por mês = pago ÷ (dias ÷ 30,44). Por ano = pago ÷ (dias ÷ 365,24). Medido no período (execução aprovada): {moeda(f.noPeriodo.medido)}.</p>
                {f.anual.length > 0 && (
                  <table className="rel-tabela" style={{ marginTop: 14 }}>
                    <thead><tr><th>Ano</th><th className="dir">Dias no período</th><th className="dir">Medido (R$)</th><th className="dir">Pago (R$)</th><th className="dir">Média por dia (R$)</th><th className="dir">Média por mês (R$)</th></tr></thead>
                    <tbody>{f.anual.map((a) => (
                      <tr key={a.ano}><td className="num forte">{a.ano}</td><td className="dir num">{numero(a.dias, 0)}</td><td className="dir num">{moeda(a.medido)}</td>
                        <td className="dir num">{moeda(a.pago)}</td><td className="dir num">{moeda(a.mediaDia)}</td><td className="dir num">{moeda(a.mediaDia * (365.2425 / 12))}</td></tr>
                    ))}</tbody>
                    <tfoot><tr><td>Período</td><td className="dir num">{numero(f.periodo.dias, 0)}</td><td className="dir num">{moeda(f.noPeriodo.medido)}</td><td className="dir num">{moeda(f.noPeriodo.pago)}</td>
                      <td className="dir num">{moeda(f.medias.dia)}</td><td className="dir num">{moeda(f.medias.mes)}</td></tr></tfoot>
                  </table>
                )}
                {f.anual.length > 1 && maiorAno && <p className="rel-nota-formula">Ano de maior desembolso: {maiorAno.ano}, com {moeda(maiorAno.pago)}. Anos incompletos no período têm a média calculada só pelos dias que entram nele.</p>}
              </>
            ) : <p className="fraco">Ainda não há pagamento nem medição aprovada nas obras deste imóvel{qs ? " no período escolhido" : ""}. O custo médio aparece com o primeiro lançamento.</p>}
          </Secao>
        )}

        {f.verFinanceiro && f.mensal.some((m) => m.medido || m.pago) && (
          <Secao numero={n()} titulo="Evolução do desembolso" descricao="Medido = bruto das medições aprovadas no mês. Pago = pagamentos registrados no mês.">
            {graficoMensal
              ? <ColunasMensais titulo="Medido e pago por mês (R$)" sufixoTotal="no período" series={[{ rotulo: "Medido", cor: COR.bdi }, { rotulo: "Pago", cor: COR.maoDeObra }]}
                  meses={f.mensal.map((m) => ({ rotulo: rotuloMes(m.mes), valores: [m.medido, m.pago] }))} />
              : <BarrasHorizontais titulo="Pago por ano (R$)" unidade="R$" casas={2} cor={COR.maoDeObra} itens={f.anual.map((a) => ({ rotulo: a.ano, valor: a.pago }))} />}
          </Secao>
        )}

        {f.obras.length > 0 && (
          <Secao numero={n()} titulo="Por tipo de intervenção — R$"
            descricao={comFinanceiro
              ? "Orçado e contratado são a posição atual das obras de cada intervenção. Medido e pago somam só os lançamentos com data dentro do período apurado."
              : "Obras do imóvel agrupadas pela intervenção informada no cadastro."}>
            <table className="rel-tabela" data-tabela="intervencao">
              <thead><tr><th>Intervenção</th><th className="dir">Obras</th>{pode(ator, "orcamento.ver") && <th className="dir">Orçado (R$)</th>}
                {comFinanceiro && <><th className="dir">Contratado (R$)</th><th className="dir">Medido no período (R$)</th><th className="dir">Pago no período (R$)</th></>}</tr></thead>
              <tbody>{f.porIntervencao.map((l) => (
                <tr key={l.intervencao ?? "nenhuma"}><td className="forte">{rotuloIntervencao(l.intervencao)}</td><td className="dir num">{l.obras}</td>
                  {pode(ator, "orcamento.ver") && <td className="dir num">{moeda(l.orcado)}</td>}
                  {comFinanceiro && <><td className="dir num">{moeda(l.contratado)}</td><td className="dir num">{moeda(l.medidoNoPeriodo)}</td><td className="dir num">{moeda(l.pagoNoPeriodo)}</td></>}</tr>
              ))}</tbody>
              <tfoot><tr><td>Total</td><td className="dir num">{tI.obras}</td>{pode(ator, "orcamento.ver") && <td className="dir num">{moeda(tI.orcado)}</td>}
                {comFinanceiro && <><td className="dir num">{moeda(tI.contratado)}</td><td className="dir num">{moeda(tI.medido)}</td><td className="dir num">{moeda(tI.pago)}</td></>}</tr></tfoot>
            </table>
            {comFinanceiro && f.periodo && <p className="rel-nota-formula">Conferência: o medido ({moeda(tI.medido)}) e o pago ({moeda(tI.pago)}) desta tabela são a soma das medições aprovadas e dos pagamentos das obras do imóvel de {dataCurta(f.periodo.de)} a {dataCurta(f.periodo.ate)}.</p>}
            {f.porIntervencao.some((l) => l.intervencao === null) && <p className="rel-nota-formula">“Não informada” reúne as obras cadastradas sem intervenção. Para classificá-las, edite a obra e escolha a intervenção.</p>}
          </Secao>
        )}

        <Secao numero={n()} titulo="Obras do imóvel" descricao={comFinanceiro ? "Valores dos contratos assinados, com aditivos. A pagar = líquido das medições aprovadas menos os pagamentos." : undefined}>
          {f.obras.length === 0 ? <p className="fraco">Nenhuma obra neste imóvel{pode(ator, "obra.ver_todas") ? "" : " no seu acesso"}.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Obra</th><th>Intervenção</th><th>Situação</th>{comFinanceiro && <><th className="dir">Contratado (R$)</th><th className="dir">Medido (R$)</th><th className="dir">Medido</th><th className="dir">Pago (R$)</th><th className="dir">A pagar (R$)</th><th className="dir">Saldo (R$)</th></>}</tr></thead>
              <tbody>{f.obras.map((o) => (
                <tr key={o.id}><td><b className="num">{o.codigo}</b> {o.nome}</td><td>{rotuloIntervencao(o.intervencao)}</td><td>{ROTULO_SITUACAO[o.situacao as Situacao] ?? o.situacao}</td>
                  {comFinanceiro && <><td className="dir num">{o.contratos ? moeda(o.contratado) : "—"}</td><td className="dir num">{moeda(o.medido)}</td><td className="dir num">{o.contratado ? percentual(pct(o.medido, o.contratado), 1) : "—"}</td>
                    <td className="dir num">{moeda(o.pago)}</td><td className="dir num">{moeda(o.aPagar)}</td><td className="dir num">{moeda(o.saldo)}</td></>}</tr>
              ))}</tbody>
              {comFinanceiro && <tfoot><tr><td colSpan={3}>Total</td><td className="dir num">{moeda(t.contratado)}</td><td className="dir num">{moeda(t.medido)}</td><td className="dir num">{percentual(pct(t.medido, t.contratado), 1)}</td>
                <td className="dir num">{moeda(t.pago)}</td><td className="dir num">{moeda(t.aPagar)}</td><td className="dir num">{moeda(t.saldo)}</td></tr></tfoot>}
            </table>
          )}
        </Secao>

        {pode(ator, "orcamento.ver") && (
          <Secao numero={n()} titulo="Orçamentos do imóvel" descricao="Orçamentos das obras do imóvel e os feitos direto no imóvel, sem obra. Valores com BDI.">
            {f.orcamentos.length === 0 ? <p className="fraco">Nenhum orçamento ativo neste imóvel.</p> : (
              <table className="rel-tabela">
                <thead><tr><th>Orçamento</th><th>Vínculo</th><th>Situação</th><th className="dir">Valor (R$)</th></tr></thead>
                <tbody>{f.orcamentos.map((o) => (
                  <tr key={o.id}><td><b className="num">{o.rotulo}</b> {o.nome}</td><td>{o.obraCodigo ? `Obra ${o.obraCodigo}` : "Direto no imóvel"}</td><td>{ROTULO_ORC[o.situacao] ?? o.situacao}</td><td className="dir num">{moeda(o.total)}</td></tr>
                ))}</tbody>
                {t.orcado > 0 && <tfoot><tr><td colSpan={3}>Aprovados</td><td className="dir num">{moeda(t.orcado)}</td></tr></tfoot>}
              </table>
            )}
          </Secao>
        )}

        {f.verFinanceiro && f.pagamentos.length > 0 && (
          <Secao numero={n()} titulo="Pagamentos no período" quebra>
            <table className="rel-tabela">
              <thead><tr><th>Data</th><th>Obra</th><th>Contrato</th><th>Empresa</th><th className="dir">Medição</th><th className="dir">Valor (R$)</th></tr></thead>
              <tbody>{f.pagamentos.map((p, k) => (
                <tr key={k}><td className="num">{dataCurta(p.data)}</td><td className="num">{p.obraCodigo}</td><td className="num">{p.contratoNumero}</td><td>{p.empresa ?? "Execução direta"}</td><td className="dir num">{p.medicao ?? "—"}</td><td className="dir num">{moeda(p.valor)}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={5}>Total pago no período</td><td className="dir num">{moeda(f.noPeriodo.pago)}</td></tr></tfoot>
            </table>
          </Secao>
        )}

        <Secao numero={n()} titulo="Metodologia e fontes">
          <ul className="rel-metodologia">
            <li><b>Obras do imóvel:</b> obras vinculadas a {i.nome}{pode(ator, "obra.ver_todas") ? "" : ", só as do seu acesso"}. Orçamentos de obra seguem o imóvel da obra; orçamentos sem obra entram pelo vínculo direto.</li>
            <li><b>Financeiro:</b> mesmos números do painel gerencial. Contratado é o valor atual dos contratos assinados, com aditivos e reajustes; medido é o bruto das medições aprovadas; pago, os pagamentos registrados.</li>
            <li><b>Custo médio:</b> pagamentos com data dentro do período, divididos pelos dias corridos (do primeiro ao último dia, inclusive), por 30,44 dias por mês e por 365,24 dias por ano. Com menos de um mês ou de um ano, o valor mensal ou anual é uma projeção do ritmo do período.</li>
            <li><b>Período:</b> {f.periodo ? (f.periodo.informado ? `escolhido no filtro (mês, ano ou intervalo), de ${dataCurta(f.periodo.de)} a ${dataCurta(f.periodo.ate)}` : `do início do primeiro contrato ou do primeiro lançamento (${dataCurta(f.periodo.de)}) até a data de emissão`) : "sem lançamentos financeiros"}.</li>
            <li><b>Intervenção:</b> obra nova, reforma, manutenção ou inspeção pós-obra, conforme o cadastro de cada obra.</li>
            <li><b>O que entra:</b> só os gastos registrados no CiviObras (orçamentos, contratos, medições e pagamentos das obras). Água, luz, pessoal e outras despesas de custeio do imóvel ficam de fora.</li>
            <li><b>Fonte:</b> cadastro do imóvel, obras, contratos, medições, pagamentos e orçamentos registrados no CiviObras.</li>
          </ul>
        </Secao>
        <RodapeRelatorio texto={`CiviObras · ${u.orgaoNome} · relatório do imóvel ${i.nome} · gerado em ${dataHora(new Date())}`} />
      </article>
    </div>
  );
}
