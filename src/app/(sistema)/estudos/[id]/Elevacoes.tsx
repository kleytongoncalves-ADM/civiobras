/**
 * Desenho de cortes e fachadas (NBR 6492:2021): peças em vista com traço médio, o que o corte atravessa
 * cheio em tom escuro, linha de terra grossa, níveis à direita e título com a escala embaixo.
 * As coordenadas são metros; "u" converte pontos de pena em metros, como na planta.
 */
import { useMemo } from "react";
import { cortesEFachadas, type LinhaDeCorte, type Peca, type Vista } from "@/servicos/planta/elevacoes";
import type { Geometria } from "@/servicos/planta/quantitativos";
import { PENA } from "./PlantaTecnica";

const caminho = (pts: [number, number][]) => `M ${pts.map((p) => `${p[0]} ${-p[1]}`).join(" L ")} Z`;

const ESTILO: Record<Peca["tipo"], { fill: string; pena: number }> = {
  parede: { fill: "var(--mc-papel)", pena: PENA.vista },
  oitao: { fill: "var(--mc-papel)", pena: PENA.vista },
  laje: { fill: "#eceeef", pena: PENA.vista },
  telhado: { fill: "#efe5dc", pena: PENA.vista },
  testeira: { fill: "#e2d6cb", pena: PENA.vista },
  porta: { fill: "#f4efe8", pena: PENA.vista },
  janela: { fill: "#e7eff3", pena: PENA.vista },
  portao: { fill: "#eef0f1", pena: PENA.vista },
  corte: { fill: "var(--mc-tinta)", pena: PENA.fina },
  vaoCortado: { fill: "#e7eff3", pena: PENA.fina },
};

/** Margens em metros, à esquerda e à direita, para níveis e folga. */
export const MARGEM_VISTA = { esq: 0.2, dir: 1.55, sup: 0.4, inf: 1.1 };

export function caixaDaVista(v: Vista, u?: number): { x: number; y: number; w: number; h: number } {
  // Com a pena (u) conhecida, as margens crescem com o texto: o nível à direita e o título embaixo cabem inteiros.
  const fs = u ? 7.5 * u : 0;
  const topoTexto = Math.max(0, ...posicionarNiveis(v.niveis, fs || 7.5 * 0.035).map((x) => x.zt)) - v.zMax;
  const dir = Math.max(MARGEM_VISTA.dir, 0.8 + fs * 3.5), inf = Math.max(MARGEM_VISTA.inf, 0.35 + fs * 2.3), sup = Math.max(MARGEM_VISTA.sup, topoTexto + fs * 1.2);
  const x = Math.min(v.h0, v.chao[0]) - MARGEM_VISTA.esq, w = Math.max(v.h1, v.chao[1]) - x + dir;
  return { x, y: -v.zMax - sup, w, h: v.zMax + sup + inf };
}

/** Pena da vista na tela: o texto fica do mesmo tamanho em todos os quadros, qualquer que seja a largura da vista. */
export const penaNaTela = (v: Vista) => (Math.max(v.h1, v.chao[1]) - Math.min(v.h0, v.chao[0]) + 2) / 330;

/** Altura do texto de cada nível: de cima para baixo, sem um rótulo encostar no outro. */
function posicionarNiveis<T extends { z: number }>(niveis: T[], fs: number): { n: T; zt: number }[] {
  const ordem = [...niveis].sort((a, b) => a.z - b.z);
  const out: { n: T; zt: number }[] = [];
  let ultimo = -Infinity;
  for (const n of ordem) { const zt = Math.max(n.z, ultimo + fs * 1.15); out.push({ n, zt }); ultimo = zt; }
  return out;
}

export function DesenhoVista({ v, u, escala }: { v: Vista; u: number; escala?: number }) {
  const lw = (p: number) => p * u;
  const fs = 7.5 * u;
  const xn = Math.max(v.h1, v.chao[1]) + 0.15;
  return (
    <g className="mc-vista">
      {v.pecas.map((p, i) => {
        const e = ESTILO[p.tipo];
        return (
          <g key={i}>
            <path d={caminho(p.pts)} fill={e.fill} stroke={p.semLados ? e.fill : "var(--mc-tinta)"} strokeWidth={lw(p.semLados ? PENA.fina : e.pena)} strokeLinejoin="round" />
            {p.semLados && <line x1={p.pts[3][0]} y1={-p.pts[3][1]} x2={p.pts[2][0]} y2={-p.pts[2][1]} stroke="var(--mc-tinta)" strokeWidth={lw(e.pena)} strokeLinecap="round" />}
            {p.tracos?.map((t, k) => <line key={k} x1={t[0]} y1={-t[1]} x2={t[2]} y2={-t[3]} stroke="var(--mc-tinta)" strokeWidth={lw(PENA.fina)} />)}
          </g>
        );
      })}
      {/* Linha de terra */}
      <line x1={v.chao[0]} y1={0} x2={v.chao[1]} y2={0} stroke="var(--mc-tinta)" strokeWidth={lw(PENA.corte * 1.4)} />
      {/* Níveis */}
      {posicionarNiveis(v.niveis, fs).map(({ n, zt }) => (
        <g key={n.z}>
          <line x1={xn - 0.15} y1={-n.z} x2={xn + 0.3} y2={-n.z} stroke="var(--mc-tinta)" strokeWidth={lw(PENA.fina)} />
          {/* Quando dois níveis ficam perto, o texto sobe e uma perninha liga ao nível certo. */}
          <polyline points={`${xn + 0.3},${-n.z} ${xn + 0.45},${-zt} ${xn + 0.3 + fs * 3.4},${-zt}`} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.fina)} />
          <path d={`M ${xn} ${-n.z} l ${0.14} ${-0.18} l ${-0.28} 0 Z`} fill="var(--mc-tinta)" />
          <text x={xn + 0.5} y={-zt - 0.06} fontSize={fs} fill="var(--mc-tinta)">{n.rotulo}</text>
        </g>
      ))}
      <text x={(v.h0 + v.h1) / 2} y={0.3 + fs * 1.4} fontSize={fs * 1.35} fontWeight={800} textAnchor="middle" fill="var(--mc-tinta)" letterSpacing="0.04em">
        {v.titulo.toUpperCase()}{escala ? <tspan fontWeight={500} fontSize={fs}>{`  ESCALA 1:${escala}`}</tspan> : null}
      </text>
    </g>
  );
}

/** Marca da linha de corte na planta: traço e ponto grosso nas pontas, setas para onde se olha e a letra. */
export function MarcaDeCorte({ c, u }: { c: LinhaDeCorte; u: number }) {
  const lw = (p: number) => p * u;
  const fs = 9 * u;
  const pontas: [number, number][] = c.eixo === "x" ? [[c.de, c.pos], [c.ate, c.pos]] : [[c.pos, c.de], [c.pos, c.ate]];
  // AA olha para o alto da planta (−y); BB olha para a esquerda (−x).
  const dir: [number, number] = c.eixo === "x" ? [0, -1] : [-1, 0];
  const L = 22 * u, s = 5 * u;
  return (
    <g className="mc-marca-corte">
      <line x1={pontas[0][0]} y1={pontas[0][1]} x2={pontas[1][0]} y2={pontas[1][1]} stroke="var(--mc-tinta)" strokeWidth={lw(PENA.fina)} strokeDasharray={`${16 * u} ${3 * u} ${2 * u} ${3 * u}`} />
      {pontas.map(([x, y], i) => {
        const ext = i === 0 ? -1 : 1;
        const t: [number, number] = c.eixo === "x" ? [ext, 0] : [0, ext];
        const ax = x + dir[0] * L, ay = y + dir[1] * L;
        return (
          <g key={i}>
            <line x1={x - t[0] * 10 * u} y1={y - t[1] * 10 * u} x2={x} y2={y} stroke="var(--mc-tinta)" strokeWidth={lw(PENA.corte * 1.3)} />
            <line x1={x} y1={y} x2={ax} y2={ay} stroke="var(--mc-tinta)" strokeWidth={lw(PENA.vista)} />
            <path d={`M ${ax + dir[0] * s} ${ay + dir[1] * s} L ${ax + t[0] * s * 0.7} ${ay + t[1] * s * 0.7} L ${ax - t[0] * s * 0.7} ${ay - t[1] * s * 0.7} Z`} fill="var(--mc-tinta)" />
            <text x={x + t[0] * 7 * u + dir[0] * L * 0.5} y={y + t[1] * 7 * u + dir[1] * L * 0.5 + fs * 0.35} fontSize={fs} fontWeight={800} textAnchor="middle" fill="var(--mc-tinta)">{c.letra}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Cortes e fachadas na tela: um quadro por vista, todos na mesma escala para comparar alturas. */
export function PainelCortes({ geo }: { geo: Geometria }) {
  const { cortes, fachadas } = useMemo(() => cortesEFachadas(geo), [geo]);
  const vistas = [...cortes.map((c) => c.vista), ...fachadas];
  if (!vistas.length) return <div className="mc-cortes vazio"><p>Desenhe as paredes da edificação para ver os cortes e as fachadas.</p></div>;
  const penas = vistas.map(penaNaTela);
  const caixas = vistas.map((v, i) => caixaDaVista(v, penas[i]));
  return (
    <div className="mc-cortes">
      {vistas.map((v, i) => {
        const c = caixas[i];
        return (
          <figure key={v.titulo} className="mc-corte-quadro">
            <svg viewBox={`${c.x} ${c.y} ${c.w} ${c.h}`} role="img" aria-label={v.titulo}>
              <DesenhoVista v={v} u={penas[i]} />
            </svg>
          </figure>
        );
      })}
    </div>
  );
}
