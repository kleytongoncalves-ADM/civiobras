"use client";

import { useState } from "react";
import { Search } from "lucide-react";

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca na própria tela: esconde os itens de `alvo` (elementos com data-busca) que não contêm o texto digitado. */
export function BuscaNaLista({ alvo, rotulo, className }: { alvo: string; rotulo: string; className?: string }) {
  const [vazio, setVazio] = useState(false);
  return (
    <div className={`lp-busca ${className ?? ""}`}>
      <Search aria-hidden="true" />
      <input type="search" className="entrada-texto" placeholder={rotulo} aria-label={rotulo} onChange={(e) => {
        const termo = normalizar(e.target.value.trim());
        const itens = document.querySelectorAll<HTMLElement>(`#${alvo} [data-busca]`);
        let visiveis = 0;
        itens.forEach((el) => {
          const mostra = !termo || normalizar(el.dataset.busca ?? "").includes(termo);
          el.hidden = !mostra;
          if (mostra) visiveis++;
        });
        setVazio(itens.length > 0 && visiveis === 0);
      }} />
      {vazio && <p className="lp-busca-vazia" role="status">Nada encontrado.</p>}
    </div>
  );
}
