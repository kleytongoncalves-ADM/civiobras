"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** Linha da tabela que abre a ficha lateral ao clicar em qualquer ponto dela. */
export function LinhaClicavel({ href, aberta, children }: { href: string; aberta: boolean; children: ReactNode }) {
  const router = useRouter();
  return (
    <tr className={aberta ? "qc-aberta" : undefined} aria-selected={aberta}
      onClick={(e) => { if ((e.target as Element).closest("a, button")) return; router.push(href, { scroll: false }); }}>
      {children}
    </tr>
  );
}
