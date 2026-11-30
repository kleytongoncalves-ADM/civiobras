"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, FileSpreadsheet, LayoutGrid, ListChecks, Lock } from "lucide-react";

/**
 * Partes principais do orçamento. Não é um passo a passo obrigatório: a pessoa vai e volta como quiser.
 * O que depende de serviços lançados (revisão, planilhas, cronograma, curva ABC, cotações) só abre
 * quando o orçamento já tem pelo menos um serviço.
 */
const PRINCIPAIS = [
  { s: "/dados", rotulo: "Dados e BDI", sub: "Nome, regras e BDI", Icone: ClipboardList, precisaServico: false },
  { s: "/montar", rotulo: "Serviços", sub: "Escolha o que entra", Icone: LayoutGrid, precisaServico: false },
  { s: "", rotulo: "Revisão", sub: "Quantidades e etapas", Icone: ListChecks, precisaServico: true },
  { s: "/planilhas", rotulo: "Planilhas", sub: "Veja, imprima e baixe", Icone: FileSpreadsheet, precisaServico: true },
] as const;

/** Ferramentas que não fazem parte da montagem do dia a dia. */
const OUTRAS: [string, string, boolean][] = [
  ["/cronograma", "Cronograma", true], ["/abc", "Curva ABC", true], ["/cotacoes", "Cotações", true],
  ["/ifc", "Projeto IFC", false], ["/nota", "Nota", false], ["/versoes", "Versões", false],
];
const AVISO_BLOQUEIO = "Inclua pelo menos um serviço para liberar";

export function AbasOrcamento({ id, servicos }: { id: string; servicos: number }) {
  const caminho = usePathname();
  const base = `/orcamentos/${id}`;
  const ativa = (s: string) => (s === "" ? caminho === base || caminho.startsWith(`${base}/itens`) || caminho.startsWith(`${base}/muro`) : caminho.startsWith(base + s));
  return (
    <nav className="secoes-orc nao-imprimir" aria-label="Partes do orçamento">
      <ul className="secoes-principais">
        {PRINCIPAIS.map(({ s, rotulo, sub, Icone, precisaServico }) => (
          <li key={s}>
            {precisaServico && servicos === 0 && !ativa(s) ? (
              <span className="secao-bloqueada" title={AVISO_BLOQUEIO} aria-disabled="true">
                <span className="secao-icone"><Lock /></span>
                <span className="secao-texto"><b>{rotulo}</b><small>Depois dos serviços</small></span>
              </span>
            ) : (
            <Link href={base + s} className={ativa(s) ? "secao-ativa" : ""} aria-current={ativa(s) ? "page" : undefined}>
              <span className="secao-icone"><Icone /></span>
              <span className="secao-texto">
                <b>{rotulo}{s === "" && servicos > 0 && <em className="num">{servicos}</em>}</b>
                <small>{sub}</small>
              </span>
            </Link>
            )}
          </li>
        ))}
      </ul>
      <div className="secoes-outras">
        <span>Mais:</span>
        {OUTRAS.map(([s, rotulo, precisaServico]) => precisaServico && servicos === 0 && !ativa(s) ? (
          <span key={s} className="chip chip-bloqueado" title={AVISO_BLOQUEIO} aria-disabled="true"><Lock /> {rotulo}</span>
        ) : (
          <Link key={s} href={base + s} className={`chip ${ativa(s) ? "chip-ativo" : ""}`} aria-current={ativa(s) ? "page" : undefined}>{rotulo}</Link>
        ))}
      </div>
    </nav>
  );
}
