import type { Metadata } from "next";
import { Exportar } from "@/componentes/Exportar";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Form from "next/form";
import Link from "@/componentes/Ligacao";
import { dataCurta, diaLocal, mesAno, moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { hoje, ROTULO_RETENCAO, rotuloMedicao } from "@/servicos/medicoes";
import { consultaDoRecorte, descreverPeriodo, painelPagamentos, vesperaDoInicio, type MedicaoFinanceira } from "@/servicos/pagamentos";
import { pode } from "@/servicos/permissoes";
import { Recolher } from "./Recolher";

export const metadata: Metadata = { title: "Pagamentos" };

type Busca = { criterio?: string; de?: string; ate?: string; competencia?: string; obra?: string; contrato?: string; contratada?: string };

const soma = (l: MedicaoFinanceira[], k: keyof MedicaoFinanceira) => l.reduce((s, m) => s + Number(m[k]), 0);

export default async function Pagamentos({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "medicao.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa pagamentos</b></div>;
  const p = await painelPagamentos(ator, { criterio: q.criterio, de: q.de, ate: q.ate, competencia: q.competencia, obraId: q.obra, contratoId: q.contrato, empresaId: q.contratada });
  const { totais: t, opcoes, recorte: r } = p;
  const porCompetencia = r.criterio === "competencia";
  const filtrando = !!(r.de || r.ate || r.obraId || r.contratoId || r.empresaId || !porCompetencia);
  const consulta = consultaDoRecorte(r);
  const registra = pode(ator, "pagamento.registrar");
  const hj = hoje();
  const periodo = descreverPeriodo(r);
  const fimTexto = r.fim === hj ? "hoje" : `em ${dataCurta(r.fim)}`;
  const vespera = vesperaDoInicio(r);
  const tituloMedicoes = porCompetencia ? (r.de || r.ate ? `Medições da competência ${periodo}` : "Medições aprovadas") : `Medições aprovadas ${r.de || r.ate ? periodo : "no período"}`;

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Contratar e medir</div>
          <h1 className="titulo">Pagamentos</h1>
          <p className="subtitulo">Medições aprovadas, pagamentos e retenções, pela competência da medição ou pela data do pagamento.</p>
        </div>
        <div className="barra-acoes">
          <Exportar opcoes={[
            { tipo: "pdf", rotulo: "Relatório de pagamentos", descricao: "Com os filtros aplicados", href: `/pagamentos/relatorio${consulta ? `?${consulta}` : ""}` },
            { tipo: "excel", rotulo: "Planilha Excel", descricao: "Com os filtros aplicados", href: `/pagamentos/excel${consulta ? `?${consulta}` : ""}` },
          ]} />
        </div>
      </div>
      <ComoFunciona area="pagamentos" />

      <Form className="cartao obras-busca" action="/pagamentos" scroll={false}>
        <div className="campo">
          <label htmlFor="pg-crit">Ver por</label>
          <select id="pg-crit" name="criterio" className="entrada-texto" defaultValue={r.criterio}>
            <option value="competencia">Competência da medição</option>
            <option value="pagamento">Data do pagamento</option>
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-de">De</label>
          <select id="pg-de" name="de" className="entrada-texto" defaultValue={r.de ?? ""}>
            <option value="">Início</option>
            {opcoes.meses.map((c) => <option key={c} value={c}>{mesAno(c)}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-ate">Até</label>
          <select id="pg-ate" name="ate" className="entrada-texto" defaultValue={r.ate ?? ""}>
            <option value="">Hoje</option>
            {opcoes.meses.map((c) => <option key={c} value={c}>{mesAno(c)}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-obra">Obra</label>
          <select id="pg-obra" name="obra" className="entrada-texto" defaultValue={r.obraId ?? ""}>
            <option value="">Todas</option>
            {opcoes.obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-contrato">Contrato</label>
          <select id="pg-contrato" name="contrato" className="entrada-texto" defaultValue={r.contratoId ?? ""}>
            <option value="">Todos</option>
            {opcoes.contratos.filter((k) => !r.obraId || k.obraId === r.obraId).map((k) => <option key={k.id} value={k.id}>{k.rotulo}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-emp">Contratada</label>
          <select id="pg-emp" name="contratada" className="entrada-texto" defaultValue={r.empresaId ?? ""}>
            <option value="">Todas</option>
            {opcoes.empresas.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </select>
        </div>
        <div className="filtros-acoes">
          <button className="botao botao-primario">Filtrar</button>
          {filtrando && <Link href="/pagamentos" className="botao botao-texto">Limpar</Link>}
        </div>
      </Form>

      {porCompetencia ? (
        <div className="indicadores">
          <Link href="#a-pagar" className="indicador indicador-destaque surgir" style={{ "--i": 0 } as React.CSSProperties}><span>A pagar</span><b className="num">{moeda(t.aPagar)}</b>
            <small className="num">{t.medicoesAPagar} {t.medicoesAPagar === 1 ? "medição aprovada" : "medições aprovadas"} com saldo</small></Link>
          <Link href="#pagamentos" className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}><span>Pago por estas medições</span><b className="num">{moeda(t.pago)}</b>
            <small className="num">de {moeda(t.liquido)} líquidos, em qualquer data</small></Link>
          <Link href="#medicoes" className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties}><span>Aprovado</span><b className="num">{moeda(t.aprovado)}</b>
            <small className="num">medido {moeda(t.medido)} · glosado {moeda(t.glosado)}{Number(t.reajuste) ? ` · reajuste ${moeda(t.reajuste)}` : ""}</small></Link>
          <Link href="#retencoes" className="indicador surgir" style={{ "--i": 3 } as React.CSSProperties}><span>Retido</span><b className="num">{moeda(t.retido)}</b>
            <small className="num">recolhido {moeda(t.recolhido)} · a recolher {moeda(t.aRecolher)}{Number(t.caucaoEmGarantia) > 0 ? ` · caução ${moeda(t.caucaoEmGarantia)}` : ""}</small></Link>
        </div>
      ) : (
        <div className="indicadores">
          <Link href="#pagamentos" className="indicador indicador-destaque surgir" style={{ "--i": 0 } as React.CSSProperties}><span>Pago {periodo === "todo o período" ? "" : periodo}</span><b className="num">{moeda(t.pago)}</b>
            <small className="num">{p.pagamentos.length} {p.pagamentos.length === 1 ? "pagamento" : "pagamentos"}, de qualquer competência</small></Link>
          <Link href="#retencoes" className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}><span>Tributos recolhidos</span><b className="num">{moeda(t.recolhido)}</b>
            <small className="num">a recolher {fimTexto}: {moeda(t.aRecolher)}</small></Link>
          <Link href="#medicoes" className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties}><span>Aprovado no período</span><b className="num">{moeda(t.aprovado)}</b>
            <small className="num">medido {moeda(t.medido)} · glosado {moeda(t.glosado)} · líquido {moeda(t.liquido)}</small></Link>
          <Link href="#a-pagar" className="indicador surgir" style={{ "--i": 3 } as React.CSSProperties}><span>A pagar {fimTexto}</span><b className="num">{moeda(t.aPagar)}</b>
            <small className="num">{t.medicoesAPagar} {t.medicoesAPagar === 1 ? "medição com saldo" : "medições com saldo"}</small></Link>
        </div>
      )}

      <p className="ajuda conferencia-financeira">
        {porCompetencia
          ? <>Conferência: aprovado {moeda(t.aprovado)} − retido {moeda(t.retido)} = líquido {moeda(t.liquido)}; líquido − pago {moeda(t.pago)} = a pagar {moeda(t.aPagar)}.</>
          : <>Conferência: a pagar {vespera ? `em ${dataCurta(vespera)}` : "no início"} {moeda(t.aPagarInicio ?? "0")} + líquido aprovado {moeda(t.liquido)} − pago {moeda(t.pago)} = a pagar {fimTexto} {moeda(t.aPagar)}.</>}
      </p>

      <section className="surgir" style={{ marginBottom: 18 }} id="medicoes">
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>{tituloMedicoes}</h2>
        {p.medicoes.length === 0 ? <div className="cartao vazio"><b>Nenhuma medição aprovada</b>{filtrando && <span>Nada neste filtro.</span>}</div> : (
          <div className="tabela-caixa">
            <table className="tabela tabela-compacta tabela-financeira">
              <thead><tr><th>Medição</th><th className="dir">Medido</th><th className="dir">Glosado</th><th className="dir">Aprovado</th>
                <th className="dir">Retido</th><th className="dir">Líquido</th><th className="dir">{porCompetencia ? "Pago" : `Pago até ${dataCurta(r.fim)}`}</th><th className="dir">Saldo</th></tr></thead>
              <tbody>
                {p.medicoes.map((m) => (
                  <tr key={m.id}>
                    <td><Link href={`/medicoes/${m.id}`} className="forte sem-quebra">{rotuloMedicao(m)}</Link>
                      <br /><span className="fraco num">{mesAno(m.competencia)} · {m.obraCodigo} · contrato {m.contratoNumero}</span>
                      <br /><span className="fraco">{m.empresaNome ? `${m.empresaNome} · ` : ""}aprovada em {dataCurta(diaLocal(m.aprovadaEm))}</span></td>
                    <td className="dir num">{moeda(m.medido)}</td>
                    <td className="dir num">{Number(m.glosado) ? moeda(m.glosado) : "—"}</td>
                    <td className="dir num">{moeda(m.aprovado)}</td>
                    <td className="dir num">{Number(m.retido) ? moeda(m.retido) : "—"}</td>
                    <td className="dir num">{moeda(m.liquido)}</td>
                    <td className="dir num">{moeda(m.pago)}</td>
                    <td className="dir num forte">{moeda(m.falta)}</td>
                  </tr>
                ))}
              </tbody>
              {p.medicoes.length > 1 && (
                <tfoot><tr><td>Total</td><td className="dir num">{moeda(t.medido)}</td><td className="dir num">{moeda(t.glosado)}</td><td className="dir num">{moeda(t.aprovado)}</td>
                  <td className="dir num">{moeda(t.retido)}</td><td className="dir num">{moeda(t.liquido)}</td><td className="dir num">{moeda(soma(p.medicoes, "pago"))}</td>
                  <td className="dir num">{moeda(soma(p.medicoes, "falta"))}</td></tr></tfoot>
              )}
            </table>
          </div>
        )}
      </section>

      <section className="surgir" style={{ marginBottom: 18 }} id="a-pagar">
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>{porCompetencia ? "Medições a pagar" : `A pagar ${fimTexto}`}</h2>
        {p.aPagar.length === 0 ? <div className="cartao vazio"><b>Nada a pagar</b>{filtrando && <span>Nenhuma medição com saldo neste filtro.</span>}</div> : (
          <div className="tabela-caixa">
            <table className="tabela tabela-compacta tabela-financeira">
              <thead><tr><th>Medição</th><th>Contratada</th><th>Aprovada em</th><th>Nota fiscal</th><th className="dir">Líquido</th><th className="dir">Pago</th><th className="dir">Falta pagar</th></tr></thead>
              <tbody>
                {p.aPagar.map((m) => (
                  <tr key={m.id}>
                    <td><Link href={`/medicoes/${m.id}`} className="forte sem-quebra">{rotuloMedicao(m)}</Link><br /><span className="fraco num">{mesAno(m.competencia)} · {m.obraCodigo} · contrato {m.contratoNumero}</span></td>
                    <td>{m.empresaNome ?? "—"}</td>
                    <td className="num">{dataCurta(diaLocal(m.aprovadaEm))}</td>
                    <td>{m.notaFiscal ?? <span className="fraco">Falta registrar</span>}</td>
                    <td className="dir num">{moeda(m.liquido)}</td>
                    <td className="dir num">{moeda(m.pago)}</td>
                    <td className="dir num forte">{moeda(m.falta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surgir" style={{ marginBottom: 18 }} id="retencoes">
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>{porCompetencia ? "Retenções destas medições" : `Retenções recolhidas no período e pendentes ${fimTexto}`}</h2>
        {p.retencoes.length === 0 ? <div className="cartao vazio"><b>Nenhuma retenção</b><span>As retenções são lançadas na medição, antes da aprovação.</span></div> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Retenção</th><th>Medição</th><th>Contratada</th><th className="dir">Valor</th><th>Situação</th></tr></thead>
              <tbody>
                {p.retencoes.map((x) => {
                  const caucao = x.tipo === "caucao";
                  const nome = x.tipo === "outra" && x.descricao ? x.descricao : ROTULO_RETENCAO[x.tipo];
                  const depois = !porCompetencia && x.recolhidaEm && x.recolhidaEm > r.fim;
                  return (
                    <tr key={x.id}>
                      <td className="forte">{nome}</td>
                      <td><Link href={`/medicoes/${x.medicaoId}`} className="sem-quebra">{rotuloMedicao(x)}</Link><br /><span className="fraco num">{mesAno(x.competencia)} · {x.obraCodigo} · contrato {x.contratoNumero}</span></td>
                      <td>{x.empresaNome ?? "—"}</td>
                      <td className="dir num">{moeda(x.valor)}</td>
                      <td>
                        {x.recolhidaEm
                          ? <span className={`num ${depois ? "fraco" : ""}`}>{depois ? `${caucao ? "Em garantia" : "A recolher"} ${fimTexto}; ${caucao ? "devolvida" : "recolhida"} depois, em ${dataCurta(x.recolhidaEm)}` : `${caucao ? "Devolvida" : "Recolhida"} em ${dataCurta(x.recolhidaEm)}`} · {x.documento}</span>
                          : registra
                            ? <Recolher retencaoId={x.id} caucao={caucao} hoje={hj} resumo={`${nome} de ${moeda(x.valor)}, ${rotuloMedicao(x)} da obra ${x.obraCodigo}.`} />
                            : <span className="fraco">{caucao ? "Em garantia" : "A recolher"}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surgir" id="pagamentos">
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>{porCompetencia ? "Pagamentos destas medições" : `Pagamentos ${r.de || r.ate ? periodo : "registrados"}`}</h2>
        {p.pagamentos.length === 0 ? <div className="cartao vazio"><b>Nenhum pagamento</b>{filtrando && <span>Nada neste filtro.</span>}</div> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Medição</th><th>Contratada</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th></tr></thead>
              <tbody>
                {p.pagamentos.map((g) => (
                  <tr key={g.id}>
                    <td className="num">{dataCurta(g.data)}</td>
                    <td><Link href={`/medicoes/${g.medicaoId}`}>{rotuloMedicao(g)}</Link><br /><span className="fraco num">{mesAno(g.competencia)} · {g.obraCodigo} · contrato {g.contratoNumero}</span></td>
                    <td>{g.empresaNome ?? "—"}</td>
                    <td>{g.empenho ?? "—"}</td>
                    <td>{g.ordemBancaria ?? "—"}</td>
                    <td className="dir num forte">{moeda(g.valor)}</td>
                  </tr>
                ))}
              </tbody>
              {p.pagamentos.length > 1 && <tfoot><tr><td colSpan={5}>Total</td><td className="dir num">{moeda(p.pagamentos.reduce((s, g) => s + Number(g.valor), 0))}</td></tr></tfoot>}
            </table>
          </div>
        )}
      </section>
    </>
  );
}
