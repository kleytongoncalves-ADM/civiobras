import Link from "@/componentes/Ligacao";
import { ArrowRight, Info } from "lucide-react";
import { EtiquetaPagamento } from "@/componentes/Etiquetas";
import { dataCurta, moeda, paraCampo } from "@/lib/formato";
import { hoje, rotuloMedicao, type SituacaoPagamento } from "@/servicos/medicoes";
import type { MedicaoFinanceira, PainelPagamentos } from "@/servicos/pagamentos";
import { rotuloMesCurto } from "@/servicos/pagamentos";
import { RegistrarPagamento } from "@/app/(sistema)/pagamentos/Controles";

const n = Number;
const situacaoDe = (m: Pick<MedicaoFinanceira, "liquido" | "pago">): SituacaoPagamento =>
  n(m.liquido) <= 0 ? "sem_valor" : n(m.pago) <= 0 ? "a_pagar" : n(m.pago) >= n(m.liquido) ? "paga" : "parcial";

/**
 * Pagamentos de um contrato, com os mesmos dados da página Pagamentos (filtrada pelo contrato):
 * o que falta pagar em cada medição aprovada, o registro do pagamento e o histórico.
 */
export function PagamentosDoContrato({ contratoId, p, registra }: { contratoId: string; p: PainelPagamentos; registra: boolean }) {
  const t = p.totais;
  const hj = hoje();
  const empenho = [...p.pagamentos].sort((a, b) => b.data.localeCompare(a.data)).find((x) => x.empenho)?.empenho ?? "";
  const aRecolher = p.retencoes.filter((r) => !r.recolhidaEm && r.tipo !== "caucao");
  return (
    <div className="grade">
      <p className="aviso aviso-info"><Info /><span>O CiviObras registra e acompanha os pagamentos feitos pelo setor financeiro. Ele não transfere dinheiro.</span></p>

      <div className="indicadores">
        <div className="indicador"><span>Aprovado</span><b className="num">{moeda(t.aprovado)}</b><small>Medido, com reajuste e sem glosas</small></div>
        <div className="indicador"><span>Retido</span><b className="num">{moeda(t.retido)}</b><small>Impostos e caução</small></div>
        <div className="indicador"><span>Pago</span><b className="num">{moeda(t.pago)}</b><small>Líquido {moeda(t.liquido)}</small></div>
        <div className="indicador indicador-destaque"><span>A pagar</span><b className="num">{moeda(t.aPagar)}</b><small>{t.medicoesAPagar === 1 ? "1 medição" : `${t.medicoesAPagar} medições`}</small></div>
      </div>

      <section className="cartao surgir" id="pagamentos">
        <h2 className="cartao-titulo">Medições aprovadas com valor a pagar</h2>
        {p.aPagar.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma medição aprovada com valor a pagar.</p> : (
          <ul className="pc-lista">
            {p.aPagar.map((m) => (
              <li key={m.id} className="pc-item">
                <div className="pc-topo">
                  <Link href={`/medicoes/${m.id}#pagamento`} className="forte">{rotuloMedicao(m)}</Link>
                  <span className="fraco num">{rotuloMesCurto(m.competencia)} · {m.notaFiscal ?? "nota fiscal a registrar"}</span>
                  <EtiquetaPagamento situacao={situacaoDe(m)} />
                </div>
                <dl className="contas-pagamento contas-em-linha">
                  <div><dt>Aprovado</dt><dd className="num">{moeda(m.aprovado)}</dd></div>
                  <div><dt>Retido</dt><dd className="num">− {moeda(m.retido)}</dd></div>
                  <div><dt>Líquido</dt><dd className="num">{moeda(m.liquido)}</dd></div>
                  <div><dt>Já pago</dt><dd className="num">− {moeda(m.pago)}</dd></div>
                  <div className="destaque"><dt>Falta pagar</dt><dd className="num">{moeda(m.falta)}</dd></div>
                </dl>
                <div className="pc-acao">
                  {registra ? (
                    <RegistrarPagamento medicaoId={m.id} temNota={!!m.notaFiscal} hoje={hj} sugestaoNota={paraCampo(String(n(m.aprovado).toFixed(2)))}
                      aPagar={paraCampo(m.falta)} empenho={empenho} compacto
                      resumo={`${rotuloMedicao(m)} · contrato ${m.contratoNumero}${m.notaFiscal ? ` · ${m.notaFiscal}` : ""}`}
                      contas={[{ rotulo: "Aprovado", valor: moeda(m.aprovado) }, { rotulo: "Retenções", valor: `− ${moeda(m.retido)}` }, { rotulo: "Líquido", valor: moeda(m.liquido) },
                        { rotulo: "Já pago", valor: `− ${moeda(m.pago)}` }, { rotulo: "Disponível para registrar", valor: moeda(m.falta), destaque: true }]} />
                  ) : <Link href={`/medicoes/${m.id}#pagamento`} className="botao-texto">Abrir medição <ArrowRight /></Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao surgir">
        <div className="barra-acoes">
          <h2 className="cartao-titulo">Pagamentos registrados</h2>
          <Link href={`/pagamentos?contrato=${contratoId}`} className="botao-texto sem-quebra" style={{ marginLeft: "auto" }}>Ver na página Pagamentos <ArrowRight /></Link>
        </div>
        {p.pagamentos.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhum pagamento registrado.</p> : (
          <div className="tabela-caixa" style={{ marginTop: 12 }}>
            <table className="tabela tabela-compacta">
              <thead><tr><th>Data</th><th>Medição</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th></tr></thead>
              <tbody>
                {[...p.pagamentos].sort((a, b) => b.data.localeCompare(a.data)).map((x) => (
                  <tr key={x.id}>
                    <td className="num">{dataCurta(x.data)}</td>
                    <td><Link href={`/medicoes/${x.medicaoId}#pagamento`}>{rotuloMedicao(x)}</Link></td>
                    <td>{x.empenho ?? "—"}</td>
                    <td>{x.ordemBancaria ?? "—"}</td>
                    <td className="dir num forte">{moeda(x.valor)}</td>
                  </tr>
                ))}
                <tr className="linha-total"><td colSpan={4}>Total pago</td><td className="dir num">{moeda(t.pago)}</td></tr>
              </tbody>
            </table>
          </div>
        )}
        {aRecolher.length > 0 && (
          <p className="cartao-sub" style={{ marginTop: 12 }}>
            {aRecolher.length === 1 ? "1 retenção" : `${aRecolher.length} retenções`} a recolher ({moeda(t.aRecolher)}). <Link href={`/pagamentos?contrato=${contratoId}#retencoes`}>Registrar recolhimento</Link>
          </p>
        )}
      </section>
    </div>
  );
}
