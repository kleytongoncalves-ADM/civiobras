"use client";
import { Wand2 } from "lucide-react";

/** Copia a quantidade sugerida (atributo data-sugerido) para os campos ainda vazios do formulário
 *  e, se a memória de cálculo do item estiver vazia, registra de onde veio a quantidade. */
export function PreencherSugestoes({ total, memoria }: { total: number; memoria: string }) {
  return (
    <button type="button" className="botao botao-neutro botao-pequeno" onClick={(e) => {
      const form = (e.currentTarget as HTMLElement).closest("form");
      form?.querySelectorAll<HTMLInputElement>("input[data-sugerido]").forEach((i) => {
        if (i.value.trim()) return;
        i.value = i.dataset.sugerido ?? "";
        i.dispatchEvent(new Event("input", { bubbles: true }));
        const m = form.querySelector<HTMLInputElement>(`input[name="${i.name.replace(/^q_/, "m_")}"]`);
        if (m && !m.value.trim()) m.value = memoria;
      });
      form?.dispatchEvent(new Event("boletim:preenchido"));
    }}>
      <Wand2 /> Preencher com o avanço físico ({total} {total === 1 ? "item" : "itens"})
    </button>
  );
}
