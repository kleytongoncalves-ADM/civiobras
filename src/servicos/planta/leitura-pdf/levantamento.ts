/**
 * Levantamento geral da folha: o que não é edificação (ou sobrou dela) vira áreas, traçados e símbolos medidos.
 * Serve para urbanização, pavimentação, redes, manutenção e obras especiais. Não conhece nenhuma prancha:
 * - área = contorno fechado (preenchido ou não) maior que um símbolo; áreas dentro de áreas são descontadas;
 * - traçado = linha de pena destacada, contínua, partida nos símbolos que atravessa; mede de centro a centro;
 * - símbolo = figura pequena no papel (círculo, quadrado, retângulo), com a marca de dentro (X, ponto, cruz)
 *   e a etiqueta escrita ao lado; o significado vem da legenda (por etiqueta ou por forma).
 * Vistas auxiliares (seção, perfil, elevação, corte) não entram nas medidas; só as etiquetas e as camadas.
 */
import type { FolhaPdf, P, Traco, TextoPdf } from "./extrair";
import type { Forma, Legenda, Marca, SituacaoLida } from "./legenda";

export type Vista = { titulo: string; x0: number; y0: number; x1: number; y1: number };
export type SimboloLev = {
  id: string; forma: Forma; marca?: Marca; nomeForma: string; etiqueta?: string; descricao?: string; situacao?: SituacaoLida;
  potencia?: number; nivel?: number; profundidade?: number; pendente?: string; centro: P; largura: number; altura: number;
  vista?: string; tracos: number[]; textoId?: number; origemDescricao?: string;
};
export type AreaLev = {
  id: string; nome: string; etiqueta?: string; descricao?: string; area: number; perimetro: number; contorno: P[];
  dentro?: string; contem: string[]; liquida: number; cor?: string; tracos: number[]; textoIds: number[];
};
export type TrechoLev = {
  id: string; nome: string; etiqueta?: string; descricao?: string; dn?: number; pontos: P[]; comprimento: number; partes: number[];
  de?: string; ate?: string; declividade?: number; declarado?: number; cor?: string; espessura: number; tracos: number[]; textoId?: number;
};
export type CamadaLev = { nome: string; espessura: number; area: number; volume: number; areaId: string; frase: string };
export type LinhaResumo = { grupo: string; descricao: string; quantidade: number; unidade: "m²" | "m" | "m³" | "un" | "W" | "%"; criterio: string; ids: string[] };
export type PendenciaLev = { id: string; campo: string; alvo: string; afeta: string; comoCompletar: string; elementos: string[] };
export type Levantamento = {
  areas: AreaLev[]; trechos: TrechoLev[]; simbolos: SimboloLev[]; camadas: CamadaLev[]; vistas: string[];
  resumo: LinhaResumo[]; pendencias: PendenciaLev[]; avisos: string[]; tracosUsados: number[]; textosUsados: number[];
};

const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const luz = (hex?: string) => {
  if (!hex) return 1;
  const v = parseInt(hex.slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
};
type Caixa = { x0: number; y0: number; x1: number; y1: number };
const caixaDe = (ps: P[]): Caixa => ({ x0: Math.min(...ps.map((p) => p[0])), y0: Math.min(...ps.map((p) => p[1])), x1: Math.max(...ps.map((p) => p[0])), y1: Math.max(...ps.map((p) => p[1])) });
const dentroDaCaixa = (p: P, c: Caixa, m = 0) => p[0] >= c.x0 - m && p[0] <= c.x1 + m && p[1] >= c.y0 - m && p[1] <= c.y1 + m;
const distCaixa = (p: P, c: Caixa) => Math.hypot(Math.max(c.x0 - p[0], 0, p[0] - c.x1), Math.max(c.y0 - p[1], 0, p[1] - c.y1));
function dentroDoPoligono(p: P, poly: P[]) {
  let d = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}
const areaPoligono = (p: P[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const perimetro = (p: P[]) => p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0);
const centro = (p: P[]): P => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
const distSeg = (p: P, a: P, b: P) => {
  const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L2));
  return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
};
const fechadoDe = (t: Traco) => t.fechado || (t.pontos.length > 2 && dist(t.pontos[0], t.pontos[t.pontos.length - 1]) < 1);
const fmt = (v: number, c = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });
export const ETIQUETA = /^[A-Z]{1,3}(?:-?\d{1,3})?$/;
const SIMBOLO_MAX = 40; // pt no papel (≈ 1,4 cm)
/** Siglas usuais em projetos de redes (quando a legenda não diz outra coisa). */
const SIGLAS: Record<string, string> = {
  PV: "Poço de visita", BL: "Boca de lobo", CI: "Caixa de inspeção", CP: "Caixa de passagem", CX: "Caixa", CG: "Caixa de gordura",
  PI: "Poço de inspeção", TL: "Terminal de limpeza", CS: "Caixa sifonada", RG: "Registro", HD: "Hidrante",
};

/** Moldura, margens e divisórias da prancha: linhas sem preenchimento que atravessam quase toda a folha. */
export function ehMoldura(t: Traco, folha: FolhaPdf) {
  if (t.preenchimento && luz(t.preenchimento) < 0.985) {
    const c = caixaDe(t.pontos);
    return c.x1 - c.x0 > folha.largura * 0.9 && c.y1 - c.y0 > folha.altura * 0.9;
  }
  const c = caixaDe(t.pontos);
  return c.x1 - c.x0 > folha.largura * 0.85 || c.y1 - c.y0 > folha.altura * 0.6;
}

/** Seções, perfis, elevações e cortes da folha: região abaixo do título até o próximo título ou a margem. */
export function vistasAuxiliares(folha: FolhaPdf): Vista[] {
  const sep = folha.tracos.find((t) => t.pontos.length === 2 && Math.abs(t.pontos[0][0] - t.pontos[1][0]) < 1 && Math.abs(t.pontos[0][1] - t.pontos[1][1]) > folha.altura * 0.5);
  const xMax = sep ? sep.pontos[0][0] : folha.largura;
  const horizontais = folha.tracos.filter((t) => t.pontos.length === 2 && Math.abs(t.pontos[0][1] - t.pontos[1][1]) < 1 && Math.abs(t.pontos[0][0] - t.pontos[1][0]) > folha.largura * 0.85).map((t) => t.pontos[0][1]);
  const titulos = folha.textos
    .filter((t) => t.x < xMax && t.texto === t.texto.toLocaleUpperCase("pt-BR") && /^(SE[CÇ][AÃ]O|PERFIL|ELEVA[CÇ][AÃ]O|CORTE|DETALHE|VISTA)\b/.test(t.texto))
    .sort((a, b) => a.y - b.y);
  const outros = folha.textos.filter((t) => t.x < xMax && t.texto === t.texto.toLocaleUpperCase("pt-BR") && /^(PLANTA|IMPLANTA|SITUA)/.test(t.texto));
  const vistas: Vista[] = [];
  for (const t of titulos) {
    if (vistas.some((v) => Math.abs(v.y0 - (t.y - t.altura)) < 3)) continue;
    const y0 = t.y - t.altura;
    const proximos = [...titulos, ...outros].filter((o) => o.y - o.altura > y0 + 3).map((o) => o.y - o.altura);
    const y1 = Math.min(folha.altura, ...proximos, ...horizontais.filter((y) => y > y0 + 3));
    // "ELEVAÇÃO LONGITUDINAL / ESQUEMA": o nome da vista é a primeira parte.
    vistas.push({ titulo: t.texto.split(/\s+[/|]\s+/)[0].trim(), x0: 0, y0, x1: xMax, y1 });
  }
  return vistas;
}
export const naVista = (p: P, vistas: Vista[]) => vistas.find((v) => p[0] >= v.x0 && p[0] <= v.x1 && p[1] >= v.y0 && p[1] <= v.y1);

/** Barra de escala gráfica ("0 … 5 m"): região a ignorar. */
export function barrasDeEscala(folha: FolhaPdf): Caixa[] {
  const zeros = folha.textos.filter((t) => t.texto === "0");
  const r: Caixa[] = [];
  for (const z of zeros) {
    const fim = folha.textos.find((t) => t !== z && Math.abs(t.y - z.y) < 1.5 && t.x > z.x && /^\d+(?:[.,]\d+)?\s*m$/.test(t.texto));
    if (fim) r.push({ x0: z.x - 8, y0: z.y - z.altura, x1: fim.x + fim.largura / 2 + 8, y1: z.y + z.altura * 2.5 });
  }
  // Sem o "0" (escaneada, o zero pequeno some na leitura do texto): o rótulo "N m" com a barra logo abaixo,
  // terminando sob o rótulo e começando à esquerda dele.
  for (const t of folha.textos) {
    if (!/^\d{1,3}\s*m$/.test(t.texto) || Math.abs(t.angulo) > 2 || r.some((c) => t.x >= c.x0 && t.x <= c.x1 && t.y >= c.y0 && t.y <= c.y1)) continue;
    const barra = folha.tracos.find((tr) => {
      if (tr.pontos.length !== 2) return false;
      const [a, b] = tr.pontos;
      if (Math.abs(a[1] - b[1]) > 0.5) return false;
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]);
      return a[1] > t.y && a[1] - t.y <= t.altura * 2.5 && Math.abs(x1 - t.x) <= Math.max(10, t.largura) && x1 - x0 >= 15;
    });
    if (!barra) continue;
    const x0 = Math.min(barra.pontos[0][0], barra.pontos[1][0]);
    r.push({ x0: x0 - 12, y0: t.y - t.altura, x1: t.x + t.largura / 2 + 8, y1: barra.pontos[0][1] + t.altura * 1.5 });
  }
  return r;
}

export type EntradaLevantamento = {
  folha: FolhaPdf; ptPorMetro: number; legenda: Legenda; vistas: Vista[];
  /** Traços e textos que a leitura da edificação já usou. */
  usados: Set<number>; textosUsados: Set<number>;
};

export function levantar(e: EntradaLevantamento): Levantamento {
  const { folha, ptPorMetro: s, legenda, vistas } = e;
  const M = (p: P): P => [r3(p[0] / s), r3(p[1] / s)];
  const usados = new Set(e.usados);
  const textosUsados = new Set(e.textosUsados);
  const barras = barrasDeEscala(folha);
  const moldura = (t: Traco) => ehMoldura(t, folha);
  const naBarra = (t: Traco) => barras.some((b) => t.pontos.every((p) => dentroDaCaixa(p, b)));
  const livres = folha.tracos.filter((t) => !usados.has(t.id) && !moldura(t) && !naBarra(t));
  const vistaDe = (t: Traco) => naVista(centro(t.pontos), vistas);
  const etiquetas = folha.textos.filter((t) => !textosUsados.has(t.id) && ETIQUETA.test(t.texto) && Math.abs(t.angulo) < 3);
  const avisos: string[] = [];
  const pendencias: PendenciaLev[] = [];

  // ------------------------------------------------------------ símbolos
  type Grupo = { tracos: Traco[]; c: Caixa; principal: Traco };
  const pequenos = livres.filter((t) => fechadoDe(t) && (() => { const c = caixaDe(t.pontos); const m = Math.max(c.x1 - c.x0, c.y1 - c.y0); return m <= SIMBOLO_MAX && m >= 3; })())
    .sort((a, b) => { const ca = caixaDe(a.pontos), cb = caixaDe(b.pontos); return (cb.x1 - cb.x0) * (cb.y1 - cb.y0) - (ca.x1 - ca.x0) * (ca.y1 - ca.y0); });
  const grupos: Grupo[] = [];
  for (const t of pequenos) {
    const c = caixaDe(t.pontos);
    const g = grupos.find((q) => dentroDaCaixa([c.x0, c.y0], q.c, 1) && dentroDaCaixa([c.x1, c.y1], q.c, 1));
    if (g) g.tracos.push(t); else grupos.push({ tracos: [t], c, principal: t });
  }
  for (const t of livres) {
    if (fechadoDe(t) || t.pontos.length > 3) continue;
    const g = grupos.find((q) => t.pontos.every((p) => dentroDaCaixa(p, q.c, 1.5)));
    if (g) g.tracos.push(t);
  }
  type Sim = SimboloLev & { caixa: Caixa };
  const simbolos: Sim[] = [];
  for (const g of grupos) {
    const w = g.c.x1 - g.c.x0, h = g.c.y1 - g.c.y0;
    const forma: Forma = g.principal.curvo ? "circulo" : Math.max(w, h) / Math.max(1e-6, Math.min(w, h)) < 1.25 ? "quadrado" : "retangulo";
    const internos = g.tracos.filter((t) => t !== g.principal);
    const linhas = internos.filter((t) => !fechadoDe(t) && t.pontos.length === 2);
    const diag = linhas.filter((t) => { const [a, b] = t.pontos; return Math.abs(Math.abs(b[0] - a[0]) - Math.abs(b[1] - a[1])) < Math.max(w, h) * 0.15; });
    const orto = linhas.filter((t) => { const [a, b] = t.pontos; return Math.abs(b[0] - a[0]) < 0.5 || Math.abs(b[1] - a[1]) < 0.5; });
    const ponto = internos.some((t) => fechadoDe(t) && t.preenchimento && (() => { const c = caixaDe(t.pontos); return Math.max(c.x1 - c.x0, c.y1 - c.y0) < Math.max(w, h) * 0.45; })());
    const marca: Marca | undefined = diag.length >= 2 ? "x" : orto.length >= 2 ? "cruz" : ponto ? "ponto" : undefined;
    const nomeForma = `${{ circulo: "Círculo", quadrado: "Quadrado", retangulo: "Retângulo" }[forma]}${marca ? ` com ${marca === "x" ? "X" : marca}` : ""}`;
    simbolos.push({
      id: "", forma, marca, nomeForma, centro: [(g.c.x0 + g.c.x1) / 2, (g.c.y0 + g.c.y1) / 2], largura: w, altura: h,
      vista: vistaDe(g.principal)?.titulo, tracos: g.tracos.map((t) => t.id), caixa: g.c,
    });
  }
  // Etiquetas: a mais próxima de cada símbolo (no máximo uma para cada).
  const pares: { si: number; ti: number; d: number }[] = [];
  simbolos.forEach((sm, si) => etiquetas.forEach((t, ti) => {
    const d = distCaixa([t.x, t.y], sm.caixa);
    if (d <= Math.max(22, 1.5 * Math.max(sm.largura, sm.altura))) pares.push({ si, ti, d });
  }));
  const tagDoSimbolo = new Map<number, TextoPdf>();
  const tagUsada = new Set<number>();
  for (const p of pares.sort((a, b) => a.d - b.d)) {
    if (tagDoSimbolo.has(p.si) || tagUsada.has(p.ti)) continue;
    tagDoSimbolo.set(p.si, etiquetas[p.ti]); tagUsada.add(p.ti);
  }
  simbolos.forEach((sm, i) => { const t = tagDoSimbolo.get(i); if (t) { sm.etiqueta = t.texto; sm.textoId = t.id; } });
  // Nas vistas auxiliares, só contam as peças identificadas por etiqueta (apoios, pilares); o resto é desenho da vista.
  for (let i = simbolos.length - 1; i >= 0; i--) if (simbolos[i].vista && !simbolos[i].etiqueta) simbolos.splice(i, 1);
  simbolos.sort((a, b) => a.centro[1] - b.centro[1] || a.centro[0] - b.centro[0]).forEach((sm, i) => { sm.id = `s${i + 1}`; });
  // Significado: etiqueta da legenda; senão, a convenção da forma.
  for (const sm of simbolos) {
    const info = sm.etiqueta ? legenda.etiquetas[sm.etiqueta] : undefined;
    const conv = legenda.convencoes.filter((c) => c.padrao.forma === sm.forma && (!c.padrao.marca || c.padrao.marca === sm.marca))
      .sort((a, b) => Number(!!b.padrao.marca) - Number(!!a.padrao.marca))[0];
    const sigla = sm.etiqueta?.match(/^([A-Z]{2,3})-?\d/)?.[1];
    if (info?.descricao) { sm.descricao = info.descricao; sm.origemDescricao = info.frases.find((f) => f.includes(":")) ?? info.frases[0]; }
    else if (conv) { sm.descricao = conv.significado; sm.origemDescricao = conv.frase; }
    else if (sigla && SIGLAS[sigla]) { sm.descricao = SIGLAS[sigla]; sm.origemDescricao = `Sigla usual de projeto: ${sigla} = ${SIGLAS[sigla].toLowerCase()}`; }
    // Situação: frase da etiqueta que não seja a lista geral vence; depois a convenção da forma.
    const especifica = info?.frases.some((f) => !/^\s*[A-Z]{1,3}-?\d{0,3}\s*(?:a|e|,)/.test(f) && f !== sm.etiqueta && /substitu|manter|conserv|remov|retir|instal/i.test(f));
    sm.situacao = (especifica ? info?.situacao : undefined) ?? conv?.situacao ?? info?.situacao;
    if (conv?.situacao && info?.situacao && especifica && conv.situacao !== info.situacao) avisos.push(`${sm.etiqueta}: o símbolo (${sm.nomeForma.toLowerCase()}) indica "${conv.significado}", mas a nota diz "${info.situacao}". Foi adotada a nota.`);
    if (info?.potencia) sm.potencia = info.potencia;
    if (info?.nivel != null) { sm.nivel = info.nivel; if (legenda.terreno) sm.profundidade = r2(legenda.terreno.cota - info.nivel); }
    if (info?.pendente) sm.pendente = info.pendente;
    sm.tracos.forEach((i) => usados.add(i));
    if (sm.textoId != null) textosUsados.add(sm.textoId);
  }

  // ------------------------------------------------------------ traçados
  const limiar = 1.5;
  const linhasDestacadas = livres.filter((t) => !usados.has(t.id) && t.contorno && !t.preenchimento && !fechadoDe(t) && !t.tracejado && t.espessura >= limiar && !vistaDe(t) && luz(t.contorno) < 0.85);
  type No = { p: P; arestas: number[]; simbolo?: string };
  const nos: No[] = [];
  const noEm = (p: P): number => {
    const sm = simbolos.find((x) => !x.vista && dentroDaCaixa(p, x.caixa, 2));
    if (sm) {
      const i = nos.findIndex((n) => n.simbolo === sm.id);
      if (i >= 0) return i;
      nos.push({ p: sm.centro, arestas: [], simbolo: sm.id });
      return nos.length - 1;
    }
    const i = nos.findIndex((n) => !n.simbolo && dist(n.p, p) < 1.5);
    if (i >= 0) return i;
    nos.push({ p, arestas: [] });
    return nos.length - 1;
  };
  type Aresta = { a: number; b: number; traco: Traco };
  const arestas: Aresta[] = [];
  for (const t of linhasDestacadas) {
    for (let i = 0; i + 1 < t.pontos.length; i++) {
      // Parte o segmento nos símbolos que ele atravessa (poço no meio da rede).
      const a = t.pontos[i], b = t.pontos[i + 1];
      const L = dist(a, b);
      const meio = simbolos.filter((x) => !x.vista && distSeg(x.centro, a, b) < Math.max(x.largura, x.altura) / 2 && !dentroDaCaixa(a, x.caixa, 2) && !dentroDaCaixa(b, x.caixa, 2))
        .map((x) => ({ x, t: ((x.centro[0] - a[0]) * (b[0] - a[0]) + (x.centro[1] - a[1]) * (b[1] - a[1])) / (L * L) })).sort((p, q) => p.t - q.t);
      const ps = [a, ...meio.map((m) => m.x.centro), b];
      for (let k = 0; k + 1 < ps.length; k++) {
        const ia = noEm(ps[k]), ib = noEm(ps[k + 1]);
        if (ia === ib) continue;
        arestas.push({ a: ia, b: ib, traco: t });
        nos[ia].arestas.push(arestas.length - 1); nos[ib].arestas.push(arestas.length - 1);
      }
    }
    usados.add(t.id);
  }
  const visitada = new Set<number>();
  const cadeias: { nos: number[]; arestas: number[] }[] = [];
  const parada = (i: number) => nos[i].arestas.length !== 2 || !!nos[i].simbolo;
  for (let i = 0; i < nos.length; i++) {
    if (!parada(i)) continue;
    for (const ai of nos[i].arestas) {
      if (visitada.has(ai)) continue;
      const c = { nos: [i], arestas: [] as number[] };
      let atual = i, ar = ai;
      while (true) {
        visitada.add(ar); c.arestas.push(ar);
        const prox = arestas[ar].a === atual ? arestas[ar].b : arestas[ar].a;
        c.nos.push(prox); atual = prox;
        if (parada(atual)) break;
        const seg = nos[atual].arestas.find((x) => !visitada.has(x));
        if (seg == null) break;
        ar = seg;
      }
      cadeias.push(c);
    }
  }
  type Tr = TrechoLev & { pt: P[] };
  const trechos: Tr[] = cadeias.map((c) => {
    const pt = c.nos.map((i) => nos[i].p);
    const partes = pt.slice(1).map((p, k) => r2(dist(pt[k], p) / s));
    const tr = c.arestas.map((k) => arestas[k].traco);
    return {
      id: "", nome: "", pontos: pt.map(M), pt, comprimento: r2(partes.reduce((x, y) => x + y, 0)), partes,
      de: nos[c.nos[0]].simbolo, ate: nos[c.nos[c.nos.length - 1]].simbolo, cor: tr[0]?.contorno, espessura: r2((tr[0]?.espessura ?? 0) / s), tracos: [...new Set(tr.map((t) => t.id))],
    };
  });
  // Etiqueta de cada traçado: a mais próxima ao lado da linha, entre as que sobraram.
  const livresTag = etiquetas.filter((t) => !textosUsados.has(t.id));
  const paresT: { i: number; t: TextoPdf; d: number }[] = [];
  trechos.forEach((tr, i) => livresTag.forEach((t) => {
    const d = Math.min(...tr.pt.slice(1).map((p, k) => distSeg([t.x, t.y], tr.pt[k], p)));
    if (d <= 25) paresT.push({ i, t, d });
  }));
  const tagTr = new Map<number, TextoPdf>();
  for (const p of paresT.sort((a, b) => a.d - b.d)) if (!tagTr.has(p.i) && ![...tagTr.values()].includes(p.t)) tagTr.set(p.i, p.t);
  trechos.forEach((tr, i) => { const t = tagTr.get(i); if (t) { tr.etiqueta = t.texto; tr.textoId = t.id; textosUsados.add(t.id); } });
  const nomeSim = (id?: string) => { const x = simbolos.find((q) => q.id === id); return x ? x.etiqueta ?? x.id : undefined; };
  trechos.sort((a, b) => (a.pt[0][1] - b.pt[0][1]) || (a.pt[0][0] - b.pt[0][0]));
  trechos.forEach((tr, i) => {
    tr.id = `t${i + 1}`;
    const info = tr.etiqueta ? legenda.etiquetas[tr.etiqueta] : undefined;
    if (info?.descricao) tr.descricao = info.descricao;
    if (info?.dn) tr.dn = info.dn;
    const de = nomeSim(tr.de), ate = nomeSim(tr.ate);
    tr.nome = tr.etiqueta ?? (de && ate ? `${de} → ${ate}` : `Traçado ${i + 1}`);
    const nd = simbolos.find((q) => q.id === tr.de)?.nivel, na = simbolos.find((q) => q.id === tr.ate)?.nivel;
    if (nd != null && na != null && tr.comprimento > 0) tr.declividade = r3((nd - na) / tr.comprimento);
    const dec = legenda.trechos.find((x) => (x.de === de && x.ate === ate) || (x.de === ate && x.ate === de));
    if (dec) tr.declarado = dec.comprimento;
  });
  // Rótulos que seguem para fora da área (SAÍDA) não viram etiqueta: ficam como notas.

  // ------------------------------------------------------------ áreas
  type Ar = AreaLev & { pt: P[] };
  const areas: Ar[] = [];
  for (const t of livres) {
    if (usados.has(t.id) || t.pontos.length < 3 || (!t.preenchimento && !fechadoDe(t))) continue;
    if (t.preenchimento && luz(t.preenchimento) >= 0.985) continue;
    const c = caixaDe(t.pontos);
    if (Math.max(c.x1 - c.x0, c.y1 - c.y0) <= SIMBOLO_MAX || Math.min(c.x1 - c.x0, c.y1 - c.y0) < 3 || vistaDe(t)) continue;
    const pt = t.pontos.length > 3 && dist(t.pontos[0], t.pontos[t.pontos.length - 1]) < 1 ? t.pontos.slice(0, -1) : t.pontos;
    const igual = areas.find((a) => a.pt.length === pt.length && a.pt.every((q) => pt.some((r) => dist(q, r) < 1)));
    if (igual) { igual.tracos.push(t.id); usados.add(t.id); continue; }
    const contorno = pt.map(M);
    areas.push({ id: "", nome: "", area: r2(areaPoligono(contorno)), perimetro: r2(perimetro(contorno)), contorno, contem: [], liquida: 0, cor: t.preenchimento, tracos: [t.id], textoIds: [], pt });
    usados.add(t.id);
  }
  areas.sort((a, b) => b.area - a.area).forEach((a, i) => { a.id = `a${i + 1}`; });
  for (const a of areas) {
    const pai = areas.filter((b) => b !== a && b.area > a.area && a.pt.every((q) => dentroDoPoligono(q, b.pt) || b.pt.some((r) => dist(q, r) < 1)))
      .sort((x, y) => x.area - y.area)[0];
    if (pai) { a.dentro = pai.id; pai.contem.push(a.id); }
  }
  const menorAreaEm = (p: P) => areas.filter((a) => dentroDoPoligono(p, a.pt)).sort((x, y) => x.area - y.area)[0];
  for (const t of folha.textos) {
    if (textosUsados.has(t.id) || Math.abs(t.angulo) > 3) continue;
    const a = menorAreaEm([t.x, t.y]);
    if (!a) continue;
    if (ETIQUETA.test(t.texto) && !a.etiqueta) { a.etiqueta = t.texto; a.textoIds.push(t.id); textosUsados.add(t.id); }
    else if (/^[A-ZÀ-Ú][A-ZÀ-Ú /-]{3,30}$/.test(t.texto) && !a.nome && !trechos.some((tr) => tr.pt.slice(1).some((p, k) => distSeg([t.x, t.y], tr.pt[k], p) < 25))) { a.nome = t.texto.charAt(0) + t.texto.slice(1).toLocaleLowerCase("pt-BR"); a.textoIds.push(t.id); textosUsados.add(t.id); }
  }
  for (const a of areas) {
    const info = a.etiqueta ? legenda.etiquetas[a.etiqueta] : undefined;
    if (info?.descricao) a.descricao = info.descricao;
    // Nota com as duas medidas da área ("Pátio impermeável: 36,00 × 20,00 m") dá o nome a ela.
    const c = caixaDe(a.contorno);
    const [lx, ly] = [c.x1 - c.x0, c.y1 - c.y0].sort((x, y) => y - x);
    const nota = !a.etiqueta && !a.nome ? legenda.dados.find((d) => d.unidade === "m" && d.valores.length === 2 && Math.abs(Math.max(...d.valores) - lx) <= lx * 0.02 && Math.abs(Math.min(...d.valores) - ly) <= ly * 0.02) : undefined;
    if (nota) { a.nome = nota.rotulo; a.descricao ??= `${nota.valores.map((v) => fmt(v)).join(" × ")} m na nota`; }
    a.nome = a.etiqueta ? `${a.etiqueta}${a.nome ? ` · ${a.nome}` : ""}` : a.nome || `Área ${a.id.slice(1)}`;
    a.liquida = r2(a.area - a.contem.reduce((s2, id) => s2 + (areas.find((b) => b.id === id)?.area ?? 0), 0));
  }
  // Traçado sem etiqueta que corre sobre a borda de uma área: diz qual (guarda-corpo, meio-fio, muro).
  for (const tr of trechos) {
    if (tr.descricao) continue;
    const a = areas.find((x) => tr.pt.every((p) => x.pt.some((q, k) => distSeg(p, q, x.pt[(k + 1) % x.pt.length]) < 1.5)));
    if (a) tr.descricao = `na borda de ${a.nome}`;
  }

  // ------------------------------------------------------------ camadas (seção tipo)
  const principal = areas.filter((a) => !a.dentro).sort((a, b) => b.area - a.area)[0];
  const camadas: CamadaLev[] = principal ? legenda.camadas.map((c) => ({ nome: c.nome, espessura: c.espessura, area: principal.liquida, volume: r2(principal.liquida * c.espessura), areaId: principal.id, frase: c.frase })) : [];

  // ------------------------------------------------------------ resumo
  const resumo: LinhaResumo[] = [];
  const raiz = areas.filter((a) => !a.dentro);
  for (const a of [...raiz, ...areas.filter((x) => x.dentro)]) {
    if (a.contem.length) {
      const filhas = a.contem.map((id) => areas.find((b) => b.id === id)!);
      resumo.push({ grupo: "Áreas", descricao: `${a.nome}: total`, quantidade: a.area, unidade: "m²", criterio: "Contorno externo, como desenhado", ids: [a.id] });
      resumo.push({ grupo: "Áreas", descricao: `${a.nome}: sem ${filhas.map((f) => f.etiqueta ?? f.nome).join(" e ")}`, quantidade: a.liquida, unidade: "m²", criterio: `${fmt(a.area)} − ${filhas.map((f) => fmt(f.area)).join(" − ")} (áreas desenhadas dentro dela)`, ids: [a.id] });
    } else resumo.push({ grupo: "Áreas", descricao: `${a.nome}${a.descricao ? ` (${a.descricao})` : ""}`, quantidade: a.area, unidade: "m²", criterio: "Contorno fechado, como desenhado", ids: [a.id] });
  }
  for (const c of camadas) resumo.push({ grupo: "Camadas", descricao: `${c.nome}, ${fmt(c.espessura)} m`, quantidade: c.volume, unidade: "m³", criterio: `Área em planta ${fmt(c.area)} m² × espessura ${fmt(c.espessura)} m (a seção só dá a espessura; a geometria dela não é somada)`, ids: [c.areaId] });
  if (trechos.length) {
    for (const tr of trechos) resumo.push({ grupo: "Traçados", descricao: `${tr.nome}${tr.descricao ? ` (${tr.descricao})` : ""}`, quantidade: tr.comprimento, unidade: "m",
      criterio: `${tr.partes.length > 1 ? `${tr.partes.map((p) => fmt(p)).join(" + ")} m` : "Medido"} pelo eixo${tr.de || tr.ate ? ", de centro a centro dos símbolos" : ""}${tr.declarado != null ? `; nota da prancha: ${fmt(tr.declarado)} m` : ""}`, ids: [tr.id] });
    if (trechos.length > 1) resumo.push({ grupo: "Traçados", descricao: "Total dos traçados", quantidade: r2(trechos.reduce((x, t) => x + t.comprimento, 0)), unidade: "m", criterio: "Soma dos eixos", ids: trechos.map((t) => t.id) });
    for (const tr of trechos) if (tr.declividade != null) resumo.push({ grupo: "Rede", descricao: `Declividade ${tr.nome}`, quantidade: r2(tr.declividade * 100), unidade: "%", criterio: `(${fmt(simbolos.find((q) => q.id === tr.de)!.nivel!)} − ${fmt(simbolos.find((q) => q.id === tr.ate)!.nivel!)}) ÷ ${fmt(tr.comprimento)} m`, ids: [tr.id] });
  }
  for (const sm of simbolos) if (sm.profundidade != null) resumo.push({ grupo: "Rede", descricao: `Profundidade ${sm.etiqueta ?? sm.id}`, quantidade: sm.profundidade, unidade: "m", criterio: `Terreno ${fmt(legenda.terreno!.cota)} − fundo ${fmt(sm.nivel!)}`, ids: [sm.id] });
  // Símbolos agrupados pelo significado e pela situação.
  const grupoSim = new Map<string, Sim[]>();
  for (const sm of simbolos) {
    const k = `${sm.descricao ?? sm.nomeForma}|${sm.situacao ?? ""}|${sm.vista ?? ""}`;
    grupoSim.set(k, [...(grupoSim.get(k) ?? []), sm]);
  }
  const rotSit: Record<SituacaoLida, string> = { executar: "a executar", existente: "existente, mantido", remover: "a remover", substituir: "a substituir" };
  for (const [k, lista] of grupoSim) {
    const [desc, sit, vista] = k.split("|") as [string, SituacaoLida | "", string];
    const etq = lista.map((x) => x.etiqueta).filter(Boolean);
    resumo.push({ grupo: "Peças", descricao: `${desc.charAt(0).toUpperCase()}${desc.slice(1)}${sit ? ` (${rotSit[sit]})` : ""}${vista ? ` · na ${vista.toLowerCase()}` : ""}`, quantidade: lista.length, unidade: "un",
      criterio: `${lista[0].nomeForma} contado${lista.length > 1 ? "s" : ""} na planta${etq.length ? `: ${etq.join(", ")}` : ""}`, ids: lista.map((x) => x.id) });
  }
  const trocar = simbolos.filter((x) => x.situacao === "substituir"), tirar = simbolos.filter((x) => x.situacao === "remover"), mantidos = simbolos.filter((x) => x.situacao === "existente");
  if (trocar.length || tirar.length) {
    resumo.push({ grupo: "Intervenção", descricao: "Retiradas", quantidade: trocar.length + tirar.length, unidade: "un", criterio: `Uma por peça a substituir ou remover: ${[...trocar, ...tirar].map((x) => x.etiqueta ?? x.id).join(", ")}`, ids: [...trocar, ...tirar].map((x) => x.id) });
    resumo.push({ grupo: "Intervenção", descricao: "Instalações", quantidade: trocar.length + simbolos.filter((x) => x.situacao === "executar").length, unidade: "un", criterio: `Uma por peça a substituir ou nova${mantidos.length ? `; as ${mantidos.length} mantidas (${mantidos.map((x) => x.etiqueta ?? x.id).join(", ")}) ficam fora da compra` : ""}`, ids: trocar.map((x) => x.id) });
    const pot = trocar.filter((x) => x.potencia);
    if (pot.length) resumo.push({ grupo: "Intervenção", descricao: "Potência das peças novas", quantidade: pot.reduce((x, y) => x + y.potencia!, 0), unidade: "W", criterio: `${pot.length} × ${fmt(pot[0].potencia!, 0)} W`, ids: pot.map((x) => x.id) });
  }

  // ------------------------------------------------------------ pendências
  for (const sm of simbolos) if (sm.pendente) pendencias.push({ id: `pl-${sm.id}`, campo: `Especificação de ${sm.etiqueta ?? sm.nomeForma.toLowerCase()}`, alvo: `${sm.etiqueta ?? sm.id} (1 ocorrência)`, afeta: "Material, composição e preço", comoCompletar: `A prancha diz: "${sm.pendente}" Fica como referência, sem material e sem preço, até receber a especificação.`, elementos: [sm.id] });
  const semSentido = simbolos.filter((x) => !x.descricao && !x.vista);
  if (semSentido.length) pendencias.push({ id: "pl-simbolos", campo: "Significado dos símbolos", alvo: `${semSentido.length} símbolo(s): ${[...new Set(semSentido.map((x) => x.nomeForma.toLowerCase()))].join(", ")}`, afeta: "Qual serviço cada símbolo representa", comoCompletar: "A legenda não explica esses símbolos. Escolha o item do catálogo na conferência ou deixe como referência.", elementos: semSentido.map((x) => x.id) });
  const rede = trechos.filter((t) => t.de || t.ate);
  if (rede.length && rede.some((t) => t.declividade == null)) {
    pendencias.push({ id: "pl-vala", campo: "Profundidade e seção da vala", alvo: `${rede.length} trecho(s) da rede`, afeta: "Escavação, reaterro e escoramento da vala",
      comoCompletar: `${legenda.ausencias.length ? `A prancha avisa: "${legenda.ausencias.join(" ")}" ` : "A prancha não traz perfil nem níveis. "}O comprimento fica valendo; o volume de escavação espera a profundidade e a largura de cada trecho.`, elementos: rede.map((t) => t.id) });
  } else if (legenda.ausencias.length) pendencias.push({ id: "pl-ausente", campo: "Informação ausente", alvo: "Prancha", afeta: "Itens que dependem dela", comoCompletar: `A prancha avisa: "${legenda.ausencias.join(" ")}"`, elementos: [] });
  for (const tr of trechos) if (tr.declarado != null && Math.abs(tr.declarado - tr.comprimento) > Math.max(0.05, tr.declarado * 0.02)) avisos.push(`${tr.nome}: medido ${fmt(tr.comprimento)} m; a nota diz ${fmt(tr.declarado)} m.`);

  return {
    areas: areas.map(({ pt: _pt, ...a }) => a), trechos: trechos.map(({ pt: _pt, ...t }) => t),
    simbolos: simbolos.map(({ caixa: _c, ...x }) => ({ ...x, centro: M(x.centro), largura: r2(x.largura / s), altura: r2(x.altura / s) })),
    camadas, vistas: vistas.map((v) => v.titulo), resumo, pendencias, avisos,
    tracosUsados: [...usados].filter((i) => !e.usados.has(i)), textosUsados: [...textosUsados].filter((i) => !e.textosUsados.has(i)),
  };
}
