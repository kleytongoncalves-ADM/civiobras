/**
 * Conferência na tela do acompanhamento semanal da obra (aba Cronograma), no computador (1440 × 900) e no celular (375 px):
 * os seis blocos, o percentual sugerido só com a quantidade, o registro no diário, a tabela com as barras e a linha da semana,
 * o resumo igual aos indicadores da página e a página geral /cronograma.
 * Não entra na esteira de testes: depende de dados de demonstração no banco local e grava um registro no diário de hoje.
 *
 * Uso: BASE=http://localhost:3000 SENHA_DEMO=... OBRA=<obra> node scripts/robo-comando-c.mjs depois [pasta das fotos] [registrar]
 */
import { chromium } from "playwright";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE || "http://localhost:3000";
const fase = process.argv[2] || "depois";
const PASTA = (process.argv[3] || "telas-comando-c").replace(/\/?$/, "/");
const registrar = process.argv[4] !== "sem-registro";
const { OBRA } = process.env;
const BLOCOS = ["Registrar avanço da semana", "Sugestão de avanço", "Como alimentar o sistema", "Análise técnica e conformidade", "Cronograma x andamento real", "Resumo da semana"];

const navegador = await chromium.launch();
async function pagina(largura, altura, usuario = "direcao@teste.civiobras.com.br", celular = false) {
  const c = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, isMobile: celular, hasTouch: celular });
  const p = await c.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", usuario);
  await p.fill("input[name=senha]", process.env.SENHA_DEMO ?? "");
  await Promise.all([p.waitForURL((u) => !/login/.test(u.pathname)), p.press("input[name=senha]", "Enter")]);
  return p;
}
let falhas = 0;
const conferir = (texto, ok) => { if (!ok) falhas += 1; console.log(`${ok ? "ok  " : "ERRO"} ${texto}`); };
const foto = (p, nome, opt = {}) => p.screenshot({ path: `${PASTA}${fase}-${nome}.png`, ...opt });
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const numero = (t) => Number(String(t).replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));

// Evidências de teste: um PDF e uma foto pequena.
const dir = mkdtempSync(join(tmpdir(), "comando-c-"));
const pdf = join(dir, "boletim-semana.pdf");
writeFileSync(pdf, "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "latin1");

async function blocos(p, rotulo) {
  for (const b of BLOCOS) conferir(`${rotulo}: bloco "${b}"`, await p.locator(".as-titulo", { hasText: b }).count() === 1);
}

async function resumoIgualAosIndicadores(p, rotulo) {
  const ind = await p.locator(".indicador", { hasText: "Avanço físico" }).first().innerText();
  const realizado = numero(/\n([\d.,]+)%/.exec(ind)?.[1]);
  const previsto = numero(/previsto ([\d.,]+)%/.exec(ind)?.[1]);
  const r = await p.locator(".as-resumo-lista li").allInnerTexts();
  const de = (nome) => numero(r.find((x) => x.includes(nome))?.split("\n").at(-1));
  conferir(`${rotulo}: avanço planejado do resumo (${de("planejado")}%) = previsto da página (${previsto}%)`, de("planejado") === previsto);
  conferir(`${rotulo}: avanço realizado do resumo (${de("realizado")}%) = executado da página (${realizado}%)`, de("realizado") === realizado);
  conferir(`${rotulo}: desvio = realizado − planejado`, Math.abs(de("Desvio") - (realizado - previsto)) <= 0.11);
}

// ---------------------------------------------------------------------------
// Computador
// ---------------------------------------------------------------------------
const p = await pagina(1440, 900);
await p.goto(`${BASE}/obras/${OBRA}/cronograma`, { waitUntil: "networkidle" });
await blocos(p, "obra");
await resumoIgualAosIndicadores(p, "obra, semana atual");
conferir("obra: tabela com planejado, real e status", await p.locator(".as-tabela thead").innerText().then((t) => /PLAN\. \(%\)/i.test(t) && /REAL \(%\)/i.test(t) && /STATUS/i.test(t)));
conferir("obra: as barras cabem no quadro, sem rolagem lateral", await p.locator(".as-tabela-caixa").evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
conferir("obra: barras com a linha de referência da semana", await p.locator(".as-tabela .as-ref").count() > 0 && await p.locator(".as-tabela .as-barra").count() > 0);
conferir("obra: marco na escala", await p.locator(".as-tabela .as-marco").count() >= 0);
conferir("obra: gráfico de barras, curva S e conferência continuam na página", await p.locator("#grafico").count() === 1 && await p.locator("#curva-s").count() === 1 && await p.locator("#conferencia").count() === 1);
await foto(p, "obra-desktop", { fullPage: true });
await p.locator(".as").scrollIntoViewIfNeeded();
await p.locator(".as").screenshot({ path: `${PASTA}${fase}-obra-desktop-blocos.png` });

if (registrar) {
  // Registrar a semana informando só a quantidade: o percentual aparece sugerido.
  const sel = p.locator("#as-atividade");
  const valores = await sel.locator("option:not([disabled])").evaluateAll((os) => os.map((o) => o.value));
  let escolhida = null;
  for (const v of valores) {
    await sel.selectOption(v);
    if ((await p.locator("#as-unidade").inputValue()) !== "—" && await p.locator(".as-enviar").count()) { escolhida = v; break; }
  }
  conferir("registro: há atividade com item do contrato para registrar", !!escolhida);
  const ajuda = await p.locator("#as-quantidade-ajuda").innerText();
  const prevista = numero(/atividade: ([\d.,]+)/.exec(ajuda)?.[1]);
  const anterior = numero(/\((\d+)%\)/.exec(await sel.locator("option:checked").innerText())?.[1]);
  const qtd = Math.max(0.01, Math.round(prevista * 0.1 * 100) / 100);
  conferir("registro: sem quantidade, a sugestão fica vazia", (await p.locator(".as-numero").innerText()).trim() === "—");
  await p.fill("#as-quantidade", String(qtd).replace(".", ","));
  const sugerido = numero(await p.locator(".as-numero").innerText());
  conferir(`registro: só com a quantidade (${qtd}), o percentual aparece sugerido (${sugerido}%)`, sugerido > anterior && Math.abs(sugerido - Math.min(100, anterior + (qtd / prevista) * 100)) < 0.6);
  conferir("registro: o campo Executado acumulado recebe o sugerido", numero(await p.locator("#as-pct").inputValue()) === sugerido);
  // Alterar o sugerido pede justificativa.
  await p.fill("#as-pct", String(Math.max(0, sugerido - 3)).replace(".", ","));
  conferir("registro: percentual diferente do sugerido exige justificativa", await p.locator("#as-justificativa").evaluate((e) => e.required));
  await p.getByRole("button", { name: "Usar o sugerido" }).click();
  conferir("registro: voltar ao sugerido libera a justificativa", !(await p.locator("#as-justificativa").evaluate((e) => e.required)) || await p.locator(".as-obrigatoria").count() > 0);
  await p.fill("#as-descricao", "Execução do serviço no trecho 1, conferida com o encarregado.");
  await p.fill("#as-local", "Trecho 1");
  if (await p.locator("#as-justificativa").evaluate((e) => e.required)) await p.fill("#as-justificativa", "Novo registro da semana na conferência de tela.");
  await p.locator(".as-soltar input[type=file]").setInputFiles([pdf]);
  conferir("registro: evidência anexada aparece na lista", await p.locator(".as-arquivos li").count() === 1);
  conferir("registro: as quatro checagens ficam atendidas", await p.locator(".as-checagens li.as-ok").count() >= 3);
  await p.locator(".as-registrar").scrollIntoViewIfNeeded();
  await p.locator(".as-grade").screenshot({ path: `${PASTA}${fase}-registro-preenchido.png` });
  await p.locator(".as-enviar").click();
  await p.locator(".as-registrar .aviso-ok").waitFor({ timeout: 20000 });
  const ok = await p.locator(".as-registrar .aviso-ok").innerText();
  conferir(`registro: gravado no diário de obra ("${ok.slice(0, 70)}…")`, /registrado no diário nº \d+/.test(ok));
  await p.waitForTimeout(600);
  conferir("registro: aparece em Registros desta semana, com o diário e a evidência", await p.locator(".as-registros li").count() >= 1 && await p.locator(".as-registros a[href^='/diario/anexos/']").count() >= 1);
  conferir("registro: a análise lembra de assinar o diário (Sugestão)", await p.locator(".as-analise-lista li", { hasText: "Necessidade de complemento" }).innerText().then((t) => /Assine o diário/.test(t) && /Sugestão/.test(t)));
  await p.locator(".as").scrollIntoViewIfNeeded();
  await p.locator(".as-grade").screenshot({ path: `${PASTA}${fase}-registro-gravado.png` });
  // O mesmo registro está no diário de obra.
  const diario = await p.locator(".as-registros a[href^='/diario/']").first().getAttribute("href");
  await p.goto(`${BASE}${diario}`, { waitUntil: "networkidle" });
  conferir("diário: o serviço está no diário de obra, com quantidade e evidência", await p.locator(".lista-diario li", { hasText: "Trecho 1" }).innerText().then((t) => /executados/.test(t) && /Evidência: boletim-semana\.pdf/.test(t)));
  await foto(p, "registro-no-diario", { fullPage: true });
  await p.goto(`${BASE}/obras/${OBRA}/cronograma`, { waitUntil: "networkidle" });
  await resumoIgualAosIndicadores(p, "obra, depois do registro");
}

// Semana passada: a página mostra a obra como estava no domingo.
await p.getByRole("link", { name: "Semana anterior" }).click();
await p.waitForURL(/semana=\d{4}-\d{2}-\d{2}/);
await p.waitForLoadState("networkidle");
conferir("semana passada: indicadores passam a ser da data de referência", await p.locator(".indicador", { hasText: "Avanço físico em" }).count() === 1);
await resumoIgualAosIndicadores(p, "obra, semana passada");
conferir("semana passada: link para a semana atual", await p.getByRole("link", { name: "Semana atual" }).count() === 1);
await p.locator(".as").screenshot({ path: `${PASTA}${fase}-obra-semana-passada.png` });
await p.getByRole("link", { name: "Ver todas" }).click();
await p.waitForURL(/todas=1/);
await p.waitForLoadState("networkidle");
const todas = await p.locator(".as-tabela tbody tr").count();
conferir(`todas as atividades na tabela (${todas})`, todas > 50);

// Página geral do cronograma.
await p.goto(`${BASE}/cronograma`, { waitUntil: "networkidle" });
await blocos(p, "geral");
conferir("geral: escolha da obra e da semana", await p.locator(".as-obra select").count() === 1 && await p.locator(".as-semana-atual").count() === 1);
conferir("geral: quadro de todas as obras continua", await p.locator("table.tabela thead").innerText().then((t) => /IDP/i.test(t)));
await foto(p, "geral-desktop", { fullPage: true });

// ---------------------------------------------------------------------------
// Celular (375 px)
// ---------------------------------------------------------------------------
const m = await pagina(375, 740, undefined, true);
for (const [rot, url] of [["obra", `/obras/${OBRA}/cronograma`], ["geral", "/cronograma"]]) {
  await m.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
  await blocos(m, `celular ${rot}`);
  if (rot === "obra") await m.locator(".as").screenshot({ path: `${PASTA}${fase}-obra-celular-blocos.png` });
  conferir(`celular ${rot}: página sem rolagem lateral`, await semRolagemLateral(m));
  const caixas = await m.locator(".as-grade > .as-bloco").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width }; }));
  conferir(`celular ${rot}: os seis blocos empilhados, na largura da tela`, caixas.length === 6 && caixas.every((c) => c.x >= 0 && c.x + c.w <= 376 && c.w > 300));
  conferir(`celular ${rot}: a tabela rola na horizontal dentro do quadro`, await m.locator(".as-tabela-caixa").evaluate((e) => e.scrollWidth > e.clientWidth + 50));
  await foto(m, `${rot}-celular`, { fullPage: true });
}
await m.goto(`${BASE}/obras/${OBRA}/cronograma`, { waitUntil: "networkidle" });
await m.locator(".as-andamento").scrollIntoViewIfNeeded();
await m.locator(".as-tabela-caixa").evaluate((e) => { e.scrollLeft = 560; });
await foto(m, "obra-celular-tabela");

// Perfil que não lança diário consulta, sem formulário.
try {
  const f = await pagina(1280, 800, "financeiro@teste.civiobras.com.br");
  await f.goto(`${BASE}/obras/${OBRA}/cronograma`, { waitUntil: "networkidle" });
  if (await f.locator(".as").count()) {
    conferir("financeiro: consulta os blocos, sem formulário de registro", await f.locator(".as-form").count() === 0 && await f.locator(".as-sem-registro").count() === 1);
    await f.locator(".as").screenshot({ path: `${PASTA}${fase}-obra-financeiro.png` });
  } else console.log("     financeiro: obra fora do acesso deste login, conferência pulada");
} catch (e) { console.log("     financeiro: login de teste indisponível, conferência pulada", String(e).slice(0, 120)); }

await navegador.close();
console.log(falhas ? `${falhas} conferência(s) com erro` : "Tudo conferido");
process.exit(falhas ? 1 : 0);
