"use client";

import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { CamposReequilibrio } from "@/componentes/CamposReequilibrio";
import { VerFundamento } from "@/componentes/VerFundamento";
import { CASOS_ALTERACAO, type Aplicacao, type Ocorrencia } from "@/servicos/fundamentos";
import type { BaseReoneracao } from "@/servicos/reoneracao";

type Estado = { erro?: string; ok?: string };

/**
 * Ponto de partida das alterações: a pessoa diz o que aconteceu e o sistema mostra o instrumento cabível,
 * o que precisa ser registrado e o fundamento. A decisão continua com quem tem competência.
 */
export function OQueAconteceu({
  aplicacao, acaoAditivo, aditivoAberto, fundamentos, prazoHref, reajuste, rerratificacao, podeElaborar, podeReajustar, hoje, reoneracao = null,
}: {
  reoneracao?: BaseReoneracao | null;
  aplicacao: Exclude<Aplicacao, "todos">;
  acaoAditivo: (e: Estado, f: FormData) => Promise<Estado>;
  aditivoAberto: { href: string; rotulo: string } | null;
  fundamentos: string[];
  prazoHref: string | null;
  reajuste: React.ReactNode;
  rerratificacao: React.ReactNode;
  podeElaborar: boolean;
  podeReajustar: boolean;
  hoje: string;
}) {
  const [escolha, setEscolha] = useState<Ocorrencia | null>(null);
  const caso = CASOS_ALTERACAO.find((c) => c.id === escolha) ?? null;
  const fora = (c: (typeof CASOS_ALTERACAO)[number]) => c.aplica !== "todos" && c.aplica !== aplicacao;

  return (
    <div className="oqa">
      <h3 className="subtitulo-secao" style={{ marginTop: 20 }}>O que aconteceu com o contrato?</h3>
      <div className="oqa-opcoes" role="group" aria-label="O que aconteceu com o contrato">
        {CASOS_ALTERACAO.map((c) => (
          <button key={c.id} type="button" className="oqa-opcao" aria-pressed={escolha === c.id} data-fora={fora(c)}
            onClick={() => setEscolha(escolha === c.id ? null : c.id)}>
            <span><b>{c.rotulo}</b><small>{fora(c) ? "Não se aplica a obra por escopo" : c.instrumento}</small></span>
          </button>
        ))}
      </div>

      {caso && (
        <section className="oqa-caso" aria-live="polite">
          <h3>{caso.pergunta}</h3>
          <span className="oqa-instrumento">{fora(caso) ? "Não se aplica a este contrato" : caso.instrumento}</span>
          <p style={{ margin: "6px 0 0" }}>{caso.orientacao}</p>
          {caso.campos.length > 0 && !fora(caso) && (
            <ul className="oqa-campos">{caso.campos.map((x) => <li key={x}>{x}</li>)}</ul>
          )}
          <VerFundamento ids={caso.fundamentos} naoAplica={fora(caso) ? caso.fundamentos.filter((f) => f === "art135" || f === "art107") : []} />

          {!fora(caso) && (
            <div style={{ marginTop: 12 }}>
              {caso.acao === "aditivo" && (aditivoAberto ? (
                <p className="cartao-sub">O <Link href={aditivoAberto.href} className="forte">{aditivoAberto.rotulo}</Link> está em elaboração. Inclua este efeito nele ou conclua antes de abrir outro.</p>
              ) : podeElaborar ? (
                <NovoAditivo key={caso.id} caso={caso.id} acao={acaoAditivo} fundamentos={fundamentos} padrao={caso.fundamentoPadrao} hoje={hoje} reoneracao={reoneracao} />
              ) : <p className="cartao-sub">Quem elabora aditivos é o gestor do contrato ou a engenharia.</p>)}
              {caso.acao === "prazo" && prazoHref && <Link href={prazoHref} className="botao botao-primario">Registrar pedido de prazo <ArrowRight /></Link>}
              {caso.acao === "apostila" && (podeReajustar ? reajuste : <p className="cartao-sub">O reajuste é registrado pelo gestor do contrato.</p>)}
              {caso.acao === "rerratificacao" && rerratificacao}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

const OBJETO: Partial<Record<Ocorrencia, string>> = {
  quantidade: "Acréscimo e supressão de serviços",
  especificacao: "Modificação de projeto ou especificação",
  evento: "Reequilíbrio econômico-financeiro",
};

function NovoAditivo({ caso, acao, fundamentos, padrao, hoje, reoneracao }: {
  caso: Ocorrencia; acao: (e: Estado, f: FormData) => Promise<Estado>; fundamentos: string[]; padrao?: string; hoje: string; reoneracao: BaseReoneracao | null;
}) {
  const inicial = fundamentos.find((f) => padrao && f.startsWith(padrao.split(",")[0])) ?? padrao ?? "";
  return (
    <FormAcao acao={acao} className="grade-form" rascunho={`novo-aditivo:${caso}`}>
      <input type="hidden" name="oc_presente" value="1" />
      <input type="hidden" name="ocorrencia" value={caso} />
      <div className="campo c6"><label htmlFor="ad-objeto">Objeto do termo</label>
        <input id="ad-objeto" name="objeto" className="entrada-texto" required defaultValue={OBJETO[caso] ?? ""} /></div>
      <div className="campo c6"><label htmlFor="ad-fund">Fundamento legal</label>
        <input id="ad-fund" name="fundamento" className="entrada-texto" list="fundamentos-aditivo" defaultValue={inicial} />
        <datalist id="fundamentos-aditivo">{fundamentos.map((f) => <option key={f} value={f} />)}</datalist>
      </div>
      <div className="campo c12"><label htmlFor="ad-just">Justificativa técnica</label>
        <textarea id="ad-just" name="justificativa" className="entrada-texto" rows={3} required
          placeholder={caso === "evento" ? "O que aconteceu, quando, por que estava fora do risco normal do contrato e como afetou os custos" : "O que mudou e por quê"} /></div>
      {caso === "evento" && <CamposReequilibrio fixo hoje={hoje} reoneracao={reoneracao} />}
      {caso === "especificacao" && <CamposReequilibrio eventoPadrao="alteracao_unilateral" hoje={hoje} />}
      {caso !== "evento" && (
        <>
          <div className="campo c3"><label htmlFor="ad-prazo">Acréscimo de prazo (dias)</label><input id="ad-prazo" name="prazoDias" type="number" min={0} className="entrada-texto num" defaultValue={0} /></div>
          <div className="campo c3"><label htmlFor="ad-vig">Nova vigência</label><input id="ad-vig" name="novaVigencia" type="date" className="entrada-texto" /></div>
        </>
      )}
      <div className="c12 rodape-form">
        {caso !== "evento" && <small className="dica" style={{ marginRight: "auto" }}>Os itens e as quantidades são informados na tela do aditivo.</small>}
        <BotaoEnviar enviando="Abrindo…"><Plus /> Abrir termo aditivo</BotaoEnviar>
      </div>
    </FormAcao>
  );
}
