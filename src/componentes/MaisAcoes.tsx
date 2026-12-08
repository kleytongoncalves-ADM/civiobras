"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown, Ellipsis } from "lucide-react";
import Link from "@/componentes/Ligacao";

/** Ações ocasionais da página num menu "Mais", para a ação principal ficar em destaque. */
export function MaisAcoes({ itens, rotulo = "Mais" }: { itens: { rotulo: string; href: string; icone?: ReactNode }[]; rotulo?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const fechar = (e: Event) => {
      const d = ref.current;
      if (d?.open && (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !d.contains(e.target as Node))) d.open = false;
    };
    document.addEventListener("click", fechar);
    document.addEventListener("keydown", fechar);
    return () => { document.removeEventListener("click", fechar); document.removeEventListener("keydown", fechar); };
  }, []);
  if (!itens.length) return null;
  return (
    <details className="exportar" ref={ref}>
      <summary className="botao botao-neutro"><Ellipsis /> {rotulo} <ChevronDown className="exportar-seta" /></summary>
      <div className="exportar-menu" role="menu">
        {itens.map((o) => (
          <Link key={o.href} href={o.href} role="menuitem" onClick={() => { if (ref.current) ref.current.open = false; }}>{o.icone}<span><b>{o.rotulo}</b></span></Link>
        ))}
      </div>
    </details>
  );
}
