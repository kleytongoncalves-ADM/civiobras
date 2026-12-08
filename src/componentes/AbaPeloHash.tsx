"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Links antigos com âncora (ex.: /contratos/x#garantias) continuam funcionando depois que a página ganhou abas:
 * se a âncora pertence a outra aba, abre essa aba mantendo a âncora.
 */
export function AbaPeloHash({ mapa, atual }: { mapa: Record<string, string>; atual: string }) {
  const router = useRouter();
  useEffect(() => {
    const ver = () => {
      const h = decodeURIComponent(window.location.hash.slice(1));
      const destino = mapa[h];
      if (!destino || destino === atual || document.getElementById(h)) return;
      const u = new URL(window.location.href);
      if (destino === "resumo") u.searchParams.delete("aba"); else u.searchParams.set("aba", destino);
      router.replace(u.pathname + u.search + u.hash);
    };
    ver();
    window.addEventListener("hashchange", ver);
    return () => window.removeEventListener("hashchange", ver);
  }, [mapa, atual, router]);
  return null;
}
