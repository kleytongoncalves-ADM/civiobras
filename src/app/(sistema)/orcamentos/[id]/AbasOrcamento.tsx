"use client";

import Link from "@/componentes/Ligacao";
import { usePathname } from "next/navigation";
import { Check, Lock } from "lucide-react";

type Parte = { chave: string; href: string; rotulo: string; sub: string; precisaServico: boolean };

/**
 * Partes do orçamento, no visual de trilha: mostram o que já está pronto, mas não obrigam a seguir em ordem.
 * Clique em qualquer parte liberada para ir até ela. O que depende de serviços lançados (revisão,
 * resultado, cronograma, curva ABC, cotações) só abre quando o orçamento já tem pelo menos um serviço.
 */
const OUTRAS: [string, string, boolean][] = [
  ["/cronograma", "Cronograma", true], ["/prazo", "Prazo estimado", true], ["/abc", "Curva ABC", true], ["/cotacoes", "Cotações", true], ["/contratacao", "Contratação", true],
  ["/ifc", "Projeto IFC", false], ["/nota", "Nota", false], ["/versoes", "Versões", false],
];
const AVISO_BLOQUEIO = "Inclua pelo menos um serviço para liberar";

export function AbasOrcamento({ id, servicos, modo }: { id: string; servicos: number; modo: "assunto" | "livre" | null }) {
  const caminho = usePathname();
  const base = `/orcamentos/${id}`;
  const partes: Parte[] = [
    { chave: "dados", href: `${base}/dados`, rotulo: "Identificação", sub: "Dados e BDI", precisaServico: false },
    { chave: "como", href: `${base}/montar#como-montar`, rotulo: "Como montar", sub: modo === "livre" ? "Orçamento livre" : modo === "assunto" || servicos > 0 ? "Por assunto" : "Escolha o método", precisaServico: false },
    { chave: "servicos", href: `${base}/montar#servicos`, rotulo: "Serviços", sub: servicos ? `${servicos} ${servicos === 1 ? "selecionado" : "selecionados"}` : "Selecione os itens", precisaServico: false },
    { chave: "revisao", href: base, rotulo: "Revisão", sub: "Confira e organize", precisaServico: true },
    { chave: "resultado", href: `${base}/planilhas`, rotulo: "Resultado", sub: "Veja e baixe", precisaServico: true },
  ];
  const atual =
    caminho.startsWith(`${base}/dados`) ? "dados"
      : caminho.startsWith(`${base}/montar`) ? "servicos"
        : caminho.startsWith(`${base}/planilhas`) ? "resultado"
          : caminho === base || caminho.startsWith(`${base}/itens`) || caminho.startsWith(`${base}/muro`) ? "revisao" : "";
  const ordemAtual = partes.findIndex((p) => p.chave === atual);
  const feito = (p: Parte, i: number) =>
    p.chave === "dados" ? true
      : p.chave === "como" ? !!modo || servicos > 0
        : p.chave === "servicos" ? servicos > 0
          : p.chave === "revisao" ? servicos > 0 && ordemAtual > i
            : false;
  const ativaOutra = (s: string) => caminho.startsWith(base + s);

  return (
    <nav className="secoes-orc nao-imprimir" aria-label="Partes do orçamento">
      <ol className="trilha-orc">
        {partes.map((p, i) => {
          const bloqueada = p.precisaServico && servicos === 0 && atual !== p.chave;
          const ativa = p.chave === atual;
          const ok = !ativa && feito(p, i);
          const marca = bloqueada ? <Lock /> : ok ? <Check /> : <span className="num">{i + 1}</span>;
          const conteudo = (
            <>
              <span className="trilha-marca">{marca}</span>
              <b>{p.rotulo}</b>
              <small>{bloqueada ? "Depois dos serviços" : p.sub}</small>
            </>
          );
          const classe = `trilha-parte${ativa ? " trilha-ativa" : ""}${ok ? " trilha-feita" : ""}${bloqueada ? " trilha-bloqueada" : ""}`;
          return (
            <li key={p.chave} className={classe}>
              {bloqueada
                ? <span title={AVISO_BLOQUEIO} aria-disabled="true">{conteudo}</span>
                : <Link href={p.href} aria-current={ativa ? "page" : undefined}>{conteudo}</Link>}
            </li>
          );
        })}
      </ol>
      <div className="secoes-outras">
        <span>Mais:</span>
        {OUTRAS.map(([s, rotulo, precisaServico]) => precisaServico && servicos === 0 && !ativaOutra(s) ? (
          <span key={s} className="chip chip-bloqueado" title={AVISO_BLOQUEIO} aria-disabled="true"><Lock /> {rotulo}</span>
        ) : (
          <Link key={s} href={base + s} className={`chip ${ativaOutra(s) ? "chip-ativo" : ""}`} aria-current={ativaOutra(s) ? "page" : undefined}>{rotulo}</Link>
        ))}
      </div>
    </nav>
  );
}
