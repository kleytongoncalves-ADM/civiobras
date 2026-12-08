import { Lock } from "lucide-react";
import Link from "@/componentes/Ligacao";

/** Abas da Qualidade da obra. A Vistoria abre com a obra concluída ou em recebimento provisório. */
export function AbasQualidade({ obraId, ativa, vistoriaLiberada, vistorias }: { obraId: string; ativa: "inspecoes" | "vistoria"; vistoriaLiberada: boolean; vistorias?: number }) {
  const aba = (chave: "inspecoes" | "vistoria", href: string, conteudo: React.ReactNode, titulo?: string) => (
    <Link href={href} className={`aba ${ativa === chave ? "aba-ativa" : ""}`} aria-current={ativa === chave ? "page" : undefined} title={titulo}>{conteudo}</Link>
  );
  return (
    <nav className="abas nao-imprimir" aria-label="Seções da qualidade">
      {aba("inspecoes", `/obras/${obraId}/qualidade`, "Inspeções e não conformidades")}
      {aba("vistoria", `/obras/${obraId}/qualidade/vistoria`,
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{!vistoriaLiberada && !vistorias && <Lock style={{ width: 13, height: 13, flex: "none" }} aria-hidden />}Vistoria{vistorias ? <small className="num" style={{ opacity: 0.65 }}>{vistorias}</small> : null}</span>,
        vistoriaLiberada ? undefined : "Abre com a obra concluída ou em recebimento provisório")}
    </nav>
  );
}
