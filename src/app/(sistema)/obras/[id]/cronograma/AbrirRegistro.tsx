"use client";

/** Usa o seletor existente, inclusive sua confirmação de descarte. Nunca envia o formulário. */
export function AbrirRegistro({ id, nome }: { id: string; nome: string }) {
  return (
    <button type="button" className="botao botao-neutro botao-pequeno" aria-label={`Registrar avanço de ${nome}`}
      onClick={e => {
        const campo = e.currentTarget.closest(".cr-semanal")?.querySelector<HTMLSelectElement>("#as-atividade");
        if (!campo || campo.matches(":disabled") || !Array.from(campo.options).some(o => o.value === id)) return;
        if (campo.value !== id) {
          campo.value = id;
          campo.dispatchEvent(new Event("change", { bubbles: true }));
        }
        if (campo.value === id) {
          campo.focus({ preventScroll: true });
          campo.scrollIntoView({ block: "center" });
        }
      }}>
      Registrar avanço
    </button>
  );
}
