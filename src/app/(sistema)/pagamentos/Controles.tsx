"use client";

import { useEffect, useState, type ReactNode } from "react";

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
