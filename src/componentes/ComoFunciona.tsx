import { CircleHelp } from "lucide-react";
import { AJUDA, type AreaAjuda } from "@/lib/ajuda-paginas";

/** Passo a passo da área, fechado por padrão para não ocupar a tela de quem já conhece. */
export function ComoFunciona({ area }: { area: AreaAjuda }) {
  const a = AJUDA[area];
  return (
    <details className="como-funciona">
      <summary><CircleHelp aria-hidden="true" /> Como funciona <small>{a.resumo}</small></summary>
      <ol>
        {a.passos.map((p, i) => <li key={p.titulo}><span className="num">{i + 1}</span><b>{p.titulo}</b><small>{p.texto}</small></li>)}
      </ol>
    </details>
  );
}
