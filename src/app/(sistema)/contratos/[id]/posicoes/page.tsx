import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import Link from "@/componentes/Ligacao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora, mesAno, moeda, percentual } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obterContrato, rotuloContrato } from "@/servicos/contratos";
import { hoje } from "@/servicos/medicoes";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { listarPosicoes, previsaoDeMedicoes } from "@/servicos/posicoes";
import { acaoEmitirPosicao } from "./acoes";

export const metadata: Metadata = { title: "Posição do contrato" };

/** Último dia do mês anterior: o corte mais comum do fechamento mensal. */
function fimDoMesAnterior(hj: string) {
  const d = new Date(`${hj.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

export default async function Posicoes({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  let k, posicoes, previsao;
  try {
    k = await obterContrato(ator, id);
    [posicoes, previsao] = await Promise.all([listarPosicoes(ator, id), previsaoDeMedicoes(ator, id).catch((e) => { if (e instanceof SemPermissao) return null; throw e; })]);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const hj = hoje();
  const emite = pode(ator, "medicao.aprovar") && k.situacao !== "rascunho";

  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/contratos">Contratos</Link><span>/</span>
            <Link href={`/contratos/${id}`} className="num">{rotuloContrato(k)}</Link>
          </div>
          <h1 className="titulo">Posição do contrato</h1>
          <p className="subtitulo">Retrato numerado do contrato numa data de corte. Lançamentos feitos depois não mudam uma posição já emitida.</p>
        </div>
        <div className="barra-acoes">
          <Link href={`/contratos/${id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        </div>
      </div>

      {emite && (
        <section className="cartao" style={{ marginBottom: 18 }}>
          <h2 className="cartao-titulo">Emitir posição</h2>
          <FormAcao acao={acaoEmitirPosicao.bind(null, id)} className="obras-busca" style={{ marginTop: 12 }} mostrarOk={false}>
            <div className="campo">
              <label htmlFor="pm-corte">Data de corte</label>
              <input id="pm-corte" name="corte" type="date" className="entrada-texto" defaultValue={fimDoMesAnterior(hj)} max={hj} required />
            </div>
            <div className="filtros-acoes">
              <BotaoEnviar enviando="Emitindo…">Emitir</BotaoEnviar>
            </div>
          </FormAcao>
        </section>
      )}

      {posicoes.length === 0 ? <div className="cartao vazio"><b>Nenhuma posição emitida</b></div> : (
        <div className="tabela-caixa">
          <table className="tabela">
            <thead><tr><th>Posição</th><th>Data de corte</th><th className="dir">Contratado</th><th className="dir">Medido</th><th className="dir">Pago</th><th className="dir">Saldo a medir</th><th>Emitida em</th></tr></thead>
            <tbody>
              {posicoes.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/contratos/${id}/posicoes/${p.id}`} className="forte sem-quebra">Posição {String(p.numero).padStart(2, "0")}</Link>{p.versao > 1 && <><br /><span className="fraco">versão {p.versao}</span></>}</td>
                  <td className="num">{dataCurta(p.dataCorte)}</td>
                  <td className="dir num">{moeda(p.retrato.contratado)}</td>
                  <td className="dir num">{moeda(p.retrato.medido)}<br /><span className="fraco">{percentual(p.retrato.percentualMedido)}</span></td>
                  <td className="dir num">{moeda(p.retrato.pago)}</td>
                  <td className="dir num forte">{moeda(p.retrato.saldoAMedir)}</td>
                  <td className="num">{dataHora(new Date(p.emitidaEm))}{p.emitidaPor && <><br /><span className="fraco">{p.emitidaPor}</span></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previsao && (
        <section style={{ marginTop: 18 }}>
          <h2 className="cartao-titulo" style={{ marginBottom: 4 }}>Previsão de medições por mês</h2>
          <p className="cartao-sub" style={{ marginBottom: 10 }}>
            Pelo cronograma do contrato (versão {previsao.cronogramaVersao}{previsao.linhaBase ? ", linha de base" : ", em elaboração"}) e pela média linear do mesmo total. O medido segue o mês em que termina o período da medição.
          </p>
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Mês</th><th className="dir">Pelo cronograma</th><th className="dir">Média linear</th><th className="dir">Medido</th></tr></thead>
              <tbody>
                {previsao.meses.map((m) => (
                  <tr key={m.mes}>
                    <td className="num">{mesAno(m.mes)}</td>
                    <td className="dir num">{moeda(m.peloCronograma)}</td>
                    <td className="dir num">{moeda(m.mediaLinear)}</td>
                    <td className="dir num">{m.medido != null ? moeda(m.medido) : <span className="fraco">—</span>}</td>
                  </tr>
                ))}
                <tr className="linha-total"><td className="forte">Total</td><td className="dir num forte">{moeda(previsao.total)}</td><td className="dir num forte">{moeda(previsao.total)}</td>
                  <td className="dir num forte">{moeda(previsao.meses.reduce((s, m) => s + Number(m.medido ?? 0), 0))}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
