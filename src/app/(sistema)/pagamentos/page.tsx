import type { Metadata } from "next";
import Form from "next/form";
import Link from "@/componentes/Ligacao";
import { dataCurta, diaLocal, mesAno, moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { hoje, ROTULO_RETENCAO, rotuloMedicao } from "@/servicos/medicoes";
import { painelPagamentos } from "@/servicos/pagamentos";
import { pode } from "@/servicos/permissoes";
import { Recolher } from "./Recolher";

export const metadata: Metadata = { title: "Pagamentos" };

type Busca = { competencia?: string; obra?: string; contratada?: string };

export default async function Pagamentos({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "medicao.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa pagamentos</b></div>;
  const p = await painelPagamentos(ator, { competencia: q.competencia, obraId: q.obra, empresaId: q.contratada });
  const { totais: t, opcoes } = p;
  const filtrando = !!(q.competencia || q.obra || q.contratada);
  const registra = pode(ator, "pagamento.registrar");
  const fila = p.medicoes.filter((m) => Number(m.falta) > 0);
  const hj = hoje();
  const recorte = filtrando ? "no filtro" : "em todas as obras";

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Contratar e medir</div>
          <h1 className="titulo">Pagamentos</h1>
          <p className="subtitulo">Medições aprovadas, o que já foi pago e as retenções. A competência é o mês em que termina o período da medição.</p>
        </div>
      </div>

      <Form className="cartao obras-busca" action="/pagamentos" scroll={false}>
        <div className="campo">
          <label htmlFor="pg-comp">Competência</label>
          <select id="pg-comp" name="competencia" className="entrada-texto" defaultValue={q.competencia ?? ""}>
            <option value="">Todas</option>
            {opcoes.competencias.map((c) => <option key={c} value={c}>{mesAno(c)}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-obra">Obra</label>
          <select id="pg-obra" name="obra" className="entrada-texto" defaultValue={q.obra ?? ""}>
            <option value="">Todas</option>
            {opcoes.obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-emp">Contratada</label>
          <select id="pg-emp" name="contratada" className="entrada-texto" defaultValue={q.contratada ?? ""}>
            <option value="">Todas</option>
            {opcoes.empresas.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </select>
        </div>
        <div className="filtros-acoes">
          <button className="botao botao-primario">Filtrar</button>
          {filtrando && <Link href="/pagamentos" className="botao botao-texto">Limpar</Link>}
        </div>
      </Form>

      <div className="indicadores">
        <div className="indicador indicador-destaque surgir" style={{ "--i": 0 } as React.CSSProperties}><span>A pagar</span><b className="num">{moeda(t.aPagar)}</b>
          <small className="num">{t.medicoesAPagar} {t.medicoesAPagar === 1 ? "medição aprovada" : "medições aprovadas"} com saldo</small></div>
        <div className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}><span>Pago</span><b className="num">{moeda(t.pago)}</b>
          <small className="num">de {moeda(t.liquido)} líquidos {recorte}</small></div>
        <div className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties}><span>Retido nas medições</span><b className="num">{moeda(t.retido)}</b>
          <small>Tributos e caução descontados do valor medido</small></div>
        <div className="indicador surgir" style={{ "--i": 3 } as React.CSSProperties}><span>Tributos a recolher</span><b className="num">{moeda(t.aRecolher)}</b>
          <small className="num">{moeda(t.recolhido)} já recolhidos{Number(t.caucaoEmGarantia) > 0 ? ` · ${moeda(t.caucaoEmGarantia)} de caução em garantia` : ""}</small></div>
      </div>

      <section className="surgir" style={{ marginBottom: 18 }}>
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>Medições a pagar</h2>
        {fila.length === 0 ? <div className="cartao vazio"><b>Nada a pagar</b>{filtrando && <span>Nenhuma medição com saldo neste filtro.</span>}</div> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Medição</th><th>Contratada</th><th>Aprovada em</th><th>Nota fiscal</th><th className="dir">Líquido</th><th className="dir">Pago</th><th className="dir">Falta pagar</th></tr></thead>
              <tbody>
                {fila.map((m) => (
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
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>Retenções</h2>
        {p.retencoes.length === 0 ? <div className="cartao vazio"><b>Nenhuma retenção</b><span>As retenções são lançadas na medição, antes da aprovação.</span></div> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Retenção</th><th>Medição</th><th>Contratada</th><th className="dir">Valor</th><th>Situação</th></tr></thead>
              <tbody>
                {p.retencoes.map((r) => {
                  const caucao = r.tipo === "caucao";
                  const nome = r.tipo === "outra" && r.descricao ? r.descricao : ROTULO_RETENCAO[r.tipo];
                  return (
                    <tr key={r.id}>
                      <td className="forte">{nome}</td>
                      <td><Link href={`/medicoes/${r.medicaoId}`} className="sem-quebra">{rotuloMedicao(r)}</Link><br /><span className="fraco num">{r.obraCodigo} · contrato {r.contratoNumero}</span></td>
                      <td>{r.empresaNome ?? "—"}</td>
                      <td className="dir num">{moeda(r.valor)}</td>
                      <td>
                        {r.recolhidaEm
                          ? <span className="num">{caucao ? "Devolvida" : "Recolhida"} em {dataCurta(r.recolhidaEm)} · {r.documento}</span>
                          : registra
                            ? <Recolher retencaoId={r.id} caucao={caucao} hoje={hj} resumo={`${nome} de ${moeda(r.valor)}, ${rotuloMedicao(r)} da obra ${r.obraCodigo}.`} />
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

      <section className="surgir">
        <h2 className="cartao-titulo" style={{ marginBottom: 10 }}>Pagamentos registrados</h2>
        {p.pagamentos.length === 0 ? <div className="cartao vazio"><b>Nenhum pagamento</b></div> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Medição</th><th>Contratada</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th></tr></thead>
              <tbody>
                {p.pagamentos.map((g) => (
                  <tr key={g.id}>
                    <td className="num">{dataCurta(g.data)}</td>
                    <td><Link href={`/medicoes/${g.medicaoId}`}>{rotuloMedicao(g)}</Link><br /><span className="fraco num">{g.obraCodigo} · contrato {g.contratoNumero}</span></td>
                    <td>{g.empresaNome ?? "—"}</td>
                    <td>{g.empenho ?? "—"}</td>
                    <td>{g.ordemBancaria ?? "—"}</td>
                    <td className="dir num forte">{moeda(g.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
