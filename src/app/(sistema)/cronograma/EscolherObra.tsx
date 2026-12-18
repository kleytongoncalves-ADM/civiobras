"use client";

import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";

/** Escolha da obra no acompanhamento semanal: ao trocar, a página abre a obra escolhida na mesma semana. */
export function EscolherObra({ obras, atual, semana, todas }: { obras: { id: string; rotulo: string }[]; atual: string; semana?: string; todas: boolean }) {
  const router = useRouter();
  return (
    <label className="as-obra">
      <Building2 aria-hidden="true" width={15} height={15} /> Obra:
      <select className="entrada-texto" value={atual} aria-label="Obra"
        onChange={(e) => {
          const form = document.querySelector("#acompanhar form");
          if (form?.getAttribute("aria-busy") === "true") return;
          if (form?.getAttribute("data-edicao") === "true" && !window.confirm("Descartar o avanço não enviado e trocar de obra?")) return;
          router.push(`/cronograma?obra=${e.target.value}${semana ? `&semana=${semana}` : ""}${todas ? "&todas=1" : ""}`, { scroll: false });
        }}>
        {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
      </select>
    </label>
  );
}
