import Link from "@/componentes/Ligacao";
import { moeda, percentual } from "@/lib/formato";
import type { Aditivo } from "@/servicos/aditivos";
import type { Extrato } from "@/servicos/medicoes";

const n = Number;
const sinal = (v: number) => `${v >= 0 ? "+" : "−"} ${moeda(Math.abs(v))}`;

/**
 * Situação financeira do contrato em uma faixa: valor atual, medido e aprovado, pago, a pagar e saldo contratual,
 * com a composição do valor atual (inicial, aditivos e reajuste). Os números saem do mesmo extrato
 * usado na aba Medições da obra e na página Pagamentos.
 */
export function SituacaoFinanceira({ id, direta, rascunho, valorInicial, valorOrcado, desconto, acrescimos, supressoes, valorContratual, valorAtual, aditivos, extrato }: {
  id: string; direta: boolean; rascunho: boolean;
  valorInicial: string; valorOrcado: string; desconto: string; acrescimos: string; supressoes: string; valorContratual: string; valorAtual: string;
  aditivos: Aditivo[]; extrato: Extrato | null;
}) {
  const reajuste = n(valorAtual) - n(valorContratual);
  const aditivado = n(acrescimos) !== 0 || n(supressoes) !== 0;
  const explicacao = [aditivado ? `aditivos ${sinal(n(acrescimos) - n(supressoes))}` : "", Math.abs(reajuste) >= 0.005 ? `reajuste ${sinal(reajuste)}` : ""].filter(Boolean).join(" · ");
  return (
    <section className="cartao surgir situacao-financeira" aria-labelledby="sf-titulo">
      <h2 className="cartao-titulo" id="sf-titulo">Situação financeira</h2>
      <div className="sf-faixa">
        <div className="sf-valor">
          <span>Valor atual</span><b className="num">{moeda(valorAtual)}</b>
          <small>{explicacao ? `Inicial ${moeda(valorInicial)} · ${explicacao}` : "Igual ao valor inicial"}</small>
        </div>
        {extrato && !rascunho && (
          <>
            <div className="sf-valor">
              <span>Medido e aprovado</span><b className="num">{moeda(extrato.medido)}</b>
              <small className="num">{percentual(extrato.executadoPct, 1)} do contrato</small>
            </div>
            {!direta && (
              <>
                <div className="sf-valor">
                  <span>Pago</span><b className="num">{moeda(extrato.pago)}</b>
                  <small className="num">Retido {moeda(extrato.retido)}</small>
                </div>
                <Link href={`/contratos/${id}?aba=pagamentos`} className="sf-valor sf-link">
                  <span>A pagar</span><b className="num">{moeda(extrato.aPagar)}</b>
                  <small>Aprovado e ainda não pago</small>
                </Link>
              </>
            )}
            <div className="sf-valor sf-destaque">
              <span>Saldo contratual</span><b className="num">{moeda(extrato.saldo)}</b>
              <small>Ainda pode ser medido</small>
            </div>
          </>
        )}
      </div>
      {extrato && !rascunho && !direta && (
        <p className="cartao-sub sf-nota">
          <b>Saldo contratual</b> é o valor do contrato que ainda não foi medido. <b>A pagar</b> é o que já foi aprovado nas medições, descontadas glosas e retenções, e ainda não teve o pagamento registrado.
        </p>
      )}
      <details className="detalhe-acao sf-composicao">
        <summary>Como chegamos ao valor atual</summary>
        <div className="rolagem-x" tabIndex={0}>
          <table className="tabela tabela-compacta" style={{ marginTop: 8 }}>
            <tbody>
              {n(desconto) > 0 && <tr><td>Valor orçado</td><td className="dir num">{moeda(valorOrcado)}</td></tr>}
              {n(desconto) > 0 && <tr><td>Desconto da proposta ({percentual(desconto)})</td><td className="dir num">− {moeda(n(valorOrcado) - n(valorInicial))}</td></tr>}
              <tr className="linha-total"><td>Valor inicial</td><td className="dir num">{moeda(valorInicial)}</td></tr>
              {aditivos.map((a) => {
                const v = n(a.acrescimo) - n(a.supressao);
                return v === 0 ? null : <tr key={a.id}><td><Link href={`/aditivos/${a.id}`}>{a.numero}º termo aditivo</Link><small className="fraco" style={{ display: "block" }}>{a.objeto}</small></td><td className="dir num">{sinal(v)}</td></tr>;
              })}
              {aditivado && aditivos.every((a) => n(a.acrescimo) === n(a.supressao)) && <tr><td>Aditivos</td><td className="dir num">{sinal(n(acrescimos) - n(supressoes))}</td></tr>}
              {Math.abs(reajuste) >= 0.005 && <tr><td><Link href={`/contratos/${id}?aba=alteracoes#aditivos`}>Reajuste e revisões de preço</Link></td><td className="dir num">{sinal(reajuste)}</td></tr>}
              <tr className="linha-total"><td>Valor atual</td><td className="dir num">{moeda(valorAtual)}</td></tr>
            </tbody>
          </table>
        </div>
        {!aditivado && Math.abs(reajuste) < 0.005 && <p className="cartao-sub">Sem aditivos assinados nem reajuste até agora.</p>}
      </details>
    </section>
  );
}
