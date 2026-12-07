"use client";

import { useMemo, useState } from "react";
import { Minus, RotateCcw } from "lucide-react";
import { numero } from "@/lib/formato";
import { avancoDaBarra, somarAvanco } from "@/lib/avanco-diario";

type Atividade = { id: string; codigo: string; nome: string; avanco: number };

/**
 * Serviço executado no diário: escolhe a atividade e registra o avanço acumulado sem digitar número,
 * com os botões de soma e a barra deslizante. O avanço anterior fica à vista; valor menor pede justificativa.
 */
/** "5 pontos", "1 ponto", "2,5 pontos": diferença em pontos percentuais. */
const pontos = (n: number) => `${numero(n, Number.isInteger(n) ? 0 : 1)} ${n === 1 ? "ponto" : "pontos"}`;

export function CamposDoServico({ atividades }: { atividades: Atividade[] }) {
  const [atividadeId, setAtividadeId] = useState("");
  const [avanco, setAvanco] = useState<number | null>(null);
  const atividade = useMemo(() => atividades.find((a) => a.id === atividadeId) ?? null, [atividades, atividadeId]);
  const anterior = atividade?.avanco ?? 0;
  const atual = avanco ?? anterior;
  const recuo = avanco != null && avanco < anterior;
  const grupos: [string, Atividade[]][] = [
    ["Em andamento", atividades.filter((x) => x.avanco > 0 && x.avanco < 100)],
    ["A começar", atividades.filter((x) => !(x.avanco > 0))],
    ["Concluídas", atividades.filter((x) => x.avanco >= 100)],
  ];
  const texto = (v: number) => `${numero(v, Number.isInteger(v) ? 0 : 1)}%`;

  return (
    <>
      <div className="campo c12"><label htmlFor="sv-a">Atividade do cronograma</label>
        <select id="sv-a" name="atividadeId" className="entrada-texto" value={atividadeId} onChange={(e) => { setAtividadeId(e.target.value); setAvanco(null); }}>
          <option value="">Sem vínculo com o cronograma</option>
          {grupos.map(([rotulo, lista]) => lista.length > 0 && (
            <optgroup key={rotulo} label={rotulo}>
              {lista.map((x) => <option key={x.id} value={x.id}>{x.codigo} {x.nome} · {numero(x.avanco, 0)}%</option>)}
            </optgroup>
          ))}
        </select></div>
      <div className="campo c12"><label htmlFor="sv-d">Descrição</label><input id="sv-d" name="descricao" className="entrada-texto" placeholder="Em branco, usa o nome da atividade" /></div>
      <div className="campo c12"><label htmlFor="sv-l">Local</label><input id="sv-l" name="local" className="entrada-texto" placeholder="Bloco, eixo, trecho" /></div>

      {atividade && (
        <div className="c12 avanco-diario" role="group" aria-labelledby="sv-p-rotulo">
          <div className="avanco-diario-topo">
            <span id="sv-p-rotulo" className="avanco-diario-rotulo">Avanço acumulado da atividade</span>
            <span className="avanco-diario-anterior">Anterior: <b className="num">{texto(anterior)}</b></span>
          </div>
          <div className="avanco-diario-valor">
            <b className={`num ${recuo ? "recuo" : ""}`} aria-live="polite">{texto(atual)}</b>
            <span className="fraco">{avanco == null ? "Sem avanço neste lançamento. Use os botões ou a barra." : avanco === anterior ? "Igual ao anterior." : recuo ? `${pontos(anterior - avanco)} abaixo do anterior.` : `${pontos(avanco - anterior)} acima do anterior.`}</span>
          </div>
          <div className="avanco-diario-botoes">
            {[5, 10, 25].map((n) => (
              <button key={n} type="button" className="botao botao-neutro botao-pequeno" onClick={() => setAvanco(somarAvanco(atual, n))} disabled={atual >= 100}>+{n}</button>
            ))}
            <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setAvanco(100)} disabled={atual >= 100}>Concluída</button>
            <button type="button" className="botao botao-texto botao-pequeno" onClick={() => setAvanco(somarAvanco(atual, -1))} disabled={atual <= 0} aria-label="Diminuir 1 ponto"><Minus /> 1</button>
            {avanco != null && <button type="button" className="botao botao-texto botao-pequeno" onClick={() => setAvanco(null)}><RotateCcw /> Desfazer</button>}
          </div>
          <input id="sv-p" type="range" min={0} max={100} step={1} value={Math.round(atual)} className="avanco-diario-barra"
            aria-label="Avanço acumulado (%)" aria-valuetext={texto(atual)} style={{ "--anterior": `${anterior}%`, "--atual": `${atual}%` } as React.CSSProperties}
            onChange={(e) => setAvanco(avancoDaBarra(Number(e.target.value), anterior))} />
          <div className="avanco-diario-escala" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
          <input type="hidden" name="avancoPct" value={avanco == null ? "" : String(avanco).replace(".", ",")} />
          {recuo && (
            <div className="campo" style={{ marginTop: 10 }}>
              <label htmlFor="sv-j">Justificativa do valor menor que o anterior</label>
              <textarea id="sv-j" name="justificativa" className="entrada-texto" rows={2} minLength={10} maxLength={500} required placeholder="Ex.: retrabalho na concretagem do trecho 2, ou correção de lançamento anterior" />
              <small className="ajuda">Quando o diário for assinado, o valor menor passa a valer no cronograma e fica no histórico com a justificativa.</small>
            </div>
          )}
        </div>
      )}
    </>
  );
}
