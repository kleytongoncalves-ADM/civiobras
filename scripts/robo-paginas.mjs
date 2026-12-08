/**
 * Robô que passa por todas as páginas do sistema em cada perfil e avisa quando alguma quebra.
 *
 * Entra com cada login de demonstração, segue todos os links internos (nunca envia formulários
 * nem aperta botões que gravam) e anota, por página:
 *   QUEBRA  erro 500, erro de JavaScript na tela, link interno que dá 404,
 *           ou texto quebrado na tela ("undefined", "NaN", "[object Object]", "Invalid Date").
 *   AVISO   imagem que não carrega, erro no console, página mais larga que o celular.
 *
 *   ROBO_URL=http://localhost:3000 ROBO_SENHA=... node scripts/robo-paginas.mjs [perfis] [pasta]
 *
 * Perfis padrão: os 8 logins de demonstração (npm run semear) e o dono da plataforma.
 * A senha vem de ROBO_SENHA (ou SENHA_DEMO do .env). O e-mail do dono vem de ROBO_DONO.
 * Termina com código 1 se encontrar alguma QUEBRA. O relatório fica em <pasta>/relatorio.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

try { process.loadEnvFile(".env"); } catch {}
const BASE = (process.env.ROBO_URL || "http://localhost:3000").replace(/\/$/, "");
const SENHA = process.env.ROBO_SENHA || process.env.SENHA_DEMO;
const DONO = process.env.ROBO_DONO || "dono@teste.civiobras.com.br";
const PERFIS = (process.argv[2] || "direcao,gestor,engenheira,fiscal,financeiro,administrativo,campo,contratada,dono").split(",");
const PASTA = process.argv[3] || "robo-paginas";
const LIMITE = Number(process.env.ROBO_LIMITE || 400);
if (!SENHA) { console.error("Defina ROBO_SENHA (ou SENHA_DEMO no .env)."); process.exit(2); }

// Links que baixam arquivos, saem do sistema ou chamam a API não são visitados.
const PULAR = /\/(sair|excel|pdf|baixar|download|arquivo)(\/|$|\?)|[?&]baixar|\/api\/|logout|\.(xlsx|pdf|ifc|glb|zip|csv)(\?|$)/;
const TEXTO_QUEBRADO = ["undefined", "NaN", "[object Object]", "Invalid Date"];
const padrao = (p) => p.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "[id]").replace(/\/\d+(?=\/|$)/g, "/[n]");

mkdirSync(PASTA, { recursive: true });
const browser = await chromium.launch();
const resultado = [];

for (const perfil of PERFIS) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 800 } });
  const page = await ctx.newPage();
  let quebras = [], avisos = [];
  page.on("pageerror", (e) => quebras.push(`erro de JavaScript: ${e.message.slice(0, 160)}`));
  page.on("console", (m) => { if (m.type() === "error") avisos.push(`console: ${m.text().slice(0, 160)}`); });
  page.on("response", (r) => {
    if (!r.url().startsWith(BASE)) return;
    if (r.status() >= 500) quebras.push(`HTTP ${r.status()} em ${r.url().replace(BASE, "")}`);
  });
  page.on("dialog", (d) => d.dismiss());

  const dono = perfil === "dono";
  await page.goto(BASE + (dono ? "/plataforma/entrar" : "/login"));
  await page.fill("input[name=email]", dono ? DONO : `${perfil}@teste.civiobras.com.br`);
  await page.fill("input[name=senha]", SENHA);
  await Promise.all([
    page.waitForURL((u) => !/entrar|login/.test(u.pathname), { timeout: 20000 }).catch(() => {}),
    page.press("input[name=senha]", "Enter"),
  ]);
  const inicio = new URL(page.url()).pathname;
  if (/entrar|login/.test(inicio)) {
    resultado.push({ perfil, pagina: inicio, quebras: ["não conseguiu entrar com este perfil"], avisos: [] });
    console.log(`${perfil}: não entrou`);
    await ctx.close();
    continue;
  }

  const fila = [inicio], vistos = new Set(), porPadrao = new Map();
  let visitadas = 0;
  while (fila.length && visitadas < LIMITE) {
    const p = fila.shift();
    if (vistos.has(p)) continue;
    vistos.add(p);
    // Duas páginas de cada tipo bastam (ex.: duas obras, dois orçamentos).
    const pp = padrao(p.split("?")[0]);
    porPadrao.set(pp, (porPadrao.get(pp) || 0) + 1);
    if (porPadrao.get(pp) > 2) continue;
    visitadas++;
    quebras = []; avisos = [];
    let status = 0;
    try {
      const r = await page.goto(BASE + p, { waitUntil: "networkidle", timeout: 30000 });
      status = r ? r.status() : 0;
    } catch (e) {
      // Link que baixa um arquivo não é página: não conta como quebra.
      if (!/Download is starting/.test(e.message)) quebras.push(`não abriu: ${e.message.split("\n")[0].slice(0, 120)}`);
    }
    await page.waitForTimeout(250);
    if (status === 404) quebras.push("página não encontrada (404)");
    else if (status >= 500) quebras.push(`erro ${status}`);
    const info = await page.evaluate((ruins) => {
      const texto = document.body?.innerText || "";
      return {
        links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => h && h.startsWith("/")),
        quebrado: ruins.filter((w) => new RegExp(`(^|[^\\w])${w.replace(/[[\]]/g, "\\$&")}([^\\w]|$)`).test(texto)),
        imagens: [...document.images].filter((i) => i.src.startsWith(location.origin) && i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.getAttribute("src")),
        telaDeErro: !!document.querySelector("[data-tela-erro]"),
      };
    }, TEXTO_QUEBRADO).catch(() => ({ links: [], quebrado: [], imagens: [], telaDeErro: false }));
    for (const w of info.quebrado) quebras.push(`texto quebrado na tela: "${w}"`);
    if (info.telaDeErro) quebras.push("abriu a tela de erro do sistema");
    for (const s of info.imagens) avisos.push(`imagem não carrega: ${s}`);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(150);
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => 0);
    if (sobra > 2) avisos.push(`no celular a página passa ${sobra}px da largura da tela`);
    await page.setViewportSize({ width: 1366, height: 800 });
    if (quebras.length) {
      const nome = `${perfil}_${p}`.replace(/[^a-z0-9]+/gi, "_").slice(0, 120);
      await page.screenshot({ path: join(PASTA, `${nome}.png`) }).catch(() => {});
    }
    resultado.push({ perfil, pagina: p, quebras: [...new Set(quebras)], avisos: [...new Set(avisos)] });
    for (const l of info.links) {
      const u = l.split("#")[0];
      if (!u || PULAR.test(u) || vistos.has(u) || /^\/(login|plataforma\/entrar)/.test(u)) continue;
      fila.push(u);
    }
  }
  const q = resultado.filter((r) => r.perfil === perfil && r.quebras.length).length;
  console.log(`${perfil}: ${visitadas} páginas, ${q} com quebra`);
  await ctx.close();
}
await browser.close();

const comQuebra = resultado.filter((r) => r.quebras.length);
const comAviso = resultado.filter((r) => r.avisos.length);
const linhas = [
  "# Robô de páginas",
  "",
  `${resultado.length} páginas visitadas em ${PERFIS.length} perfis. ${comQuebra.length} com quebra, ${comAviso.length} com aviso.`,
  "",
  "## Quebras",
  "",
  ...(comQuebra.length ? comQuebra.map((r) => `- **${r.perfil}** ${r.pagina}: ${r.quebras.join("; ")}`) : ["Nenhuma."]),
  "",
  "## Avisos",
  "",
  ...(comAviso.length ? comAviso.map((r) => `- ${r.perfil} ${r.pagina}: ${r.avisos.join("; ")}`) : ["Nenhum."]),
  "",
];
writeFileSync(join(PASTA, "relatorio.md"), linhas.join("\n"));
writeFileSync(join(PASTA, "resultado.json"), JSON.stringify(resultado, null, 1));
console.log(`\nRelatório: ${join(PASTA, "relatorio.md")}`);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, linhas.join("\n"), { flag: "a" });
process.exit(comQuebra.length ? 1 : 0);
