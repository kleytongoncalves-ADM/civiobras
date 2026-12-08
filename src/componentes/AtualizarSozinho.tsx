"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Recarrega os dados da página de tempos em tempos, enquanto a aba está à vista.
 * Serve para telas que esperam algo de fora, como a proposta de um fornecedor.
 */
export function AtualizarSozinho({ segundos = 30, ativo = true }: { segundos?: number; ativo?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!ativo) return;
    const conferir = () => { if (document.visibilityState === "visible") router.refresh(); };
    const t = window.setInterval(conferir, Math.max(10, segundos) * 1000);
    document.addEventListener("visibilitychange", conferir);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", conferir); };
  }, [router, segundos, ativo]);
  return null;
}
