import type { Metadata } from "next";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { numero, quantidade, unidadeMedida } from "@/lib/formato";
import { pode } from "@/servicos/permissoes";
import { JORNADA, prazoEstimado } from "@/servicos/prazo-estimado";
import { acaoPrazoEstimado } from "../../acoes";
import { carregarOrcamento } from "../carregar";

export const metadata: Metadata = { title: "Prazo estimado" };

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

export default async function PrazoEstimado({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator } = await carregarOrcamento(id);
  const p = await prazoEstimado(ator, id);
  const edita = pode(ator, "orcamento.editar");
  const temServico = p.etapas.some((e) => e.linhas.length);

  if (!temServico) return <div className="cartao vazio"><b>Sem serviços</b>Inclua os serviços para estimar o prazo.</div>;

  return (
    <div className="grade">
      <section className="cartao">
        <h2 className="cartao-titulo">Prazo estimado dos serviços</h2>
        <p className="cartao-sub" style={{ marginTop: 6 }}>
          As tabelas de preços trazem as horas de mão de obra por unidade de serviço, não o prazo. A duração sai da conta
          horas do ofício principal ÷ (pessoas × {JORNADA} h por dia), mais a espera técnica (cura, secagem, liberação de área). Pessoas, espera e duração informada são premissas suas.
        </p>
        <div className="indicadores" style={{ marginTop: 14 }}>
          <div className="indicador indicador-destaque"><span>Soma das durações</span><b className="num">{dias(p.diasEmSequencia)}</b><small>de trabalho, se tudo fosse feito em sequência</small></div>
          <div className="indicador"><span>Mão de obra</span><b className="num">{numero(p.horas, 0)} h</b><small>todos os ofícios do orçamento</small></div>
          <div className="indicador"><span>Sem duração</span><b className="num">{p.semDuracao}</b><small>{p.semDuracao === 1 ? "serviço sem mão de obra em horas" : "serviços sem mão de obra em horas"}; informe a duração</small></div>
        </div>
      </section>

      <FormAcao acao={acaoPrazoEstimado.bind(null, id)} className="grade">
        {p.etapas.filter((e) => e.linhas.length).map((e) => (
          <section key={e.id} className="cartao">
            <h2 className="cartao-titulo">{e.ordem}. {e.nome} <span className="fraco num" style={{ fontWeight: 500 }}>· {dias(e.diasEmSequencia)} em sequência</span></h2>
            <div className="rolagem-x" style={{ marginTop: 10 }}>
              <table className="tabela tabela-compacta">
                <thead><tr><th>Serviço</th><th className="dir">Quantidade</th><th>Ofício principal</th><th className="dir">Horas</th><th className="dir">Pessoas</th><th className="dir">Espera (dias)</th><th className="dir">Duração informada</th><th className="dir">Duração</th></tr></thead>
                <tbody>
                  {e.linhas.map((l) => (
                    <tr key={l.itemId}>
                      <td style={{ minWidth: 240 }}><span className="forte num">{l.numero}</span> {l.descricao}</td>
                      <td className="dir num sem-quebra">{quantidade(l.quantidade)} {unidadeMedida(l.unidade)}</td>
                      <td style={{ minWidth: 150 }}>{l.oficio
                        ? <>{l.oficio.replace(/ COM ENCARGOS COMPLEMENTARES/i, "")}<br /><span className="fraco num">{numero(l.coeficiente, 4)} h por {unidadeMedida(l.unidade)}</span></>
                        : <span className="fraco">Sem mão de obra em horas</span>}</td>
                      <td className="dir num">{l.horas ? numero(l.horas, 1) : "—"}</td>
                      <td className="dir">{edita
                        ? <input name={`equipe_${l.itemId}`} className="entrada-texto num" inputMode="numeric" style={{ width: 64, textAlign: "right" }} defaultValue={l.equipeSalva ? l.equipe : ""} placeholder={l.horas ? String(l.equipe) : ""} aria-label={`Pessoas no serviço ${l.numero}`} disabled={!l.horas} />
                        : <span className="num">{l.horas ? l.equipe : "—"}</span>}</td>
                      <td className="dir">{edita
                        ? <input name={`espera_${l.itemId}`} className="entrada-texto num" inputMode="numeric" style={{ width: 64, textAlign: "right" }} defaultValue={l.esperaDias || ""} placeholder="0" aria-label={`Espera técnica do serviço ${l.numero}`} />
                        : <span className="num">{l.esperaDias || "—"}</span>}</td>
                      <td className="dir">{edita
                        ? <input name={`informada_${l.itemId}`} className="entrada-texto num" inputMode="numeric" style={{ width: 72, textAlign: "right" }} defaultValue={l.duracaoInformada ?? ""} aria-label={`Duração informada do serviço ${l.numero}`} />
                        : <span className="num">{l.duracaoInformada ?? "—"}</span>}</td>
                      <td className="dir num forte sem-quebra">{l.dias != null ? dias(l.dias) : <span className="fraco">Informe</span>}
                        {l.origem === "informada" && <><br /><span className="fraco" style={{ fontWeight: 500 }}>informada</span></>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        {edita && <div className="rodape-form"><BotaoEnviar enviando="Salvando…">Salvar premissas</BotaoEnviar></div>}
      </FormAcao>
    </div>
  );
}
