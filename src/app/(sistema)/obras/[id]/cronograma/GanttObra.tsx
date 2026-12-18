"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ChartGantt, Link2, Lock, Maximize2, Minimize2, RotateCcw, Save, Unlock, X } from "lucide-react";
import { QuadroPrazo } from "./QuadroPrazo";
import { dataCurta } from "@/lib/formato";
import { datasDasAtividades, diasEntre, periodos, somarDias } from "@/servicos/cpm";
import { ligacoes, reprogramar, type Movimento, type Tarefa } from "@/servicos/reprogramar";

type Props = {
  recursos: Record<string, Record<string, string[]>>; semana: string; registraveis: string[];
  tarefas: Tarefa[]; inicio: string; hoje: string; contrato: string | null;
  calendario: "uteis" | "corridos"; feriados: string[];
  salvar?: (movimentos: Movimento[]) => Promise<{ ok?: string; erro?: string }>;
  novaVersao?: string;
};
type Zoom = "Semana" | "Mês" | "Trimestre";
const dia = (iso: string) => dataCurta(iso).slice(0, 5);

export function GanttObra({ recursos, semana, registraveis, tarefas, inicio, hoje, contrato, calendario, feriados, salvar, novaVersao }: Props) {
  const [zoom, escala] = useState<Zoom>("Mês");
  const [comparar, compararDatas] = useState(true);
  const [critico, destacar] = useState(true);
  const [ligar, ligarLinhas] = useState(true);
  const [expandido, expandir] = useState(false);
  const [editar, editarPlano] = useState(false);
  const [travando, escolherTrava] = useState(false);
  const [trava, travar] = useState<string | null>(null);
  const [selecao, selecionar] = useState("");
  const [historico, alterar] = useState<Movimento[]>([]);
  const [aviso, avisar] = useState("");
  const [pendente, enviar] = useTransition();
  const arraste = useRef<{ x: number; id: string; passo: number } | null>(null);
  const [arrastando, deslocar] = useState<{ id: string; dias: number } | null>(null);
  const anterior = useMemo(() => ligacoes(tarefas), [tarefas]);
  const atual = useMemo(() => reprogramar(tarefas, historico), [tarefas, historico]);
  const calculo = useMemo(() => {
    const cal = { tipo: calendario, feriados: new Set(feriados) };
    const datas = datasDasAtividades(atual.plano, inicio, cal);
    const fimSalvo = tarefas.reduce((max,t)=> t.fim && t.fim>max ? t.fim : max, inicio);
    const fim = [datas.termino, fimSalvo, contrato ?? inicio, somarDias(inicio, 6)].sort().at(-1)!;
    const lista = periodos(inicio, fim, zoom === "Semana" ? "semana" : "mes");
    const colunas = zoom === "Trimestre" ? lista.filter(p => p.indice % 3 === 0).map(p => ({
      ...p, fim: lista[Math.min(p.indice + 2, lista.length - 1)].fim,
      rotulo: p.rotulo + " – " + lista[Math.min(p.indice + 2, lista.length - 1)].rotulo,
    })) : lista;
    const total = diasEntre(inicio, colunas.at(-1)!.fim) + 1;
    const pos = (s: string) => diasEntre(inicio, s) / total * 100;
    const linhas = tarefas.map((t, i) => {
      const calculada = datas.atividades.get(t.id)!;
      const d = !historico.length && t.inicio && t.fim ? { ...calculada, inicio:t.inicio, fim:t.fim } : calculada;
      return { ...t, ...d, i, es: atual.plano.atividades.get(t.id)!.es,
        original: t.inicio && t.fim ? { x:pos(t.inicio), largura:(diasEntre(t.inicio,t.fim)+1)*100/total } : null,
        x: pos(d.inicio), fimX: pos(d.fim) + (t.duracao ? 100 / total : 0) };
    });
    return { linhas, porId: new Map(linhas.map(t => [t.id, t])), total, colunas, pos, termino: !historico.length && fimSalvo>inicio ? fimSalvo : datas.termino };
  }, [atual, tarefas, inicio, feriados, contrato, calendario, zoom, historico.length]);
  const { linhas, porId, total, colunas, pos, termino } = calculo;
  const podeRegistrar = new Set(registraveis);
  const abertas = new Set(tarefas.filter(a=>a.duracao>0 && a.avancoAtual<100).map(a=>a.codigo));
  const limite = trava ? porId.get(trava) : undefined;
  const foco = porId.get(selecao);
  const mudancas = atual.deps.filter((d, i) => d.defasagem !== anterior[i].defasagem);
  const sujo = !!salvar && mudancas.length > 0;
  useEffect(() => {
    function tecla(e: KeyboardEvent) { if (e.key === "Escape") { expandir(false); escolherTrava(false); } }
    function sair(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    function link(e: MouseEvent) {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
      const destino = new URL(a.href, location.href);
      if (destino.pathname === location.pathname && destino.search === location.search) return;
      if (!confirm("Há mudanças no cronograma sem salvar. Descartar e sair?")) e.preventDefault();
    }
    if (sujo) document.addEventListener("click", link, true);
    document.addEventListener("keydown", tecla);
    if (sujo) window.addEventListener("beforeunload", sair);
    return () => { document.removeEventListener("click", link, true); document.removeEventListener("keydown", tecla); window.removeEventListener("beforeunload", sair); };
  }, [sujo]);
  const bloqueada = (es: number) => !!limite && es >= limite.es;
  function mover(id: string, dias: number) {
    if (!dias || pendente || !editar) return;
    if (historico.length >= 80) { avisar("Salve ou desfaça alterações antes de continuar."); return; }
    const passos = [...historico, { id, dias, limite: trava }];
    try { reprogramar(tarefas, passos); alterar(passos); avisar(""); }
    catch (e) { avisar((e as Error).message); }
  }
  function escolher(id: string) {
    selecionar(id);
    if (travando) { travar(trava === id ? null : id); escolherTrava(false); }
  }
  function gravar() {
    if (!salvar || pendente || !sujo) return;
    const antecipacoes = mudancas.filter(d => d.defasagem < 0).length;
    if (!confirm(`Salvar ${mudancas.length} alteração(ões) de intervalo no rascunho? Término: ${dataCurta(termino)}.${antecipacoes ? " Há " + antecipacoes + " intervalo(s) negativo(s). Confira as sobreposições." : ""} A linha de base permanece intacta.`)) return;
    enviar(async () => {
      try {
        const r = await salvar(historico);
        if (r.ok) { alterar([]); travar(null); editarPlano(false); }
        avisar(r.erro || r.ok || "");
      } catch { avisar("Envio sem confirmação. Confira o rascunho antes de repetir."); }
    });
  }
  if (!linhas.length) return <p className="cartao-sub">Adicione atividades para montar o gráfico.</p>;
  const largura = Math.max(360, colunas.length * (zoom === "Trimestre" ? 140 : 84));
  return <div className={`go ${expandido ? "go-tela" : ""}`}>
    <div className="go-topo">
      <div className="go-grupo">
        <button aria-pressed={!editar} onClick={() => {
          if (historico.length && !confirm("Descartar a simulação e voltar às datas salvas?")) return;
          editarPlano(false); alterar([]); travar(null); escolherTrava(false); avisar("");
        }} disabled={pendente}><ChartGantt/>Cronograma</button>
        <button aria-pressed={editar} onClick={() => editarPlano(true)}>Reprogramação</button>
      </div>
      <div className="go-grupo">{(["Semana", "Mês", "Trimestre"] as const).map(z =>
        <button key={z} aria-pressed={zoom === z} onClick={() => escala(z)}>{z}</button>)}</div>
      <button aria-pressed={critico} onClick={() => destacar(!critico)}>Caminho crítico</button>
      <button aria-pressed={ligar} onClick={() => ligarLinhas(!ligar)}><Link2/>{ligar ? "Ocultar ligações" : "Ver ligações"}</button>
      <button title={expandido ? "Reduzir" : "Tela cheia"} aria-label={expandido ? "Reduzir" : "Tela cheia"} onClick={() => expandir(!expandido)}>{expandido ? <Minimize2/> : <Maximize2/>}</button>
    </div>
    {editar && <div className="go-edicao">
      <button aria-pressed={comparar} onClick={()=>compararDatas(!comparar)}>Datas originais</button>
      <button aria-pressed={travando || !!limite} onClick={() => { if (limite) travar(null); else escolherTrava(!travando); }}>{limite ? <Unlock/> : <Lock/>}{limite ? "Liberar " + limite.codigo : "Cadeado"}</button>
      <span>{travando ? "Escolha a primeira tarefa a travar. As que começam a partir dela também ficam fixas." : limite ? "Datas fixas a partir de " + dataCurta(limite.inicio) : "Arraste uma barra ou use as setas para mudar o início. As tarefas dependentes acompanham."}</span>
      <button disabled={!historico.length || pendente} onClick={() => { alterar(historico.slice(0, -1)); avisar(""); }}><RotateCcw/>Desfazer</button>
      {salvar ? <button className="go-salvar" disabled={!sujo || pendente} onClick={gravar}><Save/>{pendente ? "Salvando…" : "Salvar rascunho"}</button>
        : <span>Simulação sem gravação. {novaVersao && <a href={novaVersao} onClick={() => expandir(false)}>Abrir uma versão editável</a>}</span>}
    </div>}
    {aviso && <p role="status">{aviso}</p>}
    <div className="go-rolar" tabIndex={0} role="region" aria-label="Cronograma de atividades">
      <div className="go-grade" style={{ minWidth: `calc(var(--lista) + ${largura}px)` }}>
        <div className="go-cab">
          <div className="go-ficha"><span>EDT</span><span>Atividade</span><span>Dias</span><span>Início</span><span>Fim</span></div>
          <div className="go-meses">{colunas.map(p => <span key={p.indice} style={{ left: pos(p.inicio)+"%",width:(diasEntre(p.inicio,p.fim)+1)*100/total+"%" }}>{zoom === "Semana" ? dia(p.inicio) : p.rotulo}</span>)}</div>
        </div>
        <div className="go-corpo">
          <div className="go-trama" aria-hidden="true">
            {colunas.map(p => <i key={p.indice} style={{left:pos(p.inicio)+"%"}}/>)}
            {pos(hoje) >= 0 && pos(hoje) < 100 && <i className="go-hoje" style={{left:pos(hoje)+"%"}}/>}
            {contrato && pos(contrato)>=0 && <i className="go-contrato" style={{left:(pos(contrato)+100/total)+"%"}}/>}
            {ligar && <svg width="100%" height="100%" viewBox={`0 0 1000 ${linhas.length*36}`} preserveAspectRatio="none">
              {atual.deps.map(d => {
                const a=porId.get(d.predecessoraId), b=porId.get(d.atividadeId);
                if (!a || !b) return null;
                const x=(d.tipo[0]==="T"?a.fimX:a.x)*10, y=a.i*36+18;
                const u=(d.tipo[1]==="T"?b.fimX:b.x)*10, v=b.i*36+18;
                const lado=d.tipo[1]==="T"?1:-1, desvio=u+lado*9;
                return <path key={a.id+"-"+b.id} d={`M${x} ${y} V${y+(v>y?15:-15)} H${desvio} V${v} H${u} m${lado*5} -3 L${u} ${v} l${lado*5} 3`} vectorEffect="non-scaling-stroke" />;
              })}
            </svg>}
          </div>
          {linhas.map(t => {
            const fixa = bloqueada(t.es);
            const podeMover = editar && !travando && !fixa && t.duracao>0 && t.predecessoras.length>0 && !pendente;
            const dica = `${t.codigo} · ${t.nome} · ${dataCurta(t.inicio)} a ${dataCurta(t.fim)} · ${t.critica ? "Caminho crítico" : t.folga+" dias de folga"}`;
            return <div className={`go-linha ${fixa?"fixa":""} ${selecao===t.id?"escolhida":""}`} key={t.id}>
              <button className="go-ficha" title={dica} onClick={() => escolher(t.id)}>
                <span>{t.codigo}</span><span>{fixa && <Lock/>}{t.nome}</span><span>{t.duracao}</span><span>{dia(t.inicio)}</span><span>{dia(t.fim)}</span>
              </button>
              <div className="go-tempo">
                {editar && comparar && t.original && <span className="go-original" style={{left:t.original.x+"%",width:t.original.largura+"%"}}/>}
                <button aria-label={dica} title={dica} className={`go-barra ${t.duracao?"":"marco"} ${critico && t.critica?"critica":""} ${podeMover?"movel":""} ${t.atrasada?"atrasada":""}`}
                  style={{left:t.x+"%",width:(t.fimX-t.x)+"%",transform:arrastando?.id===t.id?`translateX(${arrastando.dias*10000/(total*Math.max(t.fimX-t.x,.001))}%)`:undefined}}
                  onClick={() => escolher(t.id)}
                  onKeyDown={e => { if (podeMover && ["ArrowLeft","ArrowRight"].includes(e.key)) { e.preventDefault(); mover(t.id,e.key==="ArrowLeft"?-1:1); } }}
                  onPointerDown={e => {
                    if (!podeMover || e.button!==0) return;
                    selecionar(t.id); e.currentTarget.setPointerCapture(e.pointerId);
                    arraste.current={id:t.id,x:e.clientX,passo:e.currentTarget.parentElement!.clientWidth/total};
                  }}
                  onPointerMove={e => { const a=arraste.current; if(a?.id===t.id) deslocar({id:t.id,dias:Math.round((e.clientX-a.x)/a.passo)}); }}
                  onPointerCancel={() => {arraste.current=null;deslocar(null);}}
                  onPointerUp={e => { const a=arraste.current; arraste.current=null; deslocar(null); if(a?.id===t.id) mover(t.id,Math.round((e.clientX-a.x)/a.passo)); }}>
                  <i><b style={{width:t.avancoAtual+"%"}}/></i>
                </button>
              </div>
            </div>;
          })}
        </div>
      </div>
    </div>
    {foco && <div className="go-detalhe"><strong>{foco.codigo} · {foco.nome}</strong><span>{dataCurta(foco.inicio)} – {dataCurta(foco.fim)}</span>
      <span>{foco.critica ? "Caminho crítico" : foco.folga+" d de folga"} · {foco.avancoAtual.toLocaleString("pt-BR")}% executado</span>
      {editar && !bloqueada(foco.es) && foco.duracao>0 && foco.predecessoras.length>0 && <>
        <button disabled={pendente} onClick={()=>mover(foco.id,-1)}>−1 dia</button><button disabled={pendente} onClick={()=>mover(foco.id,1)}>+1 dia</button></>}
      {editar && !foco.predecessoras.length && <span>Início definido pelo calendário</span>}
      <button aria-label="Fechar detalhes" onClick={()=>selecionar("")}><X/></button>
    </div>}
    <div className="go-legenda"><span className="go-previsto">━ Previsto</span><span>▰ Executado</span>{critico && <span>▧ Caminho crítico</span>}<span>◆ Marco</span>
      {editar && comparar && <span>┄ Datas originais</span>}
      {contrato && <span>Prazo contratual · {dataCurta(contrato)}</span>}
      <strong role="status">{arrastando ? arrastando.dias+" dias de trabalho" : "Término · "+dataCurta(termino)}</strong></div>
    {historico.length>0 && <details className="go-revisao"><summary>Revisar intervalos alterados ({mudancas.length})</summary>
      {atual.deps.map((d,i)=>d.defasagem!==anterior[i].defasagem && <p key={i}>{porId.get(d.predecessoraId)?.codigo} → {porId.get(d.atividadeId)?.codigo} · {d.tipo} · {anterior[i].defasagem} → {d.defasagem} dias</p>)}
    </details>}
    <QuadroPrazo inicio={semana} referencia={hoje} corridos={calendario === "corridos"} feriados={feriados}
      simulacao={!!historico.length} expandido={expandido}
      itens={linhas.filter(t => t.duracao && t.avancoAtual < 100).map(t => ({
        id:t.id, codigo:t.codigo, nome:t.nome, inicio:t.inicio, fim:t.fim, real:t.avancoAtual, recursos:recursos[t.id],
        pendentes:t.predecessoras.filter(p=>abertas.has(p.codigo)).map(p=>p.codigo),
        pode:podeRegistrar.has(t.id) && !historico.length && t.inicio<=somarDias(semana,6),
        atrasada:t.atrasada || t.fim < hoje,
      }))} />
  </div>;
}
