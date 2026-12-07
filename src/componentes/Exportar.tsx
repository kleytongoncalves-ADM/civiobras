"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import Link from "@/componentes/Ligacao";

type Opcao = { tipo: "pdf" | "excel" | "imprimir"; rotulo: string; href: string; descricao?: string };
const ICONE = { pdf: FileText, excel: FileSpreadsheet, imprimir: Printer };

/** Um botão "Exportar" com as saídas da página (relatório, Excel), no lugar de botões soltos. */
export function Exportar({ opcoes, rotulo = "Exportar" }: { opcoes: Opcao[]; rotulo?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  // Fecha ao clicar fora ou com Esc, como um menu.
  useEffect(() => {
    const fechar = (e: Event) => {
      const d = ref.current;
      if (d?.open && (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !d.contains(e.target as Node))) d.open = false;
    };
    document.addEventListener("click", fechar);
    document.addEventListener("keydown", fechar);
    return () => { document.removeEventListener("click", fechar); document.removeEventListener("keydown", fechar); };
  }, []);
  return (
    <details className="exportar" ref={ref}>
      <summary className="botao botao-neutro"><Download /> {rotulo} <ChevronDown className="exportar-seta" /></summary>
      <div className="exportar-menu" role="menu">
        {opcoes.map((o) => {
          const Icone = ICONE[o.tipo];
          const conteudo = <><Icone /><span><b>{o.rotulo}</b>{o.descricao && <small>{o.descricao}</small>}</span></>;
          // Excel é download direto; relatório abre a página de impressão.
          return o.tipo === "excel"
            ? <a key={o.href} href={o.href} role="menuitem">{conteudo}</a>
            : <Link key={o.href} href={o.href} role="menuitem" onClick={() => { if (ref.current) ref.current.open = false; }}>{conteudo}</Link>;
        })}
      </div>
    </details>
  );
}
