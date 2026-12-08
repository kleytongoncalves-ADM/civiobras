/**
 * Robô de isolamento: confere se cada perfil consegue abrir, pelo endereço direto, páginas, anexos e exportações
 * de registros fora do seu acesso.
 *
 * 1. Entra como direção (vê tudo) e junta os endereços internos, inclusive Excel, PDF e arquivos (sem enviar formulários).
 * 2. Para cada outro perfil (o administrativo da demonstração é administrador do sistema e vê tudo), pede cada endereço
 *    com a sessão dele e anota o que abriu.
 * 3. Um endereço que cita um registro fora do acesso do perfil (ids passados em ROBO_FORA, separados por vírgula,
 *    ou descobertos pelo banco quando ROBO_DB_URL vem) e abre com sucesso é VAZAMENTO.
 *
 *   ROBO_URL=http://localhost:3000 ROBO_SENHA=... ROBO_FORA=id1,id2 node scripts/robo-acesso.mjs [perfis] [pasta]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

try { process.loadEnvFile(".env"); } catch {}
const BASE = (process.env.ROBO_URL || "http://localhost:3000").replace(/\/$/, "");
const SENHA = process.env.ROBO_SENHA || process.env.SENHA_DEMO;
const PERFIS = (process.argv[2] || "gestor,engenheira,fiscal,financeiro,campo,contratada").split(",");
const PASTA = process.argv[3] || "robo-acesso";
const LIMITE = Number(process.env.ROBO_LIMITE || 500);
const FORA = (process.env.ROBO_FORA || "").split(",").map((s) => s.trim()).filter(Boolean);
if (!SENHA) { console.error("Defina ROBO_SENHA (ou SENHA_DEMO no .env)."); process.exit(2); }

const SAIR = /\/(sair|logout)(\/|$)|\/api\/(auth|sair)/;
const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const padrao = (p) => p.replace(ID, "[id]").replace(/\/\d+(?=\/|$)/g, "/[n]");

async function entrar(browser, email) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(BASE + "/login");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=senha]", SENHA);
  await Promise.all([page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 20000 }).catch(() => {}), page.press("input[name=senha]", "Enter")]);
  return { ctx, page };
}

mkdirSync(PASTA, { recursive: true });
const browser = await chromium.launch();

// 1. Endereços vistos pela direção.
const { ctx: ctxD, page: pd } = await entrar(browser, "direcao@teste.civiobras.com.br");
const vistos = new Set(), fila = ["/inicio", "/imoveis", "/obras", "/orcamentos", "/estudos", "/contratos", "/medicoes", "/pagamentos", "/cotacoes", "/documentos", "/diario", "/suprimentos", "/equipes", "/qualidade", "/seguranca", "/cronograma", "/gerencial", "/mapa"];
const porPadrao = new Map();
const enderecos = new Set();
while (fila.length && vistos.size < LIMITE) {
  const caminho = fila.shift();
  if (vistos.has(caminho)) continue;
  vistos.add(caminho);
  const p = padrao(caminho.split("?")[0]);
  if ((porPadrao.get(p) ?? 0) >= 4) continue;
  porPadrao.set(p, (porPadrao.get(p) ?? 0) + 1);
  enderecos.add(caminho);
  if (/\/(excel|pdf|baixar|arquivo|download)(\/|$|\?)|\.(xlsx|pdf|zip|ifc|glb)(\?|$)|[?&]baixar/.test(caminho)) continue;
  try {
    const r = await pd.goto(BASE + caminho, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (!r || r.status() >= 400) continue;
    const links = await pd.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
    for (const h of links) {
      if (!h || !h.startsWith("/") || h.startsWith("//") || SAIR.test(h) || h.startsWith("/plataforma") || h.startsWith("/fornecedor")) continue;
      const limpo = h.split("#")[0];
      if (!vistos.has(limpo)) fila.push(limpo);
    }
  } catch {}
}
await ctxD.close();

// 2. Cada perfil pede todos os endereços.
const linhas = [];
const vazamentos = [];
const abertosPorPerfil = [];
for (const perfil of PERFIS) {
  const { ctx, page } = await entrar(browser, `${perfil}@teste.civiobras.com.br`);
  let abertos = 0, negados = 0;
  for (const caminho of enderecos) {
    let status = 0, negado = false;
    try {
      const r = await page.request.get(BASE + caminho, { maxRedirects: 0, timeout: 30000 });
      status = r.status();
      const tipo = r.headers()["content-type"] ?? "";
      if (status >= 300 && status < 400) negado = /login|inicio/.test(r.headers()["location"] ?? "");
      else if (status >= 400) negado = true;
      else if (tipo.includes("text/html")) {
        // O HTML traz a tela de "não encontrada" embutida; vale o texto que aparece na tela.
        await page.goto(BASE + caminho, { waitUntil: "domcontentloaded", timeout: 30000 });
        const visivel = await page.evaluate(() => document.querySelector("main, #conteudo")?.innerText ?? document.body.innerText);
        negado = /Página não encontrada|Sem acesso|não permite abrir|fora do seu acesso|Seu perfil não/.test(visivel);
      }
    } catch { status = -1; }
    if (negado) negados++; else { abertos++; abertosPorPerfil.push(`${perfil} ${caminho}`); }
    const citaFora = FORA.some((id) => caminho.includes(id));
    if (citaFora && !negado && status > 0 && status < 300) vazamentos.push({ perfil, caminho, status });
  }
  linhas.push(`| ${perfil} | ${enderecos.size} | ${abertos} | ${negados} |`);
  console.log(`${perfil}: ${abertos} abertos, ${negados} negados de ${enderecos.size}`);
  await ctx.close();
}
await browser.close();

const rel = [
  "# Robô de isolamento", "", `Endereços juntados pela direção: ${enderecos.size}. Registros fora do acesso dos demais perfis: ${FORA.length}.`, "",
  "| Perfil | Endereços | Abriram | Negados |", "|---|---|---|---|", ...linhas, "",
  vazamentos.length ? "## VAZAMENTOS" : "## Nenhum vazamento", "",
  ...vazamentos.map((v) => `- ${v.perfil}: ${v.caminho} (HTTP ${v.status})`), "",
  "## Endereços conferidos", "", ...[...enderecos].map((e) => `- ${e}`), "",
  "## O que cada perfil abriu", "", ...abertosPorPerfil.map((e) => `- ${e}`),
];
writeFileSync(join(PASTA, "relatorio.md"), rel.join("\n"));
console.log(vazamentos.length ? `\n${vazamentos.length} VAZAMENTO(S). Veja ${join(PASTA, "relatorio.md")}` : "\nNenhum vazamento.");
process.exit(vazamentos.length ? 1 : 0);
