/* eslint-disable @next/next/no-img-element */
import Link from "@/componentes/Ligacao";
import { ArrowLeft, ArrowRight, BarChart3, CircleAlert, Info } from "lucide-react";
import { fotoTela } from "@/lib/fotos-obra";
import { moeda, resumir } from "@/lib/formato";
import type { OrcamentoCompleto } from "@/servicos/orcamentos";
import { GruposAcoes, IdentificacaoOrcamento, itensARevisar, type AcoesFinais } from "./AcoesOrcamento";

/**
 * Quadro fixo à direita em todos os passos do orçamento: total, identificação e as ações finais
 * (conferir, baixar e continuar), as mesmas do rodapé da página.
 */
export function ResumoOrcamento({ o, acoes, detalhe = true }: { o: OrcamentoCompleto; acoes: AcoesFinais; detalhe?: boolean }) {
  const itens = o.etapas.reduce((s, e) => s + e.itens.length, 0);
  const etapasComItens = o.etapas.filter((e) => e.itens.length > 0);
  const foto = fotoTela("resumo-vazio");
  const revisar = o.situacao === "rascunho" ? itensARevisar(o) : [];
  return (
    <aside className="resumo-orc" aria-label="Resumo e ações do orçamento">
      <h2 className="resumo-orc-titulo"><BarChart3 /> Resumo do orçamento</h2>
      <div className="resumo-orc-total">
        <span>Total geral (com BDI)</span>
        <b className="num">{moeda(o.totais.total)}</b>
        <small className="num">{itens} {itens === 1 ? "serviço" : "serviços"} em {o.etapas.length} {o.etapas.length === 1 ? "etapa" : "etapas"}</small>
      </div>
      <IdentificacaoOrcamento o={o} />
      {revisar.length > 0 && (
        <details className="resumo-orc-revisar">
          <summary><CircleAlert /> {revisar.length} {revisar.length === 1 ? "ponto a revisar" : "pontos a revisar"}</summary>
          <ul>{revisar.slice(0, 12).map((r) => <li key={r.href + r.texto}><Link href={r.href}>{r.texto}</Link></li>)}</ul>
        </details>
      )}
      {detalhe && etapasComItens.length > 0 && (
        <ol className="resumo-orc-etapas">
          {etapasComItens.map((e) => (
            <li key={e.id}><span><b className="num">{e.ordem}.</b> {resumir(e.nome, 30)}</span><span className="num">{moeda(e.totais.total)}</span></li>
          ))}
        </ol>
      )}
      {itens > 0 ? (
        <div className="resumo-orc-acoes"><GruposAcoes acoes={acoes} /></div>
      ) : (
        <div className="resumo-orc-vazio">
          {foto && <img src={foto} alt="" loading="lazy" />}
          <span>Os serviços escolhidos aparecem aqui, com o total por etapa.</span>
        </div>
      )}
      <p className="resumo-orc-nota"><Info /> Cada item guarda a base, o código, a data-base e a composição de onde veio.</p>
    </aside>
  );
}

/** Atalhos para a parte seguinte do orçamento, sempre no mesmo lugar. */
export function NavPassos({ voltar, rotuloVoltar = "Voltar", proximo, rotuloProximo }: { voltar?: string; rotuloVoltar?: string; proximo?: string; rotuloProximo?: string }) {
  return (
    <div className="nav-passos nao-imprimir">
      {voltar ? <Link href={voltar} className="botao botao-neutro"><ArrowLeft /> {rotuloVoltar}</Link> : <span />}
      {proximo && <Link href={proximo} className="botao botao-primario">{rotuloProximo} <ArrowRight /></Link>}
    </div>
  );
}
