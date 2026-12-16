import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoHorizontal } from "@/componentes/Logo";
import { fornecedorAtual, usuarioAtual } from "@/lib/sessao";
import Link from "@/componentes/Ligacao";
import { Play } from "lucide-react";
import { EscolhaEntrada } from "./EscolhaEntrada";
import "@/estilos/fornecedores.css";
import "@/estilos/legal.css";

export const metadata: Metadata = { title: "Entrar" };

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ perfil?: string; senha?: string; codigo?: string }> }) {
  const { perfil, senha, codigo } = await searchParams;
  const deFornecedor = perfil === "fornecedor";
  if (deFornecedor && (await fornecedorAtual())) redirect("/fornecedor");
  if (!deFornecedor && (await usuarioAtual())) redirect("/inicio");
  return (
    <main className="login">
      <div className="vidro login-caixa entrada">
        <div style={{ marginBottom: 22 }}>
          <LogoHorizontal largura={250} />
          <div style={{ fontSize: 12.5, color: "var(--texto-escuro-fundo-suave)", marginTop: 6, paddingLeft: 3 }}>Gestão de obras civis</div>
        </div>
        <EscolhaEntrada inicial={deFornecedor ? "fornecedor" : perfil === "contratante" ? "contratante" : null} aviso={deFornecedor && senha === "nova" ? "Senha criada. Entre com a nova senha." : !deFornecedor && senha === "trocada" ? "Senha alterada. Entre com a nova senha." : codigo === "expirado" ? "O tempo para informar o código acabou. Entre de novo." : undefined} />
        <Link href="/demonstracao" className="botao login-demo"><span className="login-demo-icone" aria-hidden="true"><Play /></span> Assistir demonstração</Link>
        <nav className="rodape-legal" aria-label="Documentos">
          <Link href="/privacidade">Privacidade</Link>
          <Link href="/cookies">Cookies</Link>
          <Link href="/termos">Termos de uso</Link>
        </nav>
      </div>
    </main>
  );
}
