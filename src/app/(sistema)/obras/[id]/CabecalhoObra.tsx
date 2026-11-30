<<<<<<< HEAD
import Link from "next/link";
import { ArrowRight, CircleAlert, CircleCheck, Pencil } from "lucide-react";
=======
import Link from "@/componentes/Ligacao";
import { ArrowRight, Pencil } from "lucide-react";
>>>>>>> c13dcc0a5d81061718f9515a8ec14cdcc41df5aa
import { AbasRolagem } from "@/componentes/AbasRolagem";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import type { Obra } from "@/servicos/obras";
import { ROTULO_FASE, type Fase } from "@/servicos/panorama-obras";
import { contarPorAba, type AbaObra, type PendenciasDaObra } from "@/servicos/pendencias-obra";
import { ROTULO_FORMA, ROTULO_TIPO } from "@/servicos/rotulos";

type Aba = AbaObra | "linha";

const ABAS: { aba: Aba; rotulo: string; caminho: string }[] = [
  { aba: "resumo", rotulo: "Resumo", caminho: "" },
  { aba: "orcamento", rotulo: "Orçamento", caminho: "/orcamento" },
  { aba: "contrato", rotulo: "Contrato", caminho: "/contrato" },
  { aba: "cronograma", rotulo: "Cronograma", caminho: "/cronograma" },
  { aba: "medicoes", rotulo: "Medições", caminho: "/medicoes" },
  { aba: "diario", rotulo: "Diário", caminho: "/diario" },
  { aba: "qualidade", rotulo: "Qualidade", caminho: "/qualidade" },
  { aba: "seguranca", rotulo: "Segurança", caminho: "/seguranca" },
  { aba: "suprimentos", rotulo: "Suprimentos", caminho: "/suprimentos" },
  { aba: "equipes", rotulo: "Equipes", caminho: "/equipes" },
  { aba: "documentos", rotulo: "Documentos", caminho: "/documentos" },
  { aba: "linha", rotulo: "Linha do tempo", caminho: "/linha-do-tempo" },
];

type ObraCab = Obra & { fase?: { chave: Fase; proximo: { rotulo: string; href: string } | null } | null; pendencias?: PendenciasDaObra };

export function CabecalhoObra({ obra, aba, podeEditar }: { obra: ObraCab; aba: Aba; podeEditar: boolean }) {
  const contagem = contarPorAba(obra.pendencias ?? {});
  const daAba = aba === "linha" ? [] : (obra.pendencias?.[aba] ?? []);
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
        {ABAS.map((x) => {
          const n = x.aba === "linha" ? undefined : contagem[x.aba];
          return (
            <Link key={x.aba} href={`/obras/${obra.id}${x.caminho}`} className={`aba ${aba === x.aba ? "aba-ativa" : ""}`}
              title={n ? `${n.n} ${n.n === 1 ? "item para preencher" : "itens para preencher"}` : undefined}>
              {x.rotulo}{n && <span className={`aba-contador${n.grave ? " aba-contador-grave" : ""}`} aria-label={`${n.n} pendentes`}>{n.n}</span>}
            </Link>
          );
        })}
      </AbasRolagem>
      {aba !== "linha" && obra.pendencias && <FaixaPendencias pendencias={daAba} />}
    </>
  );
}

/** "Para preencher": o que falta nesta aba, cada item com o atalho para resolver. Sem pendência, uma linha verde. */
function FaixaPendencias({ pendencias }: { pendencias: { texto: string; href: string; acao: string; grave: boolean }[] }) {
  if (!pendencias.length) return <p className="faixa-em-dia"><CircleCheck aria-hidden="true" /> Tudo em dia nesta aba.</p>;
  return (
    <section className="faixa-preencher" aria-label="Para preencher">
      <h2><CircleAlert aria-hidden="true" /> Para preencher</h2>
      <ul>
        {pendencias.map((p) => (
          <li key={p.texto} className={p.grave ? "grave" : undefined}>
            <span>{p.texto}</span>
            <Link href={p.href} className="botao botao-neutro botao-pequeno">{p.acao} <ArrowRight /></Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
