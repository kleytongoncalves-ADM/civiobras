"use client";

import { useState, type ReactNode } from "react";

/** Abas no rodapé da ficha lateral: só uma parte aberta por vez. */
export function AbasFicha({ abas }: { abas: { id: string; rotulo: string; conteudo: ReactNode }[] }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const atual = abas.find((a) => a.id === aberta);
  return (
    <>
      {atual && <section className="fl-aba-conteudo" id={`fl-${atual.id}`} aria-label={atual.rotulo}>{atual.conteudo}</section>}
      <div className="fl-abas" role="tablist" aria-label="Mais detalhes do contrato">
        {abas.map((a) => (
          <button key={a.id} type="button" role="tab" aria-selected={a.id === aberta} className={a.id === aberta ? "ativa" : undefined}
            onClick={() => { setAberta(a.id === aberta ? null : a.id); requestAnimationFrame(() => document.getElementById(`fl-${a.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })); }}>
            {a.rotulo}
          </button>
        ))}
      </div>
    </>
  );
}
