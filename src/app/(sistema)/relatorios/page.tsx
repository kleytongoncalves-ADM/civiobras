import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { BarChart3 } from "lucide-react";
import { Exportar } from "@/componentes/Exportar";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { endereco } from "@/componentes/lista-painel/url";
import { dataCurta, mesAno, moeda, percentual } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_SITUACAO_CONTRATO, ROTULO_TIPO_CONTRATO, rotuloContrato } from "@/servicos/contratos";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { pode } from "@/servicos/permissoes";
import { pct, relatorios, type Valores } from "@/servicos/relatorios";

export const metadata: Metadata = { title: "Relatórios" };

const RELATORIOS = [
  { id: "consolidado", rotulo: "Consolidado" },
  { id: "obras", rotulo: "Financeiro por obra" },
  { id: "contratos", rotulo: "Pagamentos por contrato" },
  { id: "aditivos", rotulo: "Aditivos e vigências" },
  { id: "mensal", rotulo: "Evolução mensal" },
  { id: "fornecedores", rotulo: "Empresas" },
  { id: "comparativo", rotulo: "Comparativo" },
] as const;
type Id = (typeof RELATORIOS)[number]["id"];

const Dir = ({ v }: { v: string | number | null }) => <td className="dir num">{v == null ? "—" : moeda(v)}</td>;
const Pct = ({ v }: { v: number | null }) => <td className="dir num">{v == null ? "—" : percentual(v, 1)}</td>;

export default async function Relatorios({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "contrato.ver")) {
    return <div className="cartao vazio"><b>Seu perfil não acessa os relatórios de contratos</b>Peça o acesso ao administrador do sistema.</div>;
  }
  const vc = vocabulario(await perfilDaEmpresa(ator));
  const ex = vc.pagamento === "recebimento";
  const devidoCurto = ex ? "A receber" : "Devido";
  const rotuloRel = (x: (typeof RELATORIOS)[number]) => x.id === "contratos" ? `${vc.pagamentos} por contrato` : x.id === "fornecedores" && ex ? "Clientes" : x.rotulo;
  const r: Id = (RELATORIOS.find((x) => x.id === q.r)?.id ?? "consolidado");
  const atuais = { r: q.r, obra: q.obra, empresa: q.empresa };
  const dados = await relatorios(ator, { obraId: q.obra, empresaId: q.empresa });
  const todos = q.obra || q.empresa ? await relatorios(ator) : dados;
  const t = dados.total;
  // Contratado ÷ orçado só compara obras que têm orçamento aprovado.
  const contratadoOrcado = String(dados.obras.filter((o) => o.orcado != null).reduce((s, o) => s + Number(o.contratado), 0));
  const consulta = new URLSearchParams(Object.entries({ obra: q.obra, empresa: q.empresa }).filter(([, v]) => v) as [string, string][]).toString();

  const cabecalhoValores = (
    <><th className="dir">Contratado</th><th className="dir">Executado</th><th className="dir">Medido</th><th className="dir">{vc.pago}</th><th className="dir">{devidoCurto}</th><th className="dir">Saldo a executar</th></>
  );
  const celulasValores = (v: Valores) => <><Dir v={v.contratado} /><Dir v={v.executado} /><Dir v={v.medido} /><Dir v={v.pago} /><Dir v={v.devido} /><Dir v={v.saldo} /></>;

  return (
    <>
      <div className="cabecalho">
        <div>
          <h1 className="titulo">Relatórios</h1>
          <p className="subtitulo">Tudo calculado dos mesmos registros: cada contrato entra uma vez, com o executado, o medido e o pago de cada um.</p>
        </div>
        <div className="barra-acoes">
          <Exportar opcoes={[{ tipo: "excel", rotulo: "Excel (.xlsx)", descricao: "Todos os relatórios, com os filtros aplicados", href: `/relatorios/excel${consulta ? `?${consulta}` : ""}` }]} />
        </div>
      </div>

      <div className="chips rel-abas" style={{ marginBottom: 12 }}>
        {RELATORIOS.map((x) => (
          <Link key={x.id} href={endereco("/relatorios", atuais, { r: x.id === "consolidado" ? null : x.id })} className={`chip ${r === x.id ? "chip-ativo" : ""}`} aria-current={r === x.id ? "page" : undefined}>{rotuloRel(x)}</Link>
        ))}
      </div>
      <div className="lp-filtros">
        <SelecaoQueNavega parametro="obra" valor={q.obra ?? ""} className="entrada-texto" aria-label="Obra"
          opcoes={[{ valor: "", rotulo: "Todas as obras" }, ...todos.obras.filter((o) => o.obraId).map((o) => ({ valor: o.obraId!, rotulo: `${o.codigo} · ${o.nome}` }))]} />
        <SelecaoQueNavega parametro="empresa" valor={q.empresa ?? ""} className="entrada-texto" aria-label="Empresa"
          opcoes={[{ valor: "", rotulo: "Todas as empresas" }, ...todos.empresas.filter((e) => e.empresaId).map((e) => ({ valor: e.empresaId!, rotulo: e.nome }))]} />
      </div>

      {dados.contratos.length === 0 && dados.obras.length === 0 ? (
        <div className="vazio-guia">
          <BarChart3 aria-hidden="true" />
          <b>Nenhum contrato assinado ou registrado</b>
          <span>Os relatórios aparecem assim que houver contratos vigentes ou encerrados.</span>
        </div>
      ) : (
        <div className="grade">
          {r === "consolidado" && (
            <>
              <div className="indicadores">
                <div className="indicador"><span>Contratado</span><b className="num">{moeda(t.contratado)}</b><small>{t.contratos} contratos · {t.contratosVigentes} vigentes</small></div>
                <div className="indicador"><span>Executado</span><b className="num">{moeda(t.executado)}</b><small>{percentual(pct(t.executado, t.contratado) ?? 0, 1)} do contratado</small></div>
                <div className="indicador"><span>Medido</span><b className="num">{moeda(t.medido)}</b><small>{percentual(pct(t.medido, t.contratado) ?? 0, 1)} do contratado</small></div>
                <div className="indicador"><span>{vc.pago}</span><b className="num">{moeda(t.pago)}</b><small>{percentual(pct(t.pago, t.contratado) ?? 0, 1)} do contratado</small></div>
                <div className="indicador indicador-destaque"><span>{vc.devido}</span><b className="num">{moeda(t.devido)}</b></div>
              </div>
              <section className="cartao surgir">
                <h2 className="cartao-titulo">As cinco situações</h2>
                <p className="rel-nota">Executado, medido, aprovado, faturado e pago são registros separados. Um não gera o outro.</p>
                <div className="tabela-caixa" style={{ marginTop: 10 }}>
                  <table className="tabela rel-compacta">
                    <thead><tr><th>Situação</th><th className="dir">Valor</th><th className="dir">% do contratado</th></tr></thead>
                    <tbody>
                      {([["Executado", t.executado], ["Medido", t.medido], ["Medição aprovada", t.aprovado], ["Faturado", t.faturado], [vc.pago, t.pago]] as const).map(([n, v]) => (
                        <tr key={n}><td>{n}</td><Dir v={v} /><Pct v={pct(v, t.contratado)} /></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="cartao surgir">
                <h2 className="cartao-titulo">Pontos de atenção</h2>
                <ul className="lista-simples rel-atencao" style={{ marginTop: 8 }}>
                  <li>{t.vencendo === 0 ? "Nenhum contrato vigente vence nos próximos 60 dias." : `${t.vencendo} ${t.vencendo === 1 ? "contrato vigente vence" : "contratos vigentes vencem"} nos próximos 60 dias.`} <Link href={endereco("/relatorios", atuais, { r: "aditivos" })}>Ver vigências</Link></li>
                  <li>{t.aditivos === 0 ? "Nenhum aditivo assinado." : <>{t.aditivos} {t.aditivos === 1 ? "aditivo assinado" : "aditivos assinados"}: acréscimos de {moeda(t.acrescimos)} e supressões de {moeda(t.supressoes)}.</>}</li>
                  <li>{vc.devido}: {moeda(t.devido)} em medições aprovadas. <Link href={endereco("/relatorios", atuais, { r: "contratos" })}>Ver por contrato</Link></li>
                </ul>
              </section>
            </>
          )}

          {r === "obras" && (
            <section className="cartao surgir">
              <h2 className="cartao-titulo">Financeiro por obra</h2>
              <div className="tabela-caixa" style={{ marginTop: 10 }}>
                <table className="tabela rel-compacta">
                  <thead><tr><th>Obra</th><th className="dir">Contratos</th>{cabecalhoValores}</tr></thead>
                  <tbody>
                    {dados.obras.filter((o) => o.contratos > 0).map((o) => (
                      <tr key={o.obraId ?? "sem"}>
                        <td>{o.obraId ? <Link href={`/obras/${o.obraId}/pagamentos`} className="forte">{o.nome}</Link> : <span className="forte">{o.nome}</span>}{o.codigo && <div className="fraco num">{o.codigo}</div>}</td>
                        <td className="dir num">{o.contratos}</td>
                        {celulasValores(o)}
                      </tr>
                    ))}
                    <tr className="linha-total"><td>Total</td><td className="dir num">{t.contratos}</td>{celulasValores(t)}</tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {r === "contratos" && (
            <section className="cartao surgir">
              <h2 className="cartao-titulo">{vc.pagamentos} por contrato</h2>
              <div className="tabela-caixa" style={{ marginTop: 10 }}>
                <table className="tabela rel-compacta">
                  <thead><tr><th>Contrato</th><th>Obra</th><th className="dir">Valor atual</th><th className="dir">Aprovado</th><th className="dir">Faturado</th><th className="dir">{vc.pago}</th><th className="dir">{vc.pago} sem medição</th><th className="dir">{devidoCurto}</th><th className="dir">% {vc.pago.toLowerCase()}</th></tr></thead>
                  <tbody>
                    {dados.contratos.map((k) => (
                      <tr key={k.id}>
                        <td><Link href={`/contratos/${k.id}?aba=pagamentos`} className="forte">{rotuloContrato(k)}</Link><div className="fraco">{k.empresaNome ?? ROTULO_TIPO_CONTRATO[k.tipo]}</div></td>
                        <td>{k.obraCodigo ?? <span className="fraco">Sem obra</span>}</td>
                        <Dir v={k.s.valorAtual} /><Dir v={k.s.aprovado} /><Dir v={k.s.faturado} /><Dir v={k.s.pago} /><Dir v={k.s.pagoSemMedicao} /><Dir v={k.s.devido} /><Pct v={pct(k.s.pago, k.s.valorAtual)} />
                      </tr>
                    ))}
                    <tr className="linha-total"><td colSpan={2}>Total</td><Dir v={t.contratado} /><Dir v={t.aprovado} /><Dir v={t.faturado} /><Dir v={t.pago} /><Dir v={dados.contratos.reduce((s, k) => s + Number(k.s.pagoSemMedicao), 0)} /><Dir v={t.devido} /><Pct v={pct(t.pago, t.contratado)} /></tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {r === "aditivos" && (
            <section className="cartao surgir">
              <h2 className="cartao-titulo">Aditivos e vigências</h2>
              <div className="tabela-caixa" style={{ marginTop: 10 }}>
                <table className="tabela rel-compacta">
                  <thead><tr><th>Contrato</th><th>Situação</th><th className="dir">Valor inicial</th><th className="dir">Acréscimos</th><th className="dir">Supressões</th><th className="dir">Valor atual</th><th>Vigência</th><th className="dir">Dias para vencer</th></tr></thead>
                  <tbody>
                    {[...dados.contratos].sort((a, b) => (a.situacao === "vigente" ? 0 : 1) - (b.situacao === "vigente" ? 0 : 1) || (a.diasParaVencer ?? 99999) - (b.diasParaVencer ?? 99999)).map((k) => (
                      <tr key={k.id}>
                        <td><Link href={`/contratos/${k.id}?aba=alteracoes`} className="forte">{rotuloContrato(k)}</Link><div className="fraco">{k.obraCodigo ?? "Sem obra"}{k.aditivosAssinados > 0 ? ` · ${k.aditivosAssinados} ${k.aditivosAssinados === 1 ? "aditivo" : "aditivos"}` : ""}</div></td>
                        <td>{ROTULO_SITUACAO_CONTRATO[k.situacao]}</td>
                        <Dir v={k.valorInicial} /><Dir v={k.acrescimos} /><Dir v={k.supressoes} />
                        <Dir v={k.s.valorAtual} />
                        <td className="num">{dataCurta(k.vigenciaFim) || "—"}{k.vigenciaInicial && k.vigenciaInicial !== k.vigenciaFim && <div className="fraco">era {dataCurta(k.vigenciaInicial)}</div>}</td>
                        <td className={`dir num ${k.situacao === "vigente" && k.diasParaVencer != null && k.diasParaVencer <= 60 ? "rel-vencendo" : ""}`}>{k.situacao === "vigente" && k.diasParaVencer != null ? (k.diasParaVencer < 0 ? `Vencido há ${-k.diasParaVencer}` : k.diasParaVencer) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {r === "mensal" && (
            <section className="cartao surgir">
              <h2 className="cartao-titulo">Evolução mensal</h2>
              <p className="rel-nota">Medido pela competência da medição aprovada; pago pela data do pagamento.</p>
              {dados.meses.length === 0 ? <p className="fraco" style={{ marginTop: 10 }}>Ainda não há medição aprovada nem pagamento registrado.</p> : (
                <div className="tabela-caixa" style={{ marginTop: 10 }}>
                  <table className="tabela rel-compacta">
                    <thead><tr><th>Mês</th><th className="dir">Medido no mês</th><th className="dir">{vc.pago} no mês</th><th className="dir">Medido acumulado</th><th className="dir">{vc.pago} acumulado</th><th className="dir">% medido do contratado</th></tr></thead>
                    <tbody>
                      {dados.meses.map((m) => (
                        <tr key={m.mes}><td className="num">{mesAno(m.mes)}</td><Dir v={m.medido} /><Dir v={m.pago} /><Dir v={m.medidoAcumulado} /><Dir v={m.pagoAcumulado} /><Pct v={pct(m.medidoAcumulado, t.contratado)} /></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {r === "fornecedores" && (
            <section className="cartao surgir">
              <h2 className="cartao-titulo">{ex ? "Clientes" : "Empresas contratadas"}</h2>
              <div className="tabela-caixa" style={{ marginTop: 10 }}>
                <table className="tabela rel-compacta">
                  <thead><tr><th>Empresa</th><th className="dir">Contratos</th>{cabecalhoValores}</tr></thead>
                  <tbody>
                    {dados.empresas.map((e) => (
                      <tr key={e.empresaId ?? e.nome}>
                        <td><span className="forte">{e.nome}</span>{e.cnpj && <div className="fraco num">{e.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}</div>}</td>
                        <td className="dir num">{e.contratos}{e.vigentes > 0 && <div className="fraco">{e.vigentes} vigente{e.vigentes > 1 ? "s" : ""}</div>}</td>
                        {celulasValores(e)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {r === "comparativo" && (
            <section className="cartao surgir">
              <h2 className="cartao-titulo">Orçado × contratado × executado × pago</h2>
              <p className="rel-nota">Orçado é o total do orçamento aprovado da obra. A relação contratado ÷ orçado considera só as obras que têm orçamento aprovado no sistema.</p>
              <div className="tabela-caixa" style={{ marginTop: 10 }}>
                <table className="tabela rel-compacta">
                  <thead><tr><th>Obra</th><th className="dir">Orçado</th><th className="dir">Contratado</th><th className="dir">Contratado ÷ orçado</th><th className="dir">Executado</th><th className="dir">{vc.pago}</th><th className="dir">{vc.pago} ÷ contratado</th></tr></thead>
                  <tbody>
                    {dados.obras.map((o) => (
                      <tr key={o.obraId ?? "sem"}>
                        <td>{o.obraId ? <Link href={`/obras/${o.obraId}`} className="forte">{o.nome}</Link> : <span className="forte">{o.nome}</span>}{o.codigo && <div className="fraco num">{o.codigo}</div>}</td>
                        <Dir v={o.orcado} /><Dir v={o.contratado} /><Pct v={pct(o.contratado, o.orcado)} /><Dir v={o.executado} /><Dir v={o.pago} /><Pct v={pct(o.pago, o.contratado)} />
                      </tr>
                    ))}
                    <tr className="linha-total"><td>Total</td><Dir v={t.orcado} /><Dir v={t.contratado} /><Pct v={pct(contratadoOrcado, t.orcado)} /><Dir v={t.executado} /><Dir v={t.pago} /><Pct v={pct(t.pago, t.contratado)} /></tr>
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
