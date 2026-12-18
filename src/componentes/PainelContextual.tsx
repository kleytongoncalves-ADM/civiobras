"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import "./painel-contextual.css";

/** Usado apenas nas navegações interceptadas. Um endereço aberto diretamente mantém a ficha completa. */
export function PainelContextual({ children, titulo }: { children: React.ReactNode; titulo: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  useEffect(() => {
    const janela = ref.current!;
    janela.showModal();
    return () => janela.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={titulo} className="painel-contextual"
      onCancel={e => { e.preventDefault(); router.back(); }}>
      <div className="contextual-acoes nao-imprimir">
        <b>{titulo}</b>
        <button type="button" className="botao botao-neutro" onClick={() => router.back()}>
          <X aria-hidden="true" /> Fechar
        </button>
      </div>
      <div className="contextual-corpo">{children}</div>
    </dialog>
  );
}
