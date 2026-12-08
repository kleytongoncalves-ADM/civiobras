import { ChevronRight } from "lucide-react";
import Link from "@/componentes/Ligacao";

/** Peças do painel lateral: título, dados com ícone, atalhos e linhas de valor. */
export function PainelTopo({ titulo, sub }: { titulo: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <header className="pl-topo">
      <h2>{titulo}</h2>
      {sub && <p>{sub}</p>}
    </header>
  );
}

export function PainelDado({ icone: Icone, rotulo, valor, sub }: { icone: React.ElementType; rotulo?: string; valor: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="pl-dado">
      <Icone aria-hidden="true" />
      <div>
        {rotulo && <small>{rotulo}</small>}
        <b>{valor}</b>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

export function PainelAtalho({ icone: Icone, rotulo, href, extra }: { icone: React.ElementType; rotulo: string; href: string; extra?: React.ReactNode }) {
  return (
    <Link href={href} className="pl-atalho">
      <Icone aria-hidden="true" />
      <span>{rotulo}</span>
      {extra != null && <small className="num">{extra}</small>}
      <ChevronRight aria-hidden="true" className="pl-seta" />
    </Link>
  );
}

export function PainelConta({ icone: Icone, rotulo, valor, destaque, nota }: { icone: React.ElementType; rotulo: string; valor: string; destaque?: boolean; nota?: React.ReactNode }) {
  return (
    <div className={`pl-conta${destaque ? " pl-conta-destaque" : ""}`}>
      <Icone aria-hidden="true" />
      <span>{rotulo}{nota && <small>{nota}</small>}</span>
      <b className="num">{valor}</b>
    </div>
  );
}
