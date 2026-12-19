"use client";

import "./trilha.css";
import Link from "@/componentes/Ligacao";
import { rotaDaAba } from "@/lib/areas-civi";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, Lock } from "lucide-react";

type Parte = { chave: string; href: string; rotulo: string; sub: string; precisaServico: boolean };

const RESULTADOS = [
  ["/planilhas", "Planilha final"], ["/cronograma", "Cronograma"],
  ["/abc", "Curva ABC"], ["/prazo", "Prazo estimado"],
  ["/nota", "Nota"], ["/versoes", "Versões"],
];
const AVISO_BLOQUEIO = "Inclua pelo menos um serviço para liberar";

export function AbasOrcamento({ id, servicos, modo, vinculado, desenhos, editavel, obraId }: { editavel: boolean; obraId: string | null; desenhos: { id: string; nome: string }[]; id: string; servicos: number; modo: "assunto" | "livre" | null; vinculado: boolean }) {
  const caminho = rotaDaAba(usePathname(), useSearchParams().get("secao"));
  const base = `/orcamentos/${id}`;
  const resultado = RESULTADOS.some(([rota]) => caminho === base + rota)
    || caminho.startsWith(base + "/cotacoes") || caminho.startsWith(base + "/contratacao");
  const partes: Parte[] = [
    { chave: "dados", href: base + "/dados", rotulo: "Começar", sub: "Dados e BDI", precisaServico: false },
    { chave: "montar", href: servicos || !editavel ? base : base + "/montar", rotulo: "Montar", sub: servicos ? `${servicos} ${servicos === 1 ? "item" : "itens"}` : modo === "livre" ? "Busca livre" : "Por assunto", precisaServico: false },
    { chave: "conferir", href: base + "/planilhas", rotulo: "Conferir e baixar", sub: "Planilhas e prazo", precisaServico: true },
  ];
  const atual = caminho === base + "/dados" ? "dados" : resultado ? "conferir" : "montar";
  const ordemAtual = partes.findIndex(p => p.chave === atual);
  const vistas = resultado ? RESULTADOS : [
    ["", "Planilha"], ...(editavel ? [["/montar", "Incluir serviços"]] : []), ["/ifc", editavel ? "Importar IFC" : "Consultar IFC"],
    ...(servicos ? [["/3d", "Ver em 3D"]] : []),
  ];
  return (
    <nav className="secoes-orc nao-imprimir" aria-label="Partes do orçamento">
      <ol className="trilha-orc">
        {partes.map((p, i) => {
          const bloqueada = p.precisaServico && servicos === 0 && atual !== p.chave;
          const ativa = p.chave === atual;
          const ok = i < ordemAtual && (i === 0 || servicos > 0);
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
      <div className="chips vistas-orc">
        {vistas.map(([rota, nome]) => (
          <Link key={rota} href={base + rota} className={caminho === base + rota ? "chip chip-ativo" : "chip"}
            aria-current={caminho === base + rota ? "page" : undefined}>{nome}</Link>
        ))}
        {!resultado && desenhos.map(d => (
          <Link key={d.id} href={`/estudos/${d.id}`} title={d.nome} className="chip">
            {desenhos.length === 1 ? "Desenho" : "Desenho · " + d.nome}
          </Link>
        ))}
        {!resultado && !desenhos.length && <Link className="chip" href={obraId ? `/estudos?obra=${obraId}` : "/estudos"}>Consultar desenhos</Link>}
        {resultado && servicos > 0 && vinculado && <>
          <Link className="chip" href={base + "/cotacoes"}>Cotações</Link>
          <Link className="chip" href={base + "/contratacao"}>Contratação</Link>
        </>}
        {!resultado && !servicos && <Link className="chip" href={base + "/versoes"}>Versões</Link>}
        {!resultado && !servicos && vinculado && <Link className="chip" href={base + "/nota"}>Nota</Link>}
      </div>
    </nav>
  );
}
