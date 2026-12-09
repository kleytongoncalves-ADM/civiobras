import Link from "@/componentes/Ligacao";
import { ArrowRight, type LucideIcon } from "lucide-react";

export type Atalho = { href: string; icone: LucideIcon; titulo: string; texto: string };

/** Grade de cartões que levam às páginas de uma seção do menu. */
export function Atalhos({ itens, vazio }: { itens: Atalho[]; vazio: string }) {
  if (itens.length === 0) return <div className="cartao vazio"><b>Nada nesta seção para o seu perfil</b>{vazio}</div>;
  return (
    <div className="comecar-grade">
      {itens.map((e) => (
        <Link key={e.href} href={e.href} className="cartao comecar-cartao">
          <e.icone aria-hidden="true" />
          <b>{e.titulo}</b>
          <span>{e.texto}</span>
          <small>Abrir <ArrowRight /></small>
        </Link>
      ))}
    </div>
  );
}
