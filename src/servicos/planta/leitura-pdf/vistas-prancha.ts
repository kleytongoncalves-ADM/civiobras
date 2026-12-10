/**
 * Vistas de uma prancha real (Revit, ArchiCAD, AutoCAD em layout): cada desenho tem um título com a escala logo
 * abaixo ("PLANTA BAIXA" / "1 : 50"), quase sempre embaixo e à esquerda do desenho. Uma prancha pode ter várias
 * plantas do mesmo pavimento (layout, demolir e construir, elétrica), cortes, detalhes e perspectivas.
 * Aqui os traços são agrupados por desenho e cada desenho recebe o seu título; a leitura usa só a planta principal,
 * e as outras plantas do mesmo pavimento servem de referência (ex.: o que demolir e o que construir).
 * Não conhece nenhuma prancha: só a convenção do título com escala e a ligação entre os traços de um mesmo desenho.
 */
import type { FolhaPdf, P, TextoPdf, Traco } from "./extrair";

export type Caixa = { x0: number; y0: number; x1: number; y1: number };
export type TipoVista = "planta" | "reforma" | "instalacoes" | "auxiliar";
export type VistaPrancha = {
  titulo: string; escala: number | null; tipo: TipoVista; caixa: Caixa;
  /** Ids dos traços do desenho. */
  tracos: number[];
  /** Id do texto do título e da escala. */
  textos: number[];
};
export type VistasDaPrancha = {
  vistas: VistaPrancha[];
  /** Índice da planta lida (null: a folha só tem cortes, detalhes ou perspectivas). */
  principal: number | null;
  /** Vista de cada traço (ausente: fora de qualquer desenho, como carimbo, moldura e tabelas). */
  vistaDoTraco: Map<number, number>;
};

const ESCALA = /^1\s*[:/]\s*(\d{1,4})$/;
const AUXILIAR = /^(corte|se[cç][aã]o|perfil|eleva[cç][aã]o|fachada|detalhe|vista|perspectiva|isom[eé]tric|ilumina[cç][aã]o|luminot|axonom|3d\b)/i;
const REFORMA = /demoli|demolir|constru|reforma|remo[cç]/i;
const INSTALACOES = /el[eé]tric|hidr[aá]ul|sanit[aá]r|esgoto|[aá]gua|g[aá]s\b|inc[eê]ndio|spda|forro|cobertura|telhado|estrutur|funda[cç]|pagina[cç]|piso\b|lumin|climatiz|ar[- ]condicionado|l[oó]gica|dados|cftv|tomadas/i;
const NAO_TITULO = /^(projeto|arquitet|eng\.?|engenh|data|folha|escala|prancha|desenho|respons|revis|cliente|obra|endere)/i;

const esquerda = (t: TextoPdf) => t.x - t.largura / 2;
const caixaDe = (ps: P[]): Caixa => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of ps) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1 };
};
const unir = (a: Caixa, b: Caixa): Caixa => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
export const dentroDaCaixa = (p: P, c: Caixa, m = 0) => p[0] >= c.x0 - m && p[0] <= c.x1 + m && p[1] >= c.y0 - m && p[1] <= c.y1 + m;

export function tipoDaVista(titulo: string): TipoVista {
  const s = titulo.trim();
  if (AUXILIAR.test(s)) return "auxiliar";
  if (REFORMA.test(s)) return "reforma";
  if (INSTALACOES.test(s)) return "instalacoes";
  return "planta";
}

/** Títulos de vista: texto com letras e, logo abaixo, a escala sozinha ("1 : 50"). */
export function titulosDeVista(textos: TextoPdf[]): { titulo: TextoPdf; escala: TextoPdf; valor: number }[] {
  const r: { titulo: TextoPdf; escala: TextoPdf; valor: number }[] = [];
  for (const e of textos) {
    const m = e.texto.trim().match(ESCALA);
    if (!m || Math.abs(e.angulo) > 2) continue;
    const cand = textos.filter((t) => t !== e && Math.abs(t.angulo) <= 2 && /\p{L}{2}/u.test(t.texto) && !NAO_TITULO.test(t.texto.trim())
      && t.altura >= e.altura * 0.8 && e.y - t.y > e.altura * 0.4 && e.y - t.y <= Math.max(e.altura, t.altura) * 3
      && esquerda(t) >= esquerda(e) - Math.max(30, e.altura * 2) && esquerda(t) <= esquerda(e) + Math.max(80, e.largura * 4))
      .sort((a, b) => (e.y - a.y) - (e.y - b.y));
    if (cand[0]) r.push({ titulo: cand[0], escala: e, valor: Number(m[1]) });
  }
  return r;
}

/**
 * Agrupa os traços da folha por desenho (traços que se tocam, numa grade fina) e dá a cada desenho o título
 * mais próximo abaixo dele. Devolve null quando a folha não tem títulos com escala (a leitura segue como antes).
 */
export function vistasDaPrancha(folha: FolhaPdf, excluir: (t: Traco) => boolean = () => false): VistasDaPrancha | null {
  const titulos = titulosDeVista(folha.textos);
  if (!titulos.length) return null;
  const g = 3;
  const W = Math.ceil(folha.largura / g) + 2, H = Math.ceil(folha.altura / g) + 2;
  // União de células: cada célula ocupada guarda o grupo (traço) que a ocupou primeiro.
  const dono = new Int32Array(W * H).fill(-1);
  const pai: number[] = [];
  const raiz = (i: number): number => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  const juntar = (a: number, b: number) => { const ra = raiz(a), rb = raiz(b); if (ra !== rb) pai[ra] = rb; };
  // Só os traços do próprio desenho ligam um desenho ao outro: a pena fina das anotações (bolhas de corte, chamadas)
  // e as máscaras brancas encostam nos desenhos vizinhos e entram depois, pela caixa do desenho.
  const penas = folha.tracos.filter((t) => t.contorno && t.espessura > 0).map((t) => t.espessura).sort((a, b) => a - b);
  const penaMediana = penas.length ? penas[penas.length >> 1] : 0;
  const branco = (c?: string) => !!c && /^#f[a-f0-9]f[a-f0-9]f[a-f0-9]$/i.test(c);
  const nucleo = (t: Traco) => {
    if (!t.preenchimento) return t.espessura >= penaMediana * 0.9;
    // Preenchimento pequeno (seta, triângulo de bolha) é anotação.
    const c = caixaDe(t.pontos);
    return !branco(t.preenchimento) && Math.hypot(c.x1 - c.x0, c.y1 - c.y0) >= 25;
  };
  const todos = folha.tracos.filter((t) => !excluir(t));
  const tracos = todos.filter(nucleo);
  const indice = new Map<number, number>();
  tracos.forEach((t, k) => { pai.push(k); indice.set(t.id, k); });
  const marcar = (k: number, x: number, y: number) => {
    const i = Math.floor(x / g) + 1, j = Math.floor(y / g) + 1;
    if (i < 0 || j < 0 || i >= W || j >= H) return;
    const c = j * W + i;
    if (dono[c] < 0) dono[c] = k; else juntar(k, dono[c]);
  };
  tracos.forEach((t, k) => {
    const ps = t.pontos;
    const cx = caixaDe(ps);
    // Área preenchida pequena entra inteira; a grande, só pelo contorno.
    if (t.preenchimento && (cx.x1 - cx.x0) * (cx.y1 - cx.y0) < 36 * g * g) {
      for (let y = cx.y0; y <= cx.y1 + 1e-6; y += g) for (let x = cx.x0; x <= cx.x1 + 1e-6; x += g) marcar(k, x, y);
    }
    const n = t.fechado ? ps.length : ps.length - 1;
    for (let s = 0; s < n; s++) {
      const a = ps[s], b = ps[(s + 1) % ps.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const passos = Math.max(1, Math.ceil(L / (g * 0.7)));
      for (let q = 0; q <= passos; q++) marcar(k, a[0] + ((b[0] - a[0]) * q) / passos, a[1] + ((b[1] - a[1]) * q) / passos);
    }
  });
  // Grupos e suas caixas.
  const grupos = new Map<number, { caixa: Caixa; tracos: number[] }>();
  tracos.forEach((t, k) => {
    const r = raiz(k);
    const c = caixaDe(t.pontos);
    const gr = grupos.get(r);
    if (gr) { gr.caixa = unir(gr.caixa, c); gr.tracos.push(t.id); } else grupos.set(r, { caixa: c, tracos: [t.id] });
  });
  // Traços de anotação: cada um é um grupo próprio, ligado depois pela caixa do desenho.
  for (const t of todos) if (!nucleo(t)) grupos.set(-1 - t.id, { caixa: caixaDe(t.pontos), tracos: [t.id] });
  const lista = [...grupos.values()];
  const tamanho = (c: Caixa) => Math.hypot(c.x1 - c.x0, c.y1 - c.y0);
  // Imagens (cortes e perspectivas renderizados) também são desenhos.
  for (const im of folha.imagens) {
    const c = { x0: im.x, y0: im.y, x1: im.x + im.largura, y1: im.y + im.altura };
    if (im.largura * im.altura > folha.largura * folha.altura * 0.6) continue;
    lista.push({ caixa: c, tracos: [], imagem: true } as (typeof lista)[number]);
  }
  const caixaDoId = new Map(folha.tracos.map((t) => [t.id, caixaDe(t.pontos)]));
  const brutos = lista.filter((x) => tamanho(x.caixa) >= 60 && ((x as { imagem?: boolean }).imagem || (x.tracos.length >= 8 && x.tracos.every((id) => indice.has(id)))));
  // Dois desenhos encostados (a linha de um corte que toca a planta de baixo) viram um grupo só: com mais de um
  // título junto do grupo, ele é dividido na faixa com menos traços entre os títulos.
  const titulosDe = (c: Caixa) => titulos.filter((t) => t.titulo.y >= c.y0 && t.titulo.y - c.y1 <= 160 && esquerda(t.titulo) <= c.x1 && esquerda(t.titulo) >= c.x0 - 200);
  const dividir = (gr: { caixa: Caixa; tracos: number[] }, prof = 0): { caixa: Caixa; tracos: number[] }[] => {
    const ts = titulosDe(gr.caixa);
    if (ts.length < 2 || prof > 6 || gr.tracos.length < 2) return [gr];
    const cx = gr.tracos.map((id) => caixaDoId.get(id)!);
    const corte = (eixo: "y" | "x", lo: number, hi: number) => {
      let melhor: { v: number; n: number } | null = null;
      for (let v = lo; v <= hi; v += 1.5) {
        let n = 0;
        for (const c of cx) if ((eixo === "y" ? c.y0 < v && c.y1 > v : c.x0 < v && c.x1 > v)) n++;
        if (!melhor || n < melhor.n) melhor = { v, n };
      }
      return melhor;
    };
    const porY = [...ts].sort((a, b) => a.titulo.y - b.titulo.y);
    const opcoes: { eixo: "y" | "x"; v: number; n: number }[] = [];
    for (let i = 0; i + 1 < porY.length; i++) {
      const a = porY[i].titulo, b = porY[i + 1].titulo;
      if (b.y - a.y > 80) { const m = corte("y", a.y + a.altura, b.y - b.altura * 2); if (m) opcoes.push({ eixo: "y", ...m }); }
    }
    const porX = [...ts].sort((a, b) => esquerda(a.titulo) - esquerda(b.titulo));
    for (let i = 0; i + 1 < porX.length; i++) {
      const a = porX[i].titulo, b = porX[i + 1].titulo;
      if (esquerda(b) - esquerda(a) > 120 && Math.abs(b.y - a.y) < 200) { const m = corte("x", esquerda(a) + 60, esquerda(b) - 4); if (m) opcoes.push({ eixo: "x", ...m }); }
    }
    const melhor = opcoes.sort((a, b) => a.n - b.n)[0];
    if (!melhor) return [gr];
    const lados: [number[], number[]] = [[], []];
    gr.tracos.forEach((id, k) => { const c = cx[k]; const m = melhor.eixo === "y" ? (c.y0 + c.y1) / 2 : (c.x0 + c.x1) / 2; lados[m < melhor.v ? 0 : 1].push(id); });
    if (!lados[0].length || !lados[1].length) return [gr];
    return lados.flatMap((ids) => dividir({ caixa: ids.map((id) => caixaDoId.get(id)!).reduce(unir), tracos: ids }, prof + 1));
  };
  const grandes = brutos.flatMap((gr) => dividir(gr));
  // Cada desenho grande vai para o título logo abaixo dele (embaixo à esquerda, como de costume).
  const doTitulo = new Map<number, Caixa>();
  const membros = new Map<number, typeof lista>();
  for (const gr of grandes) {
    const c = gr.caixa;
    let melhor = -1, nota = Infinity;
    titulos.forEach((t, i) => {
      const ty = t.titulo.y, tx = esquerda(t.titulo);
      if (ty < (c.y0 + c.y1) / 2 || ty - c.y1 > 160 || tx > c.x1 || tx < c.x0 - 200) return;
      const n = Math.abs(tx - c.x0) + Math.max(0, ty - c.y1) * 2;
      if (n < nota) { nota = n; melhor = i; }
    });
    if (melhor < 0) continue;
    doTitulo.set(melhor, doTitulo.has(melhor) ? unir(doTitulo.get(melhor)!, c) : c);
    membros.set(melhor, [...(membros.get(melhor) ?? []), gr]);
  }
  // Peças soltas dentro da caixa de um desenho (móveis, símbolos, cotas) fazem parte dele.
  const atribuido = new Set(grandes.filter((gr) => [...membros.values()].some((m) => m.includes(gr))));
  const dividido = new Set(brutos);
  for (const gr of lista) {
    if (atribuido.has(gr) || dividido.has(gr)) continue;
    const centro: P = [(gr.caixa.x0 + gr.caixa.x1) / 2, (gr.caixa.y0 + gr.caixa.y1) / 2];
    const alvo = [...doTitulo.entries()].filter(([, c]) => dentroDaCaixa(centro, c, 12))
      .sort((a, b) => (a[1].x1 - a[1].x0) * (a[1].y1 - a[1].y0) - (b[1].x1 - b[1].x0) * (b[1].y1 - b[1].y0))[0];
    if (alvo) membros.get(alvo[0])!.push(gr);
  }
  const vistas: VistaPrancha[] = [];
  const vistaDoTraco = new Map<number, number>();
  for (const [i, ms] of [...membros.entries()].sort((a, b) => a[0] - b[0])) {
    const t = titulos[i];
    const caixa = ms.reduce((c, m) => unir(c, m.caixa), ms[0].caixa);
    if (!ms.some((m) => m.tracos.length)) { vistas.push({ titulo: t.titulo.texto.trim(), escala: t.valor, tipo: tipoDaVista(t.titulo.texto), caixa, tracos: [], textos: [t.titulo.id, t.escala.id] }); continue; }
    const idx = vistas.length;
    const ids = ms.flatMap((m) => m.tracos);
    for (const id of ids) vistaDoTraco.set(id, idx);
    vistas.push({ titulo: t.titulo.texto.trim(), escala: t.valor, tipo: tipoDaVista(t.titulo.texto), caixa, tracos: ids, textos: [t.titulo.id, t.escala.id] });
  }
  if (!vistas.length) return null;
  // Planta principal: a de layout ou arquitetura; sem ela, a de reforma; sem ela, a de instalações.
  // Empate: a maior.
  const ordem: TipoVista[] = ["planta", "reforma", "instalacoes"];
  let principal: number | null = null;
  for (const tipo of ordem) {
    const cands = vistas.map((v, i) => ({ v, i })).filter((x) => x.v.tipo === tipo);
    if (!cands.length) continue;
    principal = cands.sort((a, b) => (b.v.caixa.x1 - b.v.caixa.x0) * (b.v.caixa.y1 - b.v.caixa.y0) - (a.v.caixa.x1 - a.v.caixa.x0) * (a.v.caixa.y1 - a.v.caixa.y0))[0].i;
    break;
  }
  return { vistas, principal, vistaDoTraco };
}

/** Texto pertence a uma vista: dentro da caixa dela (o título e a escala também). */
export function vistaDoTexto(t: TextoPdf, vp: VistasDaPrancha): number | null {
  const porId = vp.vistas.findIndex((v) => v.textos.includes(t.id));
  if (porId >= 0) return porId;
  const dentro = vp.vistas.map((v, i) => ({ v, i })).filter(({ v }) => dentroDaCaixa([t.x, t.y], v.caixa, 2));
  if (!dentro.length) return null;
  return dentro.sort((a, b) => (a.v.caixa.x1 - a.v.caixa.x0) * (a.v.caixa.y1 - a.v.caixa.y0) - (b.v.caixa.x1 - b.v.caixa.x0) * (b.v.caixa.y1 - b.v.caixa.y0))[0].i;
}
