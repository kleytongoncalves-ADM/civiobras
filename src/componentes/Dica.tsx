import { CircleHelp } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Explicação curta que aparece ao passar o mouse (ou ao focar com o teclado e tocar no celular).
 * Sem JavaScript: o texto vai num atributo e o CSS mostra o balão.
 */
export function Dica({ texto, lado = "centro", children }: { texto: string; lado?: "centro" | "esquerda" | "direita"; children?: ReactNode }) {
  return (
    <span className={`dica-ajuda dica-${lado}`} tabIndex={0} role="note" aria-label={texto} data-dica={texto}>
      {children ?? <CircleHelp aria-hidden="true" />}
    </span>
  );
}
