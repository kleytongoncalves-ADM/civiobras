"use client";

import { useMemo, useState } from "react";
import { Minus, RotateCcw } from "lucide-react";
import { numeroDigitado } from "@/lib/decimal";
import { numero, unidadeMedida } from "@/lib/formato";
import { avancoDaBarra, somarAvanco } from "@/lib/avanco-diario";
import { avancoCalculado, cabeNoSaldo, saldoDaAtividade } from "@/servicos/avanco-semanal";

export type AtividadeDoServico = {
  id: string; codigo: string; nome: string; avanco: number;
  /** Com item do contrato: unidade, quantidade prevista e a conta do avanço (ponto de partida e quantidade já assinada). */
  unidade: string | null; prevista: number | null; base: number; acumulada: number;
  /** Quantidade desta atividade já lançada neste diário, e se há ajuste do avanço nele. */
  noDiario: number; ajustada: boolean;
};

/** "5 pontos", "1 ponto", "2,5 pontos": diferença em pontos percentuais. */
const pontos = (n: number) => `${numero(n, Number.isInteger(n) ? 0 : 1)} ${n === 1 ? "ponto" : "pontos"}`;
const pct = (v: number) => `${numero(v, Number.isInteger(v) ? 0 : 2)}%`;

/**
 * Serviço executado no diário. Atividade com item do contrato recebe a quantidade executada e o sistema calcula o avanço
 * (acumulado ÷ previsto). Atividade sem item continua com o percentual informado, com justificativa.
 * A direção e o fiscal podem registrar um ajuste do avanço calculado, também com justificativa.
 */
export function CamposDoServico({ atividades, podeAjustar }: { atividades: AtividadeDoServico[]; podeAjustar: boolean }) {
  const [atividadeId, setAtividadeId] = useState("");
  const [avanco, setAvanco] = useState<number | null>(null);
  const [quantidade, setQuantidade] = useState("");
  const [ajuste, setAjuste] = useState(false);
  const [ajustado, setAjustado] = useState("");
  const atividade = useMemo(() => atividades.find((a) => a.id === atividadeId) ?? null, [atividades, atividadeId]);
  const anterior = atividade?.avanco ?? 0;
  const grupos: [string, AtividadeDoServico[]][] = [
    ["Em andamento", atividades.filter((x) => x.avanco > 0 && x.avanco < 100)],
    ["A começar", atividades.filter((x) => !(x.avanco > 0))],
    ["Concluídas", atividades.filter((x) => x.avanco >= 100)],
  ];
  const trocar = (id: string) => { setAtividadeId(id); setAvanco(null); setQuantidade(""); setAjuste(false); setAjustado(""); };

  return (
    <>
      <div className="campo c12"><label htmlFor="sv-a">Atividade do cronograma</label>
        <select id="sv-a" name="atividadeId" className="entrada-texto" value={atividadeId} onChange={(e) => trocar(e.target.value)}>
          <option value="">Sem vínculo com o cronograma</option>
          {grupos.map(([rotulo, lista]) => lista.length > 0 && (
            <optgroup key={rotulo} label={rotulo}>
              {lista.map((x) => <option key={x.id} value={x.id}>{x.codigo} {x.nome} · {numero(x.avanco, 0)}%</option>)}
            </optgroup>
          ))}
        </select></div>
      <div className="campo c12"><label htmlFor="sv-d">Descrição</label><input id="sv-d" name="descricao" className="entrada-texto" placeholder="Em branco, usa o nome da atividade" /></div>
      <div className="campo c12"><label htmlFor="sv-l">Local</label><input id="sv-l" name="local" className="entrada-texto" placeholder="Bloco, eixo, trecho" /></div>

      {atividade && atividade.prevista != null && (
        <PorQuantidade atividade={atividade} prevista={atividade.prevista} quantidade={quantidade} setQuantidade={setQuantidade}
          podeAjustar={podeAjustar} ajuste={ajuste} setAjuste={setAjuste} ajustado={ajustado} setAjustado={setAjustado} />
      )}
      {atividade && atividade.prevista == null && <PorPercentual anterior={anterior} avanco={avanco} setAvanco={setAvanco} />}
    </>
  );
}

function PorQuantidade({ atividade: a, prevista, quantidade, setQuantidade, podeAjustar, ajuste, setAjuste, ajustado, setAjustado }: {
  atividade: AtividadeDoServico; prevista: number; quantidade: string; setQuantidade: (v: string) => void;
  podeAjustar: boolean; ajuste: boolean; setAjuste: (v: boolean) => void; ajustado: string; setAjustado: (v: string) => void;
}) {
  const un = unidadeMedida(a.unidade ?? "");
  const conta = { base: a.base, acumulada: a.acumulada + a.noDiario, prevista };
  const saldo = saldoDaAtividade(conta);
  const antes = avancoCalculado(conta);
  const qtd = numeroDigitado(quantidade);
  const valida = Number.isFinite(qtd) && qtd > 0;
  const passa = valida && !cabeNoSaldo(conta, qtd);
  const depois = valida && !passa ? avancoCalculado({ ...conta, quantidade: qtd }) : null;
  const ajusteBloqueado = a.noDiario > 0 || a.ajustada;

  return (
    <div className="c12 avanco-diario" role="group" aria-labelledby="sv-q-rotulo" data-modo={ajuste ? "ajuste" : "quantidade"}>
      <div className="avanco-diario-topo">
        <span id="sv-q-rotulo" className="avanco-diario-rotulo">{ajuste ? "Ajuste do avanço da atividade" : "Quantidade executada"}</span>
        <span className="avanco-diario-anterior">Executado: <b className="num">{pct(a.avanco)}</b></span>
      </div>
      {a.ajustada ? (
        <p className="fraco" style={{ margin: "8px 0 0" }}>Esta atividade tem ajuste do avanço neste diário. Lance a quantidade no diário seguinte.</p>
      ) : !ajuste ? (
        <>
          <div className="avanco-quantidade">
            <div className="campo"><label htmlFor="sv-q">Quantidade ({un})</label>
              <input id="sv-q" name="quantidade" className="entrada-texto num" inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)}
                placeholder="0,00" aria-invalid={passa} aria-describedby="sv-q-ajuda" />
            </div>
            <div className="avanco-quantidade-conta" aria-live="polite">
              <span>Avanço calculado</span>
              <b className="num">{depois != null ? pct(depois) : pct(antes)}</b>
              <small>{depois != null ? `${numero(conta.acumulada + qtd, 2)} de ${numero(prevista * (100 - a.base) / 100, 2)} ${un}${a.base > 0 ? `, sobre ${pct(a.base)} informados antes` : ""}` : "Informe a quantidade para ver a conta."}</small>
            </div>
          </div>
          <small className={`ajuda${passa ? " avanco-quantidade-erro" : ""}`} id="sv-q-ajuda">
            {passa ? (saldo > 0 ? `A quantidade passa do previsto. Ainda cabem ${numero(saldo, 2)} ${un}.` : "A quantidade prevista desta atividade já foi toda lançada.")
              : `Previsto para a atividade: ${numero(prevista, 2)} ${un}. Ainda cabem ${numero(saldo, 2)} ${un}. O avanço vale no cronograma quando o diário for assinado.`}
          </small>
        </>
      ) : (
        <>
          <input type="hidden" name="ajuste" value="1" />
          <div className="avanco-quantidade">
            <div className="campo"><label htmlFor="sv-aj">Avanço ajustado (%)</label>
              <input id="sv-aj" name="avancoPct" className="entrada-texto num" inputMode="decimal" value={ajustado} onChange={(e) => setAjustado(e.target.value)} placeholder="0,00" required />
            </div>
            <div className="avanco-quantidade-conta"><span>Executado hoje</span><b className="num">{pct(a.avanco)}</b><small>Depois do ajuste, a atividade fica como Informado até a próxima quantidade.</small></div>
          </div>
          <div className="campo" style={{ marginTop: 10 }}>
            <label htmlFor="sv-j">Justificativa do ajuste</label>
            <textarea id="sv-j" name="justificativa" className="entrada-texto" rows={2} minLength={10} maxLength={500} required placeholder="Ex.: conferência em campo com o fiscal: trecho 2 refeito" />
          </div>
        </>
      )}
      {podeAjustar && !a.ajustada && (
        <div className="avanco-diario-botoes">
          {ajuste
            ? <button type="button" className="botao botao-texto botao-pequeno" onClick={() => { setAjuste(false); setAjustado(""); }}><RotateCcw /> Voltar para a quantidade</button>
            : <button type="button" className="botao botao-texto botao-pequeno" onClick={() => { setAjuste(true); setQuantidade(""); }} disabled={ajusteBloqueado}
                title={ajusteBloqueado ? "Retire a quantidade desta atividade neste diário para registrar o ajuste." : undefined}>Ajustar o avanço</button>}
        </div>
      )}
    </div>
  );
}

function PorPercentual({ anterior, avanco, setAvanco }: { anterior: number; avanco: number | null; setAvanco: (v: number | null) => void }) {
  const atual = avanco ?? anterior;
  const recuo = avanco != null && avanco < anterior;
  const texto = (v: number) => `${numero(v, Number.isInteger(v) ? 0 : 1)}%`;
  return (
    <div className="c12 avanco-diario" role="group" aria-labelledby="sv-p-rotulo" data-modo="percentual">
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
      {avanco != null && (
        <div className="campo" style={{ marginTop: 10 }}>
          <label htmlFor="sv-j">{recuo ? "Justificativa do valor menor que o anterior" : "Justificativa do avanço informado"}</label>
          <textarea id="sv-j" name="justificativa" className="entrada-texto" rows={2} minLength={10} maxLength={500} required
            placeholder={recuo ? "Ex.: retrabalho na concretagem do trecho 2, ou correção de lançamento anterior" : "Ex.: canteiro montado e ligação de água concluída"} />
          <small className="ajuda">Atividade sem item do contrato: o percentual é informado à mão e fica marcado como Informado no cronograma.</small>
        </div>
      )}
    </div>
  );
}
