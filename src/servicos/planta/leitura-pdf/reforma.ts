/**
 * Planta de reforma ao lado da planta principal ("Demolir e Construir", "Demolição"): as paredes pintadas numa cor
 * da legenda ("■ À CONSTRUIR", "■ À DEMOLIR") dizem o que é novo e o que sai. A vista de reforma é o mesmo
 * pavimento desenhado em outro lugar da prancha; o deslocamento entre as duas vem das próprias paredes.
 * Devolve as áreas coloridas já na posição da planta principal, com a situação de cada uma.
 */
import type { FolhaPdf, P, TextoPdf, Traco } from "./extrair";
import { situacaoDoTexto, type SituacaoLida } from "./legenda";
import type { VistasDaPrancha } from "./vistas-prancha";

export type AreaDeReforma = { situacao: SituacaoLida; pontos: P[]; frase: string; traco: number };

const rgb = (hex: string) => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const saturada = (hex?: string) => { if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return false; const c = rgb(hex); return Math.max(...c) - Math.min(...c) >= 90; };
const caixa = (ps: P[]) => ({ x0: Math.min(...ps.map((p) => p[0])), y0: Math.min(...ps.map((p) => p[1])), x1: Math.max(...ps.map((p) => p[0])), y1: Math.max(...ps.map((p) => p[1])) });

/** Cores da legenda: quadradinho colorido à esquerda de um texto que diz a situação ("À DEMOLIR"). */
export function coresDaLegenda(folha: FolhaPdf): Map<string, { situacao: SituacaoLida; frase: string; amostra: number }> {
  const r = new Map<string, { situacao: SituacaoLida; frase: string; amostra: number }>();
  const amostras = folha.tracos.filter((t) => t.preenchimento && saturada(t.preenchimento) && t.pontos.length >= 3);
  for (const t of folha.textos as TextoPdf[]) {
    const s = t.texto.trim();
    if (s.length > 40 || Math.abs(t.angulo) > 2) continue;
    const sit = situacaoDoTexto(s);
    if (!sit) continue;
    const esq = t.x - t.largura / 2;
    const am = amostras.map((a) => ({ a, c: caixa(a.pontos) })).filter(({ c }) => c.x1 <= esq + 2 && c.x1 >= esq - t.altura * 8
      && Math.abs((c.y0 + c.y1) / 2 - t.y) <= t.altura && c.x1 - c.x0 <= t.altura * 8 && c.y1 - c.y0 <= t.altura * 3)
      .sort((p, q) => (esq - p.c.x1) - (esq - q.c.x1))[0];
    if (am && !r.has(am.a.preenchimento!)) r.set(am.a.preenchimento!, { situacao: sit, frase: s, amostra: am.a.id });
  }
  return r;
}

/** Deslocamento que leva a vista `de` sobre a vista `para`: o mais votado entre trechos horizontais de mesmo comprimento. */
function deslocamento(folha: FolhaPdf, vp: VistasDaPrancha, de: number, para: number, pena: number): P | null {
  const horizontais = (v: number) => folha.tracos.filter((t) => vp.vistaDoTraco.get(t.id) === v && t.contorno && !t.curvo && t.espessura >= pena * 0.95 && t.pontos.length === 2
    && Math.abs(t.pontos[0][1] - t.pontos[1][1]) < 0.3 && Math.abs(t.pontos[0][0] - t.pontos[1][0]) >= 10)
    .map((t) => ({ x: Math.min(t.pontos[0][0], t.pontos[1][0]), y: t.pontos[0][1], L: Math.abs(t.pontos[0][0] - t.pontos[1][0]) }))
    .sort((a, b) => b.L - a.L).slice(0, 400);
  const A = horizontais(de), B = horizontais(para);
  const votos = new Map<string, number>();
  for (const a of A) for (const b of B) {
    if (Math.abs(a.L - b.L) > 0.6) continue;
    const k = `${Math.round(b.x - a.x)},${Math.round(b.y - a.y)}`;
    votos.set(k, (votos.get(k) ?? 0) + a.L);
  }
  const melhor = [...votos].sort((a, b) => b[1] - a[1])[0];
  if (!melhor) return null;
  const total = A.reduce((s, a) => s + a.L, 0);
  if (melhor[1] < total * 0.25) return null;
  const [dx, dy] = melhor[0].split(",").map(Number);
  return [dx, dy];
}

export function areasDeReforma(folha: FolhaPdf, vp: VistasDaPrancha, pena: number): { areas: AreaDeReforma[]; titulo: string } | null {
  if (vp.principal == null) return null;
  const principal = vp.principal;
  const iReforma = vp.vistas.findIndex((v, i) => i !== principal && v.tipo === "reforma");
  if (iReforma < 0) return null;
  const cores = coresDaLegenda(folha);
  if (!cores.size) return null;
  const d = deslocamento(folha, vp, iReforma, principal, pena);
  if (!d) return null;
  const areas: AreaDeReforma[] = [];
  for (const t of folha.tracos as Traco[]) {
    if (vp.vistaDoTraco.get(t.id) !== iReforma || !t.preenchimento) continue;
    const c = cores.get(t.preenchimento);
    if (!c || t.pontos.length < 3 || [...cores.values()].some((x) => x.amostra === t.id)) continue;
    areas.push({ situacao: c.situacao, frase: c.frase, pontos: t.pontos.map(([x, y]) => [x + d[0], y + d[1]] as P), traco: t.id });
  }
  return areas.length ? { areas, titulo: vp.vistas[iReforma].titulo } : null;
}
