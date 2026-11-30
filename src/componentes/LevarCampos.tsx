"use client";

import { useEffect, useRef } from "react";

/**
 * Leva para o envio deste formulário os campos de outro formulário da página (pelo id),
 * para que nada digitado e não salvo se perca (ex.: o relato do diário ao assinar).
 */
export function LevarCampos({ de }: { de: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const copiar = (e: FormDataEvent) => {
      const origem = document.getElementById(de) as HTMLFormElement | null;
      if (!origem) return;
      for (const el of Array.from(origem.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
        if (el.name && !el.name.startsWith("$") && !e.formData.has(el.name)) e.formData.set(el.name, el.value);
      }
    };
    form.addEventListener("formdata", copiar);
    return () => form.removeEventListener("formdata", copiar);
  }, [de]);
  return <span ref={ref} hidden />;
}
