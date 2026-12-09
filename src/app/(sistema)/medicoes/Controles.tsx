"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, EllipsisVertical, Filter, Plus } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { Janela } from "@/componentes/Janela";

/** Troca um parâmetro da URL mantendo os demais (e fecha o painel, que pode não estar mais na lista). */
function useNavegar() {
  const router = useRouter();
  return (mudancas: Record<string, string>) => {
    const q = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(mudancas)) { if (v) q.set(k, v); else q.delete(k); }
    q.delete("medicao");
    const s = q.toString();
    router.replace(s ? `?${s}` : window.location.pathname, { scroll: false });
  };
}

/** Fecha um <details> ao clicar fora ou com Esc, como um menu. */
function useMenu() {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const fechar = (e: Event) => {
      const d = ref.current;
      if (d?.open && (e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !d.contains(e.target as Node))) d.open = false;
    };
    document.addEventListener("click", fechar);
    document.addEventListener("keydown", fechar);
    return () => { document.removeEventListener("click", fechar); document.removeEventListener("keydown", fechar); };
  }, []);
  return ref;
}

export function SelecaoAgrupada({ id, parametro, valor, vazio, grupos }: {
  id: string; parametro: string; valor: string; vazio: string; grupos: { rotulo: string; opcoes: { valor: string; rotulo: string }[] }[];
}) {
  const navegar = useNavegar();
  return (
    <select id={id} className="entrada-texto" defaultValue={valor} onChange={(e) => navegar({ [parametro]: e.target.value })}>
      <option value="">{vazio}</option>
      {grupos.filter((g) => g.opcoes.length).map((g) => (
        <optgroup key={g.rotulo} label={g.rotulo}>{g.opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}</optgroup>
      ))}
    </select>
  );
}

/** Botão "Filtros": competência e situação do pagamento. */
export function FiltrosMedicoes({ competencias, competencia, pagamento }: { competencias: { valor: string; rotulo: string }[]; competencia: string; pagamento: string }) {
  const ref = useMenu();
  const navegar = useNavegar();
  const ativos = (competencia ? 1 : 0) + (pagamento ? 1 : 0);
  return (
    <details className="lp-menu lp-menu-filtros" ref={ref}>
      <summary className="botao botao-neutro"><Filter /> Filtros{ativos > 0 && <small className="lp-contagem num">{ativos}</small>}</summary>
      <div className="lp-menu-caixa">
        <div className="campo">
          <label htmlFor="md-comp">Competência</label>
          <select id="md-comp" className="entrada-texto" defaultValue={competencia} onChange={(e) => navegar({ competencia: e.target.value })}>
            <option value="">Todas</option>
            {competencias.map((c) => <option key={c.valor} value={c.valor}>{c.rotulo}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="md-pag">Pagamento</label>
          <select id="md-pag" className="entrada-texto" defaultValue={pagamento} onChange={(e) => navegar({ pagamento: e.target.value })}>
            <option value="">Todos</option>
            <option value="a_pagar">Com saldo a pagar</option>
            <option value="paga">Pagas</option>
          </select>
        </div>
        {ativos > 0 && <button type="button" className="botao botao-texto" onClick={() => navegar({ competencia: "", pagamento: "" })}>Limpar filtros</button>}
      </div>
    </details>
  );
}

/** Menu ⋮ com atalhos da página. */
export function MaisOpcoes({ opcoes }: { opcoes: { rotulo: string; href: string }[] }) {
  const ref = useMenu();
  return (
    <details className="lp-menu" ref={ref}>
      <summary className="botao botao-neutro lp-menu-icone" aria-label="Mais opções"><EllipsisVertical /></summary>
      <div className="lp-menu-caixa lp-menu-lista" role="menu">
        {opcoes.map((o) => <Link key={o.href} href={o.href} role="menuitem">{o.rotulo}</Link>)}
      </div>
    </details>
  );
}

/** Nova medição: com um contrato, vai direto; com vários, pergunta qual. */
export function NovaMedicao({ opcoes }: { opcoes: { href: string; rotulo: string; sub: string }[] }) {
  const [aberta, setAberta] = useState(false);
  if (opcoes.length === 1) return <Link href={opcoes[0].href} className="botao botao-primario"><Plus /> Registrar serviços executados</Link>;
  return (
    <>
      <button type="button" className="botao botao-primario" onClick={() => setAberta(true)}><Plus /> Registrar serviços executados</button>
      <Janela titulo="Registrar serviços executados" aberta={aberta} aoFechar={() => setAberta(false)} largura={460}>
        <p className="fraco" style={{ marginTop: 0 }}>Escolha o contrato.</p>
        <div className="pl-atalhos">
          {opcoes.map((o) => (
            <Link key={o.href + o.rotulo} href={o.href} className="pl-atalho">
              <span><b>{o.rotulo}</b><br /><small className="fraco">{o.sub}</small></span>
              <ChevronRight aria-hidden="true" className="pl-seta" />
            </Link>
          ))}
        </div>
      </Janela>
    </>
  );
}
