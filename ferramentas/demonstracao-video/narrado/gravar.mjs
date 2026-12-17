// Vídeo narrado da demonstração: grava as tomadas de cada capítulo em 1920x1080 (Chromium de verdade numa tela
// virtual, escala 1,5), põe a narração, a música, as legendas e o selo, e gera o vídeo do player.
//
//   node ferramentas/demonstracao-video/narrado/gravar.mjs --ensaio          confere as cenas sem gravar (fotos em /tmp/narrado/ensaio)
//   node ferramentas/demonstracao-video/narrado/gravar.mjs                   grava tudo e monta o vídeo
//   node ferramentas/demonstracao-video/narrado/gravar.mjs --so=bdi,abc      só esses capítulos (as tomadas dos outros são reaproveitadas)
//   node ferramentas/demonstracao-video/narrado/gravar.mjs --montar          só monta, com as tomadas já gravadas
//
// Antes de gravar, servidores.sh recria as cópias locais do banco (nada toca produção).
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { CAPITULOS, PARTES, PERFIS, SENHA, resolver } from "./cenas.mjs";
import { abertura, fechamento, fundoCelular, mosaico } from "./telas.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "../../..");
const args = process.argv.slice(2);
const ENSAIO = args.includes("--ensaio");
const SO_MONTAR = args.includes("--montar");
const SO = args.find((x) => x.startsWith("--so="))?.slice(5).split(",");
const PASTA = "/tmp/narrado";
const TOMADAS = join(PASTA, ENSAIO ? "ensaio" : "tomadas");
mkdirSync(TOMADAS, { recursive: true });

const ESCALA = 1.5;
const VP = { largura: 1280, altura: 720 };
const SAIDA = { largura: VP.largura * ESCALA, altura: VP.altura * ESCALA };
const DISPLAY = ":98";
const FPS = 30;
const PRE = 1.3; // quadro de abertura do capítulo antes da voz
const POS = 1.6; // respiro depois da última frase
const EFEITOS = readFileSync(join(aqui, "efeitos.js"), "utf8");
const CURSOR = readFileSync(join(aqui, "../cursor.js"), "utf8");
// Na gravação não aparecem o botão da própria demonstração nem barras de rolagem.
const LIMPEZA = `(() => { const por = () => { if (document.getElementById("fx-limpeza")) return; const s = document.createElement("style"); s.id = "fx-limpeza"; s.textContent = ".login-demo, .botao-demonstracao { display: none !important; } html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; } #fx-escudo { position: fixed; inset: 0; z-index: 2147483000; background: transparent; }"; (document.head || document.documentElement).appendChild(s); if (window === top && !document.getElementById("fx-escudo")) { const e = document.createElement("div"); e.id = "fx-escudo"; document.documentElement.appendChild(e); } }; if (document.documentElement) por(); document.addEventListener("DOMContentLoaded", por); })();`;
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ tempos da narração
const tempos = JSON.parse(readFileSync(join(aqui, "voz/tempos.json"), "utf8"));
/** Linha do tempo de cada capítulo: frases no tempo do capítulo, tomadas e duração. */
function planejar() {
  let inicio = 0;
  return CAPITULOS.map((cap, i) => {
    const t = tempos[i];
    const pre = cap.pre ?? PRE, pos = cap.pos ?? POS;
    let extra = 0;
    const frases = t.frases.map((f, k) => {
      const fr = { ...f, origem: t.ini + f.ini, inicio: +(pre + f.ini + extra).toFixed(3), fim: +(pre + f.fim + extra).toFixed(3) };
      extra += cap.pausas?.[k] ?? 0;
      return fr;
    });
    const duracao = +(frases.at(-1).fim + pos).toFixed(3);
    const quando = (f) => {
      if (f <= 0) return 0;
      const k = Math.floor(f), r = f - k;
      const a = frases[k]?.inicio ?? duracao, b = frases[k + 1]?.inicio ?? duracao;
      return a + (b - a) * r;
    };
    const tomadas = cap.tomadas.map((tm, j) => {
      const ini = quando(tm.f), fim = j + 1 < cap.tomadas.length ? quando(cap.tomadas[j + 1].f) : duracao;
      return { ...tm, n: j, ini: +ini.toFixed(3), dur: +(fim - ini).toFixed(3) };
    });
    const p = { ...cap, numero: i + 1, arquivoVoz: join(aqui, "voz", t.arquivo), frases, duracao, tomadas, inicio: +inicio.toFixed(3) };
    inicio += duracao;
    return p;
  });
}
const PLANO = planejar();
const TOTAL = PLANO.reduce((s, c) => s + c.duracao, 0);
console.log(`Plano: ${PLANO.length} capítulos, ${TOTAL.toFixed(1)} s (${Math.floor(TOTAL / 60)}:${String(Math.round(TOTAL % 60)).padStart(2, "0")}).`);
for (const c of PLANO) console.log(`  ${String(c.numero).padStart(2, "0")} ${c.titulo.padEnd(40)} ${c.duracao.toFixed(1)} s  tomadas: ${c.tomadas.map((t) => t.dur.toFixed(1)).join(" + ")}`);
if (args.includes("--plano")) process.exit(0);

// ------------------------------------------------------------------ banco e sessões
const consultar = (porta, sql) => execFileSync("sudo", ["-u", "postgres", "psql", "-d", `civiobra_rec_${porta - 3100}`, "-Atc", sql]).toString().trim();
const sessoes = new Map();
let linkFornecedor = null;

async function obterLink() {
  if (linkFornecedor) return linkFornecedor;
  const estado = await sessao(3102, "engenheiro");
  const b = await chromium.launch();
  const c = await b.newContext({ storageState: estado, viewport: { width: VP.largura, height: VP.altura } });
  const p = await c.newPage();
  await p.goto(`http://localhost:3102${resolver((s) => consultar(3102, s), "@cotacao-aberta/fornecedores")}`, { waitUntil: "networkidle" });
  linkFornecedor = await p.locator('main input[value^="/cotacao/"]').nth(2).inputValue();
  await b.close();
  return linkFornecedor;
}

async function sessao(porta, perfil) {
  const chave = `${porta}-${perfil}`;
  if (sessoes.has(chave)) return sessoes.get(chave);
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: VP.largura, height: VP.altura }, locale: "pt-BR" });
  const p = await c.newPage();
  if (perfil === "fornecedor") {
    await p.goto(`http://localhost:${porta}${await obterLink()}`, { waitUntil: "networkidle" });
    await p.fill('input[name="email"]', PERFIS.fornecedor);
    await p.fill('input[name="senha"]', SENHA);
    await p.getByRole("button", { name: "Entrar" }).click();
    await p.waitForLoadState("networkidle");
  } else {
    await p.goto(`http://localhost:${porta}/login`);
    await p.fill('input[name="email"]', PERFIS[perfil]);
    await p.fill('input[name="senha"]', SENHA);
    await Promise.all([p.waitForURL(/inicio|campo/), p.click("button.botao-primario")]);
  }
  const estado = await c.storageState();
  await b.close();
  sessoes.set(chave, estado);
  return estado;
}

// ------------------------------------------------------------------ janelas e gravação
let barra = 0;
function ligarTela() {
  const x = spawn("Xvfb", [DISPLAY, "-screen", "0", `${SAIDA.largura}x1500x24`, "-nolisten", "tcp"], { stdio: "ignore" });
  return esperar(800).then(() => () => x.kill());
}

async function abrirJanela({ estado, largura = VP.largura, altura = VP.altura, x = 0, y = 0 } = {}) {
  const navegador = await chromium.launch({
    headless: ENSAIO,
    env: { ...process.env, DISPLAY, LANGUAGE: "pt_BR", LANG: "pt_BR.UTF-8" },
    args: [`--window-size=${largura + 8},${altura + 140}`, `--window-position=${x},${y}`, `--force-device-scale-factor=${ESCALA}`,
      "--hide-scrollbars", "--disable-infobars", "--no-first-run", "--no-default-browser-check", "--lang=pt-BR",
      "--disable-features=Translate,TranslateUI,MediaRouter,OptimizationHints", "--disable-background-networking", "--disable-component-update", "--disable-sync"],
  });
  const contexto = await navegador.newContext({
    viewport: { width: largura, height: altura }, deviceScaleFactor: ESCALA, locale: "pt-BR", timezoneId: "America/Sao_Paulo",
    ...(estado ? { storageState: estado } : {}),
  });
  await contexto.addInitScript(CURSOR);
  await contexto.addInitScript(EFEITOS);
  await contexto.addInitScript(LIMPEZA);
  const pagina = await contexto.newPage();
  pagina.on("dialog", (d) => d.accept());
  if (!barra && !ENSAIO) barra = await pagina.evaluate(() => window.outerHeight - window.innerHeight);
  return { navegador, contexto, pagina };
}

function gravarTela(arquivo) {
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "x11grab", "-draw_mouse", "0", "-video_size", `${SAIDA.largura}x${SAIDA.altura}`,
    "-framerate", String(FPS), "-i", `${DISPLAY}.0+0,${Math.round(barra * ESCALA)}`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "14", "-pix_fmt", "yuv420p", arquivo],
  { stdio: ["pipe", "inherit", "inherit"] });
  return { parar: () => new Promise((fim) => { ff.on("close", fim); ff.stdin.write("q"); }) };
}

/** O que cada cena pode fazer na página gravada. */
class Ator {
  constructor(p, extra = {}) { this.p = p; this.t0 = Date.now(); Object.assign(this, extra); }
  l(x) { return typeof x === "string" ? this.p.locator(x).first() : x.first(); }
  async ate(s) { const falta = this.t0 + s * 1000 - Date.now(); if (falta > 0) await esperar(falta); }
  pausa(ms) { return esperar(ms); }
  arquivo(rel) { return join(raiz, rel); }
  async ir(url) { await this.p.goto(url, { waitUntil: "networkidle" }).catch(() => {}); }
  async mover(sel, { ms = 550 } = {}) {
    const l = this.l(sel);
    await l.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
    const b = await l.boundingBox();
    if (!b) throw new Error(`Sem posição para ${sel}`);
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await this.p.evaluate(([x, y, ms]) => window.__demoCursor?.mover(x, y, ms), [x, y, ms]);
    return l;
  }
  async clicar(sel, { depois = 500 } = {}) {
    const l = await this.mover(sel);
    await this.p.evaluate(() => window.__demoCursor?.clique());
    // Clique pelo próprio elemento, sem mouse de verdade: o navegador não mostra o endereço do link na tela.
    await l.evaluate((e) => e.click(), null, { timeout: 6000 });
    await this.p.waitForLoadState("networkidle").catch(() => {});
    await esperar(depois);
  }
  async digitar(sel, texto, { atraso = 15, depois = 150 } = {}) {
    const l = await this.mover(sel, { ms: 350 });
    await this.p.evaluate(() => window.__demoCursor?.clique());
    await l.fill("");
    await l.pressSequentially(texto, { delay: atraso });
    await esperar(depois);
  }
  async preencher(sel, valor, { depois = 150 } = {}) { const l = await this.mover(sel, { ms: 300 }); await l.fill(valor); await esperar(depois); }
  async escolher(sel, valor, { depois = 200 } = {}) { const l = await this.mover(sel, { ms: 350 }); await this.p.evaluate(() => window.__demoCursor?.clique()); await l.selectOption(valor); await esperar(depois); }
  async rolar(alvo, { ms = 800, margem = 90 } = {}) {
    if (typeof alvo === "number") await this.p.evaluate(([d, ms]) => window.scrollBy({ top: d, behavior: ms ? "smooth" : "instant" }), [alvo, ms]);
    else {
      const l = this.l(alvo);
      await l.waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
      const y = await l.evaluate((e, m) => e.getBoundingClientRect().top + window.scrollY - m, margem).catch(() => null);
      if (y != null) await this.p.evaluate(([y, ms]) => window.scrollTo({ top: y, behavior: ms ? "smooth" : "instant" }), [y, ms]);
    }
    await esperar(ms);
  }
  async moldura(sel, o = {}) {
    const l = this.l(sel);
    await l.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    const h = await l.elementHandle({ timeout: 3000 }).catch(() => null);
    if (!h) { console.log(`      (sem alvo para a moldura "${o.rotulo ?? ""}")`); return () => {}; }
    await this.p.evaluate(([e, o]) => window.__fx.moldura(e, o), [h, o]);
    return () => this.limpar();
  }
  limpar() { return this.p.evaluate(() => window.__fx.limparMolduras()).catch(() => {}); }
  /** Aproxima a tela como um gesto de pinça (zoom do navegador): menu e cabeçalho fixos não saem do lugar. */
  async zoom(sel, escala = 1.5, { dx = 0.5, dy = 0.5, velocidade = 500 } = {}) {
    const l = this.l(sel);
    await l.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    const b = await l.boundingBox().catch(() => null);
    if (!b) { console.log("      (sem alvo para o zoom)"); return; }
    const pg = this.pagina ?? this.p;
    this.cdp ??= await pg.context().newCDPSession(pg);
    const x = Math.min(VP.largura - 1, Math.max(1, b.x + b.width * dx)), y = Math.min(VP.altura - 1, Math.max(1, b.y + b.height * dy));
    await this.cdp.send("Input.synthesizePinchGesture", { x, y, scaleFactor: escala, relativeSpeed: velocidade });
  }
  /** Gráfico de relatório (figura com título) pelo texto do título. */
  grafico(titulo) { return this.p.locator("figure.rel-grafico").filter({ hasText: titulo }).first(); }
  async contar(sel, ms = 1200) {
    const l = typeof sel === "string" ? this.p.locator(sel) : sel;
    const hs = await l.elementHandles().catch(() => []);
    await Promise.all(hs.slice(0, 12).map((h) => this.p.evaluate(([e, ms]) => window.__fx.contar(e, ms), [h, ms])));
  }
  async desenhar(sel = "main", ms = 1400) {
    const h = await this.l(sel).elementHandle({ timeout: 3000 }).catch(() => null);
    if (h) await this.p.evaluate(([e, ms]) => window.__fx.desenhar(e, ms), [h, ms]);
  }
  id(sql) { return consultar(this.porta ?? 3102, sql); }
}

const CEL = { largura: 390, altura: 660 };
CEL.x = Math.round((VP.largura - CEL.largura) / 2);
CEL.y = 30;

async function capasDosRelatorios() {
  const lista = [
    ["Planilha sintética", 3102, "direcao", "/orcamentos/0f97195b-5519-78e8-095f-4896d894438d/nota"],
    ["Boletim de medição", 3102, "fiscal", "@medicao/boletim"],
    ["Diário de obra (RDO)", 3102, "fiscal", "/obras/b224f267-8c2e-1256-ac55-f3b52c125a7c/diario/relatorio?de=2026-11-23&ate=2026-11-27"],
    ["Cronograma", 3102, "direcao", "/obras/b224f267-8c2e-1256-ac55-f3b52c125a7c/cronograma/relatorio"],
    ["Curva ABC", 3102, "direcao", "/orcamentos/0f97195b-5519-78e8-095f-4896d894438d/abc/relatorio"],
    ["Pagamentos e retenções", 3102, "financeiro", "/pagamentos/relatorio"],
    ["Qualidade", 3102, "fiscal", "/obras/b224f267-8c2e-1256-ac55-f3b52c125a7c/qualidade/relatorio"],
    ["Segurança do trabalho", 3102, "fiscal", "/obras/b224f267-8c2e-1256-ac55-f3b52c125a7c/seguranca/relatorio"],
    ["Termo aditivo", 3102, "gestor", "@aditivo/termo"],
    ["Ficha do contrato", 3102, "gestor", "@contrato/ficha"],
    ["Cotação", 3102, "engenheiro", "@cotacao-fechada/relatorio"],
    ["Relatório gerencial", 3102, "direcao", "/gerencial/relatorio"],
  ];
  const capas = [];
  const b = await chromium.launch();
  for (const [nome, porta, perfil, url] of lista) {
    const c = await b.newContext({ storageState: await sessao(porta, perfil), viewport: { width: 1000, height: 760 }, deviceScaleFactor: 1 });
    await c.addInitScript(LIMPEZA);
    const p = await c.newPage();
    await p.goto(`http://localhost:${porta}${resolver((s) => consultar(porta, s), url)}`, { waitUntil: "networkidle" }).catch(() => {});
    // Só a folha do relatório, sem o menu do sistema.
    const folha = p.locator(".relatorio, .relatorio-folha, article, main").first();
    const img = await folha.screenshot({ type: "jpeg", quality: 82 }).catch(() => p.screenshot({ type: "jpeg", quality: 82 }));
    capas.push({ nome, imagem: `data:image/jpeg;base64,${img.toString("base64")}` });
    await c.close();
  }
  await b.close();
  return capas;
}

async function gravarTomada(cap, tm) {
  const nome = `${String(cap.numero).padStart(2, "0")}-${cap.id}-${tm.n}`;
  const arquivo = join(TOMADAS, `${nome}.mp4`);
  let jan;
  try {
    const estado = tm.perfil ? await sessao(tm.porta, tm.perfil) : undefined;
    jan = await abrirJanela({ estado });
    const p = jan.pagina;
    // Onde a cena age: a própria página ou, no celular, o quadro do aparelho (mesma origem, mesma sessão).
    let alvo = p;
    if (tm.tela === "abertura") await p.setContent(abertura(aqui));
    else if (tm.tela === "fechamento") await p.setContent(fechamento(aqui, [["Orçado", "R$ 4.563.475,76"], ["Contratado", "R$ 4.426.410,29"], ["Medido", "100%"], ["Prazo", "390 dias"]]));
    else if (tm.tela === "mosaico") await p.setContent(mosaico(await capasDosRelatorios()));
    else if (tm.celular) {
      // Só nesta gravação local: a página do celular entra num quadro (o sistema proíbe isso, com razão, fora daqui).
      await jan.contexto.route((u) => u.pathname.startsWith("/campo"), async (r) => {
        const resp = await r.fetch();
        const h = { ...resp.headers() };
        delete h["x-frame-options"];
        if (h["content-security-policy"]) h["content-security-policy"] = h["content-security-policy"].replace(/frame-ancestors[^;]*;?/, "");
        await r.fulfill({ response: resp, headers: h });
      });
      await jan.contexto.route(`http://localhost:${tm.porta}/__celular`, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: fundoCelular(CEL, tm.url) }));
      await p.goto(`http://localhost:${tm.porta}/__celular`, { waitUntil: "domcontentloaded" });
      alvo = await (await p.waitForSelector("#cel")).contentFrame();
      await alvo.waitForLoadState("networkidle").catch(() => {});
      await esperar(600);
    } else {
      const url = tm.url === "@link-fornecedor" ? await obterLink() : resolver((s) => consultar(tm.porta, s), tm.url);
      await p.goto(`http://localhost:${tm.porta}${url}`, { waitUntil: "networkidle" }).catch(() => {});
      await p.evaluate(() => window.__fx?.esconder('input[value*="/cotacao/"], input[value*="localhost"]'));
    }
    if (tm.tela || tm.celular) await p.evaluate(() => document.getElementById("demo-cursor")?.remove());
    const rede = async (online) => {
      await jan.contexto.setOffline(!online);
      if (tm.celular) await p.evaluate((on) => { const r = document.getElementById("rede"); r.classList.toggle("sem", !on); r.querySelector("b").textContent = on ? "Conexão de volta" : "Sem internet"; r.querySelector("p").textContent = on ? "O diário guardado é enviado." : "O lançamento fica guardado no aparelho."; }, online);
    };
    if (tm.prep) await tm.prep(new Ator(alvo, { porta: tm.porta, rede, pagina: p }));
    await esperar(400);
    const primeira = tm.n === 0 && !cap.semQuadro;
    if (primeira) await p.evaluate(() => window.__fx.cobrir());
    const g = ENSAIO ? { parar: async () => {} } : gravarTela(arquivo);
    await esperar(ENSAIO ? 0 : 250);
    const ator = new Ator(alvo, { porta: tm.porta, rede, pagina: p });
    const tarefas = [];
    if (primeira) tarefas.push(p.evaluate(([parte, numero, titulo]) => window.__fx.quadro({ parte, numero, titulo, ms: 1150 }), [PARTES[cap.parte], cap.numero, cap.titulo]));
    let erro = null;
    if (tm.acao) tarefas.push(tm.acao(ator).catch((e) => { erro = e; }));
    if (tm.tela === "fechamento") tarefas.push(esperar(700).then(() => p.evaluate(() => window.__fx.contar(document.querySelectorAll(".contar")[0], 1400))).then(() => p.evaluate(() => window.__fx.contar(document.querySelectorAll(".contar")[1], 1400))));
    await Promise.race([Promise.all(tarefas), esperar(tm.dur * 1000 + 3000)]);
    await ator.ate(tm.dur + 0.35);
    if (ENSAIO) await p.screenshot({ path: join(TOMADAS, `${nome}.png`) });
    await g.parar();
    console.log(`  ${erro ? "ERRO" : "ok  "} ${nome} (${tm.dur.toFixed(1)} s)${erro ? `  ${erro.message.split("\n")[0]}` : ""}`);
    return !erro;
  } finally {
    await jan?.navegador.close().catch(() => {});
  }
}

// ------------------------------------------------------------------ gravação
if (!SO_MONTAR) {
  if (!args.includes("--sem-reiniciar")) execFileSync("bash", [join(aqui, "../servidores.sh")], { stdio: "inherit" });
  const desligar = ENSAIO ? () => {} : await ligarTela();
  let falhas = 0;
  try {
    for (const cap of PLANO) {
      if (SO && !SO.includes(cap.id)) continue;
      console.log(`${String(cap.numero).padStart(2, "0")} ${cap.titulo}`);
      for (const tm of cap.tomadas) if (!(await gravarTomada(cap, tm).catch((e) => { console.log(`  FALHOU ${e.message.split("\n")[0]}`); return false; }))) falhas += 1;
    }
  } finally { desligar(); }
  console.log(`${falhas} tomada(s) com erro.`);
  if (ENSAIO || SO) process.exit(falhas ? 1 : 0);
}

// ------------------------------------------------------------------ montagem
const MONTAGEM = join(PASTA, "montagem");
mkdirSync(MONTAGEM, { recursive: true });
const ff = (a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: "inherit" });

// 1. Vídeo mudo: cada tomada no tempo exato (congela o último quadro se faltar).
const lista = [];
for (const cap of PLANO) for (const tm of cap.tomadas) {
  const orig = join(TOMADAS, `${String(cap.numero).padStart(2, "0")}-${cap.id}-${tm.n}.mp4`);
  if (!existsSync(orig)) throw new Error(`Falta a tomada ${orig}`);
  const pronto = join(MONTAGEM, `t-${cap.numero}-${tm.n}.mp4`);
  ff(["-i", orig, "-vf", `tpad=stop_mode=clone:stop_duration=${tm.dur + 1},trim=duration=${tm.dur},setpts=PTS-STARTPTS,fps=${FPS}`, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", pronto]);
  lista.push(`file '${pronto}'`);
}
writeFileSync(join(MONTAGEM, "lista.txt"), lista.join("\n"));
ff(["-f", "concat", "-safe", "0", "-i", join(MONTAGEM, "lista.txt"), "-c", "copy", join(MONTAGEM, "mudo.mp4")]);

// 2. Narração: cada frase no seu tempo.
const entradas = [], filtros = [];
let k = 0;
for (const cap of PLANO) for (const f of cap.frases) {
  const fonteIni = cap.arquivoVoz.endsWith("cap01.mp3") ? f.ini : f.origem;
  entradas.push("-ss", String(Math.max(0, fonteIni - 0.04).toFixed(3)), "-t", String((f.fim - f.inicio + 0.22).toFixed(3)), "-i", cap.arquivoVoz);
  filtros.push(`[${k}:a]aformat=sample_rates=44100:channel_layouts=mono,afade=t=out:st=${(f.fim - f.inicio + 0.12).toFixed(3)}:d=0.1,adelay=${Math.round((cap.inicio + f.inicio - 0.04) * 1000)}[v${k}]`);
  k += 1;
}
filtros.push(`${Array.from({ length: k }, (_, i) => `[v${i}]`).join("")}amix=inputs=${k}:normalize=0,apad=whole_dur=${TOTAL.toFixed(2)}[voz]`);
ff([...entradas, "-filter_complex", filtros.join(";"), "-map", "[voz]", "-ac", "1", "-ar", "44100", join(MONTAGEM, "voz.wav")]);

// 3. Música leve, feita aqui mesmo (acordes suaves em loop), bem abaixo da voz.
const acordes = [[261.63, 329.63, 392.0], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [196.0, 246.94, 293.66]];
const dur = 4;
const expr = acordes.map((ac, i) => `between(mod(t,${dur * 4}),${i * dur},${(i + 1) * dur})*(${ac.map((f) => `sin(2*PI*${f}*t)+0.5*sin(2*PI*${f * 2}*t)`).join("+")})`).join("+");
ff(["-f", "lavfi", "-i", `aevalsrc='0.06*(${expr})*(0.6+0.4*sin(2*PI*t/${dur}))':s=44100:d=${TOTAL.toFixed(2)}`, "-af",
  `lowpass=f=1400,aecho=0.8:0.7:60|120:0.35|0.25,afade=t=in:d=2,afade=t=out:st=${(TOTAL - 3).toFixed(2)}:d=3,volume=0.55`, "-ac", "1", join(MONTAGEM, "musica.wav")]);
ff(["-i", join(MONTAGEM, "voz.wav"), "-i", join(MONTAGEM, "musica.wav"), "-filter_complex",
  "[1:a][0:a]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[m];[0:a][m]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]", "-map", "[a]", "-c:a", "aac", "-b:a", "128k", join(MONTAGEM, "audio.m4a")]);

// 4. Legendas: uma por frase (as longas em duas partes), em .srt e .ass.
const cues = [];
for (const cap of PLANO) for (const f of cap.frases) {
  const partes = dividir(f.texto);
  const total = partes.reduce((s, p) => s + p.length, 0);
  let t = cap.inicio + f.inicio;
  const fim = cap.inicio + f.fim;
  for (const p of partes) {
    const d = (fim - (cap.inicio + f.inicio)) * (p.length / total);
    cues.push({ inicio: t, fim: t + d, texto: p, capitulo: cap.id });
    t += d;
  }
}
function dividir(texto) {
  if (texto.length <= 84) return [texto];
  const meio = texto.length / 2;
  const cortes = [...texto.matchAll(/[,:;] /g)].map((m) => m.index + 1);
  if (!cortes.length) return [texto];
  const c = cortes.reduce((a, b) => (Math.abs(b - meio) < Math.abs(a - meio) ? b : a));
  return [texto.slice(0, c).trim(), ...dividir(texto.slice(c).trim())];
}
const hms = (s, sep) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${x.toFixed(3).padStart(6, "0").replace(".", sep)}`; };
const srt = cues.map((c, i) => `${i + 1}\n${hms(c.inicio, ",")} --> ${hms(c.fim, ",")}\n${c.texto}\n`).join("\n");
writeFileSync(join(MONTAGEM, "legendas.srt"), srt);
const assT = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = (s % 60).toFixed(2).padStart(5, "0"); return `${h}:${String(m).padStart(2, "0")}:${x}`; };
const ass = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Base,Inter,44,&H00FFFFFF,&H00FFFFFF,&H00000000,&H9A2A1A0E,0,0,0,0,100,100,0,0,3,14,0,2,260,260,52,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${cues.map((c) => `Dialogue: 0,${assT(c.inicio)},${assT(c.fim)},Base,,0,0,0,,${c.texto}`).join("\n")}\n`;
writeFileSync(join(MONTAGEM, "legendas.ass"), ass);

// 5. Selo fixo de demonstração fictícia (desenhado no navegador, fundo transparente).
{
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 640, height: 90 }, deviceScaleFactor: ESCALA });
  await p.setContent(`<body style="margin:0;background:transparent"><div style="position:absolute;right:16px;top:16px;font:700 15px Inter,sans-serif;color:#fff;background:rgba(14,58,71,.86);border:1px solid rgba(242,140,40,.85);padding:8px 14px;border-radius:999px;letter-spacing:.01em">Demonstração fictícia, dados de exemplo</div></body>`);
  await p.screenshot({ path: join(MONTAGEM, "selo.png"), omitBackground: true });
  await b.close();
}

// 6. Vídeo final: imagem + selo + legendas queimadas + áudio, leve para a web.
const DESTINO = join(raiz, "public/demonstracao");
mkdirSync(DESTINO, { recursive: true });
const final = join(MONTAGEM, "demonstracao.mp4");
ff(["-i", join(MONTAGEM, "mudo.mp4"), "-i", join(MONTAGEM, "selo.png"), "-i", join(MONTAGEM, "audio.m4a"), "-filter_complex",
  `[0:v][1:v]overlay=W-w-24:20[s];[s]subtitles=${join(MONTAGEM, "legendas.ass")}[v]`, "-map", "[v]", "-map", "2:a",
  "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-maxrate", "900k", "-bufsize", "1800k", "-tune", "stillimage", "-pix_fmt", "yuv420p", "-r", String(FPS),
  "-c:a", "copy", "-shortest", "-movflags", "+faststart", final]);
copyFileSync(final, join(DESTINO, "demonstracao.mp4"));
ff(["-ss", String((PLANO[0].duracao * 0.75).toFixed(2)), "-i", final, "-frames:v", "1", "-q:v", "4", join(DESTINO, "capa.jpg")]);
copyFileSync(join(MONTAGEM, "legendas.srt"), join(DESTINO, "legendas.srt"));

// 7. Capítulos e legendas para o player.
const capitulos = PLANO.map((cap) => ({
  id: cap.id, titulo: cap.titulo, parte: PARTES[cap.parte], inicio: +cap.inicio.toFixed(2), fim: +(cap.inicio + cap.duracao).toFixed(2),
  legendas: cues.filter((c) => c.capitulo === cap.id).map((c) => ({ inicio: +c.inicio.toFixed(2), fim: +c.fim.toFixed(2), texto: c.texto })),
}));
writeFileSync(join(raiz, "src/componentes/demonstracao/capitulos.json"), JSON.stringify({ duracao: +TOTAL.toFixed(2), capitulos }, null, 1) + "\n");
const mb = statSync(final).size / 1048576;
console.log(`Vídeo pronto: ${TOTAL.toFixed(1)} s, ${mb.toFixed(1)} MB, ${cues.length} legendas. Em public/demonstracao e ${MONTAGEM}.`);
