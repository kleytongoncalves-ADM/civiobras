import Link from "@/componentes/Ligacao";
import { AbasRolagem } from "@/componentes/AbasRolagem";

export type AbaModulo = "geral" | "materiais" | "fornecedores";
const ABAS: { aba: AbaModulo; rotulo: string; href: string }[] = [
  { aba: "geral", rotulo: "Visão geral", href: "/suprimentos" },
  { aba: "materiais", rotulo: "Materiais", href: "/suprimentos/materiais" },
  { aba: "fornecedores", rotulo: "Fornecedores", href: "/suprimentos/fornecedores" },
];

/** Título do módulo e as três abas (visão geral, catálogo de materiais e fornecedores). */
export function TopoSuprimentos({ ativa, acoes }: { ativa: AbaModulo; acoes?: React.ReactNode }) {
  return (
    <>
      <div className="cabecalho">
        <div><div className="sobretitulo">Executar</div><h1 className="titulo">Suprimentos</h1></div>
        {acoes && <div className="barra-acoes">{acoes}</div>}
      </div>
      <AbasRolagem rotulo="Seções de suprimentos">
        {ABAS.map((x) => (
          <Link key={x.aba} href={x.href} className={`aba ${ativa === x.aba ? "aba-ativa" : ""}`} aria-current={ativa === x.aba ? "page" : undefined}>{x.rotulo}</Link>
        ))}
      </AbasRolagem>
    </>
  );
}
