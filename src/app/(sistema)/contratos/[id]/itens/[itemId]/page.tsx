import type { Metadata } from "next";
import Form from "next/form";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, moeda, quantidade, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { historicoDoItem } from "@/servicos/historico-item";
import { hoje } from "@/servicos/medicoes";
import { SemPermissao } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Histórico do item" };

const SITUACAO: Record<string, string> = { rascunho: "em elaboração", atestada: "atestada", aprovada: "aprovada", assinado: "assinado" };
const sinal = (v: string) => (Number(v) > 0 ? `+${quantidade(v)}` : quantidade(v));

export default async function HistoricoItem({ params, searchParams }: { params: Promise<{ id: string; itemId: string }>; searchParams: Promise<{ data?: string }> }) {
  const { id, itemId } = await params;
  const { data } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  let h;
  try {
    h = await historicoDoItem(ator, id, itemId, data ?? hoje());
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const u = unidadeMedida(h.item.unidade);
  const d = h.naData;

  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/contratos">Contratos</Link><span>/</span>
            <Link href={`/contratos/${id}`} className="num">Contrato {h.contrato.numero}</Link><span>/</span>
            <span className="num">Item {h.item.numero}</span>
          </div>
          <h1 className="titulo">Item {h.item.numero}</h1>
          <p className="subtitulo">{h.item.descricao}</p>
        </div>
        <div className="barra-acoes"><Link href={`/contratos/${id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link></div>
      </div>

      <div className="indicadores">
        <div className="indicador"><span>{h.item.incluidoPor ? `Incluído pelo ${h.item.incluidoPor}º aditivo` : "Quantidade na assinatura"}</span><b className="num">{quantidade(h.item.inicial)} {u}</b></div>
        <div className="indicador"><span>Quantidade vigente hoje</span><b className="num">{quantidade(h.item.vigente)} {u}</b></div>
        <div className="indicador"><span>Preço unitário</span><b className="num">{moeda(h.item.precoUnitario)}</b><small>por {u}</small></div>
        {d && <div className="indicador indicador-destaque"><span>Saldo em {dataCurta(d.data)}</span><b className="num">{quantidade(d.saldo)} {u}</b>
          <small className="num">vigente {quantidade(d.vigente)} · medido e aprovado {quantidade(d.acumulado)}</small></div>}
      </div>

      <section className="cartao" style={{ marginBottom: 18 }}>
        <h2 className="cartao-titulo">Saldo do item numa data</h2>
        <Form action={`/contratos/${id}/itens/${itemId}`} className="form-linha" style={{ marginTop: 10 }} scroll={false}>
          <div className="campo"><label htmlFor="hi-data">Data</label><input id="hi-data" name="data" type="date" className="entrada-texto" defaultValue={d?.data ?? ""} required /></div>
          <button className="botao botao-neutro" style={{ alignSelf: "flex-end" }}>Consultar</button>
        </Form>
        {d && (
          <div style={{ marginTop: 12, display: "grid", gap: 6 }}>
            <p style={{ margin: 0 }}>
              Em <b className="num">{dataCurta(d.data)}</b>, o contratado em vigor era <b className="num">{quantidade(d.vigente)} {u}</b>,
              com <b className="num">{quantidade(d.acumulado)} {u}</b> medidos e aprovados{d.medicoes.length ? ` (${d.medicoes.length > 1 ? "medições" : "medição"} ${d.medicoes.map((n) => String(n).padStart(2, "0")).join(", ")})` : ""}.
              Saldo: <b className="num">{quantidade(d.saldo)} {u}</b>.
            </p>
            {d.depois.length > 0
              ? <p style={{ margin: 0 }}>Alterado depois por: {d.depois.map((x, n) => <span key={x.aditivoId}>{n > 0 && "; "}<Link href={`/aditivos/${x.aditivoId}`}>{x.numero}º termo aditivo</Link> <span className="num">({sinal(x.variacao)} {u}, a partir de {dataCurta(x.data)})</span></span>)}.</p>
              : <p className="fraco" style={{ margin: 0 }}>Nenhum aditivo alterou a quantidade depois dessa data.</p>}
          </div>
        )}
      </section>

      <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>Linha do tempo</h2>
      <div className="tabela-caixa">
        <table className="tabela tabela-compacta tabela-historico">
          <thead><tr><th>Data</th><th>Registro</th><th className="dir">Variação</th><th className="dir">Medido</th><th className="dir">Contratado vigente</th><th className="dir">Acumulado</th><th className="dir">Saldo</th></tr></thead>
          <tbody>
            {h.eventos.map((e, n) => (
              <tr key={n} className={d && e.data <= d.data && (h.eventos[n + 1]?.data ?? "9999") > d.data ? "linha-hoje" : undefined}>
                <td className="num">{dataCurta(e.data)}</td>
                <td>{e.href ? <Link href={e.href}>{e.titulo}</Link> : e.titulo}{e.situacao && e.tipo === "medicao" && e.situacao !== "aprovada" ? <small className="fraco"> · {SITUACAO[e.situacao] ?? e.situacao}; acumulado e saldo se for aprovada</small> : null}</td>
                <td className="dir num">{e.variacao ? sinal(e.variacao) : "—"}</td>
                <td className="dir num">{e.medido ? quantidade(e.medido) : "—"}{e.glosado ? <small className="fraco" style={{ display: "block" }}>glosado {quantidade(e.glosado)}</small> : null}</td>
                <td className="dir num">{quantidade(e.vigente)}</td>
                <td className="dir num">{quantidade(e.acumulado)}</td>
                <td className={`dir num forte ${Number(e.saldo) < 0 ? "vermelho" : ""}`}>{quantidade(e.saldo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ajuda" style={{ marginTop: 8 }}>Contratado vigente: quantidade da assinatura mais os aditivos assinados com eficácia (ou, sem ela, assinatura) até a data. Cada medição usa o que estava em vigor no fim do seu período.</p>
    </>
  );
}
