import { Layers3 } from "lucide-react";
import { dataCurta, moeda } from "@/lib/formato";
import type { TresCronogramas as Dados } from "@/servicos/tres-cronogramas";

const v = (n: number | null) => (n == null ? "—" : Math.abs(n) < 0.005 ? "—" : moeda(n));

/** Estimativa do orçamento, cronograma contratual aprovado e previsão atualizada, mês a mês. */
export function TresCronogramas({ d }: { d: Dados }) {
  const k = d.contratual;
  if (!k) return null;
  const soma = (f: (l: Dados["linhas"][number]) => number | null) => d.linhas.reduce((s, l) => s + (f(l) ?? 0), 0);
  const base = k.situacao === "linha_base";
  return (
    <section className="cartao surgir" id="tres-cronogramas">
      <h2 className="cartao-titulo"><Layers3 /> Orçado, contratado e previsto</h2>
      <p className="cartao-sub">Os três cronogramas ficam guardados separadamente. Mudanças na execução não alteram a estimativa do orçamento nem a linha de base.</p>
      <ul className="tres-crono-legenda">
        <li><b>Estimativa do orçamento</b>{d.orcamento
          ? <> · valor orçado do orçamento {d.orcamento.rotulo}, {moeda(d.orcamento.total)}{d.orcamento.alinhado ? ", sem início informado, alinhado ao início do contrato" : ""}.</>
          : <> · sem acesso ao orçamento ou orçamento não vinculado.</>}</li>
        <li><b>Cronograma contratual {base ? "aprovado" : "em elaboração"}</b> · contrato {k.contrato}, versão {k.versao}{base ? " (linha de base)" : ""}, valor contratual {moeda(k.total)} em {k.meses} {k.meses > 1 ? "meses" : "mês"}.</li>
        <li><b>Previsão atualizada da execução</b> · {d.previsao
          ? <>realizado até {dataCurta(d.hoje)} ({moeda(d.previsao.realizado)}) e o saldo de {moeda(d.previsao.total - d.previsao.realizado)} distribuído conforme o que a linha de base ainda prevê.</>
          : <>disponível depois da linha de base.</>}</li>
        <li><b>Referência linear</b> · valor contratual ÷ {k.meses} = {moeda(k.meses ? k.total / k.meses : 0)} por mês.</li>
      </ul>
      <div className="tabela-caixa" style={{ marginTop: 10 }}>
        <table className="tabela tabela-compacta">
          <thead>
            <tr>
              <th>Mês</th>
              <th className="dir">Estimativa do orçamento</th>
              <th className="dir">Contratual{base ? ` v${k.versao}` : ""}</th>
              <th className="dir">Previsão atualizada</th>
              <th className="dir">Realizado</th>
              <th className="dir">Linear do contrato</th>
            </tr>
          </thead>
          <tbody>
            {d.linhas.map((l) => (
              <tr key={l.chave} className={l.chave === d.hoje.slice(0, 7) ? "linha-hoje" : undefined}>
                <td>{l.rotulo}{l.chave === d.hoje.slice(0, 7) ? <small className="fraco"> · mês atual</small> : null}</td>
                <td className="dir num">{v(l.orcamento)}</td>
                <td className="dir num">{v(l.contratual)}</td>
                <td className="dir num">{v(l.previsao)}</td>
                <td className="dir num">{v(l.realizado)}</td>
                <td className="dir num fraco">{v(l.linear)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="linha-total">
              <td>Total</td>
              <td className="dir num">{d.orcamento ? moeda(soma((l) => l.orcamento)) : "—"}</td>
              <td className="dir num">{moeda(soma((l) => l.contratual))}</td>
              <td className="dir num">{d.previsao ? moeda(soma((l) => l.previsao)) : "—"}</td>
              <td className="dir num">{d.previsao ? moeda(soma((l) => l.realizado)) : "—"}</td>
              <td className="dir num">{moeda(soma((l) => l.linear))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
