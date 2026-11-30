import Link from "@/componentes/Ligacao";
import { LogoHorizontal } from "@/componentes/Logo";
import "@/estilos/legal.css";

// Páginas abertas, sem login: políticas e termos.
export default function LayoutLegal({ children }: { children: React.ReactNode }) {
  return (
    <main className="legal">
      <header className="legal-topo">
        <Link href="/login" aria-label="CiviObras, voltar para a entrada"><LogoHorizontal largura={190} /></Link>
        <nav aria-label="Documentos">
          <Link href="/privacidade">Privacidade</Link>
          <Link href="/cookies">Cookies</Link>
          <Link href="/termos">Termos de uso</Link>
        </nav>
      </header>
      <article className="cartao legal-texto">{children}</article>
    </main>
  );
}
