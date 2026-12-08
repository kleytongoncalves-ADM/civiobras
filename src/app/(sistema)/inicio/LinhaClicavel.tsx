"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** Linha da tabela que abre a ficha lateral ao clicar em qualquer ponto dela. */
export function LinhaClicavel({ href, aberta, className, children }: { href: string; aberta: boolean; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <tr className={[className, aberta ? "qc-aberta" : ""].filter(Boolean).join(" ") || undefined} aria-selected={aberta}
      onClick={(e) => { if ((e.target as Element).closest("a, button")) return; router.push(href, { scroll: false }); }}>
      {children}
    </tr>
  );
}
