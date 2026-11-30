"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

type Navegacao = { canGoBack?: boolean };

/**
 * Volta para a tela anterior do sistema. Se a pessoa abriu a página direto (link, favorito),
 * leva para a página de cima, para nunca sair do sistema por engano.
 */
export function BotaoVoltar({ ocultarEm, inicio, nivel = 1 }: {
  /** Páginas do menu, onde o botão não aparece. */
  ocultarEm: string[];
  /** Para onde ir quando não há de onde voltar. */
  inicio: string;
  /** Quantas partes do endereço formam a seção (/obras = 1, /fornecedor/cotacoes = 2). */
  nivel?: number;
}) {
  const caminho = usePathname();
  const router = useRouter();
  if (ocultarEm.includes(caminho)) return null;

  function voltar() {
    const nav = (window as unknown as { navigation?: Navegacao }).navigation;
    const podeVoltar = nav?.canGoBack ?? window.history.length > 1;
    if (podeVoltar) router.back();
    else router.push(secaoDe(caminho, inicio, nivel));
  }

  return (
    <button type="button" className="voltar-topo" onClick={voltar} aria-label="Voltar para a tela anterior" title="Voltar">
      <ArrowLeft />
      <span>Voltar</span>
    </button>
  );
}

/** /obras/12/qualidade → /obras ; /fornecedor/cotacoes/5 → /fornecedor/cotacoes (nível 2) */
function secaoDe(caminho: string, inicio: string, nivel: number) {
  const partes = caminho.split("/").filter(Boolean);
  if (partes.length <= nivel) return inicio;
  return "/" + partes.slice(0, nivel).join("/");
}
