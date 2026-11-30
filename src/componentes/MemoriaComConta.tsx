"use client";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { calcularMemoria } from "@/lib/conta";

/** Campo "Como chegou na quantidade": quando o texto forma uma conta, mostra o resultado e leva para a quantidade com um clique. */
export function MemoriaComConta({ id, name, alvo, unidade, placeholder }: { id: string; name: string; alvo: string; unidade: string; placeholder?: string }) {
  const [texto, setTexto] = useState("");
  const v = calcularMemoria(texto);
  const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <>
      <input id={id} name={name} className="entrada-texto" placeholder={placeholder} value={texto} onChange={(e) => setTexto(e.target.value)} />
      {v != null && (
        <span className="memoria-conta">
          <Calculator aria-hidden="true" /> = <b className="num">{fmt(v)} {unidade}</b>
          <button type="button" className="botao botao-texto botao-pequeno" onClick={(e) => {
            const q = e.currentTarget.form?.querySelector<HTMLInputElement>(`#${alvo}`);
            if (q) { q.value = fmt(v); q.focus(); }
          }}>Usar na quantidade</button>
        </span>
      )}
    </>
  );
}
