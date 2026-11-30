"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Linha fina no alto da tela enquanto a próxima página carrega.
 * A página atual continua visível até a nova ficar pronta: nada some nem pisca.
 */
export function BarraProgresso() {
  const caminho = usePathname();
  const busca = useSearchParams().toString();
  const [carregando, setCarregando] = useState(false);

  // Mudou o endereço: a nova página chegou.
  const endereco = `${caminho}?${busca}`;
  const [ultimo, setUltimo] = useState(endereco);
  if (ultimo !== endereco) { setUltimo(endereco); setCarregando(false); }

  useEffect(() => {
    if (!carregando) return;
    const limite = setTimeout(() => setCarregando(false), 15000);
    return () => clearTimeout(limite);
  }, [carregando]);

  useEffect(() => {
    const vaiNavegar = (u: URL) => u.origin === location.origin && (u.pathname !== location.pathname || u.search !== location.search);
    const clique = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      if (vaiNavegar(new URL(a.href, location.href))) setCarregando(true);
    };
    const envio = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      const destino = f.getAttribute("action");
      if (f.method.toLowerCase() === "get" && destino?.startsWith("/")) setCarregando(true);
    };
    document.addEventListener("click", clique, true);
    document.addEventListener("submit", envio, true);
    return () => { document.removeEventListener("click", clique, true); document.removeEventListener("submit", envio, true); };
  }, []);

  return carregando ? <div className="barra-progresso" role="progressbar" aria-label="Carregando a página" /> : null;
}
