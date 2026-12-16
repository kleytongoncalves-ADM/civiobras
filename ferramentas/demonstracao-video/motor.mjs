// Motor da gravação: abre o Chromium de verdade numa tela virtual (Xvfb), grava a tela com o ffmpeg e oferece
// ações com cursor visível (mover, clicar, digitar, rolar) e marcação das legendas de cada passo.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const aqui = dirname(fileURLToPath(import.meta.url));
const CURSOR = readFileSync(join(aqui, "cursor.js"), "utf8");
export const TELA = { largura: 1280, altura: 720 };
/** A tela virtual é mais alta: a barra do navegador fica acima da área gravada (ver BARRA). */
const ALTURA_X = 1000;
/** Altura da barra de abas e endereço do Chromium; medida na primeira janela aberta. */
export const BARRA = { altura: 0 };
const DISPLAY = process.env.DISPLAY_GRAVACAO ?? ":99";

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Liga a tela virtual. */
export async function ligarTela() {
  const x = spawn("Xvfb", [DISPLAY, "-screen", "0", `${TELA.largura}x${ALTURA_X}x24`, "-nolisten", "tcp"], { stdio: "ignore" });
  await esperar(800);
  return () => x.kill();
}

/** Abre uma janela do Chromium sem barras, do tamanho pedido, na posição pedida. */
export async function abrirJanela({ largura = TELA.largura, altura = TELA.altura, x = 0, y = 0, celular = false, estado } = {}) {
  const navegador = await chromium.launch({
    headless: false,
    // Interface do navegador em português: sem oferta de tradução e com datas no formato brasileiro.
    env: { ...process.env, DISPLAY: DISPLAY, LANGUAGE: "pt_BR", LANG: "pt_BR.UTF-8" },
    args: [`--window-size=${largura},${altura + 140}`, `--window-position=${x},${y}`, "--force-device-scale-factor=1",
      "--disable-infobars", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--lang=pt-BR",
      "--disable-features=Translate,TranslateUI,MediaRouter,OptimizationHints", "--disable-background-networking", "--disable-component-update", "--disable-sync"],
  });
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: altura }, locale: "pt-BR", timezoneId: "America/Sao_Paulo",
    ...(celular ? { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" } : {}),
    ...(estado ? { storageState: estado } : {}),
  });
  await contexto.addInitScript(CURSOR);
  const pagina = await contexto.newPage();
  if (!BARRA.altura) BARRA.altura = await pagina.evaluate(() => window.outerHeight - window.innerHeight);
  // Confirmações do sistema ("Encerrar o recebimento agora?") são aceitas como o usuário faria.
  pagina.on("dialog", (d) => d.accept());
  return { navegador, contexto, pagina };
}

/** Começa a gravar a tela inteira. Devolve a função que para e o instante de início. */
export function gravarTela(arquivo, { mascara } = {}) {
  // A máscara pinta, com a cor do fundo, a sobra da janela do celular (o Chromium não abre janela tão estreita).
  const filtro = mascara ? ["-vf", `drawbox=x=${mascara.x}:y=0:w=${mascara.largura}:h=${TELA.altura}:color=${mascara.cor}:t=fill`] : [];
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "x11grab", "-draw_mouse", "0", "-video_size", `${TELA.largura}x${TELA.altura}`,
    "-framerate", "30", "-i", `${DISPLAY}.0+0,${BARRA.altura + 2}`, ...filtro, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p", arquivo], { stdio: ["pipe", "inherit", "inherit"] });
  const inicio = Date.now();
  return {
    inicio,
    parar: () => new Promise((fim) => { ff.on("close", fim); ff.stdin.write("q"); }),
  };
}

/**
 * Ator: as ações que aparecem no vídeo. Cada legenda marca o tempo em que começa, contado do início da gravação.
 */
export class Ator {
  constructor(pagina, inicio) { this.p = pagina; this.inicio = inicio; this.legendas = []; }
  get agora() { return (Date.now() - this.inicio) / 1000; }

  legenda(texto) { this.legendas.push({ inicio: this.agora, texto }); }

  async ir(url, { esperar: ms = 900 } = {}) {
    await this.p.goto(url, { waitUntil: "networkidle" }).catch(() => this.p.waitForLoadState("load"));
    await esperar(ms);
  }

  alvo(seletor) { return typeof seletor === "string" ? this.p.locator(seletor).first() : seletor.first(); }

  async mover(seletor, { ms = 700, dx = 0.5, dy = 0.5 } = {}) {
    const l = this.alvo(seletor);
    await l.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
    const b = await l.boundingBox();
    if (!b) throw new Error(`Sem posição para ${seletor}`);
    const x = b.x + b.width * dx, y = b.y + b.height * dy;
    await this.p.evaluate(([x, y, ms]) => window.__demoCursor?.mover(x, y, ms), [x, y, ms]);
    await this.p.mouse.move(x, y);
    return l;
  }

  async clicar(seletor, { antes = 250, depois = 900, ...o } = {}) {
    const l = await this.mover(seletor, o);
    await esperar(antes);
    await this.p.evaluate(() => window.__demoCursor?.clique());
    await l.click({ timeout: 8000 });
    await this.p.waitForLoadState("networkidle").catch(() => {});
    await esperar(depois);
  }

  async digitar(seletor, texto, { atraso = 55, limpar = true, depois = 500 } = {}) {
    const l = await this.mover(seletor);
    await this.p.evaluate(() => window.__demoCursor?.clique());
    await l.click();
    if (limpar) await l.fill("");
    await l.pressSequentially(texto, { delay: atraso });
    await esperar(depois);
  }

  /** Campo de data: mostra o clique e grava o valor direto (o formato digitado muda com o idioma do navegador). */
  async preencher(seletor, valor, { depois = 500 } = {}) {
    const l = await this.mover(seletor);
    await this.p.evaluate(() => window.__demoCursor?.clique());
    await l.fill(valor);
    await esperar(depois);
  }

  async escolher(seletor, valor, { depois = 600 } = {}) {
    const l = await this.mover(seletor);
    await this.p.evaluate(() => window.__demoCursor?.clique());
    await l.selectOption(valor);
    await esperar(depois);
  }

  /** Rola a página com suavidade até o elemento (ou um tanto de pixels). */
  async rolar(alvo, { ms = 1100, margem = 90 } = {}) {
    if (typeof alvo === "number") {
      await this.p.evaluate((d) => window.scrollBy({ top: d, behavior: "smooth" }), alvo);
    } else {
      const l = this.alvo(alvo);
      const y = await l.evaluate((e, m) => e.getBoundingClientRect().top + window.scrollY - m, margem);
      await this.p.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y);
    }
    await esperar(ms);
  }

  async topo(ms = 700) { await this.p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await esperar(ms); }
  async pausa(ms) { await esperar(ms); }
}
