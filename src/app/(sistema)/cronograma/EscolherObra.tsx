"use client";

import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";

/** Escolha da obra no acompanhamento semanal: ao trocar, a página abre a obra escolhida na mesma semana. */
export function EscolherObra({ obras, atual, semana }: { obras: { id: string; rotulo: string }[]; atual: string; semana?: string }) {
  const router = useRouter();
  return (
    <label className="as-obra">
      <Building2 aria-hidden="true" width={15} height={15} /> Obra:
      <select className="entrada-texto" value={atual} aria-label="Obra"
        onChange={(e) => router.push(`/cronograma?obra=${e.target.value}${semana ? `&semana=${semana}` : ""}`, { scroll: false })}>
        {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
      </select>
    </label>
  );
}
