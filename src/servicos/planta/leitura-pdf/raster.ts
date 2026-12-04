/**
 * Folha escaneada (imagem): transforma os pixels em traços como os de um PDF vetorial, para o mesmo leitor geral.
 *
 * - Linhas retas horizontais e verticais: faixas de pixels escuros; a espessura da faixa vira a espessura da pena
 *   (parede = traço grosso, cota = traço fino). Cada cor forma a sua faixa (janela marcada em azul sobre a parede).
 * - Tracejado: pedaços curtos alinhados, com o mesmo passo, viram um traço tracejado.
 * - Símbolos fechados pequenos (círculo, quadrado, retângulo, com X, cruz ou ponto dentro).
 * - Áreas preenchidas com cor clara (hachura de piso, pátio, canteiro): contorno fechado com a cor de fundo.
 * - Textos: vêm do reconhecimento de texto (OCR), fora daqui; as caixas deles são apagadas antes, para letras
 *   não virarem traços.
 *
 * Tudo em pontos de PDF (origem no canto superior esquerdo), na mesma convenção de `extrair.ts`.
 * Limites conhecidos: paredes inclinadas e arcos de porta não viram traço; a conferência mostra o que faltou.
 */
import type { FolhaPdf, P, TextoPdf, Traco } from "./extrair";

export type ImagemRgba = { largura: number; altura: number; dados: Uint8ClampedArray | Uint8Array };
/** Texto reconhecido na imagem, em pixels. */
/** Como recortar a imagem para reler um texto: com margem branca em volta e/ou em preto e branco. */
export type VarianteRecorte = { margem: boolean; binario: boolean };
const VARIANTES: VarianteRecorte[] = [{ margem: false, binario: false }, { margem: true, binario: false }, { margem: true, binario: true }, { margem: false, binario: true }];

export type TextoImagem = { texto: string; x0: number; y0: number; x1: number; y1: number; confianca: number; angulo?: number };

const SIMBOLO_MAX_PT = 40;

type Banda = { x0: number; x1: number; y0: number; y1: number; classe: number; soma: [number, number, number]; n: number };

/** Classe de cor do pixel: 0 = fundo; 1 = escuro neutro; 2..13 = escuro colorido (matiz em 12 faixas); 20+ = tom claro (preenchimento). */
const escuroCls = (c: number) => c >= 1 && c < 19;
const PONTE = -2;

/** Células de ponte (traço colorido) com área dos dois lados, na horizontal ou na vertical: a área passa por baixo. */
function pontesNoMeio(pontes: number[], cel: number[], CW: number): number[] {
  const na = new Set(cel), pt = new Set(pontes);
  const alcanca = (j: number, dx: number, dy: number) => { let x = j % CW, y = (j / CW) | 0; for (let n = 0; n < 12; n++) { x += dx; y += dy; const q = y * CW + x; if (na.has(q)) return true; if (!pt.has(q)) return false; } return false; };
  return pontes.filter((j) => (alcanca(j, 1, 0) && alcanca(j, -1, 0)) || (alcanca(j, 0, 1) && alcanca(j, 0, -1)));
}

function classificar(r: number, g: number, b: number, limiar: number, papel = 255): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const luz = 0.299 * r + 0.587 * g + 0.114 * b;
  const sat = max ? (max - min) / max : 0;
  const matiz = () => {
    if (max === min) return 0;
    const d = max - min;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.floor((((h * 60) + 360) % 360) / 30);
  };
  if (luz < limiar) return sat < 0.28 ? 1 : 2 + matiz();
  // Tom claro (preenchimento): qualquer cor que se destaque do papel, mesmo bem suave (pátio em cinza-azulado).
  if (luz > papel - 6 && sat < 0.03) return 0;
  // Cinza quase neutro (saturação pequena oscilando no escaneamento) fica numa classe só; cor de verdade tem matiz.
  if (sat >= 0.07 && luz < papel - 3) return 20 + matiz();
  return luz < papel - 8 ? 19 : 0;
}

/** Limiar de Otsu sobre a luminância. */
function otsu(lum: Uint8Array) {
  const h = new Array(256).fill(0);
  for (const v of lum) h[v]++;
  const total = lum.length;
  let soma = 0;
  for (let i = 0; i < 256; i++) soma += i * h[i];
  let sB = 0, wB = 0, melhor = 0, limiar = 128;
  for (let i = 0; i < 256; i++) {
    wB += h[i]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sB += i * h[i];
    const mB = sB / wB, mF = (soma - sB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > melhor) { melhor = v; limiar = i; }
  }
  return limiar;
}

const hex = (s: [number, number, number], n: number) => `#${s.map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("")}`;

export type ResultadoRaster = { tracos: Traco[]; textos: TextoPdf[]; ptPorPx: number };

/**
 * Converte a imagem da folha em traços e textos. `largura`/`altura` são as da folha em pontos.
 */
export function vetorizar(img: ImagemRgba, largura: number, altura: number, textos: TextoImagem[] = []): ResultadoRaster {
  const W = img.largura, H = img.altura, d = img.dados;
  const k = largura / W; // pontos por pixel
  const lum = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
  // Escuro: abaixo do limiar de Otsu, sem passar de 170 (papel amarelado ou fundo cinza não viram traço).
  const limiar = Math.min(170, Math.max(90, otsu(lum)));
  const cls = new Uint8Array(W * H);
  // Cor do papel: a luminância mais comum entre as claras (escaneamento amarelado ou acinzentado).
  const hist = new Array(256).fill(0);
  for (const v of lum) hist[v]++;
  let papel = 255;
  for (let v = 255, max = -1; v >= 180; v--) if (hist[v] > max) { max = hist[v]; papel = v; }
  for (let i = 0; i < W * H; i++) cls[i] = classificar(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], limiar, papel);
  // Linha fina e clara (chamada de cota, linha de cota em cinza): o escaneamento a deixa acima do limiar, mas ela é
  // um vale estreito, bem mais escuro que o papel dos dois lados. Preenchimento é plano e não entra.
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, v = lum[i];
    if (escuroCls(cls[i]) || v > papel - 45) continue;
    const vale = Math.min(lum[i - 2], lum[i + 2]) - v >= 30 || Math.min(lum[i - 2 * W], lum[i + 2 * W]) - v >= 30;
    if (vale) cls[i] = classificar(d[i * 4], d[i * 4 + 1], d[i * 4 + 2], 256, papel);
  }
  // Apaga os textos reconhecidos (com folga de 1 px). Também os de leitura duvidosa da altura de uma linha de texto
  // (letras soltas não podem virar traço); caixas altas demais costumam ser desenho lido como letra e ficam.
  const textosBons = textos.filter(textoConfiavel).map((t) => ({ ...t, texto: normalizarTexto(t.texto) }));
  const alturas = textosBons.filter((t) => !t.angulo).map((t) => t.y1 - t.y0).sort((a, b) => a - b);
  const alturaTipica = alturas.length ? alturas[Math.floor(alturas.length / 2)] : 16;
  // Peso do traço das letras (comprimento médio das corridas escuras): título em negrito fica mais grosso que o corpo.
  const peso = textosBons.map((t) => {
    let n = 0, corr = 0;
    for (let y = Math.max(0, Math.floor(t.y0)); y <= Math.min(H - 1, Math.ceil(t.y1)); y++) {
      let ant = false;
      for (let x = Math.max(0, Math.floor(t.x0)); x <= Math.min(W - 1, Math.ceil(t.x1)); x++) { const e = escuroCls(cls[y * W + x]); if (e) { n++; if (!ant) corr++; } ant = e; }
    }
    return corr ? n / corr : 0;
  });
  const pesos = peso.filter((v, i) => v && !textosBons[i].angulo && textosBons[i].texto.length >= 4).sort((a, b) => a - b);
  const pesoTipico = pesos.length ? pesos[Math.floor(pesos.length / 4)] : 0; // quartil inferior: o corpo do texto
  const apagar = [...textosBons, ...textos.filter((t) => !textoConfiavel(t) && t.confianca >= 25 && (t.angulo ? t.x1 - t.x0 : t.y1 - t.y0) <= alturaTipica * 1.5)];
  for (const t of apagar) {
    // A letra apagada fica com a cor do fundo dela (texto sobre área colorida não abre buraco na área).
    const y0 = Math.max(0, Math.floor(t.y0) - 1), y1 = Math.min(H - 1, Math.ceil(t.y1) + 1), x0 = Math.max(0, Math.floor(t.x0) - 1), x1 = Math.min(W - 1, Math.ceil(t.x1) + 1);
    // Fundo: o que está em volta da caixa (anel de 4 px por fora), não o meio-tom das próprias letras.
    const fundo = new Map<number, number>();
    for (let y = Math.max(0, y0 - 4); y <= Math.min(H - 1, y1 + 4); y++) for (let x = Math.max(0, x0 - 4); x <= Math.min(W - 1, x1 + 4); x++) {
      if (y >= y0 && y <= y1 && x >= x0 && x <= x1) continue;
      const c = cls[y * W + x]; if (c === 0 || c >= 19) fundo.set(c, (fundo.get(c) ?? 0) + 1);
    }
    const cf = [...fundo].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    // O meio-tom em volta das letras (outra tonalidade) também sai.
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cls[y * W + x] = cf;
  }
  const escuro = escuroCls;
  const minRun = Math.max(4, Math.round(2.5 / k));
  let id = 1;
  const tracos: Traco[] = [];

  // ------------------------------------------------------------ faixas horizontais e verticais
  const faixas = (horizontal: boolean): Banda[] => {
    const A = horizontal ? H : W, B = horizontal ? W : H;
    const px = (a: number, b: number) => (horizontal ? a * W + b : b * W + a);
    type Ativa = Banda & { base: number; cols: Float64Array; xs0: number[]; xs1: number[] };
    const prontas: Ativa[] = [];
    let ativas: Ativa[] = [];
    const PAD = 4;
    for (let a = 0; a < A; a++) {
      const novas: Ativa[] = [];
      let b = 0;
      while (b < B) {
        if (!escuro(cls[px(a, b)])) { b++; continue; }
        let e = b;
        while (e < B && escuro(cls[px(a, e)])) e++;
        if (e - b >= minRun) {
          // Continua a faixa da linha anterior quando quase toda a extensão coincide (uma linha encostada não a quebra).
          const i = ativas.findIndex((q) => { const L0 = q.xs1[q.xs1.length - 1] - q.xs0[q.xs0.length - 1] + 1; const ov = Math.min(q.xs1[q.xs1.length - 1], e - 1) - Math.max(q.xs0[q.xs0.length - 1], b) + 1; return ov >= 0.85 * Math.max(L0, e - b); });
          let q: Ativa;
          if (i >= 0) { q = ativas[i]; ativas.splice(i, 1); q.y1 = a; q.xs0.push(b); q.xs1.push(e - 1); }
          else q = { x0: b, x1: e - 1, y0: a, y1: a, classe: 1, soma: [0, 0, 0], n: 0, base: b - PAD, cols: new Float64Array((e - b + 2 * PAD) * 4), xs0: [b], xs1: [e - 1] };
          if (b - q.base < 0 || (e - q.base) * 4 > q.cols.length) {
            // Amplia o registro de cores por coluna.
            const nb = Math.min(q.base, b - PAD), nl = Math.max(q.base + q.cols.length / 4, e + PAD) - nb;
            const nc = new Float64Array(nl * 4); nc.set(q.cols, (q.base - nb) * 4); q.cols = nc; q.base = nb;
          }
          for (let c = b; c < e; c++) {
            const o = c - q.base;
            if (o < 0 || o * 4 + 3 >= q.cols.length) continue;
            const ix = px(a, c) * 4;
            q.cols[o * 4] += d[ix]; q.cols[o * 4 + 1] += d[ix + 1]; q.cols[o * 4 + 2] += d[ix + 2]; q.cols[o * 4 + 3]++;
            q.soma[0] += d[ix]; q.soma[1] += d[ix + 1]; q.soma[2] += d[ix + 2]; q.n++;
          }
          novas.push(q);
        }
        b = e;
      }
      prontas.push(...ativas);
      ativas = novas;
    }
    prontas.push(...ativas);
    const med = (v: number[]) => [...v].sort((x, y) => x - y)[Math.floor(v.length / 2)];
    // Extensão da faixa: a que a maioria das linhas alcança (no empate, a mais curta; o excedente é tratado abaixo).
    const medIni = (v: number[]) => [...v].sort((x, y) => x - y)[Math.floor(v.length / 2)];
    const medFim = (v: number[]) => [...v].sort((x, y) => x - y)[Math.ceil(v.length / 2) - 1];
    for (const q of prontas) { q.x0 = medIni(q.xs0); q.x1 = medFim(q.xs1); }
    // Poucas linhas da faixa passam bem da ponta (linha fina que continua a grossa, como a chamada de cota alinhada
    // com a face da parede): o excedente vira faixa própria.
    for (const q of [...prontas]) {
      const nLin = q.xs0.length;
      if (nLin < 3) continue;
      for (const lado of [0, 1] as const) {
        const ext = lado ? q.xs1 : q.xs0;
        const idx = ext.map((v, i) => ((lado ? v - q.x1 : q.x0 - v) >= minRun ? i : -1)).filter((i) => i >= 0);
        if (!idx.length || idx.length > nLin / 2 || idx[idx.length - 1] - idx[0] + 1 !== idx.length) continue;
        const r0 = lado ? q.x1 + 1 : med(idx.map((i) => ext[i])), r1 = lado ? med(idx.map((i) => ext[i])) : q.x0 - 1;
        if (r1 - r0 + 1 < Math.max(minRun, 2.5 * idx.length, 8 / k)) continue;
        const y0 = q.y0 + idx[0], y1 = q.y0 + idx[idx.length - 1];
        const soma: [number, number, number] = [0, 0, 0]; let n = 0;
        for (let a = y0; a <= y1; a++) for (let c = r0; c <= r1; c++) { const ix = px(a, c); if (!escuro(cls[ix])) continue; soma[0] += d[ix * 4]; soma[1] += d[ix * 4 + 1]; soma[2] += d[ix * 4 + 2]; n++; }
        if (n) prontas.push({ x0: r0, x1: r1, y0, y1, classe: q.classe, soma, n, base: q.base, cols: q.cols, xs0: [r0], xs1: [r1] });
      }
    }
    // Faixas encostadas lado a lado (a mesma linha partida pelo escaneamento ou por uma linha que encosta nela)
    // viram uma só, com a extensão das que mais se repetem.
    prontas.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0);
    for (let i = 0; i < prontas.length; i++) {
      const p = prontas[i];
      for (let j = i + 1; j < prontas.length; j++) {
        const q = prontas[j];
        if (q.y0 > p.y1 + 1) break;
        if (q.y0 !== p.y1 + 1 && !(q.y0 <= p.y1 && q.y1 >= p.y0)) continue;
        const ov = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) + 1;
        const lp = p.x1 - p.x0 + 1, lq = q.x1 - q.x0 + 1;
        // Junta quando quase toda a mais curta coincide e, além disso, ou cobre metade da mais longa ou cabe
        // inteira nela (pedaço fino colado na parede é a borda borrada da própria parede).
        const curta = lp <= lq ? p : q, longa = lp <= lq ? q : p;
        const contida = curta.x0 >= longa.x0 - 1 && curta.x1 <= longa.x1 + 1;
        if (ov < 0.6 * Math.min(lp, lq) || (ov < 0.5 * Math.max(lp, lq) && !contida)) continue;
        const np = p.y1 - p.y0 + 1, nq = q.y1 - q.y0 + 1;
        // A mais fina que passa da ponta da mais grossa continua sozinha (chamada de cota alinhada com a parede).
        const [fina, grossa] = nq > np ? [p, q] : [q, p];
        const nf = fina.y1 - fina.y0 + 1, minResto = Math.max(minRun, 2.5 * nf);
        const restos: [number, number][] = [];
        if (grossa.x0 - fina.x0 >= minResto) restos.push([fina.x0, grossa.x0 - 1]);
        if (fina.x1 - grossa.x1 >= minResto) restos.push([grossa.x1 + 1, fina.x1]);
        for (const [r0, r1] of restos) {
          const f = (r1 - r0 + 1) / (fina.x1 - fina.x0 + 1);
          prontas.push({ ...fina, x0: r0, x1: r1, xs0: [r0], xs1: [r1], soma: fina.soma.map((v) => v * f) as [number, number, number], n: Math.max(1, Math.round(fina.n * f)) });
        }
        if (nq > np) { p.x0 = q.x0; p.x1 = q.x1; }
        p.y0 = Math.min(p.y0, q.y0); p.y1 = Math.max(p.y1, q.y1);
        for (let c = 0; c < q.cols.length / 4; c++) {
          const o = c + q.base - p.base;
          if (o < 0 || o * 4 + 3 >= p.cols.length) continue;
          for (let t = 0; t < 4; t++) p.cols[o * 4 + t] += q.cols[c * 4 + t];
        }
        p.soma[0] += q.soma[0]; p.soma[1] += q.soma[1]; p.soma[2] += q.soma[2]; p.n += q.n;
        prontas.splice(j, 1); j = i;
      }
    }
    // Faixa mais grossa que comprida é o corte transversal de uma linha do outro sentido: fica de fora.
    // Faixa curta e grossa é pedaço de mancha (símbolo cheio, pilar, letra): fica para a leitura de componentes.
    const validas = prontas.filter((q) => q.x1 - q.x0 + 1 >= Math.max(minRun, (q.y1 - q.y0 + 1) * 2.5));
    // Cor ao longo da faixa: trecho de outra cor (janela marcada em azul sobre a parede) vira faixa própria.
    const saida: Banda[] = [];
    for (const q of validas) {
      const cor = (c: number): [number, number, number] | null => { const o = c - q.base; const n = q.cols[o * 4 + 3]; return n ? [q.cols[o * 4] / n, q.cols[o * 4 + 1] / n, q.cols[o * 4 + 2] / n] : null; };
      const pedacos: { x0: number; x1: number; s: [number, number, number]; n: number }[] = [];
      let atual: (typeof pedacos)[number] | null = null;
      for (let c = q.x0; c <= q.x1; c++) {
        const v = cor(c);
        if (!v) continue;
        const media = atual ? [atual.s[0] / atual.n, atual.s[1] / atual.n, atual.s[2] / atual.n] : null;
        const longe = media && Math.hypot(v[0] - media[0], v[1] - media[1], v[2] - media[2]) > 45;
        // Só troca de cor se a diferença continuar por um trecho (não por um pixel de ruído).
        const segue = longe && (() => { let n = 0; for (let t = c; t < Math.min(q.x1 + 1, c + minRun); t++) { const u = cor(t); if (u && Math.hypot(u[0] - media![0], u[1] - media![1], u[2] - media![2]) > 45) n++; } return n >= minRun * 0.8; })();
        if (!atual || segue) { atual = { x0: c, x1: c, s: [v[0], v[1], v[2]], n: 1 }; pedacos.push(atual); }
        else { atual.x1 = c; atual.s[0] += v[0]; atual.s[1] += v[1]; atual.s[2] += v[2]; atual.n++; }
      }
      const f = q.n / Math.max(1, q.x1 - q.x0 + 1);
      const validos = pedacos.filter((p) => p.x1 - p.x0 + 1 >= minRun || pedacos.length === 1);
      if (validos.length <= 1) { saida.push({ x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, classe: 1, soma: q.soma, n: q.n }); continue; }
      // Cor que domina a faixa: ela segue inteira (como no CAD, a parede passa por baixo); os trechos de outra cor
      // entram como traços por cima (marcação de janela, rede de outra cor).
      const porCor: { s: [number, number, number]; n: number; L: number }[] = [];
      for (const p of validos) {
        const m = [p.s[0] / p.n, p.s[1] / p.n, p.s[2] / p.n];
        const g = porCor.find((c) => Math.hypot(c.s[0] / c.n - m[0], c.s[1] / c.n - m[1], c.s[2] / c.n - m[2]) <= 45);
        if (g) { g.s[0] += p.s[0]; g.s[1] += p.s[1]; g.s[2] += p.s[2]; g.n += p.n; g.L += p.x1 - p.x0 + 1; } else porCor.push({ s: [...p.s], n: p.n, L: p.x1 - p.x0 + 1 });
      }
      const dom = porCor.sort((x, y) => y.L - x.L)[0];
      const md = [dom.s[0] / dom.n, dom.s[1] / dom.n, dom.s[2] / dom.n];
      saida.push({ x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, classe: 1, soma: [md[0] * q.n, md[1] * q.n, md[2] * q.n], n: q.n });
      for (const p of validos) {
        const m = [p.s[0] / p.n, p.s[1] / p.n, p.s[2] / p.n];
        if (Math.hypot(m[0] - md[0], m[1] - md[1], m[2] - md[2]) <= 45) continue;
        saida.push({ x0: p.x0, x1: p.x1, y0: q.y0, y1: q.y1, classe: 2, soma: [p.s[0] * f, p.s[1] * f, p.s[2] * f], n: p.n * f });
      }
    }
    // Bordas de uma marcação mais larga que a parede (azul de 4 pt sobre parede de 3 pt) voltam para a mesma faixa.
    const corDe = (q: Banda) => [q.soma[0] / q.n, q.soma[1] / q.n, q.soma[2] / q.n];
    for (let i = 0; i < saida.length; i++) for (let j = 0; j < saida.length; j++) {
      if (i === j) continue;
      const p = saida[i], q = saida[j];
      if (Math.abs(p.x0 - q.x0) > 2 || Math.abs(p.x1 - q.x1) > 2 || q.y0 > p.y1 + 1 || q.y1 < p.y0 - 1) continue;
      const cp = corDe(p), cq = corDe(q);
      if (Math.hypot(cp[0] - cq[0], cp[1] - cq[1], cp[2] - cq[2]) > 60) continue;
      p.y0 = Math.min(p.y0, q.y0); p.y1 = Math.max(p.y1, q.y1);
      p.soma = [p.soma[0] + q.soma[0], p.soma[1] + q.soma[1], p.soma[2] + q.soma[2]]; p.n += q.n;
      saida.splice(j, 1); if (j < i) i--; j = -1;
    }
    return saida;
  };
  const hor = faixas(true), ver = faixas(false);

  // Tracejado: pedaços curtos na mesma linha, mesma espessura e cor, com passo regular.
  const pecasTracejadas: { b: Banda; horizontal: boolean }[] = [];
  let tracejandoHorizontal = true;
  const tracejar = (bs: Banda[]) => {
    const usados = new Set<Banda>();
    const saida: { b: Banda; tracejado: boolean }[] = [];
    const curtos = bs.filter((q) => (q.x1 - q.x0 + 1) * k < 14).sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0);
    for (const q of curtos) {
      if (usados.has(q)) continue;
      const cadeia = [q];
      for (;;) {
        const u = cadeia[cadeia.length - 1];
        const L = u.x1 - u.x0 + 1;
        const prox = curtos.filter((r) => !usados.has(r) && !cadeia.includes(r) && r.classe === u.classe && Math.abs((r.y0 + r.y1) - (u.y0 + u.y1)) <= 2
          && Math.abs((r.y1 - r.y0) - (u.y1 - u.y0)) <= 1 && r.x0 > u.x1 && r.x0 - u.x1 <= Math.max(3 * L, 8 / k))
          .sort((p, r) => p.x0 - r.x0)[0];
        if (!prox) break;
        cadeia.push(prox);
      }
      if (cadeia.length >= 3) {
        cadeia.forEach((r) => usados.add(r));
        pecasTracejadas.push(...cadeia.map((r) => ({ b: r, horizontal: tracejandoHorizontal })));
        const s: [number, number, number] = [0, 0, 0]; let n = 0;
        for (const r of cadeia) { s[0] += r.soma[0]; s[1] += r.soma[1]; s[2] += r.soma[2]; n += r.n; }
        saida.push({ b: { x0: cadeia[0].x0, x1: cadeia[cadeia.length - 1].x1, y0: Math.min(...cadeia.map((r) => r.y0)), y1: Math.max(...cadeia.map((r) => r.y1)), classe: q.classe, soma: s, n }, tracejado: true });
      }
    }
    for (const q of bs) if (!usados.has(q)) saida.push({ b: q, tracejado: false });
    return saida;
  };
  // Espessura efetiva: a faixa escura mais as bordas meio-tom (o escaneamento borra a pena), proporcionais à tinta.
  const espessuraReal = (b: Banda, horizontal: boolean) => {
    const L = (a: number, c: number) => lum[horizontal ? a * W + c : c * W + a];
    const c0 = b.x0 + Math.floor((b.x1 - b.x0) * 0.2), c1 = b.x1 - Math.floor((b.x1 - b.x0) * 0.2);
    const media = (a: number) => { let t = 0, n = 0; for (let c = c0; c <= c1; c++) { t += L(a, c); n++; } return t / Math.max(1, n); };
    const lim = horizontal ? H : W;
    const linhas: number[] = [];
    for (let a = Math.max(0, b.y0 - 3); a <= Math.min(lim - 1, b.y1 + 3); a++) linhas.push(media(a));
    // Tinta de referência: a linha mais escura da faixa, mas nunca mais clara que um cinza-escuro
    // (linha fina sai clara no escaneamento e não pode contar como pena inteira).
    const tinta = Math.min(70, Math.min(...linhas));
    const fundo = Math.max(tinta + 60, papel - 2);
    // Halo do escaneamento (linhas quase da cor do papel) não é pena.
    return linhas.reduce((t, v) => { const c = Math.max(0, Math.min(1, (fundo - v) / (fundo - tinta))); return t + (c < 0.12 ? 0 : c); }, 0);
  };
  const retanguloComMiolo = (b: Banda, horizontal: boolean) => {
    const cor = (a0: number, a1: number) => {
      const s2 = [0, 0, 0]; let n = 0;
      const c0 = b.x0 + Math.floor((b.x1 - b.x0) * 0.25), c1 = b.x1 - Math.floor((b.x1 - b.x0) * 0.25);
      for (let a = a0; a <= a1; a++) for (let c = c0; c <= c1; c++) { const ix = (horizontal ? a * W + c : c * W + a) * 4; s2[0] += d[ix]; s2[1] += d[ix + 1]; s2[2] += d[ix + 2]; n++; }
      return s2.map((v) => v / Math.max(1, n));
    };
    const borda = cor(b.y0, b.y0), borda2 = cor(b.y1, b.y1), miolo = cor(b.y0 + 2, b.y1 - 2);
    const dist3 = (x: number[], y: number[]) => Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
    if (dist3(borda, miolo) < 50 || dist3(borda2, miolo) < 50) return null;
    // Nas pontas a borda também fecha (senão é linha de duas cores, como janela marcada sobre a parede).
    const ponta = (c: number) => { const s2 = [0, 0, 0]; let n = 0; for (let a = b.y0 + 2; a <= b.y1 - 2; a++) { const ix = (horizontal ? a * W + c : c * W + a) * 4; s2[0] += d[ix]; s2[1] += d[ix + 1]; s2[2] += d[ix + 2]; n++; } return s2.map((v) => v / Math.max(1, n)); };
    if (dist3(ponta(b.x0), miolo) < 35 || dist3(ponta(b.x1), miolo) < 35) return null;
    const hx = (v: number[]) => `#${v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
    const u0 = b.x0 * k, u1 = (b.x1 + 1) * k, v0 = b.y0 * k, v1 = (b.y1 + 1) * k;
    const pts: P[] = horizontal ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]] : [[v0, u0], [v1, u0], [v1, u1], [v0, u1], [v0, u0]];
    return { pontos: pts, borda: hx(borda), miolo: hx(miolo) };
  };
  // Pontas com fração de pixel: a borda borrada conta pela tinta que tem (a soma da cobertura numa janela em volta da
  // ponta dá onde a linha termina de fato). Sem isso, toda linha sai cerca de 1 px mais longa em cada ponta.
  const pontasFinas = (b: Banda, horizontal: boolean): [number, number] => {
    const L = (a: number, c: number) => lum[horizontal ? a * W + c : c * W + a];
    const lim = horizontal ? W : H;
    if (b.x1 - b.x0 + 1 < 10) return [b.x0, b.x1 + 1];
    let t = 0, n = 0;
    const c0 = b.x0 + Math.floor((b.x1 - b.x0) * 0.3), c1 = b.x1 - Math.floor((b.x1 - b.x0) * 0.3);
    for (let c = c0; c <= c1; c++) for (let a = b.y0; a <= b.y1; a++) { t += L(a, c); n++; }
    const tinta = t / Math.max(1, n);
    if (papel - tinta < 40) return [b.x0, b.x1 + 1];
    const cob = (c: number) => { if (c < 0 || c >= lim) return 0; let s2 = 0; for (let a = b.y0; a <= b.y1; a++) s2 += L(a, c); return Math.max(0, Math.min(1, (papel - s2 / (b.y1 - b.y0 + 1)) / (papel - tinta))); };
    const J = 3;
    let si = 0; for (let c = b.x0 - J; c <= b.x0 + J; c++) si += cob(c);
    let sf = 0; for (let c = b.x1 - J; c <= b.x1 + J; c++) sf += cob(c);
    const ini = b.x0 + J + 1 - si, fim = b.x1 - J + sf;
    return [Math.min(b.x0 + 1.5, Math.max(b.x0 - 1.5, ini)), Math.min(b.x1 + 2.5, Math.max(b.x1 - 0.5, fim))];
  };
  for (const [lista, horizontal] of [[hor, true], [ver, false]] as const) {
    tracejandoHorizontal = horizontal;
    for (const { b, tracejado } of tracejar(lista)) {
      // Pedaço curto solto é letra, número ou ruído (os tracejados já foram juntados acima).
      if (!tracejado && (b.x1 - b.x0 + 1) * k < 7) continue;
      // Faixa larga com borda de uma cor e miolo de outra é um retângulo preenchido com contorno (banco, caixa), não
      // uma linha grossa.
      if (!tracejado && b.y1 - b.y0 + 1 >= 5) {
        const ret = retanguloComMiolo(b, horizontal);
        if (ret) { tracos.push({ id: id++, pontos: ret.pontos, curvo: false, fechado: true, contorno: ret.borda, preenchimento: ret.miolo, espessura: 0.6 }); continue; }
      }
      const e = espessuraReal(b, horizontal), m = (b.y0 + b.y1 + 1) / 2;
      const [u0, u1] = tracejado ? [b.x0, b.x1 + 1] : pontasFinas(b, horizontal);
      const a: P = horizontal ? [u0 * k, m * k] : [m * k, u0 * k];
      const z: P = horizontal ? [u1 * k, m * k] : [m * k, u1 * k];
      // Linha mais fina que ~2,5 px sai clara no escaneamento: a cor da tinta é a média corrigida pela cobertura.
      const cob = Math.min(1, e / 2.5);
      const tinta = b.soma.map((v) => 255 - (255 - v / b.n) / cob) as [number, number, number];
      tracos.push({ id: id++, pontos: [a, z], curvo: false, fechado: false, contorno: hex(tinta.map((v) => Math.max(0, v)) as [number, number, number], 1), espessura: Math.max(0.3, e * k), ...(tracejado ? { tracejado: true } : {}) });
    }
  }

  // Linha fina cortada por outra fina perpendicular (traço de chamada da cota, marca de divisão): parte no cruzamento,
  // como no CAD, onde cada cota tem a sua linha.
  {
    const finos = tracos.filter((t) => !t.fechado && t.pontos.length === 2 && t.espessura < 1.0);
    const horiz = (t: Traco) => Math.abs(t.pontos[0][1] - t.pontos[1][1]) < 0.01;
    const novos: Traco[] = [];
    for (const t of finos) {
      const h = horiz(t);
      const [a, z] = t.pontos;
      let ini = h ? Math.min(a[0], z[0]) : Math.min(a[1], z[1]), fim = h ? Math.max(a[0], z[0]) : Math.max(a[1], z[1]);
      const fixo = h ? a[1] : a[0];
      const cruzam = finos.filter((o) => o !== t && horiz(o) !== h).map((o) => {
        const p = h ? o.pontos[0][0] : o.pontos[0][1];
        const o0 = h ? Math.min(o.pontos[0][1], o.pontos[1][1]) : Math.min(o.pontos[0][0], o.pontos[1][0]);
        const o1 = h ? Math.max(o.pontos[0][1], o.pontos[1][1]) : Math.max(o.pontos[0][0], o.pontos[1][0]);
        return o0 <= fixo + 1 && o1 >= fixo - 1 ? p : null;
      }).filter((p): p is number => p != null);
      // Ponta a até 3 pt de uma chamada: a linha termina na chamada (o traço inclinado da cota alonga a ponta no escaneamento).
      const pIni = cruzam.filter((p) => Math.abs(p - ini) <= 3).sort((x, y) => Math.abs(x - ini) - Math.abs(y - ini))[0];
      const pFim = cruzam.filter((p) => Math.abs(p - fim) <= 3).sort((x, y) => Math.abs(x - fim) - Math.abs(y - fim))[0];
      if (pIni != null && pFim != null && pFim - pIni < 3) continue;
      if (pIni != null) ini = pIni;
      if (pFim != null) fim = pFim;
      if (pIni != null || pFim != null) t.pontos = h ? [[ini, fixo], [fim, fixo]] : [[fixo, ini], [fixo, fim]];
      const cortes = cruzam.filter((p) => p > ini + 3 && p < fim - 3).sort((x, y) => x - y);
      if (!cortes.length) continue;
      const marcas = [ini, ...cortes, fim];
      t.pontos = h ? [[marcas[0], fixo], [marcas[1], fixo]] : [[fixo, marcas[0]], [fixo, marcas[1]]];
      for (let i = 1; i < marcas.length - 1; i++) {
        if (marcas[i + 1] - marcas[i] < 2) continue;
        novos.push({ ...t, id: id++, pontos: h ? [[marcas[i], fixo], [marcas[i + 1], fixo]] : [[fixo, marcas[i]], [fixo, marcas[i + 1]]] });
      }
    }
    tracos.push(...novos);
  }

  // ------------------------------------------------------------ componentes (símbolos e áreas)
  // Pixels de linhas compridas saem antes, para o símbolo não grudar na rede ou na parede.
  const longo = new Uint8Array(W * H);
  const limLongo = SIMBOLO_MAX_PT / k;
  const sai = (b: Banda) => b.x1 - b.x0 + 1 > limLongo || ((b.y1 - b.y0 + 1) * k >= 1.6 && (b.x1 - b.x0 + 1) * k >= 25);
  for (const b of hor) if (sai(b)) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) longo[y * W + x] = 1;
  for (const b of ver) if (sai(b)) for (let x = b.y0; x <= b.y1; x++) for (let y = b.x0; y <= b.x1; y++) longo[y * W + x] = 1;
  // Os traços de um tracejado já viraram linha: não são símbolos soltos.
  for (const { b, horizontal } of pecasTracejadas) {
    if (horizontal) { for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) longo[y * W + x] = 1; }
    else for (let x = b.y0; x <= b.y1; x++) for (let y = b.x0; y <= b.x1; y++) longo[y * W + x] = 1;
  }
  const marca = new Int32Array(W * H);
  let rotulo = 0;
  const pilha: number[] = [];
  const componente = (ini: number, aceita: (i: number) => boolean) => {
    rotulo++;
    const pix: number[] = [];
    pilha.length = 0; pilha.push(ini); marca[ini] = rotulo;
    while (pilha.length) {
      const i = pilha.pop()!; pix.push(i);
      const x = i % W, y = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (!marca[j] && aceita(j)) { marca[j] = rotulo; pilha.push(j); }
      }
    }
    return pix;
  };
  // Símbolos: componentes escuros pequenos, fechados (anel) ou cheios.
  const minSim = 3 / k, maxSim = SIMBOLO_MAX_PT / k;
  const comps: number[][] = [];
  for (let i = 0; i < W * H; i++) {
    if (marca[i] || !escuro(cls[i]) || longo[i]) continue;
    comps.push(componente(i, (j) => escuro(cls[j]) && !longo[j]));
  }
  // Uma linha comprida que atravessa o símbolo (tubo saindo do centro da caixa) o parte em dois: os pedaços dos
  // dois lados de uma faixa estreita voltam a ser um só, com os pixels da faixa entre eles.
  const pai = comps.map((_, i) => i);
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  const vao = Math.max(2, Math.round(4 / k));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!longo[i]) continue;
    for (const [dx, dy] of [[0, 1], [1, 0]]) {
      const ant = (y - dy) * W + (x - dx);
      if (y - dy < 0 || x - dx < 0 || longo[ant] || !marca[ant]) continue;
      let n = 0, j = i;
      while (n < vao && longo[j]) { n++; const nx = x + dx * n, ny = y + dy * n; if (nx >= W || ny >= H) { j = -1; break; } j = ny * W + nx; }
      if (j < 0 || longo[j] || !marca[j] || marca[j] === marca[ant]) continue;
      const a = raiz(marca[ant] - 1), b = raiz(marca[j] - 1);
      if (a !== b) pai[a] = b;
    }
  }
  const grupos = new Map<number, number[]>();
  comps.forEach((c, i) => { const r = raiz(i); grupos.set(r, [...(grupos.get(r) ?? []), ...c]); });
  for (const [rg, juntos] of grupos) {
    let pix = juntos;
    if (juntos.length > comps[rg].length) {
      // Devolve os pixels da faixa que ficam dentro da caixa do grupo.
      let bx0 = W, by0 = H, bx1 = 0, by1 = 0;
      for (const p of juntos) { const x = p % W, y = (p / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      const extra: number[] = [];
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) if (longo[y * W + x]) extra.push(y * W + x);
      pix = [...juntos, ...extra];
    }
    if (pix.length < 8) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    const s: [number, number, number] = [0, 0, 0];
    for (const p of pix) { const x = p % W, y = (p / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; s[0] += d[p * 4]; s[1] += d[p * 4 + 1]; s[2] += d[p * 4 + 2]; }
    let w = x1 - x0 + 1, h = y1 - y0 + 1;
    const cabe = (a: number, b: number) => Math.max(a, b) >= minSim && Math.max(a, b) <= maxSim && Math.min(a, b) >= minSim * 0.6;
    let tamSim = cabe(w, h);
    let sim = tamSim ? simbolo(pix, x0, y0, w, h, W) : null;
    if (!sim) {
      // Linha fina presa ao símbolo (eixo, chamada, ligação ao perfil): tira os traços finos e tenta de novo com o núcleo.
      const n = nucleo(pix, x0, y0, w, h, W, Math.max(1, Math.round(0.9 / k)));
      if (n && n.pix.length >= 8 && cabe(n.w, n.h)) {
        const s2 = simbolo(n.pix, n.x0, n.y0, n.w, n.h, W);
        if (s2) { sim = s2; pix = n.pix; x0 = n.x0; y0 = n.y0; w = n.w; h = n.h; x1 = x0 + w - 1; y1 = y0 + h - 1; tamSim = true; s[0] = s[1] = s[2] = 0; for (const p of pix) { s[0] += d[p * 4]; s[1] += d[p * 4 + 1]; s[2] += d[p * 4 + 2]; } }
      }
    }
    if (!sim) {
      // Giro de porta: quarto de círculo (com ou sem a folha), centrado num canto da caixa.
      const arco = arcoDePorta(pix, x0, y0, w, h, W, k);
      if (arco) tracos.push({ id: id++, pontos: arco.map(([x, y]) => [x * k, y * k] as P), curvo: true, fechado: false, contorno: "#333333", espessura: 0.5 });
      continue;
    }
    if (sim.cheio && Math.min(w, h) * k < 6) {
      // Sobra de canto entre faixas grossas (encontro de paredes): mancha cheia encostada em linhas longas por dois lados
      // perpendiculares não é símbolo.
      const lados = { e: false, d: false, c: false, b: false };
      for (const p of pix) {
        const x = p % W, y = (p / W) | 0;
        if (x > 0 && longo[p - 1]) lados.e = true;
        if (x < W - 1 && longo[p + 1]) lados.d = true;
        if (y > 0 && longo[p - W]) lados.c = true;
        if (y < H - 1 && longo[p + W]) lados.b = true;
      }
      if ((lados.e || lados.d) && (lados.c || lados.b)) continue;
    }
    const cor = hex(s, pix.length);
    const ctr: P = [(x0 + x1 + 1) / 2 * k, (y0 + y1 + 1) / 2 * k];
    const rx = (w / 2) * k, ry = (h / 2) * k;
    const contorno: P[] = sim.circulo ? Array.from({ length: 24 }, (_, a) => [ctr[0] + rx * Math.cos((a / 24) * 2 * Math.PI), ctr[1] + ry * Math.sin((a / 24) * 2 * Math.PI)] as P)
      : [[ctr[0] - rx, ctr[1] - ry], [ctr[0] + rx, ctr[1] - ry], [ctr[0] + rx, ctr[1] + ry], [ctr[0] - rx, ctr[1] + ry]];
    tracos.push({ id: id++, pontos: [...contorno, contorno[0]], curvo: sim.circulo, fechado: true, contorno: cor, espessura: 0.8, ...(sim.cheio ? { preenchimento: cor } : {}) });
    const r = Math.min(rx, ry) * (sim.circulo ? 0.7 : 0.9);
    if (sim.marca === "x") for (const sg of [1, -1]) tracos.push({ id: id++, pontos: [[ctr[0] - r, ctr[1] - sg * r], [ctr[0] + r, ctr[1] + sg * r]], curvo: false, fechado: false, contorno: cor, espessura: 0.6 });
    if (sim.marca === "cruz") { tracos.push({ id: id++, pontos: [[ctr[0] - r, ctr[1]], [ctr[0] + r, ctr[1]]], curvo: false, fechado: false, contorno: cor, espessura: 0.6 }); tracos.push({ id: id++, pontos: [[ctr[0], ctr[1] - r], [ctr[0], ctr[1] + r]], curvo: false, fechado: false, contorno: cor, espessura: 0.6 }); }
    if (sim.marca === "ponto") { const q = Math.min(rx, ry) * 0.3; tracos.push({ id: id++, pontos: [[ctr[0] - q, ctr[1] - q], [ctr[0] + q, ctr[1] - q], [ctr[0] + q, ctr[1] + q], [ctr[0] - q, ctr[1] + q], [ctr[0] - q, ctr[1] - q]], curvo: false, fechado: true, preenchimento: cor, espessura: 0 }); }
  }

  // Linhas retas já lidas (eixos exatos), para o contorno das áreas pousar nelas.
  const linhasRetas = tracos.filter((t) => !t.fechado && t.pontos.length === 2);
  // Áreas preenchidas: componentes de tom claro, em células de 3 px (tolera hachura e ruído).
  const C = 3, CW = Math.ceil(W / C), CH = Math.ceil(H / C);
  const celula = new Int16Array(CW * CH).fill(-1);
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    const cont = new Map<number, number>();
    let neutro = 0, colorido = 0;
    for (let y = cy * C; y < Math.min(H, cy * C + C); y++) for (let x = cx * C; x < Math.min(W, cx * C + C); x++) {
      const c = cls[y * W + x];
      if (c >= 19) cont.set(c, (cont.get(c) ?? 0) + 1);
      else if (c >= 1) {
        // Ponte só com cor forte (tubo azul, rede verde); cinza-azulado de contorno conta como neutro.
        const ix = (y * W + x) * 4, mx = Math.max(d[ix], d[ix + 1], d[ix + 2]), mn = Math.min(d[ix], d[ix + 1], d[ix + 2]);
        if (mx && (mx - mn) / mx >= 0.4) colorido++; else neutro++;
      }
    }
    // Traço escuro neutro (contorno) separa áreas; traço colorido por cima (tubo, rede) é ponte: a área continua embaixo.
    if (neutro >= 2 && neutro >= colorido) continue;
    const top = [...cont].sort((a, b) => b[1] - a[1])[0];
    if (!colorido && top && top[1] >= (C * C) / 2) celula[cy * CW + cx] = top[0];
    else if (colorido) celula[cy * CW + cx] = PONTE;
  }
  const escuroCel = new Uint8Array(CW * CH);
  for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
    let n = 0;
    for (let y = cy * C; y < Math.min(H, cy * C + C); y++) for (let x = cx * C; x < Math.min(W, cx * C + C); x++) if (escuro(cls[y * W + x])) n++;
    if (n >= (C * C) / 3) escuroCel[cy * CW + cx] = 1;
  }
  const vista = new Uint8Array(CW * CH);
  // Área mínima de um símbolo preenchido (apoio, caixa); o resto (tamanho de área de verdade) vira polígono de área.
  const minArea = (12 / k / C) ** 2;
  const maxPonte = Math.max(2, Math.round(6 / k / C));
  const jaInicio = new Uint8Array(CW * CH);
  // Meio-tom de outra cor só conta como ponte colado num traço colorido (a borda borrada do próprio tubo).
  const pertoPonte = new Uint8Array(CW * CH);
  for (let j = 0; j < CW * CH; j++) if (celula[j] === PONTE) { const x = j % CW, y = (j / CW) | 0; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < CW && ny < CH) pertoPonte[ny * CW + nx] = 1; } }
  for (let i = 0; i < CW * CH; i++) {
    if (vista[i] || jaInicio[i] || celula[i] < 0) continue;
    const c = celula[i];
    // Busca em largura: a ponte (traço colorido) só é atravessada de lado a lado, nunca seguida ao comprido.
    const fila = [i]; vista[i] = 1;
    const corrida = new Map<number, number>([[i, 0]]);
    const cel: number[] = [], pontes: number[] = [];
    for (let f = 0; f < fila.length; f++) {
      const j = fila[f];
      if (celula[j] !== c) pontes.push(j); else cel.push(j);
      const x = j % CW, y = (j / CW) | 0, rj = corrida.get(j) ?? 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= CW || ny >= CH) continue;
        const q = ny * CW + nx;
        if (vista[q]) continue;
        if (celula[q] === c) { vista[q] = 1; corrida.set(q, 0); fila.push(q); }
        // Meio-tom de outra cor colado no traço colorido (borda borrada do tubo) também é ponte.
        else if ((celula[q] === PONTE || (celula[q] >= 19 && pertoPonte[q])) && rj < maxPonte) { vista[q] = 1; corrida.set(q, rj + 1); fila.push(q); }
      }
    }
    // Pontes que não chegaram a outro pedaço da área (beirada de linha colorida) ficam livres para outra área.
    const atravessa = new Set(pontesNoMeio(pontes, cel, CW));
    for (const j of pontes) if (!atravessa.has(j)) vista[j] = 0;
    let bx0 = CW, bx1 = 0, by0 = CH, by1 = 0;
    for (const j of cel) { const x = j % CW, y = (j / CW) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    // Pequena demais, ou faixa estreita (meio-tom ao lado de uma linha): não é área, e as pontes ficam livres.
    // (espessura média = células ÷ maior lado da caixa: meio-tom ao longo de linhas dá 1 ou 2 células)
    if (cel.length < minArea || Math.min(bx1 - bx0 + 1, by1 - by0 + 1) < 4 || cel.length / Math.max(bx1 - bx0 + 1, by1 - by0 + 1) < 4) {
      // Descartada: as células voltam a ficar livres (podem ser ponte de uma área maior que venha depois).
      for (const j of atravessa) vista[j] = 0;
      for (const j of cel) { vista[j] = 0; jaInicio[j] = 1; }
      continue;
    }
    cel.push(...atravessa);
    // O preenchimento vai até o eixo da linha que o contorna (como no CAD): avança metade da faixa escura vizinha.
    const naRegiao = new Set(cel);
    const extra: number[] = [];
    const maxEscuro = Math.max(1, Math.round(6 / k / C));
    for (const j of cel) {
      const x = j % CW, y = (j / CW) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let n = 0;
        while (n <= maxEscuro) {
          const nx = x + dx * (n + 1), ny = y + dy * (n + 1);
          if (nx < 0 || ny < 0 || nx >= CW || ny >= CH || !escuroCel[ny * CW + nx]) break;
          n++;
        }
        if (!n || n > maxEscuro) continue;
        for (let t = 1; t <= Math.round(n / 2); t++) { const q = (y + dy * t) * CW + x + dx * t; if (!naRegiao.has(q)) { naRegiao.add(q); extra.push(q); } }
      }
    }
    const contorno = contornoExterno([...cel, ...extra], CW, CH);
    if (contorno.length < 4) continue;
    const s: [number, number, number] = [0, 0, 0]; let n = 0;
    for (const j of cel) { const x = (j % CW) * C, y = ((j / CW) | 0) * C; const p = (Math.min(H - 1, y + 1) * W + Math.min(W - 1, x + 1)) * 4; s[0] += d[p]; s[1] += d[p + 1]; s[2] += d[p + 2]; n++; }
    const alc = (maxEscuro + 1) * C * k;
    const { pts, lados } = ajustarAosEixos(limparOrtogonal(ajustarAosEixos(contorno.map(([x, y]) => [x * C * k, y * C * k] as P), linhasRetas, alc).pts, 2 * C * k), linhasRetas, alc);
    if (pts.length < 4 || Math.abs(areaPts(pts)) < 1) continue;
    // Contorno inteiro numa pena só (mesma cor e espessura em todos os lados, sem passar das pontas): é o traço da
    // própria área, como no CAD (polígono preenchido com contorno). Pena diferente num lado (guarda-corpo sobre a
    // borda do tabuleiro) mantém as linhas soltas.
    let perim = 0, coberto = 0;
    const doContorno: Traco[] = [];
    const pequena = cel.length < (24 / k / C) ** 2;
    const encostadas: Traco[] = [];
    const sobras: Traco[] = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      perim += L;
      const t = lados[i];
      if (!t) return;
      // O que passa da ponta do lado (chamada de cota alinhada com a borda) continua como linha solta.
      const horiz = Math.abs(a[1] - b[1]) < 1e-6, ax = horiz ? 0 : 1;
      const lo = Math.min(a[ax], b[ax]), hi = Math.max(a[ax], b[ax]);
      const t0 = Math.min(t.pontos[0][ax], t.pontos[1][ax]), t1 = Math.max(t.pontos[0][ax], t.pontos[1][ax]);
      const f = Math.max(2, t.espessura);
      const pedaco = (u0: number, u1: number): Traco => ({ ...t, id: -1, pontos: horiz ? [[u0, t.pontos[0][1]], [u1, t.pontos[0][1]]] : [[t.pontos[0][0], u0], [t.pontos[0][0], u1]] });
      coberto += Math.max(0, Math.min(hi, t1) - Math.max(lo, t0));
      // Área pequena (símbolo preenchido) não corta linhas compridas: só fica com as que cabem no lado.
      if (pequena && (t0 < lo - f || t1 > hi + f)) { if (!encostadas.includes(t)) encostadas.push(t); return; }
      if (t0 < lo - f) sobras.push(pedaco(t0, lo));
      if (t1 > hi + f) sobras.push(pedaco(hi, t1));
      if (!doContorno.includes(t)) doContorno.push(t);
    });
    const rgb = (h?: string) => (h ? [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16)) : [0, 0, 0]);
    // Símbolo preenchido (apoio, caixa) só existe fechado por linhas escuras em volta; meio-tom solto não é peça.
    if (pequena && coberto < 0.8 * perim) continue;
    const todasDoLado = [...doContorno, ...encostadas];
    const uniforme = todasDoLado.length >= 3 && todasDoLado.every((t) => {
      const c0 = rgb(todasDoLado[0].contorno), c = rgb(t.contorno);
      return Math.hypot(c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]) <= 60 && Math.max(t.espessura, todasDoLado[0].espessura) / Math.min(t.espessura, todasDoLado[0].espessura) <= 1.6;
    });
    const tracoDaArea = uniforme && coberto >= 0.8 * perim ? doContorno : [];
    for (const t of tracoDaArea) { const ix = tracos.indexOf(t); if (ix >= 0) tracos.splice(ix, 1); const jx = linhasRetas.indexOf(t); if (jx >= 0) linhasRetas.splice(jx, 1); }
    if (tracoDaArea.length) for (const t of sobras) { const nt = { ...t, id: id++ }; tracos.push(nt); linhasRetas.push(nt); }
    const comPena = uniforme && coberto >= 0.8 * perim ? todasDoLado : [];
    const pena = comPena.length ? { contorno: comPena[0].contorno, espessura: comPena.reduce((v, t) => v + t.espessura, 0) / comPena.length } : { espessura: 0 };
    tracos.push({ id: id++, pontos: [...pts, pts[0]], curvo: false, fechado: true, preenchimento: hex(s, n), ...pena });
  }

  // Lados dos símbolos já viraram o contorno do símbolo: as linhas soltas sobre eles saem.
  const caixasSim = tracos.filter((t) => t.fechado && t.espessura > 0 && t.pontos.length <= 26).map((t) => {
    const xs = t.pontos.map((p) => p[0]), ys = t.pontos.map((p) => p[1]); const f = 2 * k;
    return { x0: Math.min(...xs) - f, y0: Math.min(...ys) - f, x1: Math.max(...xs) + f, y1: Math.max(...ys) + f };
  }).filter((c) => Math.max(c.x1 - c.x0, c.y1 - c.y0) <= SIMBOLO_MAX_PT + 4 * k);
  const sobreSimbolo = (t: Traco) => !t.fechado && t.pontos.length === 2 && caixasSim.some((c) => t.pontos.every((p) => p[0] >= c.x0 && p[0] <= c.x1 && p[1] >= c.y0 && p[1] <= c.y1));
  const marcasInternas = new Set<number>();
  // As marcas (X, cruz) que acabamos de criar ficam; só saem as linhas vindas das faixas.
  for (const t of tracos) if (!t.fechado && t.espessura === 0.6) marcasInternas.add(t.id);
  for (let i = tracos.length - 1; i >= 0; i--) if (!marcasInternas.has(tracos[i].id) && sobreSimbolo(tracos[i])) tracos.splice(i, 1);

  // ------------------------------------------------------------ textos
  // Altura das letras: a caixa do OCR varia com acentos e descendentes, então a altura próxima da típica vira a típica;
  // o negrito (títulos de bloco da legenda) ganha um pouco de altura, como o corpo maior do título no PDF vetorial.
  const saidaTextos: TextoPdf[] = textosBons.map((t, i) => {
    const hb = t.angulo ? t.x1 - t.x0 : t.y1 - t.y0;
    const negrito = !t.angulo && pesoTipico > 0 && t.texto.length >= 4 && peso[i] >= pesoTipico * 1.25;
    const hq = Math.abs(hb - alturaTipica) <= alturaTipica * 0.35 ? alturaTipica : hb;
    return {
      id: i + 1, texto: t.texto, x: ((t.x0 + t.x1) / 2) * k, y: ((t.y0 + t.y1) / 2) * k,
      largura: (t.angulo ? t.y1 - t.y0 : t.x1 - t.x0) * k, altura: hq * (negrito ? 1.12 : 1) * k, angulo: t.angulo ?? 0,
    };
  });
  return { tracos, textos: saidaTextos, ptPorPx: k };
}

/** Ajustes da leitura de texto: barra vertical lida no lugar da barra inclinada, espaços repetidos. */
export function normalizarTexto(s: string) {
  return s.replace(/\s+\|\s+/g, " / ").replace(/\s{2,}/g, " ").trim();
}

/** Texto do OCR que vale a pena usar: confiança boa, ou mais baixa só para textos longos. */
export function textoConfiavel(t: TextoImagem) {
  const s = t.texto.trim();
  if (!s || !/[\p{L}\d]/u.test(s)) return false;
  // Formatos estreitos (cota, etiqueta, nível) quase não acontecem por acaso: valem com confiança menor.
  if (/^\d{1,4}[.,]\d{1,3}\s?(?:m|cm|mm|m²|m2)?$/.test(s)) return t.confianca >= 10;
  if (/^[A-Z]{1,3}-?\d{1,3}$/.test(s)) return t.confianca >= 60;
  // Texto curto partido em pedaços ("O ox"): é símbolo lido como letra (círculo = "O") junto com a etiqueta dele.
  if (s.length <= 6 && /\s/.test(s)) return false;
  if (s.length <= 2) return t.confianca >= 80 && /^(?:[A-Z0-9]{1,2}|\d\s?m)$/.test(s);
  if (s.length <= 4) return t.confianca >= 70;
  return t.confianca >= 55;
}

/** Forma de um componente pequeno: anel (fechado, vazado) ou cheio; círculo ou retângulo; marca interna. */
function simbolo(pix: number[], x0: number, y0: number, w: number, h: number, W: number) {
  const m = new Uint8Array(w * h);
  for (const p of pix) m[(((p / W) | 0) - y0) * w + ((p % W) - x0)] = 1;
  const ocup = pix.length / (w * h);
  // Fundo alcançável pela borda da caixa: o resto do fundo está fechado dentro do símbolo.
  const fora = new Uint8Array(w * h);
  const fila: number[] = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (!m[y * w + x] && !fora[y * w + x]) { fora[y * w + x] = 1; fila.push(y * w + x); }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (!m[y * w + x] && !fora[y * w + x]) { fora[y * w + x] = 1; fila.push(y * w + x); }
  while (fila.length) {
    const i = fila.pop()!; const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!m[j] && !fora[j]) { fora[j] = 1; fila.push(j); }
    }
  }
  let dentro = 0;
  for (let i = 0; i < w * h; i++) if (!m[i] && !fora[i]) dentro++;
  const cheio = ocup > 0.7;
  if (!cheio && dentro < w * h * 0.08) return null; // aberto (arco, traço solto)
  // Círculo: os cantos da caixa ficam vazios.
  const canto = (cx: number, cy: number) => { let n = 0, t = 0; const r = Math.max(1, Math.round(Math.min(w, h) * 0.12)); for (let y = cy; y < cy + r; y++) for (let x = cx; x < cx + r; x++) { t++; if (m[y * w + x]) n++; } return n / t; };
  const cantos = [canto(0, 0), canto(w - Math.max(1, Math.round(Math.min(w, h) * 0.12)), 0), canto(0, h - Math.max(1, Math.round(Math.min(w, h) * 0.12))), canto(w - Math.max(1, Math.round(Math.min(w, h) * 0.12)), h - Math.max(1, Math.round(Math.min(w, h) * 0.12)))];
  const circulo = cantos.every((v) => v < 0.25);
  let marca: "x" | "cruz" | "ponto" | undefined;
  if (!cheio) {
    // Amostra ao longo das diagonais e dos eixos, longe da borda.
    const amostra = (f: (t: number) => [number, number]) => { let n = 0, t = 0; for (let a = 0.3; a <= 0.7; a += 0.02) { const [x, y] = f(a); t++; if (m[Math.round(y) * w + Math.round(x)]) n++; } return n / t; };
    const diag = Math.min(amostra((t) => [t * (w - 1), t * (h - 1)]), amostra((t) => [t * (w - 1), (1 - t) * (h - 1)]));
    const orto = Math.min(amostra((t) => [t * (w - 1), (h - 1) / 2]), amostra((t) => [(w - 1) / 2, t * (h - 1)]));
    const centro = (() => { let n = 0, t = 0; for (let y = Math.round(h * 0.42); y <= Math.round(h * 0.58); y++) for (let x = Math.round(w * 0.42); x <= Math.round(w * 0.58); x++) { t++; if (m[y * w + x]) n++; } return t ? n / t : 0; })();
    marca = diag > 0.6 ? "x" : orto > 0.6 ? "cruz" : centro > 0.5 ? "ponto" : undefined;
  }
  return { cheio, circulo, marca };
}

/** Pixels do componente sem os traços finos (espessura até `fino` px), no maior pedaço que sobra. */
function nucleo(pix: number[], x0: number, y0: number, w: number, h: number, W: number, fino: number) {
  const m = new Uint8Array(w * h);
  for (const p of pix) m[(((p / W) | 0) - y0) * w + ((p % W) - x0)] = 1;
  const hr = new Uint16Array(w * h), vr = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; ) { if (!m[y * w + x]) { x++; continue; } let e = x; while (e < w && m[y * w + e]) e++; for (let t = x; t < e; t++) hr[y * w + t] = e - x; x = e; }
  for (let x = 0; x < w; x++) for (let y = 0; y < h; ) { if (!m[y * w + x]) { y++; continue; } let e = y; while (e < h && m[e * w + x]) e++; for (let t = y; t < e; t++) vr[t * w + x] = e - y; y = e; }
  const k = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (m[i] && Math.min(hr[i], vr[i]) > fino) k[i] = 1;
  const vis = new Uint8Array(w * h);
  let melhor: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!k[i] || vis[i]) continue;
    const comp: number[] = [], fila = [i]; vis[i] = 1;
    while (fila.length) {
      const j = fila.pop()!; comp.push(j); const x = j % w, y = (j / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue; const q = ny * w + nx; if (k[q] && !vis[q]) { vis[q] = 1; fila.push(q); } }
    }
    if (comp.length > melhor.length) melhor = comp;
  }
  if (!melhor.length) return null;
  let a0 = w, b0 = h, a1 = 0, b1 = 0;
  for (const j of melhor) { const x = j % w, y = (j / w) | 0; if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
  return { pix: melhor.map((j) => (y0 + ((j / w) | 0)) * W + x0 + (j % w)), x0: x0 + a0, y0: y0 + b0, w: a1 - a0 + 1, h: b1 - b0 + 1 };
}

/** Quarto de círculo aberto (giro de porta): devolve os pontos do arco em pixels, ou null. */
function arcoDePorta(pix: number[], x0: number, y0: number, w: number, h: number, W: number, k: number): [number, number][] | null {
  if (Math.max(w, h) * k < 12 || Math.max(w, h) * k > 140 || Math.max(w, h) / Math.max(1, Math.min(w, h)) > 1.35) return null;
  const r = (w + h) / 2 - 1;
  const tol = Math.max(2, r * 0.06);
  let melhor: { cx: number; cy: number; f: number } | null = null;
  for (const [cx, cy] of [[x0, y0], [x0 + w - 1, y0], [x0, y0 + h - 1], [x0 + w - 1, y0 + h - 1]]) {
    let n = 0;
    const setores = new Set<number>();
    for (const p of pix) {
      const x = p % W, y = (p / W) | 0;
      const dd = Math.hypot(x - cx, y - cy);
      if (Math.abs(dd - r) <= tol) { n++; setores.add(Math.floor((Math.atan2(Math.abs(y - cy), Math.abs(x - cx)) / (Math.PI / 2)) * 10)); }
    }
    const f = n / pix.length;
    if (setores.size >= 8 && f >= 0.4 && (!melhor || f > melhor.f)) melhor = { cx, cy, f };
  }
  if (!melhor) return null;
  const sx = melhor.cx === x0 ? 1 : -1, sy = melhor.cy === y0 ? 1 : -1;
  return Array.from({ length: 10 }, (_, i) => { const a = (i / 9) * (Math.PI / 2); return [melhor!.cx + sx * r * Math.cos(a), melhor!.cy + sy * r * Math.sin(a)] as [number, number]; });
}

/** Contorno externo de um conjunto de células (4-conexo), simplificado nos cantos. Coordenadas em células. */
function contornoExterno(cel: number[], CW: number, CH: number): [number, number][] {
  const dentro = new Uint8Array(CW * CH);
  for (const j of cel) dentro[j] = 1;
  const em = (x: number, y: number) => x >= 0 && y >= 0 && x < CW && y < CH && dentro[y * CW + x] === 1;
  // Arestas orientadas da borda (célula dentro à esquerda do sentido de percurso).
  const prox = new Map<string, [number, number][]>();
  const add = (a: [number, number], b: [number, number]) => { const k = `${a[0]},${a[1]}`; (prox.get(k) ?? prox.set(k, []).get(k)!).push(b); };
  for (const j of cel) {
    const x = j % CW, y = (j / CW) | 0;
    if (!em(x, y - 1)) add([x, y], [x + 1, y]);
    if (!em(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
    if (!em(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
    if (!em(x - 1, y)) add([x, y + 1], [x, y]);
  }
  // Começa pelo canto superior esquerdo (garante o contorno externo, não o de um furo).
  let ini: [number, number] | null = null;
  for (const k of prox.keys()) { const [x, y] = k.split(",").map(Number); if (!ini || y < ini[1] || (y === ini[1] && x < ini[0])) ini = [x, y]; }
  if (!ini) return [];
  const caminho: [number, number][] = [ini];
  let atual = ini, dirAnt: [number, number] = [1, 0];
  for (let passos = 0; passos < cel.length * 4 + 8; passos++) {
    const op = prox.get(`${atual[0]},${atual[1]}`);
    if (!op?.length) break;
    // Em cruzamentos, prefere virar à direita (mantém o contorno externo).
    op.sort((a, b) => giro(dirAnt, [b[0] - atual[0], b[1] - atual[1]]) - giro(dirAnt, [a[0] - atual[0], a[1] - atual[1]]));
    const nx = op.shift()!;
    dirAnt = [nx[0] - atual[0], nx[1] - atual[1]];
    atual = nx;
    if (atual[0] === ini[0] && atual[1] === ini[1]) break;
    caminho.push(atual);
  }
  // Tira pontos colineares e degraus de uma célula (ruído do contorno).
  const simples = caminho.filter((p, i) => {
    const a = caminho[(i - 1 + caminho.length) % caminho.length], b = caminho[(i + 1) % caminho.length];
    return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
  });
  return simplificarDegraus(simples);
}
const giro = (a: [number, number], b: [number, number]) => a[0] * b[1] - a[1] * b[0];

/**
 * Lados do contorno (em degraus de célula) levados ao eixo da linha paralela que o acompanha, quando há: no CAD o
 * preenchimento vai até o eixo da pena que o contorna. Sem linha ao lado, o lado fica onde a cor termina.
 */
function ajustarAosEixos(pts: P[], linhas: Traco[], alcance: number): { pts: P[]; lados: (Traco | null)[] } {
  const out = pts.map((p) => [p[0], p[1]] as P);
  const lados: (Traco | null)[] = out.map(() => null);
  const n = out.length;
  const sinal = Math.sign(areaPts(out)) || 1;
  for (let i = 0; i < n; i++) {
    const a = out[i], b = out[(i + 1) % n];
    // Normal para fora: o lado avança até o alcance para fora, mas para dentro só um pouco (não atravessa a área).
    const nx = sinal * (b[1] - a[1]), ny = -sinal * (b[0] - a[0]);
    const horiz = Math.abs(a[1] - b[1]) < 1e-6, vert = Math.abs(a[0] - b[0]) < 1e-6;
    if (!horiz && !vert) continue;
    const fixo = horiz ? a[1] : a[0];
    const lo = Math.min(horiz ? a[0] : a[1], horiz ? b[0] : b[1]), hi = Math.max(horiz ? a[0] : a[1], horiz ? b[0] : b[1]);
    if (hi - lo < 4) continue;
    let melhor: { v: number; d: number; t: Traco } | null = null;
    for (const t of linhas) {
      const [p, q] = t.pontos;
      const th = Math.abs(p[1] - q[1]) < 0.01, tv = Math.abs(p[0] - q[0]) < 0.01;
      if ((horiz && !th) || (vert && !tv)) continue;
      const v = horiz ? p[1] : p[0];
      const d = Math.abs(v - fixo);
      const paraFora = (v - fixo) * (horiz ? ny : nx) > 0;
      if (d > (paraFora ? alcance : Math.min(alcance, 2.5))) continue;
      const t0 = Math.min(horiz ? p[0] : p[1], horiz ? q[0] : q[1]), t1 = Math.max(horiz ? p[0] : p[1], horiz ? q[0] : q[1]);
      const ov = Math.min(hi, t1) - Math.max(lo, t0);
      if (ov < 0.5 * (hi - lo)) continue;
      if (!melhor || d < melhor.d) melhor = { v, d, t };
    }
    if (!melhor) continue;
    if (horiz) { a[1] = melhor.v; b[1] = melhor.v; } else { a[0] = melhor.v; b[0] = melhor.v; }
    lados[i] = melhor.t;
  }
  return { pts: out, lados };
}

function areaPts(p: P[]) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }

/** Tira degraus menores que `tol` de um contorno ortogonal: lado curto entre dois paralelos vira um lado só (na
 * posição do mais comprido); lado curto entre dois perpendiculares vira o canto onde eles se cruzam. */
function limparOrtogonal(entrada: P[], tol: number): P[] {
  const p = entrada.map((q) => [q[0], q[1]] as P);
  const hz = (a: P, b: P) => Math.abs(a[1] - b[1]) < 1e-6, vt = (a: P, b: P) => Math.abs(a[0] - b[0]) < 1e-6;
  const arrumar = () => {
    let mudou = true;
    while (mudou && p.length > 3) {
      mudou = false;
      for (let i = 0; i < p.length; i++) {
        const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
        if (Math.hypot(b[0] - c[0], b[1] - c[1]) < 0.01 || (hz(a, b) && hz(b, c)) || (vt(a, b) && vt(b, c))) { p.splice(i, 1); mudou = true; break; }
      }
    }
  };
  arrumar();
  for (let volta = 0; volta < 50 && p.length > 4; volta++) {
    const n = p.length;
    let iMin = -1, lMin = tol;
    for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < lMin) { lMin = L; iMin = i; } }
    if (iMin < 0) break;
    const i0 = (iMin - 1 + n) % n, i1 = iMin, i2 = (iMin + 1) % n, i3 = (iMin + 2) % n;
    const ant: [P, P] = [p[i0], p[i1]], prox: [P, P] = [p[i2], p[i3]];
    const antH = hz(...ant), proxH = hz(...prox), antV = vt(...ant), proxV = vt(...prox);
    if ((antH && proxH) || (antV && proxV)) {
      const la = Math.hypot(ant[1][0] - ant[0][0], ant[1][1] - ant[0][1]), lp = Math.hypot(prox[1][0] - prox[0][0], prox[1][1] - prox[0][1]);
      const ax = antH ? 1 : 0, v = la >= lp ? ant[0][ax] : prox[0][ax];
      for (const j of [i0, i1, i2, i3]) p[j][ax] = v;
    } else if ((antH && proxV) || (antV && proxH)) {
      const canto: P = antH ? [prox[0][0], ant[0][1]] : [ant[0][0], prox[0][1]];
      p[i1] = canto; p[i2] = [canto[0], canto[1]];
    } else break;
    arrumar();
  }
  return p;
}

function simplificarDegraus(p: [number, number][]): [number, number][] {
  let pts = p;
  for (let volta = 0; volta < 4 && pts.length > 4; volta++) {
    const saida: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      // Aresta de até 2 células entre duas compridas: degrau de ruído, some.
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) <= 2 && pts.length > 4) {
        const c = pts[(i + 2) % pts.length];
        const horizontalAntes = saida.length ? saida[saida.length - 1][1] === a[1] : false;
        saida.push(horizontalAntes ? [c[0], a[1]] : [a[0], c[1]]);
        i++;
        continue;
      }
      saida.push(a);
    }
    pts = saida.filter((q, i) => {
      const a = saida[(i - 1 + saida.length) % saida.length], b = saida[(i + 1) % saida.length];
      return !((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1]));
    });
  }
  return pts;
}

/** Monta a folha "vetorial" equivalente à imagem, para o leitor geral. */
export function folhaDaImagem(base: FolhaPdf, r: ResultadoRaster): FolhaPdf {
  // Traço sem comprimento não tem direção: fica de fora.
  const tracos = r.tracos.filter((t) => t.fechado || t.pontos.some((p) => Math.hypot(p[0] - t.pontos[0][0], p[1] - t.pontos[0][1]) > 0.05));
  return { ...base, tracos, textos: r.textos, imagens: [] };
}

/**
 * Junta a leitura de texto da imagem em pé com a da imagem girada 90° no sentido horário (textos verticais,
 * como as cotas laterais). `altura` é a altura da imagem original em pixels.
 */
export function juntarPassadas(emPe: TextoImagem[], girada: TextoImagem[], altura: number): TextoImagem[] {
  const todos = corrigirEtiquetas([...emPe, ...girada]);
  emPe = todos.slice(0, emPe.length); girada = todos.slice(emPe.length);
  const verticais = girada.filter(textoConfiavel)
    .map((t) => ({ ...t, x0: t.y0, x1: t.y1, y0: altura - t.x1, y1: altura - t.x0, angulo: 90 }))
    .filter((t) => !emPe.some((u) => textoConfiavel(u) && u.x0 < t.x1 && u.x1 > t.x0 && u.y0 < t.y1 && u.y1 > t.y0));
  return [...emPe, ...verticais];
}

/**
 * Confusões típicas do reconhecimento em siglas com número (O/0, Z/2, I/l/1, S/5, B/8): corrige pela lista de
 * etiquetas citadas nos textos longos da própria folha ("T1 e T2: ramais"). Sem citação, o texto fica como veio.
 */
const TROCAS: Record<string, string> = { O: "0", Q: "0", D: "0", Z: "2", I: "1", l: "1", "|": "1", S: "5", B: "8", G: "6" };
export function corrigirEtiquetas(ts: TextoImagem[]): TextoImagem[] {
  const limpa = (s: string) => s.replace(/\b([A-Z]{1,3}-?)[O?]+(\d)/g, (_m, a, d) => `${a}0${d}`).replace(/\b([A-Z]{1,3}-?\d)\?/g, "$1");
  const fixos = ts.map((t) => ({ ...t, texto: limpa(t.texto) }));
  const citadas = new Set<string>();
  for (const t of fixos) if (t.texto.length > 6) for (const m of t.texto.matchAll(/\b([A-Z]{1,3}-?\d{1,3})\b/g)) citadas.add(m[1]);
  return fixos.map((t) => {
    const s = t.texto.trim();
    if (s.length > 7 || citadas.has(s) || !/^[A-Z]{1,3}-?[A-Za-z0-9|]{1,3}$/.test(s)) return t;
    const m = s.match(/^([A-Z]{1,3}-?)(.+)$/);
    if (!m) return t;
    const fim = [...m[2]].map((c) => (/\d/.test(c) ? c : TROCAS[c] ?? c)).join("");
    const nova = m[1] + fim;
    // Também tenta tirar a última letra do prefixo ("TZ" → "T2").
    const alt = s.length >= 2 ? s.slice(0, -1) + (TROCAS[s.slice(-1)] ?? s.slice(-1)) : s;
    const escolhida = citadas.has(nova) ? nova : citadas.has(alt) ? alt : null;
    return escolhida ? { ...t, texto: escolhida, confianca: Math.max(t.confianca, 70) } : t;
  });
}

/** Junta duas leituras da mesma imagem (resoluções diferentes): onde as caixas se sobrepõem, fica a mais confiável. */
export function unirLeituras(a: TextoImagem[], b: TextoImagem[]): TextoImagem[] {
  const nota = (t: TextoImagem) => (textoConfiavel(t) ? 100 : 0) + t.confianca;
  const sobre = (t: TextoImagem, u: TextoImagem) => {
    const ix = Math.min(t.x1, u.x1) - Math.max(t.x0, u.x0), iy = Math.min(t.y1, u.y1) - Math.max(t.y0, u.y0);
    if (ix <= 0 || iy <= 0) return false;
    const menor = Math.min((t.x1 - t.x0) * (t.y1 - t.y0), (u.x1 - u.x0) * (u.y1 - u.y0));
    return (ix * iy) / Math.max(1, menor) > 0.3;
  };
  const r = [...a];
  for (const t of b) {
    const i = r.findIndex((u) => sobre(t, u));
    if (i < 0) r.push(t);
    else if (nota(t) > nota(r[i])) r[i] = t;
  }
  return r;
}

/**
 * Segunda leitura dos textos curtos duvidosos (etiqueta "T1" lida como "Ta"): `lerRecorte` lê só aquela caixa,
 * ampliada, como uma linha. Fica a nova leitura quando ela passa no critério de confiança.
 */
export async function refinarTextos(ts: TextoImagem[], lerRecorte: (t: TextoImagem) => Promise<TextoImagem | null>): Promise<TextoImagem[]> {
  const alturas = ts.filter(textoConfiavel).map((t) => t.y1 - t.y0).sort((a, b) => a - b);
  const tipica = alturas.length ? alturas[Math.floor(alturas.length / 2)] : 16;
  const r: TextoImagem[] = [];
  for (const t of ts) {
    const s = t.texto.trim();
    if (textoConfiavel(t) || t.confianca < 15 || s.length > 8 || t.y1 - t.y0 > tipica * 2) { r.push(t); continue; }
    const n = await lerRecorte(t);
    // Na releitura ampliada, sigla ou cota no formato certo vale com confiança menor (o recorte só tem ela).
    const formato = n && (/^[A-Z]{1,3}-?\d{1,3}$/.test(n.texto.trim()) || /^\d{1,4}[.,]\d{1,3}\s?(?:m|cm|mm)?$/.test(n.texto.trim()));
    r.push(n && (textoConfiavel(n) || (formato && n.confianca >= 30)) ? { ...t, texto: n.texto.trim(), confianca: Math.max(n.confianca, 81) } : t);
  }
  return r;
}

/**
 * Textos que a leitura da página inteira deixou passar (etiquetas curtas e isoladas como "C1", "B2", "2,00 m",
 * sobre fundo colorido): grupos de manchas do tamanho de letra, alinhadas, fora dos textos já lidos. Cada grupo
 * é relido sozinho, ampliado; fica só o que sai no formato de etiqueta, cota ou palavra confiável.
 */
export async function lerTextosPerdidos(img: ImagemRgba, ts: TextoImagem[], lerRecorte: (t: TextoImagem, variante?: VarianteRecorte) => Promise<TextoImagem | null>): Promise<TextoImagem[]> {
  const W = img.largura, H = img.altura, d = img.dados;
  const bons = ts.filter(textoConfiavel);
  const alturas = bons.filter((t) => !t.angulo).map((t) => t.y1 - t.y0).sort((a, b) => a - b);
  if (!alturas.length) return [];
  const tipica = alturas[Math.floor(alturas.length / 2)];
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { const l = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; if (l < 140) m[i] = 1; }
  for (const t of bons) for (let y = Math.max(0, Math.floor(t.y0) - 2); y <= Math.min(H - 1, Math.ceil(t.y1) + 2); y++) for (let x = Math.max(0, Math.floor(t.x0) - 2); x <= Math.min(W - 1, Math.ceil(t.x1) + 2); x++) m[y * W + x] = 0;
  // Manchas do tamanho de uma letra.
  const vis = new Uint8Array(W * H);
  const letras: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const pilha: number[] = [];
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || vis[i]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0, grande = false;
    pilha.length = 0; pilha.push(i); vis[i] = 1;
    while (pilha.length) {
      const j = pilha.pop()!; n++;
      const x = j % W, y = (j / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x1 - x0 > tipica * 3 || y1 - y0 > tipica * 3) grande = true;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (m[q] && !vis[q]) { vis[q] = 1; pilha.push(q); }
      }
    }
    const h = y1 - y0 + 1, w = x1 - x0 + 1;
    if (grande || h < tipica * 0.4 || h > tipica * 1.8 || w > tipica * 1.5 || n < 6) continue;
    // Letra tem traço: nem caixa cheia (marcador) nem anel vazio grande.
    if (n / (w * h) > 0.85 && w > 3 && h > 3) continue;
    letras.push({ x0, y0, x1, y1 });
  }
  // Letras vizinhas na mesma linha formam uma palavra.
  letras.sort((a, b) => a.x0 - b.x0);
  const grupos: { x0: number; y0: number; x1: number; y1: number; n: number }[] = [];
  for (const l of letras) {
    const g = grupos.find((q) => l.x0 - q.x1 <= tipica * 0.9 && l.x0 >= q.x0 && Math.min(q.y1, l.y1) - Math.max(q.y0, l.y0) >= 0.5 * Math.min(q.y1 - q.y0, l.y1 - l.y0));
    if (g) { g.x1 = Math.max(g.x1, l.x1); g.y0 = Math.min(g.y0, l.y0); g.y1 = Math.max(g.y1, l.y1); g.n++; }
    else grupos.push({ ...l, n: 1 });
  }
  // Siglas citadas nas notas da folha ("QX é uma peça especial"): valem mesmo sem número.
  const citadas = new Set(bons.filter((t) => t.texto.length > 8).flatMap((t) => t.texto.split(/[\s,.;:()]+/)).filter((w) => /^[A-Z]{1,3}-?\d{0,3}$/.test(w) && w.length >= 2));
  const r: TextoImagem[] = [];
  for (const g of grupos) {
    if (g.n < 2 || g.n > 12 || g.y1 - g.y0 + 1 < tipica * 0.45) continue;
    const caixa = { texto: "", confianca: 0, x0: g.x0, y0: g.y0, x1: g.x1 + 1, y1: g.y1 + 1 };
    // O leitor de texto erra de um jeito diferente em cada enquadramento: tenta justo, com margem e em preto e
    // branco (letra sobre fundo colorido), até sair no formato.
    for (const variante of VARIANTES) {
      const n = await lerRecorte(caixa, variante);
      if (!n) continue;
      let s = normalizarTexto(n.texto);
      // Letras de mesmo desenho em caixa alta e baixa (c, o, s, x...): "c2" vale "C2" quando "C2" é citada.
      if (s !== s.toUpperCase() && citadas.has(s.toUpperCase())) s = s.toUpperCase();
      const formato = /^[A-Z]{1,3}-?\d{1,3}$/.test(s) || /^\d{1,4}[.,]\d{1,3}\s?(?:m|cm|mm)?$/.test(s);
      if ((formato && n.confianca >= 40) || (citadas.has(s) && n.confianca >= 50) || (s.length >= 3 && textoConfiavel({ ...n, texto: s }))) { r.push({ ...n, texto: s, x0: g.x0, y0: g.y0, x1: g.x1 + 1, y1: g.y1 + 1, confianca: Math.max(n.confianca, 81) }); break; }
    }
  }
  return r;
}
