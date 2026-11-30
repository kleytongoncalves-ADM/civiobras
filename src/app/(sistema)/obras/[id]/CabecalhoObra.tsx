import Link from "@/componentes/Ligacao";
import { ArrowRight, Pencil } from "lucide-react";
import { AbasRolagem } from "@/componentes/AbasRolagem";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import type { Obra } from "@/servicos/obras";
import { ROTULO_FASE, type Fase } from "@/servicos/panorama-obras";
import { ROTULO_FORMA, ROTULO_TIPO } from "@/servicos/rotulos";

export function CabecalhoObra({ obra, aba, podeEditar }: { obra: Obra & { fase?: { chave: Fase; proximo: { rotulo: string; href: string } | null } | null }; aba: "resumo" | "linha" | "orcamento" | "contrato" | "cronograma" | "medicoes" | "diario" | "qualidade" | "seguranca" | "suprimentos" | "equipes" | "documentos"; podeEditar: boolean }) {
  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/obras">Obras</Link><span>/</span><span className="num">{obra.codigo}</span>
          </div>
          <h1 className="titulo">{obra.nome}</h1>
          <p className="subtitulo" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            {obra.fase && !["execucao", "concluida", "cancelada", "paralisada"].includes(obra.fase.chave) && <span className={`fase-etiqueta fase-${obra.fase.chave}`} title="Fase da obra no caminho orçamento, cotação, contrato e execução">{ROTULO_FASE[obra.fase.chave]}</span>}
            <EtiquetaSituacao situacao={obra.situacao} />
            <span>{ROTULO_TIPO[obra.tipo]} · {ROTULO_FORMA[obra.formaExecucao]}</span>
            {(obra.municipio || obra.uf) && <span>· {[obra.municipio, obra.uf].filter(Boolean).join(" / ")}</span>}
          </p>
        </div>
        <div className="barra-acoes">
          {obra.fase?.proximo && aba !== "resumo" && <Link href={obra.fase.proximo.href} className="botao botao-neutro">{obra.fase.proximo.rotulo} <ArrowRight /></Link>}
          {podeEditar && <Link href={`/obras/${obra.id}/editar`} className="botao botao-neutro"><Pencil /> Editar dados</Link>}
        </div>
      </div>
      <AbasRolagem rotulo="Seções da obra">
        <Link href={`/obras/${obra.id}`} className={`aba ${aba === "resumo" ? "aba-ativa" : ""}`}>Resumo</Link>
        <Link href={`/obras/${obra.id}/orcamento`} className={`aba ${aba === "orcamento" ? "aba-ativa" : ""}`}>Orçamento</Link>
        <Link href={`/obras/${obra.id}/contrato`} className={`aba ${aba === "contrato" ? "aba-ativa" : ""}`}>Contrato</Link>
        <Link href={`/obras/${obra.id}/cronograma`} className={`aba ${aba === "cronograma" ? "aba-ativa" : ""}`}>Cronograma</Link>
        <Link href={`/obras/${obra.id}/medicoes`} className={`aba ${aba === "medicoes" ? "aba-ativa" : ""}`}>Medições</Link>
        <Link href={`/obras/${obra.id}/diario`} className={`aba ${aba === "diario" ? "aba-ativa" : ""}`}>Diário</Link>
        <Link href={`/obras/${obra.id}/qualidade`} className={`aba ${aba === "qualidade" ? "aba-ativa" : ""}`}>Qualidade</Link>
        <Link href={`/obras/${obra.id}/seguranca`} className={`aba ${aba === "seguranca" ? "aba-ativa" : ""}`}>Segurança</Link>
        <Link href={`/obras/${obra.id}/suprimentos`} className={`aba ${aba === "suprimentos" ? "aba-ativa" : ""}`}>Suprimentos</Link>
        <Link href={`/obras/${obra.id}/equipes`} className={`aba ${aba === "equipes" ? "aba-ativa" : ""}`}>Equipes</Link>
        <Link href={`/obras/${obra.id}/documentos`} className={`aba ${aba === "documentos" ? "aba-ativa" : ""}`}>Documentos</Link>
        <Link href={`/obras/${obra.id}/linha-do-tempo`} className={`aba ${aba === "linha" ? "aba-ativa" : ""}`}>Linha do tempo</Link>
      </AbasRolagem>
    </>
  );
}
