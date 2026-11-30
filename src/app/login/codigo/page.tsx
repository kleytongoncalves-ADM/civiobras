import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { redirect } from "next/navigation";
import { LogoHorizontal } from "@/componentes/Logo";
import { tokenEtapa2, usuarioAtual } from "@/lib/sessao";
import { FormCodigo } from "./FormCodigo";

export const metadata: Metadata = { title: "Código de verificação" };
export const dynamic = "force-dynamic";

export default async function PaginaCodigo() {
  if (await usuarioAtual()) redirect("/inicio");
  if (!(await tokenEtapa2())) redirect("/login?perfil=contratante");
  return (
    <main className="login">
      <div className="vidro login-caixa entrada">
        <div style={{ marginBottom: 22 }}>
          <LogoHorizontal largura={250} />
        </div>
        <h1 style={{ margin: "0 0 8px", fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em" }}>Verificação em duas etapas</h1>
        <p style={{ margin: "0 0 20px", fontSize: 14, lineHeight: 1.5, color: "var(--texto-escuro-fundo-suave)" }}>
          Abra o aplicativo autenticador no celular e digite o código do CiviObras.
        </p>
        <FormCodigo />
        <p style={{ margin: "18px 0 0", fontSize: 13, lineHeight: 1.5, color: "var(--texto-escuro-fundo-suave)" }}>
          Sem o celular? Peça à administração do sistema para redefinir sua senha. <Link href="/login?perfil=contratante" style={{ color: "inherit", textDecoration: "underline" }}>Voltar</Link>
        </p>
      </div>
    </main>
  );
}
