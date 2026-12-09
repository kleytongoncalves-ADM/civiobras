import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import Link from "@/componentes/Ligacao";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora, moeda, percentual, obraRotulo } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { obterPosicao } from "@/servicos/posicoes";

export const metadata: Metadata = { title: "Posição do contrato" };

export default async function PosicaoEmitida({ params, searchParams }: { params: Promise<{ id: string; pid: string }>; searchParams: Promise<{ igual?: string }> }) {
  const { id, pid } = await params;
  const { igual } = await searchParams;
  const u = await exigirUsuario();
  let p;
  try {
    p = await obterPosicao(comoAtor(u), pid);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  if (p.contratoId !== id) notFound();
  const r = p.retrato;
  const nn = String(p.numero).padStart(2, "0");
  const superada = p.versao < p.ultimaVersao;
  let s = 0;
  const n = () => ++s;

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">
        <Link href={`/contratos/${id}/posicoes`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        <BotaoImprimir />
      </div>
      {igual && <div className="aviso aviso-info nao-imprimir"><span>Esta data já tinha posição emitida e nenhum número mudou. Nada foi gravado.</span></div>}
      <article className="rel">
        <CabecalhoRelatorio orgao={u.orgaoNome} tipo="Posição do contrato" titulo={`Posição ${nn} · contrato ${r.contrato.numero}`} subtitulo={obraRotulo(r.contrato.obraCodigo, r.contrato.obraNome)}
          selo={superada ? { texto: `Substituída pela versão ${p.ultimaVersao}`, cor: "laranja" } : { texto: p.versao > 1 ? `Versão ${p.versao}` : "Posição emitida", cor: "verde" }}
          dados={[["Data de corte", dataCurta(r.corte)], ["Contratada", r.contrato.empresa ?? "Equipe própria"], ["Emitida em", dataHora(new Date(p.emitidaEm))], ["Emitida por", p.emitidaPor ?? "—"]]} />

        <Secao numero={n()} titulo="Resumo na data de corte">
          <Indicadores itens={[
            { rotulo: "Contratado", valor: moeda(r.contratado), detalhe: Number(r.aditivos) !== 0 ? `inicial ${moeda(r.valorInicial)}` : undefined, destaque: true },
            { rotulo: "Medido", valor: moeda(r.medido), detalhe: `${percentual(r.percentualMedido)} do contratado` },
            { rotulo: "Saldo a medir", valor: moeda(r.saldoAMedir) },
            { rotulo: "Pago", valor: moeda(r.pago), detalhe: `de ${moeda(r.liquido)} líquidos` },
            { rotulo: "A pagar", valor: moeda(r.aPagar) },
          ]} />
        </Secao>

        <Secao numero={n()} titulo="Financeiro">
          <table className="rel-tabela">
            <tbody>
              <tr><td>Valor inicial do contrato</td><td className="dir num">{moeda(r.valorInicial)}</td></tr>
              <tr><td>Aditivos em vigor no corte</td><td className="dir num">{moeda(r.aditivos)}</td></tr>
              <tr><td className="forte">Contratado</td><td className="dir num forte">{moeda(r.contratado)}</td></tr>
              <tr><td>Medido (valor bruto das medições aprovadas)</td><td className="dir num">{moeda(r.medido)}</td></tr>
              <tr><td>Glosas</td><td className="dir num">{moeda(r.glosado)}</td></tr>
              <tr><td>Retenções</td><td className="dir num">{moeda(r.retido)}</td></tr>
              <tr><td className="forte">Líquido a pagar das medições</td><td className="dir num forte">{moeda(r.liquido)}</td></tr>
              <tr><td>Pago</td><td className="dir num">{moeda(r.pago)}</td></tr>
              <tr><td className="forte">Falta pagar</td><td className="dir num forte">{moeda(r.aPagar)}</td></tr>
              <tr><td>Tributos retidos já recolhidos e caução devolvida</td><td className="dir num">{moeda(r.recolhido)}</td></tr>
              <tr><td>Tributos retidos a recolher</td><td className="dir num">{moeda(r.aRecolher)}</td></tr>
              <tr><td>Caução em garantia</td><td className="dir num">{moeda(r.caucaoEmGarantia)}</td></tr>
            </tbody>
          </table>
        </Secao>

        <Secao numero={n()} titulo="Avanço físico">
          {r.fisico ? (
            <Indicadores itens={[
              { rotulo: "Previsto pela linha de base", valor: percentual(r.fisico.previsto) },
              { rotulo: "Realizado", valor: percentual(r.fisico.realizado), destaque: true },
              { rotulo: "Diferença", valor: `${(r.fisico.realizado - r.fisico.previsto).toLocaleString("pt-BR", { maximumFractionDigits: 2, signDisplay: "exceptZero" })} p.p.` },
            ]} />
          ) : <p className="fraco">O contrato não tinha linha de base do cronograma.</p>}
        </Secao>

        <Secao numero={n()} titulo="Medições consideradas">
          {r.medicoes.length === 0 ? <p className="fraco">Nenhuma medição aprovada até a data de corte.</p> : (
            <table className="rel-tabela">
              <thead><tr><th>Medição</th><th>Fim do período</th><th>Aprovada em</th><th className="dir">Bruto</th><th className="dir">Líquido</th><th className="dir">Pago até o corte</th></tr></thead>
              <tbody>{r.medicoes.map((m) => (
                <tr key={`${m.numero}-${m.ajuste}`}><td>Medição {String(m.numero).padStart(2, "0")}{m.ajuste ? " (ajuste)" : ""}</td><td className="num">{dataCurta(m.periodoFim)}</td><td className="num">{dataCurta(m.aprovadaEm)}</td>
                  <td className="dir num">{moeda(m.bruto)}</td><td className="dir num">{moeda(m.liquido)}</td><td className="dir num">{moeda(m.pago)}</td></tr>
              ))}</tbody>
            </table>
          )}
        </Secao>

        {r.aditivosConsiderados.length > 0 && (
          <Secao numero={n()} titulo="Aditivos em vigor no corte">
            <table className="rel-tabela">
              <thead><tr><th>Aditivo</th><th>Vale desde</th><th className="dir">Valor</th></tr></thead>
              <tbody>{r.aditivosConsiderados.map((a) => (
                <tr key={a.numero}><td>{String(a.numero).padStart(2, "0")}º termo aditivo</td><td className="num">{dataCurta(a.data)}</td><td className="dir num">{moeda(a.valor)}</td></tr>
              ))}</tbody>
            </table>
          </Secao>
        )}

        <Secao numero={n()} titulo="Metodologia e fontes">
          <ul className="rel-metodologia">
            <li><b>Data de corte:</b> entram só os registros com data até {dataCurta(r.corte)}: medições aprovadas, pagamentos, recolhimentos, aditivos e avanços físicos.</li>
            <li><b>Contratado:</b> valor inicial mais os aditivos que já valiam no corte, pela data de eficácia ou, sem ela, pela data de assinatura.</li>
            <li><b>Medido e saldo:</b> medido é o valor bruto das medições aprovadas; o saldo a medir é o contratado menos o medido.</li>
            <li><b>Avanço físico:</b> previsto pela linha de base do cronograma e realizado pelos avanços lançados até o corte, ponderados pelo valor de cada atividade.</li>
            <li><b>Versões:</b> a posição emitida não é alterada. Se um registro anterior ao corte for corrigido, a nova emissão entra como outra versão do mesmo número.</li>
          </ul>
        </Secao>
        <RodapeRelatorio texto={`CiviObras · ${u.orgaoNome} · contrato ${r.contrato.numero} · posição ${nn}${p.versao > 1 ? ` v${p.versao}` : ""} · corte em ${dataCurta(r.corte)}`} />
      </article>
    </div>
  );
}
