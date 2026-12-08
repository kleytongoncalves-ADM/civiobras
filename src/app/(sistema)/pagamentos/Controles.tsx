"use client";

import { useEffect, useState, type ReactNode } from "react";
import { CreditCard, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { Janela } from "@/componentes/Janela";
import { acaoNotaFiscal, acaoPagamento } from "../medicoes/acoes";

type Aba = { id: string; rotulo: string; icone: ReactNode; conteudo: ReactNode };

/** Abas A pagar, Pagamentos e Retenções. Também abrem pelos links antigos com #a-pagar, #pagamentos e #retencoes. */
export function AbasPagamentos({ abas }: { abas: Aba[] }) {
  const [atual, setAtual] = useState(abas[0].id);
  useEffect(() => {
    const ler = () => {
      const h = window.location.hash.slice(1);
      if (abas.some((a) => a.id === h)) setAtual(h);
    };
    ler();
    window.addEventListener("hashchange", ler);
    return () => window.removeEventListener("hashchange", ler);
  }, [abas]);
  const ativa = abas.find((a) => a.id === atual) ?? abas[0];
  return (
    <section className="pg-abas">
      <div className="pg-abas-lista" role="tablist" aria-label="Pagamentos">
        {abas.map((a) => (
          <button key={a.id} type="button" role="tab" id={`aba-${a.id}`} aria-selected={a.id === ativa.id} aria-controls={`painel-${a.id}`}
            className={a.id === ativa.id ? "ativa" : undefined}
            onClick={() => { setAtual(a.id); history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${a.id}`); }}>
            {a.icone}{a.rotulo}
          </button>
        ))}
      </div>
      {abas.map((a) => (
        <div key={a.id} role="tabpanel" id={`painel-${a.id}`} aria-labelledby={`aba-${a.id}`} hidden={a.id !== ativa.id} className="pg-aba-conteudo">{a.conteudo}</div>
      ))}
    </section>
  );
}

/**
 * Registrar pagamento pelo painel. A nota fiscal vem antes do primeiro pagamento (mesma regra da medição):
 * sem nota, a janela pede a nota; registrada a nota, a mesma janela passa ao pagamento.
 */
export function RegistrarPagamento({ medicaoId, resumo, temNota, hoje, sugestaoNota, aPagar, empenho, compacto = false, contas }: {
  medicaoId: string; resumo: string; temNota: boolean; hoje: string; sugestaoNota: string; aPagar: string; empenho: string;
  /** Botão pequeno, para usar dentro de uma linha de tabela. */
  compacto?: boolean;
  /** Valores mostrados juntos antes do formulário: aprovado, retido, líquido, já pago e o que falta. */
  contas?: { rotulo: string; valor: string; destaque?: boolean }[];
}) {
  const [aberta, setAberta] = useState(false);
  const evento = `pagamento-registrado-${medicaoId}`;
  useEffect(() => {
    const fechar = () => setAberta(false);
    window.addEventListener(evento, fechar);
    return () => window.removeEventListener(evento, fechar);
  }, [evento]);
  return (
    <>
      <button type="button" className={compacto ? "botao botao-primario botao-pequeno sem-quebra" : "botao botao-primario pl-principal"} onClick={() => setAberta(true)} aria-label={temNota ? "Registrar pagamento" : "Registrar nota fiscal"}><CreditCard /> {temNota ? "Registrar pagamento" : "Registrar nota fiscal"}</button>
      <Janela titulo={temNota ? "Registrar pagamento" : "Registrar nota fiscal"} aberta={aberta} aoFechar={() => setAberta(false)} largura={520}>
        <p className="fraco" style={{ marginTop: 0 }}>{resumo}</p>
        {contas && (
          <dl className="contas-pagamento">
            {contas.map((c) => <div key={c.rotulo} className={c.destaque ? "destaque" : undefined}><dt>{c.rotulo}</dt><dd className="num">{c.valor}</dd></div>)}
          </dl>
        )}
        {!temNota ? (
          <FormAcao key="nota" acao={acaoNotaFiscal.bind(null, medicaoId)} className="grade-form" confirmar="Registrar a nota fiscal? Confira número, data e valor antes de continuar.">
            <p className="c12 fraco" style={{ margin: 0 }}>Registre a nota fiscal antes do primeiro pagamento.</p>
            <div className="campo c4"><label htmlFor="pn-numero">Número</label><input id="pn-numero" name="numero" className="entrada-texto" required /></div>
            <div className="campo c4"><label htmlFor="pn-data">Data</label><input id="pn-data" name="data" type="date" className="entrada-texto" required defaultValue={hoje} /></div>
            <div className="campo c4"><label htmlFor="pn-valor">Valor (R$)</label><input id="pn-valor" name="valor" className="entrada-texto num" inputMode="decimal" required defaultValue={sugestaoNota} /></div>
            <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Registrando…"><Plus /> Registrar nota fiscal</BotaoEnviar></div>
          </FormAcao>
        ) : (
          <FormAcao key="pagamento" acao={acaoPagamento.bind(null, medicaoId)} className="grade-form" avisar={evento} confirmar="Registrar o pagamento? Confira data e valor antes de continuar.">
            <div className="campo c4"><label htmlFor="pp-data">Data</label><input id="pp-data" name="data" type="date" className="entrada-texto" required defaultValue={hoje} max={hoje} /></div>
            <div className="campo c4"><label htmlFor="pp-valor">Valor (R$)</label><input id="pp-valor" name="valor" className="entrada-texto num" inputMode="decimal" required defaultValue={aPagar} /></div>
            <div className="campo c4"><label htmlFor="pp-empenho">Empenho</label><input id="pp-empenho" name="empenho" className="entrada-texto" required defaultValue={empenho} /></div>
            <div className="campo c6"><label htmlFor="pp-liquidacao">Liquidação</label><input id="pp-liquidacao" name="liquidacao" className="entrada-texto" /></div>
            <div className="campo c6"><label htmlFor="pp-ob">Ordem bancária</label><input id="pp-ob" name="ordemBancaria" className="entrada-texto" /></div>
            <div className="c12 rodape-form"><BotaoEnviar className="botao botao-primario" enviando="Registrando…"><Plus /> Registrar pagamento</BotaoEnviar></div>
          </FormAcao>
        )}
      </Janela>
    </>
  );
}
