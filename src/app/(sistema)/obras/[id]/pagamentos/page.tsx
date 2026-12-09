import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { Plus, Wallet } from "lucide-react";
import { dataCurta, moeda } from "@/lib/formato";
import { listarContratos, ROTULO_TIPO_CONTRATO, rotuloContrato } from "@/servicos/contratos";
import { cincoSituacoes, pagamentosDoContrato } from "@/servicos/lancamentos";
import { referenciaDoPagamento } from "@/servicos/pagamentos";
import { pode } from "@/servicos/permissoes";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Financeiro da obra" };

/** Pagamentos da obra: cada contrato com o aprovado, o pago e o devido, e a soma da obra (cada contrato conta uma vez). */
export default async function PagamentosDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="pagamentos" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "medicao.ver") || !pode(ator, "contrato.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa pagamentos</b></div></>;
  const contratos = (await listarContratos(ator, { obraId: id })).filter((k) => k.situacao !== "rascunho" && k.regime !== "direta");
  const linhas = await Promise.all(contratos.map(async (k) => ({ k, s: await cincoSituacoes(ator, k.id), p: await pagamentosDoContrato(ator, k.id) })));
  const soma = (f: (l: (typeof linhas)[number]) => string) => linhas.reduce((t, l) => t + Number(f(l)), 0);
  const lancamentos = linhas.flatMap((l) => l.p.lancamentos.map((x) => ({ ...x, contrato: rotuloContrato(l.k), contratoId: l.k.id })))
    .sort((a, b) => b.data.localeCompare(a.data));
  const registra = pode(ator, "pagamento.registrar");
  const vc = vocabulario(await perfilDaEmpresa(ator));
  const vigentes = contratos.filter((k) => k.situacao === "vigente");

  return (
    <>
      {cab}
      {registra && vigentes.length > 0 && (
        <div className="barra-acoes" style={{ marginBottom: 12 }}>
          <Link href={vigentes.length === 1 ? `/pagamentos/registrar?contrato=${vigentes[0].id}` : "/pagamentos/registrar"} className="botao botao-primario" style={{ marginLeft: "auto" }}><Plus /> {vc.registrarPagamento}</Link>
        </div>
      )}
      {linhas.length === 0 ? (
        <div className="vazio-guia">
          <Wallet aria-hidden="true" />
          <b>Nenhum contrato com {vc.pagamento} nesta obra</b>
          <span>Os {vc.pagamentos.toLowerCase()} são registrados em cada contrato. Obra por execução direta não tem {vc.pagamento} de contrato.</span>
          <Link href={`/obras/${id}/contrato`} className="botao botao-neutro">Ver contratos</Link>
        </div>
      ) : (
        <div className="grade">
          <div className="indicadores">
            <div className="indicador"><span>Valor dos contratos</span><b className="num">{moeda(soma((l) => l.s.valorAtual))}</b></div>
            <div className="indicador"><span>Aprovado</span><b className="num">{moeda(soma((l) => l.s.aprovado))}</b></div>
            <div className="indicador"><span>{vc.pago}</span><b className="num">{moeda(soma((l) => l.s.pago))}</b></div>
            <div className="indicador indicador-destaque"><span>{vc.devido}</span><b className="num">{moeda(soma((l) => l.s.devido))}</b></div>
          </div>
          <section className="cartao surgir">
            <h2 className="cartao-titulo">Por contrato</h2>
            <div className="tabela-caixa" style={{ marginTop: 10 }}>
              <table className="tabela">
                <thead><tr><th>Contrato</th><th>Tipo</th><th className="dir">Valor atual</th><th className="dir">Aprovado</th><th className="dir">Faturado</th><th className="dir">{vc.pago}</th><th className="dir">{vc.pagamento === "recebimento" ? "A receber" : "Devido"}</th><th className="dir">Saldo a executar</th></tr></thead>
                <tbody>
                  {linhas.map(({ k, s }) => (
                    <tr key={k.id}>
                      <td><Link href={`/contratos/${k.id}?aba=pagamentos`} className="forte">{rotuloContrato(k)}</Link><div className="fraco">{k.empresaNome}</div></td>
                      <td>{ROTULO_TIPO_CONTRATO[k.tipo]}</td>
                      <td className="dir num">{moeda(s.valorAtual)}</td>
                      <td className="dir num">{moeda(s.aprovado)}</td>
                      <td className="dir num">{moeda(s.faturado)}</td>
                      <td className="dir num forte">{moeda(s.pago)}</td>
                      <td className="dir num">{moeda(s.devido)}</td>
                      <td className="dir num">{moeda(s.saldoAExecutar)}</td>
                    </tr>
                  ))}
                </tbody>
                {linhas.length > 1 && (
                  <tfoot><tr>
                    <td colSpan={2} className="forte">Obra ({linhas.length} contratos)</td>
                    <td className="dir num forte">{moeda(soma((l) => l.s.valorAtual))}</td>
                    <td className="dir num forte">{moeda(soma((l) => l.s.aprovado))}</td>
                    <td className="dir num forte">{moeda(soma((l) => l.s.faturado))}</td>
                    <td className="dir num forte">{moeda(soma((l) => l.s.pago))}</td>
                    <td className="dir num forte">{moeda(soma((l) => l.s.devido))}</td>
                    <td className="dir num forte">{moeda(soma((l) => l.s.saldoAExecutar))}</td>
                  </tr></tfoot>
                )}
              </table>
            </div>
          </section>
          <section className="cartao surgir">
            <h2 className="cartao-titulo">{vc.pagamentos} registrados</h2>
            {lancamentos.length === 0 ? <p className="cartao-sub">Nenhum {vc.pagamento} registrado.</p> : (
              <div className="tabela-caixa" style={{ marginTop: 10 }}>
                <table className="tabela tabela-compacta">
                  <thead><tr><th>Data</th><th>Contrato</th><th>Referente a</th><th>Observação</th><th className="dir">Valor</th></tr></thead>
                  <tbody>
                    {lancamentos.map((x) => (
                      <tr key={x.id} className={x.estornoDe || x.estornado ? "fraco" : undefined}>
                        <td className="num">{dataCurta(x.data)}</td>
                        <td><Link href={`/contratos/${x.contratoId}?aba=pagamentos`}>{x.contrato}</Link></td>
                        <td>{x.estornoDe ? `Estorno: ${x.estornoMotivo ?? ""}` : referenciaDoPagamento(x)}</td>
                        <td className="fraco">{x.observacao ?? ""}</td>
                        <td className="dir num">{moeda(x.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
