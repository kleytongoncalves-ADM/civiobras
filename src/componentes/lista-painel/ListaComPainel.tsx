"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import Link from "@/componentes/Ligacao";

const ESTREITA = "(max-width: 1180px)";
const assinar = (aviso: () => void) => {
  const m = window.matchMedia(ESTREITA);
  m.addEventListener("change", aviso);
  return () => m.removeEventListener("change", aviso);
};

/**
 * Lista sempre visível com o painel do item escolhido à direita.
 * Em telas largas o painel fica ao lado da lista; em telas estreitas, sobre a página (levado ao fim do <body>).
 * Fecha no X, no Esc ou clicando fora (tela estreita).
 */
export function ListaComPainel({ painel, fechar, rotulo, children }: { painel: ReactNode | null; fechar: string; rotulo: string; children: ReactNode }) {
  const router = useRouter();
  const estreita = useSyncExternalStore(assinar, () => window.matchMedia(ESTREITA).matches, () => false);
  const aberto = painel != null;

  useEffect(() => {
    if (!aberto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      router.push(fechar, { scroll: false });
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [aberto, fechar, router]);

  const lateral = aberto && (
    <aside className="lp-painel" role="complementary" aria-label={rotulo}>
      <Link href={fechar} className="lp-fechar" aria-label="Fechar"><X /></Link>
      {painel}
    </aside>
  );

  return (
    <div className={`lp${aberto && !estreita ? " lp-aberto" : ""}`}>
      <div className="lp-lista">{children}</div>
      {aberto && !estreita && lateral}
      {aberto && estreita && createPortal(<><Link href={fechar} className="lp-fundo" aria-label="Fechar o painel" />{lateral}</>, document.body)}
    </div>
  );
}
