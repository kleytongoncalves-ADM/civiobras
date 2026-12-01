"use client";

import { useState } from "react";
import type { BaseReoneracao } from "@/servicos/reoneracao";

export type ValoresReequilibrio = {
  percentual?: string | null; inicio?: string | null; evento?: string | null; risco?: string | null;
  pedidoEm?: string | null; documento?: string | null; memoria?: string | null;
};

const EVENTOS: [string, string][] = [
  ["forca_maior", "Força maior"],
  ["caso_fortuito", "Caso fortuito"],
  ["fato_principe", "Fato do príncipe"],
  ["tributos", "Criação, alteração ou extinção de tributo ou encargo legal"],
  ["fato_administracao", "Fato da Administração (desapropriação, licença, servidão)"],
  ["imprevisivel", "Fato imprevisível ou de consequências incalculáveis"],
  ["alteracao_unilateral", "Alteração unilateral que mudou os encargos do contratado"],
];
const RISCOS: [string, string][] = [
  ["sem_matriz", "Contrato sem matriz de riscos"],
  ["contratante", "Atribuído à contratante"],
  ["compartilhado", "Compartilhado"],
  ["contratado", "Atribuído ao contratado"],
];

/**
 * Efeito de reequilíbrio dentro do termo aditivo: evento, pedido, matriz de riscos, memória de cálculo e parecer.
 * Com `fixo`, o efeito é o motivo do termo e fica sempre ligado; sem ele, a pessoa marca quando a alteração muda os encargos.
 */
export function CamposReequilibrio({ valores = {}, fixo = false, eventoPadrao, prefixo = "re", hoje, reoneracao }: {
  valores?: ValoresReequilibrio; fixo?: boolean; eventoPadrao?: string; prefixo?: string; hoje?: string;
  /** Dados do contrato para calcular a reoneração da folha, quando o evento é mudança de encargo legal. */
  reoneracao?: BaseReoneracao | null;
}) {
  const [ativo, setAtivo] = useState(fixo || !!valores.percentual);
  const [evento, setEvento] = useState(valores.evento ?? eventoPadrao ?? "");
  const [risco, setRisco] = useState(valores.risco ?? "sem_matriz");
  const [pct, setPct] = useState(valores.percentual ?? "");
  const [memoria, setMemoria] = useState(valores.memoria ?? "");
  const bloqueado = risco === "contratado" && evento !== "tributos" && evento !== "alteracao_unilateral";
  const id = (n: string) => `${prefixo}-${n}`;
  return (
    <fieldset className="c12 grade-form" style={{ border: 0, padding: 0, margin: 0 }}>
      <input type="hidden" name="re_presente" value="1" />
      {fixo ? <input type="hidden" name="re_ativo" value="1" /> : (
        <label className="c12" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" name="re_ativo" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
          A alteração muda os encargos do contratado: incluir reequilíbrio neste termo
        </label>
      )}
      {ativo && (
        <>
          <div className="campo c6"><label htmlFor={id("evento")}>Evento</label>
            <select id={id("evento")} name="reEvento" className="entrada-texto" value={evento} onChange={(e) => setEvento(e.target.value)} required>
              <option value="" disabled>Escolha o evento</option>
              {EVENTOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </div>
          <div className="campo c6"><label htmlFor={id("risco")}>Risco na matriz de riscos</label>
            <select id={id("risco")} name="reRisco" className="entrada-texto" value={risco} onChange={(e) => setRisco(e.target.value)}>
              {RISCOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </div>
          {bloqueado && (
            <p className="c12 aviso aviso-erro" role="alert" style={{ margin: 0 }}>
              <span>Risco atribuído ao contratado não gera reequilíbrio, salvo alteração unilateral ou mudança de tributo (Lei 14.133/2021, art. 103, § 5º).</span>
            </p>
          )}
          <div className="campo c4"><label htmlFor={id("pedido")}>Data do pedido</label>
            <input id={id("pedido")} name="rePedidoEm" type="date" className="entrada-texto" defaultValue={valores.pedidoEm ?? ""} max={hoje} />
            <small className="dica">Feito durante a vigência do contrato.</small></div>
          {evento === "tributos" && reoneracao && (
            <CalculoReoneracao base={reoneracao} onAplicar={(p, m) => { setPct(p); setMemoria(m); }} />
          )}
          <div className="campo c4"><label htmlFor={id("pct")}>Percentual sobre os preços (%)</label>
            <input id={id("pct")} name="rePercentual" className="entrada-texto num" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} required placeholder="3,2500" /></div>
          <div className="campo c4"><label htmlFor={id("ini")}>Novos preços a partir de</label>
            <input id={id("ini")} name="reInicio" type="date" className="entrada-texto" defaultValue={valores.inicio ?? ""} required /></div>
          <div className="campo c12"><label htmlFor={id("doc")}>Processo ou parecer da análise</label>
            <input id={id("doc")} name="reDocumento" className="entrada-texto" defaultValue={valores.documento ?? ""} required placeholder="Processo 2026/0451, parecer técnico nº 12/2026" /></div>
          <div className="campo c12"><label htmlFor={id("mem")}>Memória de cálculo</label>
            <textarea id={id("mem")} name="reMemoria" className="entrada-texto" rows={memoria.split("\n").length > 3 ? 11 : 4} value={memoria} onChange={(e) => setMemoria(e.target.value)} required
              placeholder="Custo afetado, variação comprovada, parcela do contrato atingida e como se chegou ao percentual" /></div>
        </>
      )}
    </fieldset>
  );
}

const num = (v: string) => {
  const t = v.trim().replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return t === "" || !Number.isFinite(n) ? null : n;
};
const br = (n: number, casas = 2) => n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
const campoBr = (v: string | null | undefined) => (v == null ? "" : br(Number(v), 2));

/** BDI em %: [(1+AC+S+R)(1+DF)(1+L)/(1−I)] − 1, o mesmo do orçamento. */
function bdi(b: Record<string, string>, cprb: number) {
  const f = (k: string) => Number(b[k] ?? 0) / 100;
  const i = f("pis") + f("cofins") + f("iss") + cprb / 100;
  return (((1 + f("ac") + f("sg") + f("r")) * (1 + f("df")) * (1 + f("l"))) / (1 - i) - 1) * 100;
}

/**
 * Reoneração da folha (Lei 14.973/2024) como mudança de encargo legal (Lei 14.133/2021, art. 134).
 * A pessoa confere ou corrige cada parâmetro; o resultado e a memória vão para o termo.
 */
function CalculoReoneracao({ base, onAplicar }: { base: BaseReoneracao; onAplicar: (pct: string, memoria: string) => void }) {
  const anos = Object.keys(base.cprbPorAno).map(Number).sort();
  const [ano, setAno] = useState(String(anos[1] ?? anos[0]));
  const [part, setPart] = useState(campoBr(base.participacaoMaoDeObra));
  const [ep, setEp] = useState(campoBr(base.encargosProposta));
  const [ev, setEv] = useState(campoBr(base.encargosPorAno[Number(anos[1] ?? anos[0])]?.valor ?? null));
  const cprbP = Number(base.cprbPorAno[base.anoProposta] ?? 0);
  const [cprbV, setCprbV] = useState(br(Number(base.cprbPorAno[Number(anos[1] ?? anos[0])] ?? 0)));
  if (!base.aplicavel) return <p className="c12 cartao-sub" style={{ margin: 0 }}>{base.motivo}</p>;

  const s = num(part), eP = num(ep), eV = num(ev), cV = num(cprbV);
  const pronto = s != null && eP != null && eV != null && cV != null;
  const bdiP = bdi(base.bdi, cprbP), bdiV = cV == null ? null : bdi(base.bdi, cV);
  const fMo = pronto ? 1 + ((s! / 100) * (eV! / 100 - eP! / 100)) / (1 + eP! / 100) : null;
  const fBdi = bdiV == null ? null : (1 + bdiV / 100) / (1 + bdiP / 100);
  const resultado = fMo != null && fBdi != null ? (fMo * fBdi - 1) * 100 : null;
  const trocarAno = (v: string) => {
    setAno(v);
    setCprbV(br(Number(base.cprbPorAno[Number(v)] ?? 0)));
    const e = base.encargosPorAno[Number(v)];
    if (e) setEv(br(Number(e.valor)));
  };
  const memoria = () => [
    "Reoneração da folha de pagamento (Lei 14.973/2024): alteração de encargo legal após a proposta (Lei 14.133/2021, art. 134).",
    `Saldo a executar: R$ ${br(Number(base.saldo))}, a preços do contrato.`,
    `Participação da mão de obra no custo direto do saldo (s): ${part}% (orçamento ${base.orcamento}: custo de mão de obra ÷ custo direto dos itens com saldo).`,
    `Encargos sociais sobre a mão de obra horista: ${ep}% na proposta (${base.origemEncargosProposta}) e ${ev}% em ${ano}${base.encargosPorAno[Number(ano)] ? ` (${base.encargosPorAno[Number(ano)].origem})` : " (informado)"}.`,
    `Fator da mão de obra = 1 + s × (Ev − Ep) ÷ (1 + Ep) = ${fMo!.toFixed(6).replace(".", ",")}.`,
    `CPRB no BDI: ${br(cprbP)}% em ${base.anoProposta} e ${cprbV}% em ${ano} (Lei 14.973/2024). BDI de serviços de ${br(bdiP)}% para ${br(bdiV!)}%.`,
    `Fator do BDI = (1 + BDIv) ÷ (1 + BDIp) = ${fBdi!.toFixed(6).replace(".", ",")}.`,
    `Percentual sobre os preços = (fator da mão de obra × fator do BDI − 1) × 100 = ${br(resultado!, 4)}%.`,
  ].join("\n");

  return (
    <div className="c12 cartao" style={{ padding: 12 }}>
      <b>Calcular a reoneração da folha</b>
      <p className="cartao-sub" style={{ margin: "4px 0 10px" }}>Confira cada valor com a fonte; os que vêm do orçamento podem ser corrigidos.</p>
      <div className="grade-form">
        <div className="campo c4"><label htmlFor="ro-ano">Ano dos novos preços</label>
          <select id="ro-ano" className="entrada-texto" value={ano} onChange={(e) => trocarAno(e.target.value)}>
            {anos.filter((x) => x > base.anoProposta).map((x) => <option key={x} value={x}>{x}</option>)}
          </select></div>
        <div className="campo c4"><label htmlFor="ro-part">Mão de obra no custo do saldo (%)</label>
          <input id="ro-part" className="entrada-texto num" inputMode="decimal" value={part} onChange={(e) => setPart(e.target.value)} /></div>
        <div className="campo c4"><label htmlFor="ro-cprb">CPRB vigente (%)</label>
          <input id="ro-cprb" className="entrada-texto num" inputMode="decimal" value={cprbV} onChange={(e) => setCprbV(e.target.value)} />
          <small className="dica">Na proposta: {br(cprbP)}% ({base.anoProposta})</small></div>
        <div className="campo c6"><label htmlFor="ro-ep">Encargos sociais da proposta (%)</label>
          <input id="ro-ep" className="entrada-texto num" inputMode="decimal" value={ep} onChange={(e) => setEp(e.target.value)} /></div>
        <div className="campo c6"><label htmlFor="ro-ev">Encargos sociais vigentes (%)</label>
          <input id="ro-ev" className="entrada-texto num" inputMode="decimal" value={ev} onChange={(e) => setEv(e.target.value)} placeholder="Tabela de encargos do ano" />
          {!base.encargosPorAno[Number(ano)] && <small className="dica">Informe pela tabela de encargos da base de preços de {ano}.</small>}</div>
      </div>
      <div className="barra-acoes" style={{ marginTop: 8 }}>
        <span className="num">{resultado == null ? "Preencha os valores para calcular." : <>Resultado: <b>{br(resultado, 4)}%</b> sobre os preços{Math.abs(resultado) < 0.00005 ? " (sem efeito)" : ""}</>}</span>
        <button type="button" className="botao botao-neutro" style={{ marginLeft: "auto" }} disabled={resultado == null}
          onClick={() => onAplicar(br(resultado!, 4), memoria())}>Usar este cálculo</button>
      </div>
    </div>
  );
}
