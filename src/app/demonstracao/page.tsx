import type { Metadata } from "next";
import { PlayerDemonstracao } from "@/componentes/demonstracao/PlayerDemonstracao";
import "@/estilos/demonstracao.css";

export const metadata: Metadata = {
  title: "Demonstração",
  description: "Demonstração guiada do CiviObras com uma obra fictícia, do cadastro ao encerramento.",
  robots: { index: false, follow: false },
};

/** Volta só para endereços do próprio sistema. */
function destino(v: string | undefined) {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/login";
}

export default async function Demonstracao({ searchParams }: { searchParams: Promise<{ voltar?: string }> }) {
  const { voltar } = await searchParams;
  return <PlayerDemonstracao voltar={destino(voltar)} />;
}
