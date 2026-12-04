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
};
export type TextoPdf = { id: number; texto: string; x: number; y: number; largura: number; altura: number; angulo: number };
export type ImagemPdf = { x: number; y: number; largura: number; altura: number; /** Largura da imagem em pixels, quando o PDF informa. */ pixels?: number };
export type FolhaPdf = { numero: number; largura: number; altura: number; rotacao: number; tracos: Traco[]; textos: TextoPdf[]; imagens: ImagemPdf[] };

type Matriz = [number, number, number, number, number, number];
const multiplicar = (m: Matriz, n: number[]): Matriz => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const aplicar = (m: Matriz, x: number, y: number): P => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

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

/** Lê traços, textos e imagens de uma página. `OPS` é a tabela de operadores do PDF.js. */
export async function extrairFolha(pagina: PaginaPdfJs, OPS: Record<string, number>): Promise<FolhaPdf> {
  const vp = pagina.getViewport({ scale: 1 });
  const tela = vp.transform as Matriz;
  const nomes: Record<number, string> = {};
  for (const [k, v] of Object.entries(OPS)) nomes[v] = k;
  const lista = await pagina.getOperatorList();

  const tracos: Traco[] = [];
  const imagens: ImagemPdf[] = [];
  let ctm: Matriz = [1, 0, 0, 1, 0, 0];
  let preenchimento = "#000000", contorno = "#000000", pena = 1, tracejado = false;
  const pilha: [Matriz, string, string, number, boolean][] = [];

  for (let i = 0; i < lista.fnArray.length; i++) {
    const nome = nomes[lista.fnArray[i]];
    const a = lista.argsArray[i] as unknown[];
    switch (nome) {
      case "save": pilha.push([ctm, preenchimento, contorno, pena, tracejado]); break;
      case "restore": { const s = pilha.pop(); if (s) [ctm, preenchimento, contorno, pena, tracejado] = s; break; }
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
        imagens.push({ x: Math.min(...xs), y: Math.min(...ys), largura: Math.max(...xs) - Math.min(...xs), altura: Math.max(...ys) - Math.min(...ys), ...(px > 0 ? { pixels: px } : {}) });
        break;
      }
      case "constructPath": {
        const pintura = nomes[a[0] as number] ?? "";
        const dados = (a[1] as unknown[] | undefined)?.[0] as ArrayLike<number> | null | undefined;
        if (!dados || pintura === "endPath") break;
        const temContorno = /stroke/i.test(pintura);
        const temPreenchimento = /fill/i.test(pintura);
        if (!temContorno && !temPreenchimento) break;
        const m = multiplicar(tela, ctm);
        const escalaPena = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
        let atual: P[] = [];
        let curvo = false;
        let ultimo: [number, number] = [0, 0];
        const fechar = (fechado: boolean) => {
          if (atual.length >= 2) {
            tracos.push({
              id: tracos.length, pontos: atual, curvo, fechado,
              contorno: temContorno ? contorno : undefined, preenchimento: temPreenchimento ? preenchimento : undefined,
              espessura: temContorno ? Math.max(pena, 0) * escalaPena : 0,
              ...(temContorno && tracejado ? { tracejado: true } : {}),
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
  return { numero: pagina.pageNumber, largura: vp.width, altura: vp.height, rotacao: pagina.rotate ?? 0, tracos, textos, imagens };
}
