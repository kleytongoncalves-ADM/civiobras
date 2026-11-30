"use client";
import { Wand2 } from "lucide-react";

/** Copia a quantidade sugerida (atributo data-sugerido) para os campos ainda vazios do formulário. */
export function PreencherSugestoes({ total }: { total: number }) {
  return (
    <button type="button" className="botao botao-neutro botao-pequeno" onClick={(e) => {
      const form = (e.currentTarget as HTMLElement).closest("form");
      form?.querySelectorAll<HTMLInputElement>("input[data-sugerido]").forEach((i) => {
        if (!i.value.trim()) { i.value = i.dataset.sugerido ?? ""; i.dispatchEvent(new Event("input", { bubbles: true })); }
      });
    }}>
      <Wand2 /> Preencher com o avanço físico ({total} {total === 1 ? "item" : "itens"})
    </button>
  );
}
