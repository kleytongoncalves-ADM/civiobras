/**
 * Extração de uma folha de PDF: traços (linhas, curvas, áreas preenchidas), textos posicionados e imagens,
 * já na orientação da folha (origem no canto superior esquerdo, y para baixo, em pontos de PDF).
 * Usa a mesma biblioteca (PDF.js) no navegador e nos testes; recebe o objeto da página pronto,
 * para que este arquivo não dependa de onde a biblioteca foi carregada.
 */

export type P = [number, number];
export type Traco = {
  id: number;
  pontos: P[];
  /** Algum trecho era curva (bezier), já aproximada por pontos. */
  curvo: boolean;
  fechado: boolean;
  contorno?: string;
  preenchimento?: string;
  /** Espessura da pena em pontos (já com a escala do desenho). */
  espessura: number;
  /** Linha tracejada ou pontilhada (padrão de traço definido no PDF). */
  tracejado?: boolean;
  /** Camada do CAD gravada no PDF (conteúdo opcional), quando há. */
  camada?: string;
};
export type TextoPdf = { id: number; texto: string; x: number; y: number; largura: number; altura: number; angulo: number };
export type ImagemPdf = { x: number; y: number; largura: number; altura: number; /** Largura da imagem em pixels, quando o PDF informa. */ pixels?: number };
export type FolhaPdf = {
  numero: number; largura: number; altura: number; rotacao: number; tracos: Traco[]; textos: TextoPdf[]; imagens: ImagemPdf[];
  /** Recortes menores que a folha (janela de cada vista): o desenho acaba ali, mesmo sem linha. */
  recortes?: { x0: number; y0: number; x1: number; y1: number }[];
};

type Caixa = { x0: number; y0: number; x1: number; y1: number };
type Matriz = [number, number, number, number, number, number];
const multiplicar = (m: Matriz, n: number[]): Matriz => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const aplicar = (m: Matriz, x: number, y: number): P => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Polilinha com 5 ou mais pontos sobre um mesmo círculo, abrindo mais de 20 graus: um arco. */
export function arcoDePontos(ps: P[]): { centro: P; raio: number } | null {
  if (ps.length < 5) return null;
  const a = ps[0], b = ps[ps.length - 1], m = ps[Math.floor(ps.length / 2)];
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  const corda = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (Math.abs(d) < 1e-9 || corda < 1) return null;
  const a2 = a[0] ** 2 + a[1] ** 2, m2 = m[0] ** 2 + m[1] ** 2, b2 = b[0] ** 2 + b[1] ** 2;
  const c: P = [(a2 * (m[1] - b[1]) + m2 * (b[1] - a[1]) + b2 * (a[1] - m[1])) / d, (a2 * (b[0] - m[0]) + m2 * (a[0] - b[0]) + b2 * (m[0] - a[0])) / d];
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
  if (!(r > 0) || r > corda * 20) return null;
  for (const q of ps) if (Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - r) > Math.max(0.3, r * 0.03)) return null;
  // Pontos em sequência ao redor do centro (sem ida e volta).
  let sinal = 0;
  for (let i = 0; i + 1 < ps.length; i++) {
    const x = (ps[i][0] - c[0]) * (ps[i + 1][1] - c[1]) - (ps[i][1] - c[1]) * (ps[i + 1][0] - c[0]);
    if (Math.abs(x) < 1e-9) continue;
    if (sinal && Math.sign(x) !== sinal) return null;
    sinal = Math.sign(x);
  }
  return corda / r > 0.35 ? { centro: c, raio: r } : null;
}

/** Interface mínima da página do PDF.js usada aqui. */
export type PaginaPdfJs = {
  pageNumber: number;
  rotate: number;
  getViewport(o: { scale: number }): { width: number; height: number; transform: number[] };
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
  getTextContent(): Promise<{ items: unknown[] }>;
};

const cor = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
const cinza = (g: number) => `#${Math.round(Math.max(0, Math.min(1, g)) * 255).toString(16).padStart(2, "0").repeat(3)}`;

/** Nomes das camadas do CAD gravadas no PDF (conteúdo opcional), por id. Vazio quando o PDF não tem camadas. */
export async function camadasDoPdf(doc: { getOptionalContentConfig(): Promise<unknown> }): Promise<Record<string, string>> {
  try {
    const cfg = (await doc.getOptionalContentConfig()) as Iterable<[string, { name?: string | null }]>;
    const r: Record<string, string> = {};
    for (const [id, g] of cfg) if (g?.name) r[id] = String(g.name);
    return r;
  } catch { return {}; }
}

/** Lê traços, textos e imagens de uma página. `OPS` é a tabela de operadores do PDF.js. */
export async function extrairFolha(pagina: PaginaPdfJs, OPS: Record<string, number>, camadas?: Record<string, string>): Promise<FolhaPdf> {
  const vp = pagina.getViewport({ scale: 1 });
  const tela = vp.transform as Matriz;
  const nomes: Record<number, string> = {};
  for (const [k, v] of Object.entries(OPS)) nomes[v] = k;
  const lista = await pagina.getOperatorList();

  const tracos: Traco[] = [];
  const imagens: ImagemPdf[] = [];
  let ctm: Matriz = [1, 0, 0, 1, 0, 0];
  let preenchimento = "#000000", contorno = "#000000", pena = 1, tracejado = false;
  // Recorte em vigor (caixa na folha, já na orientação da tela). O que fica fora não aparece na folha impressa:
  // um PDF pode trazer a prancha inteira e mostrar só um pedaço dela.
  let recorte: Caixa | null = null;
  let proximoRecorte = false;
  const pilha: [Matriz, string, string, number, boolean, Caixa | null][] = [];
  // Origem de cada texto escrito e o recorte em vigor, para descartar os textos escondidos.
  const origensTexto: { x: number; y: number; recorte: Caixa }[] = [];
  let tm: Matriz = [1, 0, 0, 1, 0, 0], tlm: Matriz = [1, 0, 0, 1, 0, 0], entrelinha = 0;
  const caixaNaTela = (m: Matriz, x0: number, y0: number, x1: number, y1: number): Caixa => {
    const cs = [aplicar(m, x0, y0), aplicar(m, x1, y0), aplicar(m, x0, y1), aplicar(m, x1, y1)];
    return { x0: Math.min(...cs.map((c) => c[0])), y0: Math.min(...cs.map((c) => c[1])), x1: Math.max(...cs.map((c) => c[0])), y1: Math.max(...cs.map((c) => c[1])) };
  };
  const recortes: Caixa[] = [];
  // Camadas do CAD (conteúdo opcional marcado com /OC): pilha das marcações abertas.
  const marcas: (string | null)[] = [];
  const camadaAtual = () => { for (let k = marcas.length - 1; k >= 0; k--) if (marcas[k]) return marcas[k]!; return undefined; };
  const cortar = (c: Caixa) => {
    recorte = recorte ? { x0: Math.max(recorte.x0, c.x0), y0: Math.max(recorte.y0, c.y0), x1: Math.min(recorte.x1, c.x1), y1: Math.min(recorte.y1, c.y1) } : c;
    const r = recorte as Caixa;
    if ((r.x1 - r.x0) < vp.width * 0.98 || (r.y1 - r.y0) < vp.height * 0.98)
      if (r.x1 > r.x0 && r.y1 > r.y0 && !recortes.some((o) => Math.abs(o.x0 - r.x0) < 0.5 && Math.abs(o.y0 - r.y0) < 0.5 && Math.abs(o.x1 - r.x1) < 0.5 && Math.abs(o.y1 - r.y1) < 0.5)) recortes.push({ ...r });
  };

  for (let i = 0; i < lista.fnArray.length; i++) {
    const nome = nomes[lista.fnArray[i]];
    const a = lista.argsArray[i] as unknown[];
    switch (nome) {
      case "save": pilha.push([ctm, preenchimento, contorno, pena, tracejado, recorte]); break;
      case "restore": { const s = pilha.pop(); if (s) [ctm, preenchimento, contorno, pena, tracejado, recorte] = s; break; }
      case "paintFormXObjectBegin": {
        pilha.push([ctm, preenchimento, contorno, pena, tracejado, recorte]);
        const mt = a[0] as ArrayLike<number> | null | undefined, bb = a[1] as ArrayLike<number> | null | undefined;
        if (mt && mt.length === 6) ctm = multiplicar(ctm, Array.from(mt));
        if (bb && bb.length === 4) cortar(caixaNaTela(multiplicar(tela, ctm), bb[0], bb[1], bb[2], bb[3]));
        break;
      }
      case "paintFormXObjectEnd": { const s = pilha.pop(); if (s) [ctm, preenchimento, contorno, pena, tracejado, recorte] = s; break; }
      case "clip": case "eoClip": proximoRecorte = true; break;
      case "beginMarkedContentProps": {
        const props = a[1] as { type?: string; id?: string } | null | undefined;
        marcas.push(a[0] === "OC" && props?.id ? (camadas?.[props.id] ?? props.id) : null);
        break;
      }
      case "beginMarkedContent": marcas.push(null); break;
      case "endMarkedContent": marcas.pop(); break;
      case "beginText": tm = [1, 0, 0, 1, 0, 0]; tlm = [1, 0, 0, 1, 0, 0]; break;
      case "setTextMatrix": { const v = (Array.isArray(a[0]) || ArrayBuffer.isView(a[0]) || (a[0] && typeof a[0] === "object") ? Array.from(a[0] as ArrayLike<number>) : (a as number[])).map(Number); if (v.length === 6) { tm = v as Matriz; tlm = v as Matriz; } break; }
      case "setLeading": entrelinha = Number(a[0]) || 0; break;
      case "moveText": case "setLeadingMoveText": { if (nome === "setLeadingMoveText") entrelinha = -Number(a[1]); tlm = multiplicar(tlm, [1, 0, 0, 1, Number(a[0]), Number(a[1])]); tm = tlm; break; }
      case "nextLine": case "nextLineShowText": case "nextLineSetSpacingShowText": tlm = multiplicar(tlm, [1, 0, 0, 1, 0, -entrelinha]); tm = tlm; if (nome === "nextLine") break;
      // falls through
      case "showText": case "showSpacedText": {
        if (recorte) { const o = aplicar(multiplicar(tela, multiplicar(ctm, tm)), 0, 0); origensTexto.push({ x: o[0], y: o[1], recorte }); }
        break;
      }
      case "setDash": { const d = a[0] as ArrayLike<number> | undefined; tracejado = !!d && Array.from(d).some((v) => Number(v) > 0); break; }
      case "transform": ctm = multiplicar(ctm, a as number[]); break;
      case "setFillRGBColor": preenchimento = cor(a[0]) ?? preenchimento; break;
      case "setStrokeRGBColor": contorno = cor(a[0]) ?? contorno; break;
      case "setFillGray": preenchimento = cinza(Number(a[0])); break;
      case "setStrokeGray": contorno = cinza(Number(a[0])); break;
      case "setLineWidth": pena = Number(a[0]) || 0; break;
      case "paintImageXObject": case "paintInlineImageXObject": case "paintImageMaskXObject": {
        const m = multiplicar(tela, ctm);
        const cantos = [aplicar(m, 0, 0), aplicar(m, 1, 0), aplicar(m, 0, 1), aplicar(m, 1, 1)];
        const xs = cantos.map((c) => c[0]), ys = cantos.map((c) => c[1]);
        const px = nome === "paintImageXObject" ? Number(a[1]) : Number((a[0] as { width?: number } | undefined)?.width);
        if (recorte) {
          const r = recorte as Caixa;
          const x0 = Math.max(r.x0, Math.min(...xs)), x1 = Math.min(r.x1, Math.max(...xs)), y0 = Math.max(r.y0, Math.min(...ys)), y1 = Math.min(r.y1, Math.max(...ys));
          if (x1 - x0 < 1 || y1 - y0 < 1) break;
          imagens.push({ x: x0, y: y0, largura: x1 - x0, altura: y1 - y0, ...(px > 0 ? { pixels: px } : {}) });
          break;
        }
        imagens.push({ x: Math.min(...xs), y: Math.min(...ys), largura: Math.max(...xs) - Math.min(...xs), altura: Math.max(...ys) - Math.min(...ys), ...(px > 0 ? { pixels: px } : {}) });
        break;
      }
      case "constructPath": {
        const pintura = nomes[a[0] as number] ?? "";
        const dados = (a[1] as unknown[] | undefined)?.[0] as ArrayLike<number> | null | undefined;
        if (proximoRecorte) {
          proximoRecorte = false;
          if (dados && dados.length) {
            const m = multiplicar(tela, ctm);
            const xs: number[] = [], ys: number[] = [];
            for (let j = 0; j < dados.length;) {
              const c = dados[j++];
              const n = c === 0 || c === 1 ? 1 : c === 2 ? 3 : c === 3 ? 2 : 0;
              for (let k = 0; k < n; k++) { const q = aplicar(m, dados[j], dados[j + 1]); xs.push(q[0]); ys.push(q[1]); j += 2; }
              if (c > 4) break;
            }
            if (xs.length) cortar({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
          }
        }
        if (!dados || pintura === "endPath") break;
        const temContorno = /stroke/i.test(pintura);
        const temPreenchimento = /fill/i.test(pintura);
        if (!temContorno && !temPreenchimento) break;
        const m = multiplicar(tela, ctm);
        const escalaPena = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
        let atual: P[] = [];
        let curvo = false;
        let ultimo: [number, number] = [0, 0];
        const visivel = (ps: P[]) => {
          if (!recorte) return true;
          const r = recorte as Caixa;
          return ps.some((q) => q[0] >= r.x0 - 0.5 && q[0] <= r.x1 + 0.5 && q[1] >= r.y0 - 0.5 && q[1] <= r.y1 + 0.5)
            || (Math.min(...ps.map((q) => q[0])) <= r.x1 && Math.max(...ps.map((q) => q[0])) >= r.x0 && Math.min(...ps.map((q) => q[1])) <= r.y1 && Math.max(...ps.map((q) => q[1])) >= r.y0 && ps.length > 2);
        };
        const fechar = (fechado: boolean) => {
          if (atual.length >= 2 && visivel(atual)) {
            // Arco exportado como polilinha (muitos CADs e o Revit fazem assim): também é curva.
            if (!curvo && !fechado && arcoDePontos(atual)) curvo = true;
            tracos.push({
              id: tracos.length, pontos: atual, curvo, fechado,
              contorno: temContorno ? contorno : undefined, preenchimento: temPreenchimento ? preenchimento : undefined,
              espessura: temContorno ? Math.max(pena, 0) * escalaPena : 0,
              ...(temContorno && tracejado ? { tracejado: true } : {}),
              ...(camadaAtual() ? { camada: camadaAtual() } : {}),
            });
          }
          atual = []; curvo = false;
        };
        let j = 0;
        while (j < dados.length) {
          const c = dados[j++];
          if (c === 0) { fechar(false); ultimo = [dados[j], dados[j + 1]]; atual.push(aplicar(m, dados[j], dados[j + 1])); j += 2; }
          else if (c === 1) { ultimo = [dados[j], dados[j + 1]]; atual.push(aplicar(m, dados[j], dados[j + 1])); j += 2; }
          else if (c === 2 || c === 3) {
            // Bezier cúbica (2) ou quadrática (3): aproximada por 8 pontos.
            const [x0, y0] = ultimo;
            const cub = c === 2;
            const c1x = dados[j], c1y = dados[j + 1];
            const c2x = cub ? dados[j + 2] : c1x, c2y = cub ? dados[j + 3] : c1y;
            const x3 = cub ? dados[j + 4] : dados[j + 2], y3 = cub ? dados[j + 5] : dados[j + 3];
            for (let k = 1; k <= 8; k++) {
              const t = k / 8, s = 1 - t;
              const x = cub ? s * s * s * x0 + 3 * s * s * t * c1x + 3 * s * t * t * c2x + t * t * t * x3 : s * s * x0 + 2 * s * t * c1x + t * t * x3;
              const y = cub ? s * s * s * y0 + 3 * s * s * t * c1y + 3 * s * t * t * c2y + t * t * t * y3 : s * s * y0 + 2 * s * t * c1y + t * t * y3;
              atual.push(aplicar(m, x, y));
            }
            ultimo = [x3, y3];
            curvo = true;
            j += cub ? 6 : 4;
          } else if (c === 4) {
            if (atual.length) { const p0 = atual[0]; fechar(true); atual = [p0]; }
          } else break;
        }
        fechar(false);
        break;
      }
    }
  }

  const conteudo = await pagina.getTextContent();
  const textos: TextoPdf[] = [];
  for (const item of conteudo.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
    const s = (item.str ?? "").trim();
    if (!s || !item.transform) continue;
    const t = item.transform;
    // Texto escrito fora do recorte em vigor: escondido na folha impressa.
    const [ox, oy] = aplicar(tela, t[4], t[5]);
    const origem = origensTexto.find((o) => Math.abs(o.x - ox) < 0.6 && Math.abs(o.y - oy) < 0.6)
      ?? origensTexto.filter((o) => Math.abs(o.y - oy) < 0.6 && o.x <= ox + 0.6).sort((p, q) => q.x - p.x)[0];
    if (origem && (ox < origem.recorte.x0 - 1 || ox > origem.recorte.x1 + 1 || oy < origem.recorte.y0 - 1 || oy > origem.recorte.y1 + 1)) continue;
    const tam = Math.hypot(t[0], t[1]) || Math.abs(t[3]) || 1;
    const ang = Math.atan2(t[1], t[0]);
    const largura = item.width ?? s.length * tam * 0.5;
    // Centro do texto no espaço do PDF: início da linha de base + meia largura ao longo do texto + meia altura acima.
    const cx = t[4] + Math.cos(ang) * largura / 2 - Math.sin(ang) * tam * 0.35;
    const cy = t[5] + Math.sin(ang) * largura / 2 + Math.cos(ang) * tam * 0.35;
    const [x, y] = aplicar(tela, cx, cy);
    // Ângulo na tela (y para baixo): 0 = horizontal, 90 = vertical lendo de baixo para cima.
    const d = aplicar(tela, t[4] + Math.cos(ang), t[5] + Math.sin(ang));
    const o = aplicar(tela, t[4], t[5]);
    const angulo = Math.round((Math.atan2(-(d[1] - o[1]), d[0] - o[0]) * 180) / Math.PI);
    textos.push({ id: textos.length, texto: s, x, y, largura, altura: tam, angulo });
  }
  return { numero: pagina.pageNumber, largura: vp.width, altura: vp.height, rotacao: pagina.rotate ?? 0, tracos, textos, imagens, ...(recortes.length ? { recortes } : {}) };
}
