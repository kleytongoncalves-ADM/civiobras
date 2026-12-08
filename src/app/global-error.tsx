"use client";

import { useEffect } from "react";
import { avisarErro } from "@/componentes/MonitorDeErros";

// Última proteção: aparece quando a própria estrutura da página falha. Não mostra detalhes técnicos.
export default function ErroGeral({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { avisarErro(error); }, [error]);
  return (
    <html lang="pt-BR">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#03161c", color: "#e8f3f5", fontFamily: "system-ui, sans-serif", padding: 16 }}>
        <main data-tela-erro style={{ maxWidth: 460, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 10px" }}>O sistema está indisponível no momento</h1>
          <p style={{ margin: "0 0 20px", lineHeight: 1.5 }}>Seus dados não foram alterados. Tente de novo em instantes e, se continuar, avise o administrador do sistema.</p>
          <button onClick={reset} style={{ font: "inherit", fontWeight: 650, padding: "10px 18px", borderRadius: 10, border: 0, background: "#f08028", color: "#1a0f05", cursor: "pointer" }}>Tentar de novo</button>
        </main>
      </body>
    </html>
  );
}
