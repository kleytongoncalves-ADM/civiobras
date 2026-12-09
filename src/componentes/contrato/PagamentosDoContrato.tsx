import Link from "@/componentes/Ligacao";
import { ArrowRight, Info, Paperclip } from "lucide-react";
import { EtiquetaPagamento } from "@/componentes/Etiquetas";
import { dataCurta, moeda } from "@/lib/formato";
import { hoje, rotuloMedicao, type SituacaoPagamento } from "@/servicos/medicoes";
import type { LancamentoPagamento, NotaDoContrato } from "@/servicos/lancamentos";
import type { MedicaoFinanceira, PainelPagamentos } from "@/servicos/pagamentos";
import { referenciaDoPagamento, rotuloMesCurto } from "@/servicos/pagamentos";
import { acaoEstornarPagamento, acaoNotaFiscalNoContrato, acaoRegistrarPagamento } from "@/app/(sistema)/pagamentos/acoes";
import { BotaoEstornar, BotaoRegistrarPagamento, type DadosDoFormPagamento } from "./FormPagamento";
import { BotaoNotaFiscal } from "./NotaFiscal";

const n = Number;
const situacaoDe = (m: Pick<MedicaoFinanceira, "liquido" | "pago">): SituacaoPagamento =>
  n(m.liquido) <= 0 ? "sem_valor" : n(m.pago) <= 0 ? "a_pagar" : n(m.pago) >= n(m.liquido) ? "paga" : "parcial";

/**
 * Pagamentos do contrato: o que falta pagar nas medições aprovadas, os pagamentos e estornos registrados (com ou sem medição)
 * e as notas fiscais. O registro é um formulário só; nada aqui transfere dinheiro.
 */
export function PagamentosDoContrato({ contratoId, p, lancamentos, notas, dados, registra, executora = false }: {
  contratoId: string; p: PainelPagamentos; lancamentos: LancamentoPagamento[]; notas: NotaDoContrato[]; dados: DadosDoFormPagamento | null; registra: boolean; executora?: boolean;
}) {
  const V = executora
    ? { nome: "recebimento", Pago: "Recebido", jaPago: "Já recebido", devido: "A receber", aPagar: "a receber", total: "Total recebido", pagina: "Recebimentos", aviso: "Registre aqui o que a empresa recebeu do cliente. O CiviObras acompanha os valores; ele não movimenta dinheiro." }
    : { nome: "pagamento", Pago: "Pago", jaPago: "Já pago", devido: "Devido e não pago", aPagar: "a pagar", total: "Total pago", pagina: "Pagamentos", aviso: "Registre aqui os pagamentos feitos pela empresa nos próprios sistemas. O CiviObras acompanha os valores; ele não transfere dinheiro." };
  const t = p.totais;
  const hj = hoje();
  const aRecolher = p.retencoes.filter((r) => !r.recolhidaEm && r.tipo !== "caucao");
  const pago = lancamentos.reduce((s, x) => s + n(x.valor), 0);
  const faturado = notas.reduce((s, x) => s + n(x.valor), 0);
  const semMedicao = lancamentos.filter((x) => !x.medicaoId).reduce((s, x) => s + n(x.valor), 0);
  return (
    <div className="grade">
      <p className="aviso aviso-info"><Info /><span>{V.aviso}</span></p>

      <div className="indicadores">
        <div className="indicador"><span>Aprovado</span><b className="num">{moeda(t.aprovado)}</b><small>Medições aprovadas, sem glosas</small></div>
        <div className="indicador"><span>Faturado</span><b className="num">{moeda(faturado)}</b><small>{notas.length === 1 ? "1 nota fiscal" : `${notas.length} notas fiscais`}</small></div>
        <div className="indicador"><span>{V.Pago}</span><b className="num">{moeda(pago)}</b><small>{semMedicao ? `${moeda(semMedicao)} sem medição` : "Já descontados os estornos"}</small></div>
        <div className="indicador indicador-destaque"><span>{V.devido}</span><b className="num">{moeda(t.aPagar)}</b><small>{t.medicoesAPagar === 1 ? "1 medição aprovada" : `${t.medicoesAPagar} medições aprovadas`}</small></div>
      </div>

      {registra && dados && (
        <div className="barra-acoes">
          <BotaoRegistrarPagamento dados={dados} acao={acaoRegistrarPagamento.bind(null, contratoId)} hoje={hj} />
          <BotaoNotaFiscal acao={acaoNotaFiscalNoContrato.bind(null, contratoId)} hoje={hj} medicoes={dados.medicoes} />
        </div>
      )}

      {p.aPagar.length > 0 && (
        <section className="cartao surgir" id="a-pagar">
          <h2 className="cartao-titulo">Medições aprovadas com valor {V.aPagar}</h2>
          <ul className="pc-lista">
            {p.aPagar.map((m) => (
              <li key={m.id} className="pc-item">
                <div className="pc-topo">
                  <Link href={`/medicoes/${m.id}#pagamento`} className="forte">{rotuloMedicao(m)}</Link>
                  <span className="fraco num">{rotuloMesCurto(m.competencia)} · {m.notaFiscal ? (/^nf\b/i.test(m.notaFiscal) ? m.notaFiscal : `NF ${m.notaFiscal}`) : "sem nota fiscal"}</span>
                  <EtiquetaPagamento situacao={situacaoDe(m)} />
                </div>
                <dl className="contas-pagamento contas-em-linha">
                  <div><dt>Aprovado</dt><dd className="num">{moeda(m.aprovado)}</dd></div>
                  <div><dt>Retido</dt><dd className="num">− {moeda(m.retido)}</dd></div>
                  <div><dt>Líquido</dt><dd className="num">{moeda(m.liquido)}</dd></div>
                  <div><dt>{V.jaPago}</dt><dd className="num">− {moeda(m.pago)}</dd></div>
                  <div className="destaque"><dt>{executora ? "Falta receber" : "Falta pagar"}</dt><dd className="num">{moeda(m.falta)}</dd></div>
                </dl>
                <div className="pc-acao">
                  {registra && dados
                    ? <BotaoRegistrarPagamento dados={dados} acao={acaoRegistrarPagamento.bind(null, contratoId)} hoje={hj} medicaoInicial={m.id} compacto />
                    : <Link href={`/medicoes/${m.id}#pagamento`} className="botao-texto">Abrir medição <ArrowRight /></Link>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cartao surgir" id="pagamentos">
        <div className="barra-acoes">
          <h2 className="cartao-titulo">{V.pagina} registrados</h2>
          <Link href={`/pagamentos?contrato=${contratoId}#pagamentos`} className="botao-texto sem-quebra" style={{ marginLeft: "auto" }}>Ver na página {V.pagina}</Link>
        </div>
        {lancamentos.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhum {V.nome} registrado.</p> : (
          <div className="tabela-caixa" style={{ marginTop: 12 }}>
            <table className="tabela tabela-compacta">
              <thead><tr><th>Data</th><th>Referente a</th><th>Nota fiscal</th><th>Empenho · OB</th><th>Comprovantes</th><th className="dir">Valor</th>{registra && <th><span className="so-leitor">Ações</span></th>}</tr></thead>
              <tbody>
                {lancamentos.map((x) => (
                  <tr key={x.id} className={x.estornoDe || x.estornado ? "linha-apagada" : undefined}>
                    <td className="num">{dataCurta(x.data)}</td>
                    <td>
                      {x.estornoDe ? <><b>Estorno</b><br /><span className="fraco">{x.estornoMotivo}</span></>
                        : x.medicaoId ? <Link href={`/medicoes/${x.medicaoId}#pagamento`}>{referenciaDoPagamento(x)}</Link> : referenciaDoPagamento(x)}
                      {x.estornado && <><br /><span className="fraco">Estornado</span></>}
                      {x.observacao && !x.estornoDe && <><br /><span className="fraco">{x.observacao}</span></>}
                    </td>
                    <td>{x.notaFiscal ?? "—"}</td>
                    <td>{[x.empenho, x.ordemBancaria].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{x.anexos.length ? x.anexos.map((f) => <a key={f.id} href={`/pagamentos/anexos/${f.id}`} target="_blank" rel="noopener" className="sem-quebra" style={{ display: "block" }}><Paperclip aria-hidden="true" /> {f.nome}</a>) : "—"}</td>
                    <td className="dir num forte">{moeda(x.valor)}</td>
                    {registra && <td>{!x.estornoDe && !x.estornado && (
                      <BotaoEstornar acao={acaoEstornarPagamento.bind(null, x.id, contratoId)} hoje={hj}
                        executora={executora} resumo={`${executora ? "Recebimento" : "Pagamento"} de ${moeda(x.valor)} em ${dataCurta(x.data)}, ${referenciaDoPagamento(x).toLowerCase()}.`} />
                    )}</td>}
                  </tr>
                ))}
                <tr className="linha-total"><td colSpan={5}>{V.total}</td><td className="dir num">{moeda(pago)}</td>{registra && <td />}</tr>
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

      <section className="cartao surgir" id="notas">
        <h2 className="cartao-titulo">Notas fiscais</h2>
        {notas.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma nota fiscal registrada.</p> : (
          <div className="tabela-caixa" style={{ marginTop: 12 }}>
            <table className="tabela tabela-compacta">
              <thead><tr><th>Número</th><th>Data</th><th>Medição</th><th className="dir">Valor</th><th className="dir">{V.Pago}</th></tr></thead>
              <tbody>
                {notas.map((x) => (
                  <tr key={x.id}>
                    <td className="forte">{x.numero}</td>
                    <td className="num">{dataCurta(x.data)}</td>
                    <td>{x.medicaoNumero != null ? rotuloMedicao({ numero: x.medicaoNumero, ajuste: false }) : "—"}</td>
                    <td className="dir num">{moeda(x.valor)}</td>
                    <td className="dir num">{moeda(x.pago)}</td>
                  </tr>
                ))}
                <tr className="linha-total"><td colSpan={3}>Total faturado</td><td className="dir num">{moeda(faturado)}</td><td /></tr>
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
