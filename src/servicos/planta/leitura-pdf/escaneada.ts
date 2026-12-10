/**
 * Leitura de folha escaneada (só imagem): o mesmo caminho no navegador e nos testes.
 *
 * Recebe a folha desenhada em duas resoluções (150 dpi para as linhas, 300 dpi para o texto) e um motor de
 * reconhecimento de texto. Lê os textos em pé (as duas resoluções), relê as etiquetas curtas duvidosas e as
 * que ficaram de fora, lê os textos verticais com a imagem girada e devolve a folha equivalente à vetorial,
 * pronta para o leitor geral.
 */
import type { FolhaPdf } from "./extrair";
import {
  vetorizar, folhaDaImagem, textoConfiavel, juntarPassadas, unirLeituras, refinarTextos, lerTextosPerdidos,
  type ImagemRgba, type TextoImagem, type VarianteRecorte,
} from "./raster";

export type MotorTexto = {
  /** Lê a imagem inteira (texto esparso): uma entrada por linha, com caixa em pixels da imagem. */
  linhas(img: ImagemRgba): Promise<TextoImagem[]>;
  /** Lê a imagem como uma única linha de texto. */
  linha(img: ImagemRgba): Promise<{ texto: string; confianca: number }>;
};

/** A folha tem conteúdo só em imagem: sem desenho vetorial nem texto que o leitor geral possa usar. */
export function folhaEscaneada(f: FolhaPdf) {
  const areaFolha = f.largura * f.altura;
  const areaImagens = f.imagens.reduce((s, i) => s + Math.abs(i.largura * i.altura), 0);
  const textos = f.textos.filter((t) => t.texto.trim()).length;
  return areaImagens >= areaFolha * 0.3 && f.tracos.length < 30 && textos < 5;
}

/**
 * Planta colada como imagem numa prancha vetorial (moldura e carimbo em texto e linhas, desenho em imagem):
 * devolve a caixa da imagem quando ela ocupa boa parte da folha e quase nada vetorial está desenhado sobre ela.
 */
export function plantaEmImagem(f: FolhaPdf): { x0: number; y0: number; x1: number; y1: number } | null {
  if (folhaEscaneada(f)) return null;
  const areaFolha = f.largura * f.altura;
  const maior = [...f.imagens].sort((a, b) => Math.abs(b.largura * b.altura) - Math.abs(a.largura * a.altura))[0];
  if (!maior || Math.abs(maior.largura * maior.altura) < areaFolha * 0.25) return null;
  const cx = { x0: Math.min(maior.x, maior.x + maior.largura), y0: Math.min(maior.y, maior.y + maior.altura), x1: Math.max(maior.x, maior.x + maior.largura), y1: Math.max(maior.y, maior.y + maior.altura) };
  const dentro = (x: number, y: number) => x > cx.x0 + 2 && x < cx.x1 - 2 && y > cx.y0 + 2 && y < cx.y1 - 2;
  const tracosDentro = f.tracos.filter((t) => t.pontos.every((p) => dentro(p[0], p[1]))).length;
  const textosDentro = f.textos.filter((t) => t.texto.trim() && dentro(t.x, t.y)).length;
  return tracosDentro < 30 && textosDentro < 5 ? cx : null;
}

/**
 * Junta a leitura da imagem com o que já era vetorial: dentro da imagem valem as linhas e os textos lidos nela;
 * fora, os textos do PDF (exatos) no lugar dos lidos na imagem.
 */
export function juntarComVetorial(base: FolhaPdf, lida: FolhaPdf, caixa: { x0: number; y0: number; x1: number; y1: number }): FolhaPdf {
  const dentro = (x: number, y: number) => x >= caixa.x0 && x <= caixa.x1 && y >= caixa.y0 && y <= caixa.y1;
  const textos = [...lida.textos.filter((t) => dentro(t.x, t.y)), ...base.textos.filter((t) => !dentro(t.x, t.y))].map((t, i) => ({ ...t, id: i }));
  return { ...lida, textos };
}

/** Gira a imagem 90° no sentido horário. */
export function girarHorario(img: ImagemRgba): ImagemRgba {
  const W = img.largura, H = img.altura, s = img.dados;
  const d = new Uint8ClampedArray(W * H * 4);
  // (x, y) → (H − 1 − y, x), imagem nova com largura H.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, n = (x * H + (H - 1 - y)) * 4;
    d[n] = s[o]; d[n + 1] = s[o + 1]; d[n + 2] = s[o + 2]; d[n + 3] = 255;
  }
  return { largura: H, altura: W, dados: d };
}

/**
 * Recorte ampliado (interpolação bilinear) de uma região da imagem, com margem branca opcional e
 * binarização opcional. Região em pixels da imagem de origem (pode ser fracionária).
 */
export function recorteAmpliado(img: ImagemRgba, rx: number, ry: number, rw: number, rh: number, fator: number, margem = 0, binario = false): ImagemRgba {
  const W = img.largura, H = img.altura, s = img.dados;
  const ow = Math.max(1, Math.round(rw * fator)), oh = Math.max(1, Math.round(rh * fator));
  const L = ow + 2 * margem, A = oh + 2 * margem;
  const d = new Uint8ClampedArray(L * A * 4).fill(255);
  const px = (x: number, y: number, c: number) => s[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4 + c];
  for (let oy = 0; oy < oh; oy++) {
    const sy = ry + ((oy + 0.5) * rh) / oh - 0.5, y0 = Math.floor(sy), fy = sy - y0;
    for (let ox = 0; ox < ow; ox++) {
      const sx = rx + ((ox + 0.5) * rw) / ow - 0.5, x0 = Math.floor(sx), fx = sx - x0;
      const n = ((oy + margem) * L + ox + margem) * 4;
      for (let c = 0; c < 3; c++) {
        const v = (px(x0, y0, c) * (1 - fx) + px(x0 + 1, y0, c) * fx) * (1 - fy) + (px(x0, y0 + 1, c) * (1 - fx) + px(x0 + 1, y0 + 1, c) * fx) * fy;
        d[n + c] = v;
      }
      if (binario) { const l = 0.299 * d[n] + 0.587 * d[n + 1] + 0.114 * d[n + 2]; d[n] = d[n + 1] = d[n + 2] = l < 140 ? 0 : 255; }
    }
  }
  return { largura: L, altura: A, dados: d };
}

/** Resolução (dpi) da maior imagem da folha, quando o PDF informa o tamanho em pixels. */
export function dpiDaImagem(f: FolhaPdf): number | null {
  const maior = [...f.imagens].sort((a, b) => b.largura * b.altura - a.largura * a.altura)[0];
  return maior?.pixels && maior.largura > 0 ? (maior.pixels / maior.largura) * 72 : null;
}

/**
 * Desenha a folha nas duas resoluções da leitura: 150 dpi (ou menos, se passar de `maxPixels` no dobro) e o
 * dobro. Quando a imagem escaneada não tem mais detalhe que a primeira, o dobro é ampliado aqui mesmo, sem
 * depender da suavização de cada navegador: a mesma folha dá a mesma leitura em qualquer lugar.
 */
export async function imagensDaFolha(base: FolhaPdf, desenhar: (escala: number) => Promise<ImagemRgba>, maxPixels = Infinity): Promise<[ImagemRgba, ImagemRgba]> {
  const e = Math.min(150 / 72, Math.sqrt(maxPixels / (base.largura * base.altura)) / 2);
  const img = await desenhar(e);
  const dpi = dpiDaImagem(base);
  const img2 = dpi != null && dpi < e * 72 * 1.5 ? recorteAmpliado(img, 0, 0, img.largura, img.altura, 2) : await desenhar(e * 2);
  return [img, img2];
}

const metade = (ts: TextoImagem[]) => ts.map((t) => ({ ...t, x0: t.x0 / 2, x1: t.x1 / 2, y0: t.y0 / 2, y1: t.y1 / 2 }));

export type EtapaEscaneada = "texto" | "releitura" | "verticais" | "linhas";

/**
 * Lê a folha escaneada. `img` é a folha a 150 dpi e `img2` a mesma folha no dobro da resolução.
 * Devolve a folha montada (traços e textos em pontos do PDF), para `reconhecer`.
 */
export async function lerFolhaEscaneada(base: FolhaPdf, img: ImagemRgba, img2: ImagemRgba, motor: MotorTexto, aoAvancar?: (e: EtapaEscaneada) => void): Promise<FolhaPdf> {
  aoAvancar?.("texto");
  const emPe = unirLeituras(metade(await motor.linhas(img2)), await motor.linhas(img));

  aoAvancar?.("releitura");
  const recorte = async (t: TextoImagem, v?: VarianteRecorte) => {
    const m = 4;
    const x0 = Math.max(0, t.x0 * 2 - m), y0 = Math.max(0, t.y0 * 2 - m);
    const w = Math.min(img2.largura - x0, (t.x1 - t.x0) * 2 + 2 * m), h = Math.min(img2.altura - y0, (t.y1 - t.y0) * 2 + 2 * m);
    if (w <= 0 || h <= 0) return null;
    const r = await motor.linha(recorteAmpliado(img2, x0, y0, w, h, 2, v?.margem ? 24 : 0, !!v?.binario));
    const texto = r.texto.trim();
    return texto ? { ...t, texto, confianca: r.confianca } : null;
  };
  const refinados = await refinarTextos(emPe, recorte);
  const perdidos = await lerTextosPerdidos(img, refinados, recorte);
  // Leitura duvidosa que cobre uma etiqueta relida ("O ox" = símbolo + "QX"): sai, para não apagar o símbolo junto.
  const cobre = (t: TextoImagem, u: TextoImagem) => t.x0 < u.x1 && t.x1 > u.x0 && t.y0 < u.y1 && t.y1 > u.y0;
  const textos = [...refinados.filter((t) => textoConfiavel(t) || !perdidos.some((p) => cobre(t, p))), ...perdidos];

  aoAvancar?.("verticais");
  const girada = metade(await motor.linhas(girarHorario(img2)));
  const todos = juntarPassadas(textos, girada, img.altura);

  aoAvancar?.("linhas");
  return folhaDaImagem(base, vetorizar(img, base.largura, base.altura, todos));
}
