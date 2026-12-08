import Link from "@/componentes/Ligacao";
import { ArrowRight, ClipboardPen, Plus } from "lucide-react";
import { EtiquetaMedicao, EtiquetaPagamento } from "@/componentes/Etiquetas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, moeda } from "@/lib/formato";
import type { Extrato } from "@/servicos/medicoes";
import { rotuloMedicao } from "@/servicos/medicoes";
import { acaoNovaMedicao } from "@/app/(sistema)/medicoes/acoes";

/** Frase que explica o termo na primeira vez que ele aparece. */
export const EXPLICA_MEDICAO = "Na medição, você registra quanto de cada serviço foi executado no período para conferência e aprovação.";

type Contrato = { id: string; regime: string; situacao: string; dataOrdemServico: string | null };

/**
 * Medições de um contrato: a ação de entrada ("Registrar serviços executados") e a lista com os valores.
 * É a mesma peça na aba Medições da obra e na ficha do contrato, com os dados do mesmo extrato.
 */
export function MedicoesDoContrato({ k, e, sugestao, podeElaborar, explicar = true }: {
  k: Contrato; e: Extrato; sugestao: { inicio: string; fim: string } | null; podeElaborar: boolean; explicar?: boolean;
}) {
  const aberta = e.medicoes.find((m) => (m.situacao === "rascunho" || m.situacao === "atestada") && !m.ajuste);
  const direta = k.regime === "direta";
  return (
    <div className="grade">
      {explicar && <p className="cartao-sub explica-termo">{EXPLICA_MEDICAO}</p>}
      {k.situacao === "vigente" && (
        <div className="cartao acao-entrada" id="nova-medicao">
          {aberta ? (
            <div className="acao-entrada-linha">
              <ClipboardPen aria-hidden="true" />
              <span>
                <b>{rotuloMedicao(aberta)} {aberta.situacao === "atestada" ? "atestada, aguardando aprovação" : "em elaboração"}</b>
                <small>Período {dataCurta(aberta.periodoInicio)} a {dataCurta(aberta.periodoFim)}. A próxima medição abre depois que esta for aprovada.</small>
              </span>
              <Link href={`/medicoes/${aberta.id}${aberta.situacao === "rascunho" ? "#boletim" : "#tramitacao"}`} className="botao botao-primario">
                {aberta.situacao === "rascunho" ? (podeElaborar ? "Continuar registro" : "Abrir medição") : "Conferir medição"} <ArrowRight />
              </Link>
            </div>
          ) : podeElaborar && sugestao ? (
            <FormAcao acao={acaoNovaMedicao.bind(null, k.id)} className="acao-entrada-linha">
              <ClipboardPen aria-hidden="true" />
              <span>
                <b>Registrar serviços executados</b>
                <small>Período sugerido: {dataCurta(sugestao.inicio)} a {dataCurta(sugestao.fim)}. Você pode mudar as datas no próprio boletim.</small>
              </span>
              <input type="hidden" name="periodoInicio" value={sugestao.inicio} />
              <input type="hidden" name="periodoFim" value={sugestao.fim} />
              <BotaoEnviar enviando="Abrindo…"><Plus /> Registrar serviços executados</BotaoEnviar>
            </FormAcao>
          ) : (
            <p className="cartao-sub">Nenhuma medição em andamento. Quem registra os serviços executados é a fiscalização ou a engenharia da obra.</p>
          )}
          {podeElaborar && sugestao && e.medicoes.some((m) => m.situacao === "aprovada") && (
            <details className="detalhe-acao" style={{ marginTop: 12 }}>
              <summary>Medição de ajuste</summary>
              <p className="cartao-sub" style={{ marginTop: 8 }}>Use só para corrigir quantidades de medições já aprovadas, como um erro de levantamento. Não substitui a medição do mês.</p>
              <FormAcao acao={acaoNovaMedicao.bind(null, k.id)} className="form-linha form-base" style={{ marginTop: 10 }}>
                <input type="hidden" name="ajuste" value="sim" />
                <div className="campo"><label htmlFor={`aini-${k.id}`}>Início</label><input id={`aini-${k.id}`} name="periodoInicio" type="date" className="entrada-texto" required defaultValue={k.dataOrdemServico ?? ""} /></div>
                <div className="campo"><label htmlFor={`afim-${k.id}`}>Fim</label><input id={`afim-${k.id}`} name="periodoFim" type="date" className="entrada-texto" required defaultValue={sugestao.fim} /></div>
                <div className="campo" style={{ flex: 1, minWidth: 220 }}><label htmlFor={`amot-${k.id}`}>Motivo</label><input id={`amot-${k.id}`} name="observacao" className="entrada-texto" required /></div>
                <BotaoEnviar className="botao botao-neutro" enviando="Abrindo…"><Plus /> Abrir ajuste</BotaoEnviar>
              </FormAcao>
            </details>
          )}
        </div>
      )}

      {e.medicoes.length === 0 ? <div className="cartao vazio"><b>Nenhuma medição</b><span>As medições deste contrato aparecem aqui.</span></div> : (
        <div className="tabela-caixa">
          <table className="tabela">
            <thead><tr><th>Medição</th><th>Período</th><th>Situação</th><th className="dir">Medido</th><th className="dir">Glosas</th><th className="dir">Retenções</th><th className="dir">Líquido</th><th className="dir">{direta ? "" : "Pago"}</th></tr></thead>
            <tbody>
              {e.medicoes.map((m) => (
                <tr key={m.id} className={m.situacao === "cancelada" ? "linha-apagada" : ""}>
                  <td><Link href={`/medicoes/${m.id}`} className="forte sem-quebra">{rotuloMedicao(m)}</Link></td>
                  <td className="num sem-quebra">{dataCurta(m.periodoInicio)} a {dataCurta(m.periodoFim)}</td>
                  <td><EtiquetaMedicao situacao={m.situacao} />{m.situacaoPagamento && <> <EtiquetaPagamento situacao={m.situacaoPagamento} /></>}</td>
                  <td className="dir num forte">{moeda(m.bruto)}</td>
                  <td className="dir num">{Number(m.glosa) ? moeda(m.glosa) : "—"}</td>
                  <td className="dir num">{Number(m.retencao) ? moeda(m.retencao) : "—"}</td>
                  <td className="dir num">{moeda(m.liquido)}</td>
                  <td className="dir num">{m.situacao === "aprovada" && !direta ? moeda(m.pago) : "—"}</td>
                </tr>
              ))}
              <tr className="linha-total"><td colSpan={3}>Aprovado</td><td className="dir num">{moeda(e.medido)}</td><td className="dir num">{moeda(e.glosado)}</td>
                <td className="dir num">{moeda(e.retido)}</td><td className="dir num">{moeda(e.liquido)}</td><td className="dir num">{!direta ? moeda(e.pago) : "—"}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
