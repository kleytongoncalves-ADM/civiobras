"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** Linha (ou cartão) que abre o painel lateral ao clicar em qualquer ponto; links e botões dentro dela seguem o próprio destino. */
export function Selecionavel({ href, selecionado, como = "tr", className, busca, children }: {
  href: string; selecionado: boolean; como?: "tr" | "div"; className?: string; busca?: string; children: ReactNode;
}) {
  const router = useRouter();
  const Tag = como;
  return (
    <Tag className={[className, "lp-item", selecionado ? "lp-selecionado" : ""].filter(Boolean).join(" ")} aria-selected={selecionado} data-busca={busca}
      onClick={(e) => {
        if ((e.target as Element).closest("a, button, input, select, label, summary")) return;
        router.push(href, { scroll: false });
      }}>
      {children}
    </Tag>
  );
}
