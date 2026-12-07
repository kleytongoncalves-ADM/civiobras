/**
 * Conferência na tela dos itens A1 a A9 (mapa, vista 3D, montar orçamento, sem preço, envio automático,
 * proposta do fornecedor, avanço no diário e dias sem diário), no computador (1440 × 900) e no celular (375 px).
 * Não entra na esteira de testes: depende de dados de demonstração no banco local.
 *
 * Uso: BASE=http://localhost:3000 SENHA_DEMO=... ORC=<orçamento> ESTUDO=<estudo> COTACAO=<cotação> DIARIO=<diário> OBRA=<obra> \
 *      node scripts/robo-comando-a.mjs depois [A1,A2,...] [pasta das fotos]
 */
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3000";
const fase = process.argv[2] || "depois";
const so = (process.argv[3] || "A1,A2,A3,A4,A6,A7,A8,A9").split(",");
const PASTA = (process.argv[4] || "telas-comando-a").replace(/\/?$/, "/");
const { ORC, ESTUDO, COTACAO, DIARIO, OBRA } = process.env;
const USUARIO = process.env.USUARIO_DEMO || "direcao@teste.civiobras.com.br";

const navegador = await chromium.launch();
async function pagina(largura, altura, celular = false) {
  const c = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, isMobile: celular, hasTouch: celular, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", USUARIO);
  await p.fill("input[name=senha]", process.env.SENHA_DEMO ?? "");
  await Promise.all([p.waitForURL((u) => !/login/.test(u.pathname)), p.press("input[name=senha]", "Enter")]);
  return p;
}
const foto = (p, nome, opt = {}) => p.screenshot({ path: `${PASTA}${fase}-${nome}.png`, ...opt });
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const p = await pagina(1440, 900);
const m = await pagina(375, 740, true);
let falhas = 0;
const conferir = (item, texto, ok) => { if (!ok) falhas += 1; console.log(`${item} ${ok ? "ok  " : "ERRO"} ${texto}`); };
const rodar = async (item, f) => {
  if (!so.includes(item)) return;
  try { await f(); } catch (e) { falhas += 1; console.log(item, "FALHOU", String(e).slice(0, 400)); }
};

await rodar("A1", async () => {
  for (const [q, sufixo] of [[p, ""], [m, "-375"]]) {
    await q.goto(`${BASE}/mapa`); await q.waitForTimeout(2500);
    await q.getByRole("button", { name: /a sede no mapa/ }).click();
    await q.fill("input[aria-label='Endereço da sede']", sufixo ? "Rua Buenos Aires, Rio de Janeiro" : "Avenida Amaral Peixoto, Niterói");
    await q.getByRole("button", { name: "Buscar endereço" }).click(); await q.waitForTimeout(2500);
    const salvar = q.getByRole("button", { name: "Salvar sede" });
    conferir("A1", `endereço buscado marca o ponto${sufixo}`, await salvar.isEnabled());
    await foto(q, `A1-mapa-endereco${sufixo}`);
    if (sufixo) { conferir("A1", "375 px sem rolagem lateral", await semRolagemLateral(q)); continue; }
    await salvar.click(); await q.waitForTimeout(2500);
    conferir("A1", "sede salva sem digitar coordenadas", (await q.getByRole("button", { name: "Mudar a sede no mapa" }).count()) > 0);
    await q.locator("button.mapa-item").first().click(); await q.waitForTimeout(3500);
    conferir("A1", "deslocamento da sede à obra aparece", (await q.getByText(/Deslocamento da sede/i).count()) > 0);
    await foto(q, "A1-mapa");
  }
  // Marcar pelo clique no mapa (sem salvar).
  await p.goto(`${BASE}/mapa`); await p.waitForTimeout(2500);
  await p.getByRole("button", { name: /a sede no mapa/ }).click(); await p.waitForTimeout(1200);
  const caixa = await p.locator(".leaflet-container").boundingBox();
  await p.mouse.click(caixa.x + caixa.width / 2 + 60, caixa.y + caixa.height / 2 + 30); await p.waitForTimeout(600);
  conferir("A1", "clique no mapa marca o ponto", await p.getByRole("button", { name: "Salvar sede" }).isEnabled());
  await foto(p, "A1-mapa-clique");
});

await rodar("A2", async () => {
  if (!ESTUDO) return;
  for (const [q, sufixo] of [[p, ""], [m, "-375"]]) {
    await q.goto(`${BASE}/estudos/${ESTUDO}`); await q.waitForTimeout(2000);
    // No celular as abas viram um botão único "3D".
    await (sufixo ? q.locator("button:visible", { hasText: /^3D$/ }) : q.getByRole("tab", { name: "3D", exact: true })).first().click(); await q.waitForTimeout(6000);
    const grupo = q.getByRole("group", { name: "Vistas e giro" });
    for (const v of ["Frente", "Fundos", "Esquerda", "Direita"]) {
      await grupo.getByRole("button", { name: v, exact: true }).click(); await q.waitForTimeout(1200);
      conferir("A2", `vista ${v}${sufixo}`, (await grupo.getByRole("button", { name: v, exact: true }).getAttribute("aria-pressed")) === "true");
      if (!sufixo) await foto(q, `A2-3d-${v.toLowerCase()}`);
    }
    const canto = await grupo.boundingBox(); const tela = q.viewportSize();
    const area = await q.locator("canvas").first().boundingBox();
    conferir("A2", `caixa no canto inferior direito${sufixo}`, canto.x + canto.width / 2 > area.x + area.width / 2 && canto.y + canto.height / 2 > area.y + area.height / 2 && canto.x + canto.width <= tela.width + 1);
    await grupo.getByRole("button", { name: "Girar 360°" }).click(); await q.waitForTimeout(1500);
    const a1 = await grupo.locator("output").textContent(); await q.waitForTimeout(1200); const a2 = await grupo.locator("output").textContent();
    conferir("A2", `giro em andamento (${a1} → ${a2})${sufixo}`, a1 !== a2);
    await foto(q, `A2-3d-giro${sufixo}`);
    await grupo.getByRole("button", { name: "Parar" }).click();
    if (!sufixo) {
      // Com a planta ao lado, a barra da vista e a caixa de vistas não podem se cobrir.
      await q.getByRole("tab", { name: "Planta + 3D" }).click(); await q.waitForTimeout(5000);
      const livre = await q.evaluate(() => {
        const a = document.querySelector(".mc-3d-acoes")?.getBoundingClientRect(), b = document.querySelector(".mc-3d-vistas")?.getBoundingClientRect();
        return !!a && !!b && (a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
      });
      conferir("A2", "planta + 3D: barra e caixa de vistas sem sobreposição", livre);
      await foto(q, "A2-3d-com-planta");
    }
  }
});

await rodar("A3", async () => {
  if (!ORC) return;
  const q = await pagina(800, 700);
  for (const [t, nome, ordem] of [[q, "800x700", 5], [m, "375", 3]]) {
    await t.goto(`${BASE}/orcamentos/${ORC}/montar?assunto=pintura`); await t.waitForTimeout(800);
    const tipo = t.locator("a.tipo-cartao").first(); if (await tipo.count()) { await tipo.click(); await t.waitForTimeout(1200); }
    const sel = t.locator("a.servico-selecionar"); const n = await sel.count();
    const alvo = sel.nth(Math.min(n - 1, ordem));
    await alvo.scrollIntoViewIfNeeded();
    const antes = await t.evaluate(() => -document.getElementById("servicos").getBoundingClientRect().top);
    await alvo.click(); await t.waitForTimeout(1800);
    const ficha = await t.evaluate(() => { const c = document.querySelector("#quantidade"); const r = c?.getBoundingClientRect(); return { visivel: !!r && r.top >= 0 && r.bottom <= innerHeight, foco: document.activeElement === c }; });
    conferir("A3", `${nome}: Quantidade visível e com o cursor`, ficha.visivel && ficha.foco);
    await foto(t, `A3-ficha-${nome}`);
    await t.fill("#quantidade", "12,5");
    await t.getByRole("button", { name: /Incluir no orçamento/ }).click(); await t.waitForTimeout(2500);
    const depois = await t.evaluate(() => ({ pos: -document.getElementById("servicos").getBoundingClientRect().top, ficha: !!document.querySelector("#quantidade"), recem: !!document.querySelector(".servico-recem, [role=status]") }));
    conferir("A3", `${nome}: volta ao ponto da lista (${Math.round(antes)} → ${Math.round(depois.pos)})`, !depois.ficha && Math.abs(depois.pos - antes) < 40);
    await foto(t, `A3-volta-${nome}`);
  }
});

await rodar("A4", async () => {
  if (!ORC) return;
  let termo = process.env.A4_BUSCA;
  for (const t of termo ? [termo] : ["selagem", "tubo", "porta", "guia", "pintura", "concreto", "piso", "telha", "cabo"]) {
    await p.goto(`${BASE}/orcamentos/${ORC}/montar?busca=${encodeURIComponent(t)}`); await p.waitForTimeout(1200);
    if (await p.locator(".servico-cartao .servico-motivo").count()) { termo = t; break; }
  }
  const motivos = p.locator(".servico-cartao .servico-motivo");
  conferir("A4", `busca "${termo}": ${await motivos.count()} sem preço, todos com motivo`, (await motivos.count()) > 0 && (await p.locator(".servico-cartao", { hasText: "Sem preço" }).count()) === (await motivos.count()));
  const comOutra = p.locator(".servico-cartao", { hasText: "Ver em outra base" });
  console.log("A4      com alternativa:", await comOutra.count(), "| exemplo:", (await motivos.first().textContent().catch(() => "")).trim());
  const alvo = (await comOutra.count()) ? comOutra.first() : p.locator(".servico-cartao", { hasText: "Sem preço" }).first();
  if (await alvo.count()) await alvo.scrollIntoViewIfNeeded();
  await foto(p, "A4-sem-preco");
  await m.goto(`${BASE}/orcamentos/${ORC}/montar?busca=${encodeURIComponent(termo ?? "tubo")}`); await m.waitForTimeout(1200);
  const alvoM = m.locator(".servico-cartao", { hasText: "Sem preço" }).first(); if (await alvoM.count()) await alvoM.scrollIntoViewIfNeeded();
  conferir("A4", "375 px sem rolagem lateral", await semRolagemLateral(m));
  await foto(m, "A4-sem-preco-375");
});

await rodar("A6", async () => {
  for (const [q, sufixo] of [[p, ""], [m, "-375"]]) {
    await q.goto(`${BASE}/comunicacoes/configuracao`); await q.waitForTimeout(800);
    conferir("A6", `lista do que falta por canal${sufixo}`, (await q.locator(".config-falta").count()) >= 2);
    conferir("A6", `envio de teste nos dois canais${sufixo}`, (await q.getByRole("button", { name: /Enviar teste/ }).count()) >= 2);
    if (sufixo) conferir("A6", "375 px sem rolagem lateral", await semRolagemLateral(q));
    await foto(q, `A6-envio${sufixo}`, { fullPage: true });
  }
});

await rodar("A7", async () => {
  if (!COTACAO) return;
  for (const [q, sufixo] of [[p, ""], [m, "-375"]]) {
    await q.goto(`${BASE}/cotacoes/${COTACAO}/fornecedores`); await q.waitForTimeout(800);
    const baixar = q.getByRole("link", { name: "Baixar proposta" });
    conferir("A7", `botão Baixar proposta${sufixo}`, (await baixar.count()) >= 1);
    conferir("A7", `botão cinza "Aguardando proposta"${sufixo}`, (await q.getByRole("button", { name: "Aguardando proposta", disabled: true }).count()) >= 1);
    if (!sufixo) {
      const [planilha] = await Promise.all([q.waitForEvent("download"), baixar.first().click()]);
      conferir("A7", `planilha baixada: ${planilha.suggestedFilename()}`, /\.xlsx$/.test(planilha.suggestedFilename()));
      const anexo = q.getByRole("link", { name: /Baixar anexo/ });
      if (await anexo.count()) {
        const [arq] = await Promise.all([q.waitForEvent("download"), anexo.first().click()]);
        conferir("A7", `anexo do fornecedor em arquivo separado: ${arq.suggestedFilename()}`, !/\.xlsx$/.test(arq.suggestedFilename()));
      }
    } else conferir("A7", "375 px sem rolagem lateral", await semRolagemLateral(q));
    await foto(q, `A7-fornecedores${sufixo}`, { fullPage: true });
  }
});

await rodar("A8", async () => {
  if (!DIARIO) return;
  for (const [q, sufixo] of [[p, ""], [m, "-375"]]) {
    await q.goto(`${BASE}/diario/${DIARIO}`); await q.waitForTimeout(800);
    const opcoes = await q.locator("#sv-a option").evaluateAll((os) => os.map((o) => ({ v: o.value, t: o.textContent })));
    const comAvanco = opcoes.find((o) => o.v && /\b[1-9]\d?(,\d+)?%/.test(o.t ?? "")) ?? opcoes.find((o) => o.v);
    await q.selectOption("#sv-a", comAvanco.v); await q.waitForTimeout(400);
    const bloco = q.locator(".avanco-diario"); await bloco.scrollIntoViewIfNeeded();
    const ler = async () => Number((await bloco.locator(".avanco-diario-valor b").textContent()).replace("%", "").replace(",", "."));
    const anterior = Number((await bloco.locator(".avanco-diario-anterior b").textContent()).replace("%", "").replace(",", "."));
    await bloco.getByRole("button", { name: "+10", exact: true }).click();
    conferir("A8", `anterior ${anterior}% e +10 soma${sufixo}`, (await ler()) === Math.min(100, anterior + 10));
    await bloco.getByRole("button", { name: "+5", exact: true }).click();
    await foto(q, `A8-avanco${sufixo}`);
    if (anterior > 0) {
      await q.locator("#sv-p").fill(String(Math.max(0, Math.round(anterior) - 5))); await q.waitForTimeout(300);
      conferir("A8", `valor menor que o anterior pede justificativa${sufixo}`, (await q.locator("#sv-j").count()) === 1);
      await q.locator("#sv-j").scrollIntoViewIfNeeded();
      await foto(q, `A8-avanco-menor${sufixo}`);
    }
    if (sufixo) conferir("A8", "375 px sem rolagem lateral", await semRolagemLateral(q));
  }
});

await rodar("A9", async () => {
  for (const [q, sufixo] of [[p, ""], [m, "-375"]]) {
    await q.goto(`${BASE}/diario`); await q.waitForTimeout(800);
    conferir("A9", `período contado explicado em /diario${sufixo}`, (await q.getByText(/sem fins de semana e feriados/).count()) > 0);
    await foto(q, `A9-diario${sufixo}`);
    if (!OBRA) continue;
    await q.goto(`${BASE}/obras/${OBRA}/diario`); await q.waitForTimeout(800);
    const numero = q.locator(".indicador-destaque b a");
    conferir("A9", `número com atalho ao calendário${sufixo}`, /#calendario$/.test((await numero.getAttribute("href")) ?? ""));
    await numero.click(); await q.waitForTimeout(1200);
    conferir("A9", `calendário na tela depois do clique${sufixo}`, await q.locator("#calendario").evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }));
    if (sufixo) conferir("A9", "375 px sem rolagem lateral", await semRolagemLateral(q));
    await foto(q, `A9-obra-calendario${sufixo}`);
    await q.goto(`${BASE}/obras/${OBRA}/diario`); await q.waitForTimeout(600);
    await foto(q, `A9-obra-diario${sufixo}`);
  }
  await p.goto(`${BASE}/inicio`); await p.waitForTimeout(800); await foto(p, "A9-inicio", { fullPage: true });
});

await navegador.close();
console.log(falhas ? `${falhas} conferência(s) com erro` : "Tudo conferido");
process.exit(falhas ? 1 : 0);
