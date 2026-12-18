"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Columns3, ListChecks } from "lucide-react";
import { dataCurta } from "@/lib/formato";
import { diaDeTrabalho, somarDias } from "@/servicos/cpm";

type Item = { id: string; codigo: string; nome: string; inicio: string; fim: string; real: number; atrasada: boolean; pode: boolean;
  recursos?: Record<string,string[]>; pendentes: string[] };
const curto = (s: string) => dataCurta(s).slice(0, 5);
const grupos = [
  ["projeto","Projeto","Conferir projeto liberado"],
  ["material","Material","Conferir disponibilidade"],
  ["mao_de_obra","Mão de obra","Confirmar equipe"],
  ["equipamento","Equipamento","Confirmar equipamento"],
  ["frente","Frente","Conferir atividades anteriores"],
] as const;

function sugestoes(l: Item) {
  return grupos.flatMap(([tipo,rotulo,acao]) => {
    const nomes = tipo === "frente" ? l.pendentes : l.recursos?.[tipo] ?? [];
    if ((tipo === "equipamento" || tipo === "frente") && !nomes.length) return [];
    return [{ tipo, rotulo, acao, nomes }];
  });
}

export function QuadroPrazo({ inicio, referencia, corridos, feriados, itens, simulacao, expandido }: {
  inicio: string; referencia: string; corridos: boolean; feriados: string[]; itens: Item[]; simulacao: boolean; expandido: boolean;
}) {
  const [modo, mudar] = useState<"preparar"|"servicos"|"dias">("preparar");
  const [offset, navegar] = useState(0);
  const [filtro, filtrar] = useState("");
  const diario = modo === "dias";
  const deSemana = somarDias(inicio, offset*7);
  const cal = { tipo: corridos ? "corridos" as const : "uteis" as const, feriados: new Set(feriados) };
  const colunas = Array.from({ length: diario ? 7 : 4 }, (_, i) => {
    const de = somarDias(deSemana, diario ? i : i * 7);
    const ate = somarDias(de, diario ? 0 : 6);
    const folga = diario && !diaDeTrabalho(de, cal);
    return {
      titulo: diario ? ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"][i] : "Semana " + (i+1),
      periodo: diario ? curto(de) : curto(de) + " – " + curto(ate),
      lista: folga ? [] : itens.filter(l => l.inicio <= ate && l.fim >= de), folga, atrasadas: false,
    };
  });
  const vencidas = itens.filter(l => l.fim < deSemana && l.fim < referencia);
  if (!diario && vencidas.length) colunas.unshift({ titulo:"Atrasadas", periodo:"Até "+curto(somarDias(deSemana,-1)), lista:vencidas, folga:false, atrasadas:true });
  function abrir(id: string) {
    const campo = document.querySelector<HTMLSelectElement>("#as-atividade");
    if (!campo || campo.matches(":disabled")) return;
    if (campo.value !== id) {
      campo.value = id;
      campo.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (campo.value === id) { campo.focus({preventScroll:true}); campo.closest("section")?.scrollIntoView({block:"start"}); }
  }
  const opcoes = useMemo(()=>new Set(itens.flatMap(l=>sugestoes(l).map(x=>x.tipo))),[itens]);
  if (expandido) return null;
  return <section className="cr-plano" id="medio-prazo" aria-label="Planejamento">
    <div className="go-topo">
      <div className="go-grupo">
        <button aria-pressed={modo==="preparar"} onClick={()=>mudar("preparar")}><ListChecks/>Médio prazo</button>
        <button aria-pressed={modo==="servicos"} onClick={()=>mudar("servicos")}><Columns3/>Serviços</button>
        <button aria-pressed={diario} onClick={()=>mudar("dias")}><CalendarDays/>Planejamento semanal</button>
      </div>
      <div className="go-grupo">
        <button aria-label="Semana anterior do plano" onClick={()=>navegar(offset-1)}><ChevronLeft/></button>
        <button onClick={()=>navegar(0)} title="Voltar à semana de referência">{curto(deSemana)} – {dataCurta(somarDias(deSemana,diario?6:27))}</button>
        <button aria-label="Próxima semana do plano" onClick={()=>navegar(offset+1)}><ChevronRight/></button>
      </div>
      {modo==="preparar" && <select aria-label="Filtrar sugestões" value={filtro} onChange={e=>filtrar(e.target.value)}>
        <option value="">Todas as sugestões</option>
        {grupos.filter(g=>opcoes.has(g[0])).map(g=><option key={g[0]} value={g[0]}>{g[1]}</option>)}
      </select>}
    </div>
    <small className="cartao-sub">{simulacao && "Simulação · "}{modo==="preparar" ? "Sugestões por serviço. Confira antes de iniciar. Materiais e equipes vêm da composição quando disponível." : diario ? "Serviços em aberto por dia previsto. O registro do avanço é semanal." : "Serviços em aberto nas semanas em que estão previstos."}</small>
    <div key={modo+deSemana+filtro} className="cr-semanas" role="region" aria-label="Serviços previstos" tabIndex={0}>
      {colunas.map(c => {
        const cards = c.lista.flatMap(l => modo==="preparar"
          ? sugestoes(l).filter(s=>!filtro || s.tipo===filtro).map(s=>({ l, s }))
          : [{ l, s:null as ReturnType<typeof sugestoes>[number] | null }]);
        return <section key={c.titulo} className={c.atrasadas ? "cr-vencidas" : undefined}>
          <header><b>{c.titulo} · {cards.length}</b><span>{c.periodo}</span></header>
          {!cards.length && <small>{c.folga ? "Dia não útil" : "Sem itens"}</small>}
          {cards.map(({l,s},i) => <article key={l.id+(s?.tipo??"")} className={i>=3?"cr-extra":undefined}>
            {s ? <>
              <div><span className={"go-tipo go-"+s.tipo}>{s.rotulo}</span><small>Início {curto(l.inicio)}</small></div>
              <strong>{s.acao}{s.nomes.length ? " · "+s.nomes[0] : ""}</strong>
              {s.nomes.length>1 && <details><summary>Mais {s.nomes.length-1}</summary>{s.nomes.slice(1).map(n=><p key={n}>{n}</p>)}</details>}
              <small>{l.codigo} · {l.nome}</small>
            </> : <>
              <div><span>{l.codigo}</span><small>Fim {curto(l.fim)}</small></div>
              {l.pode && !offset ? <button type="button" title="Abrir registro da semana selecionada" onClick={()=>abrir(l.id)}>{l.nome} ↗</button> : <strong>{l.nome}</strong>}
              <div><span className={"etiqueta "+(l.atrasada?"et-vermelha":l.real?"et-verde":"et-azul")}>{l.atrasada?"Atrasada":l.real?"Em andamento":"Prevista"}</span><small>{Math.round(l.real)}% feito</small></div>
            </>}
          </article>)}
          {cards.length>3 && <label><input type="checkbox"/> Mostrar todos ({cards.length})</label>}
        </section>;
      })}
    </div>
  </section>;
}
