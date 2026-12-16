"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Captions, ChevronLeft, ChevronRight, List, Maximize, Minimize, Pause, Play, RotateCcw, X } from "lucide-react";
import dados from "./capitulos.json";

type Legenda = { inicio: number; fim: number; texto: string };
type Capitulo = { id: string; titulo: string; inicio: number; fim: number; legendas: Legenda[] };
const CAPITULOS = dados.capitulos as Capitulo[];
const DURACAO = dados.duracao;
const VELOCIDADES = [1, 1.5, 2] as const;

const relogio = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
const capituloEm = (t: number) => Math.max(0, CAPITULOS.findLastIndex((c) => t >= c.inicio - 0.05));

/**
 * Player da demonstração guiada: um vídeo gravado do próprio sistema, com dados fictícios,
 * dividido em capítulos e com legendas em português.
 */
export function PlayerDemonstracao({ voltar }: { voltar: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const barra = useRef<HTMLDivElement>(null);
  const [tempo, setTempo] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [fim, setFim] = useState(false);
  const [velocidade, setVelocidade] = useState<(typeof VELOCIDADES)[number]>(1);
  const [legendas, setLegendas] = useState(true);
  const [lista, setLista] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [ativo, setAtivo] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const parado = useRef<number | undefined>(undefined);

  const atual = capituloEm(tempo);
  const cap = CAPITULOS[atual];
  const legenda = cap?.legendas.find((l) => tempo >= l.inicio && tempo < l.fim)?.texto ?? "";

  const mostrarControles = useCallback(() => {
    setAtivo(true);
    window.clearTimeout(parado.current);
    parado.current = window.setTimeout(() => setAtivo(false), 2800);
  }, []);

  const tocar = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.ended || fim) v.currentTime = 0;
    setFim(false);
    void v.play().catch(() => {});
  }, [fim]);
  const alternar = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused || v.ended) tocar(); else v.pause();
  }, [tocar]);
  const irPara = useCallback((t: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = Math.min(Math.max(0, t), DURACAO - 0.1);
    setTempo(v.currentTime);
    setFim(false);
  }, []);
  const irCapitulo = useCallback((i: number) => {
    const n = Math.min(Math.max(0, i), CAPITULOS.length - 1);
    irPara(CAPITULOS[n].inicio + 0.02);
    if (video.current?.paused) tocar();
  }, [irPara, tocar]);
  const sair = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    window.location.assign(voltar);
  }, [voltar]);
  const alternarTelaCheia = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void caixa.current?.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    if (video.current) video.current.playbackRate = velocidade;
  }, [velocidade]);

  useEffect(() => {
    const aoMudar = () => setTelaCheia(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);

  // Teclado: espaço ou K tocam e pausam, setas andam 5 s, Page Up/Down trocam de capítulo, C liga legendas, F tela cheia, Esc sai.
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const alvo = e.target as HTMLElement;
      const emControle = alvo.closest("button, [role=slider], a");
      const t = video.current?.currentTime ?? 0;
      switch (e.key) {
        case " ": case "k": case "K":
          if (e.key === " " && emControle && !alvo.closest(".demo-video")) return;
          e.preventDefault(); alternar(); break;
        case "ArrowLeft": if (alvo.closest("[role=slider]")) return; e.preventDefault(); irPara(t - 5); break;
        case "ArrowRight": if (alvo.closest("[role=slider]")) return; e.preventDefault(); irPara(t + 5); break;
        case "PageUp": case "p": case "P": e.preventDefault(); irCapitulo(t - CAPITULOS[capituloEm(t)].inicio > 2 ? capituloEm(t) : capituloEm(t) - 1); break;
        case "PageDown": case "n": case "N": e.preventDefault(); irCapitulo(capituloEm(t) + 1); break;
        case "Home": e.preventDefault(); irPara(0); break;
        case "c": case "C": setLegendas((x) => !x); break;
        case "f": case "F": alternarTelaCheia(); break;
        case "Escape": if (lista) setLista(false); else if (!document.fullscreenElement) sair(); break;
        default: return;
      }
      mostrarControles();
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [alternar, irPara, irCapitulo, alternarTelaCheia, sair, lista, mostrarControles]);

  function aoApontar(e: React.PointerEvent<HTMLDivElement>) {
    const b = barra.current?.getBoundingClientRect();
    if (!b) return;
    const mover = (x: number) => irPara(((x - b.left) / b.width) * DURACAO);
    mover(e.clientX);
    const arrastar = (ev: PointerEvent) => mover(ev.clientX);
    const soltar = () => { window.removeEventListener("pointermove", arrastar); window.removeEventListener("pointerup", soltar); };
    window.addEventListener("pointermove", arrastar);
    window.addEventListener("pointerup", soltar);
  }
  function teclaNaBarra(e: React.KeyboardEvent) {
    const t = video.current?.currentTime ?? 0;
    const passos: Record<string, number> = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5 };
    if (e.key in passos) { e.preventDefault(); irPara(t + passos[e.key]); }
  }

  const visiveis = ativo || !tocando || lista || fim;
  const pct = (tempo / DURACAO) * 100;

  return (
    <div ref={caixa} className={`demo ${visiveis ? "" : "demo-quieto"}`} onPointerMove={mostrarControles} onFocusCapture={mostrarControles}
      role="region" aria-label="Demonstração do CiviObras">
      <div className="demo-selo" role="note">Demonstração fictícia, dados de exemplo</div>
      <button type="button" className="demo-sair" onClick={sair} aria-label="Sair da demonstração" title="Sair (Esc)"><X /></button>

      <div className="demo-palco">
        <video ref={video} className="demo-video" src="/demonstracao/demonstracao.mp4" poster="/demonstracao/capa.jpg" preload="metadata" playsInline
          aria-label="Vídeo da demonstração, sem áudio; as legendas narram cada passo" onClick={alternar}
          onTimeUpdate={(e) => setTempo(e.currentTarget.currentTime)} onPlay={() => { setTocando(true); setFim(false); mostrarControles(); }}
          onPause={() => setTocando(false)} onEnded={() => { setTocando(false); setFim(true); }}
          onWaiting={() => setCarregando(true)} onCanPlay={() => setCarregando(false)} onLoadedMetadata={() => setCarregando(false)} />

        {tocando && <div key={cap.id} className="demo-titulo-cap" aria-hidden="true"><small>Capítulo {atual + 1} de {CAPITULOS.length}</small>{cap.titulo}</div>}

        <div className="demo-legenda" aria-live={legendas ? "polite" : "off"} aria-atomic="true">
          {legendas && legenda && (tocando || tempo > 0) && <span>{legenda}</span>}
        </div>

        {!tocando && !fim && (
          <button type="button" className="demo-centro" onClick={tocar} aria-label={tempo > 0 ? "Continuar a demonstração" : "Assistir à demonstração"}>
            <Play />
            <span>{tempo > 0 ? "Continuar" : "Assistir demonstração"}</span>
            {tempo === 0 && <small>{CAPITULOS.length} capítulos · {Math.round(DURACAO / 60)} minutos</small>}
          </button>
        )}
        {tocando && carregando && <div className="demo-carregando" aria-label="Carregando" />}

        {fim && (
          <div className="demo-fim">
            <h2>Fim da demonstração</h2>
            <p>Tudo o que você viu é do próprio CiviObras, com uma obra e um órgão fictícios.</p>
            <div className="demo-fim-acoes">
              <button type="button" className="botao botao-primario" onClick={tocar}><RotateCcw /> Assistir de novo</button>
              <button type="button" className="botao demo-botao-claro" onClick={sair}>Sair</button>
            </div>
          </div>
        )}
      </div>

      <div className="demo-controles">
        <div ref={barra} className="demo-barra" role="slider" tabIndex={0} aria-label="Posição no vídeo" aria-valuemin={0} aria-valuemax={Math.round(DURACAO)}
          aria-valuenow={Math.round(tempo)} aria-valuetext={`${relogio(tempo)} de ${relogio(DURACAO)}, ${cap.titulo}`} onPointerDown={aoApontar} onKeyDown={teclaNaBarra}>
          <div className="demo-barra-trilho">
            <div className="demo-barra-feito" style={{ width: `${pct}%` }} />
            {CAPITULOS.slice(1).map((c) => <span key={c.id} className="demo-marca" style={{ left: `${(c.inicio / DURACAO) * 100}%` }} />)}
          </div>
          <div className="demo-barra-ponto" style={{ left: `${pct}%` }} />
        </div>

        <div className="demo-linha">
          <button type="button" className="demo-bt" onClick={() => irCapitulo(tempo - cap.inicio > 2 ? atual : atual - 1)} aria-label="Capítulo anterior" title="Capítulo anterior (P)"><ChevronLeft /></button>
          <button type="button" className="demo-bt demo-bt-play" onClick={alternar} aria-label={tocando ? "Pausar" : "Tocar"} title={tocando ? "Pausar (espaço)" : "Tocar (espaço)"}>{tocando ? <Pause /> : <Play />}</button>
          <button type="button" className="demo-bt" onClick={() => irCapitulo(atual + 1)} disabled={atual >= CAPITULOS.length - 1} aria-label="Próximo capítulo" title="Próximo capítulo (N)"><ChevronRight /></button>
          <button type="button" className="demo-bt" onClick={() => { irPara(0); tocar(); }} aria-label="Recomeçar" title="Recomeçar"><RotateCcw /></button>
          <span className="demo-tempo num"><span>{relogio(tempo)}</span> / {relogio(DURACAO)}</span>
          <span className="demo-cap-atual">{cap.titulo}</span>

          <div className="demo-velocidade" role="group" aria-label="Velocidade">
            {VELOCIDADES.map((v) => (
              <button key={v} type="button" aria-pressed={velocidade === v} onClick={() => setVelocidade(v)}>{String(v).replace(".", ",")}x</button>
            ))}
          </div>
          <button type="button" className="demo-bt" aria-pressed={legendas} onClick={() => setLegendas((x) => !x)} aria-label="Legendas" title="Legendas (C)"><Captions /></button>
          <button type="button" className="demo-bt" aria-expanded={lista} aria-controls="demo-capitulos" onClick={() => setLista((x) => !x)} aria-label="Capítulos" title="Capítulos"><List /></button>
          <button type="button" className="demo-bt demo-so-tela" onClick={alternarTelaCheia} aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"} title="Tela cheia (F)">{telaCheia ? <Minimize /> : <Maximize />}</button>
        </div>
      </div>

      <nav id="demo-capitulos" className={`demo-capitulos ${lista ? "aberta" : ""}`} aria-label="Capítulos" hidden={!lista}>
        <div className="demo-capitulos-topo">
          <h2>Capítulos</h2>
          <button type="button" className="demo-bt" onClick={() => setLista(false)} aria-label="Fechar capítulos"><X /></button>
        </div>
        <ol>
          {CAPITULOS.map((c, i) => (
            <li key={c.id}>
              <button type="button" aria-current={i === atual ? "step" : undefined} onClick={() => { irCapitulo(i); setLista(false); }}>
                <span className="num">{String(i + 1).padStart(2, "0")}</span>
                <b>{c.titulo}</b>
                <small className="num">{relogio(c.inicio)}</small>
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}
