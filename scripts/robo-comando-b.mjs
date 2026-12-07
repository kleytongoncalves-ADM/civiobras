/**
 * Conferência na tela do Comando B, no computador (1440 × 900) e no celular (375 px):
 * B4 (intervenção da obra), B3 (relatório do imóvel por intervenção e período), B5 (custo por elemento, pavimento e cômodo no estudo), B6 (reunião com o fornecedor selecionado),
 * B9 (vistoria na planta em grade) e B10 (resposta da contratada e relatório comparativo).
 * Não entra na esteira de testes: depende dos dados de demonstração do banco local e grava vistoria, reunião e fotos neles.
 *
 * Uso: BASE=http://localhost:3000 SENHA_DEMO=... OBRA=<em execução> CONCLUIDA=<obra concluída com planta> IMOVEL=<imóvel> ORCAMENTO=<orçamento com seleção autorizada>
 *      ESTUDO=<estudo com pavimentos e cômodos> [FORNECEDOR=<e-mail da conta do fornecedor selecionado>] node scripts/robo-comando-b.mjs [pasta das fotos] [b4,b3,b5,b6,b9,b10]
 */
import { chromium } from "playwright";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const BASE = process.env.BASE || "http://localhost:3000";
const PASTA = (process.argv[2] || "telas-comando-b").replace(/\/?$/, "/");
const partes = new Set((process.argv[3] || "b4,b3,b5,b6,b9,b10").split(","));
const { OBRA, CONCLUIDA, IMOVEL, ORCAMENTO, FORNECEDOR, ESTUDO } = process.env;
const DIRECAO = "direcao@teste.civiobras.com.br", FISCAL = "fiscal@teste.civiobras.com.br", CONTRATADA = "contratada@teste.civiobras.com.br";

const navegador = await chromium.launch();
async function pagina(usuario = DIRECAO, celular = false) {
  const c = await navegador.newContext({ viewport: celular ? { width: 375, height: 800 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, isMobile: celular, hasTouch: celular, acceptDownloads: true });
  const p = await c.newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", usuario);
  await p.fill("input[name=senha]", process.env.SENHA_DEMO ?? "");
  await Promise.all([p.waitForURL((u) => !/login/.test(u.pathname)), p.press("input[name=senha]", "Enter")]);
  return p;
}
let falhas = 0;
const conferir = (texto, ok) => { if (!ok) falhas += 1; console.log(`${ok ? "ok  " : "ERRO"} ${texto}`); };
const abrir = async (p, caminho) => { await p.goto(`${BASE}${caminho}`, { waitUntil: "networkidle" }); await p.waitForTimeout(500); };
/** Foto da página inteira. A janela cresce até a altura da página, para o topo fixo não se repetir no meio da foto. */
const foto = async (p, nome) => {
  const antes = p.viewportSize();
  await p.evaluate(() => { for (const i of document.querySelectorAll("img[loading=lazy]")) i.loading = "eager"; });
  const altura = Math.min(15000, await p.evaluate(() => document.documentElement.scrollHeight));
  if (altura > antes.height) { await p.setViewportSize({ width: antes.width, height: altura }); await p.waitForTimeout(700); }
  await p.screenshot({ path: `${PASTA}depois-${nome}.png`, fullPage: true });
  await p.setViewportSize(antes);
  console.log(`     depois-${nome}.png`);
};
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const numero = (t) => Number(String(t ?? "").replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
const emDias = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + n * 86400000));
/** Abre a mesma tela no computador e no celular, tira as duas fotos e confere a largura no celular. */
async function nasDuasTelas(nome, caminho, usuario = DIRECAO, antes) {
  for (const celular of [false, true]) {
    const p = await pagina(usuario, celular);
    await abrir(p, caminho);
    if (antes) await antes(p);
    if (celular) conferir(`${nome}: cabe em 375 px, sem rolagem lateral`, await semRolagemLateral(p));
    await foto(p, `${nome}-${celular ? "celular" : "desktop"}`);
    await p.context().close();
  }
}

// ---------------------------------------------------------------------------
// B4: campo Intervenção
// ---------------------------------------------------------------------------
if (partes.has("b4")) {
  const p = await pagina();
  await abrir(p, "/obras/nova");
  const opcoes = await p.locator("select#intervencao option").allInnerTexts();
  conferir(`B4: campo Intervenção com as quatro opções (${opcoes.filter(Boolean).join(", ")})`, ["Obra nova", "Reforma", "Manutenção", "Inspeção pós-obra"].every((o) => opcoes.includes(o)));
  conferir("B4: o campo Tipo continua no cadastro", await p.locator("select[name=tipo]").count() === 1);
  // Classifica a obra em execução pela tela de edição.
  await abrir(p, `/obras/${OBRA}/editar`);
  if (!(await p.locator("select#intervencao").inputValue())) {
    await p.selectOption("select#intervencao", "reforma");
    await Promise.all([p.waitForURL((u) => !/editar/.test(u.pathname)), p.locator("main form button", { hasText: /Salvar/ }).first().click()]);
  }
  await abrir(p, `/obras/${CONCLUIDA}`);
  conferir("B4: a intervenção aparece no cabeçalho da obra, ao lado do tipo", /Edificação · Reforma/.test(await p.locator("main").innerText()));
  await abrir(p, "/obras?intervencao=reforma");
  const comFiltro = await p.locator("main").innerText();
  await abrir(p, "/obras?intervencao=inspecao_pos_obra");
  const semObra = await p.locator("main").innerText();
  conferir("B4: o filtro da lista de obras separa por intervenção", /OB-2026-006/.test(comFiltro) && !/OB-2026-006/.test(semObra));
  await abrir(p, "/gerencial?intervencao=reforma");
  conferir("B4: o painel gerencial filtra por intervenção", await p.locator("select[name=intervencao]").inputValue() === "reforma");
  await p.context().close();
  await nasDuasTelas("b4-obra-nova", "/obras/nova");
  await nasDuasTelas("b4-obras", "/obras?intervencao=reforma", DIRECAO, async (q) => { for (const d of await q.locator("details.obras-mais-filtros").all()) await d.evaluate((e) => { e.open = true; }); });
  await nasDuasTelas("b4-gerencial", "/gerencial?intervencao=reforma");
}

// ---------------------------------------------------------------------------
// B3: relatório do imóvel por intervenção e período
// ---------------------------------------------------------------------------
if (partes.has("b3")) {
  const p = await pagina();
  await abrir(p, `/imoveis/${IMOVEL}/relatorio`);
  const linhas = await p.locator("table[data-tabela=intervencao] tbody tr").allInnerTexts();
  conferir(`B3: tabela por tipo de intervenção (${linhas.map((l) => l.split("\t")[0]).join(", ")})`, linhas.length > 0);
  conferir("B3: o relatório diz o que entra e o que fica de fora", /Água, luz e pessoal ficam de fora/.test(await p.locator("[data-escopo]").innerText()));
  // Total da tabela = soma das linhas, coluna a coluna.
  const corpo = await p.locator("table[data-tabela=intervencao] tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.innerText)));
  const pe = await p.locator("table[data-tabela=intervencao] tfoot tr").evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.innerText))[0] ?? []);
  const bate = pe.length > 0 && pe.every((t, i) => i === 0 || Math.abs(corpo.reduce((s, l) => s + numero(l[i]), 0) - numero(t)) < 0.02);
  conferir(`B3: o total da tabela é a soma das intervenções (${pe.slice(1).join(" · ")})`, bate);
  // Período de um mês: muda o período apurado e mantém a conta.
  await abrir(p, `/imoveis/${IMOVEL}/relatorio?mes=2026-10`);
  conferir("B3: período de um mês (10/2026)", /01\/10\/2026 a 31\/10\/2026/.test(await p.locator("main").innerText()));
  await abrir(p, `/imoveis/${IMOVEL}/relatorio?ano=2026`);
  conferir("B3: período de um ano (2026)", /01\/01\/2026 a /.test(await p.locator("main").innerText()));
  await abrir(p, `/imoveis/${IMOVEL}/relatorio?de=2026-09-01&ate=2026-11-30`);
  conferir("B3: intervalo de datas", /01\/09\/2026 a 30\/11\/2026/.test(await p.locator("main").innerText()));
  const r = await p.request.get(`${BASE}/imoveis/${IMOVEL}/relatorio/excel?ano=2026`);
  conferir(`B3: saída em Excel (${r.headers()["content-type"]})`, r.ok() && /spreadsheet/.test(r.headers()["content-type"] ?? ""));
  await p.emulateMedia({ media: "print" });
  await p.pdf({ path: `${PASTA}relatorio-do-imovel.pdf`, format: "A4", printBackground: true });
  console.log("     relatorio-do-imovel.pdf");
  await p.context().close();
  await nasDuasTelas("b3-relatorio-imovel", `/imoveis/${IMOVEL}/relatorio?ano=2026`);
}

// ---------------------------------------------------------------------------
// B5: custo ao clicar no elemento do 3D e resumo por pavimento e cômodo
// ---------------------------------------------------------------------------
if (partes.has("b5")) {
  for (const celular of [false, true]) {
    const p = await pagina(DIRECAO, celular);
    const tela = celular ? "celular" : "desktop";
    await abrir(p, `/estudos/${ESTUDO}`);
    await p.waitForTimeout(2500);
    if (celular && !(await p.locator("canvas").count())) await p.locator("button:visible", { hasText: /^3D$/ }).first().click();
    await p.waitForTimeout(celular ? 1500 : 0);
    const caixa = await p.locator("canvas").first().boundingBox();
    let cartao = false;
    for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.55], [0.55, 0.45], [0.4, 0.5], [0.6, 0.5], [0.5, 0.6], [0.5, 0.4]]) {
      if (!caixa) break;
      if (celular) await p.touchscreen.tap(caixa.x + caixa.width * fx, caixa.y + caixa.height * fy); else await p.mouse.click(caixa.x + caixa.width * fx, caixa.y + caixa.height * fy);
      await p.waitForTimeout(600);
      if (await p.locator(".mc-cartao-custo").count()) { cartao = true; break; }
    }
    conferir(`B5, ${tela}: clicar num elemento do 3D abre o cartão de custo`, cartao);
    if (cartao) {
      const linhas = await p.locator(".mc-cartao-custo tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.cells].map((c) => c.innerText)));
      const total = numero(await p.locator(".mc-cartao-custo tfoot td").last().innerText());
      conferir(`B5, ${tela}: cartão com serviço, quantidade, valor unitário e total (${await p.locator(".mc-cartao-custo header b").innerText()})`, linhas.length > 0 && linhas.every((l) => l.length === 4 && l[0] && /\d/.test(l[1]))
        && (!celular || /×\s*R\$/.test(await p.locator(".mc-cartao-custo tbody td:nth-child(2)").first().evaluate((e) => getComputedStyle(e, "::after").content))));
      conferir(`B5, ${tela}: o total do cartão é a soma dos serviços`, Math.abs(linhas.reduce((s, l) => s + (/\d/.test(l[3]) ? numero(l[3]) : 0), 0) - total) < 0.011);
      if (celular) conferir("B5, celular: o cartão cabe na tela", await p.locator(".mc-cartao-custo").evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1; }));
      await p.screenshot({ path: `${PASTA}depois-b5-cartao-do-elemento-${tela}.png` });
      console.log(`     depois-b5-cartao-do-elemento-${tela}.png`);
    }
    if (celular) { await p.locator("button:visible", { hasText: /R\$/ }).last().click(); await p.waitForTimeout(600); }
    await p.locator("button:visible, [role=tab]:visible", { hasText: /^Orçamento$/ }).first().click().catch(() => undefined);
    await p.waitForTimeout(800);
    const resumo = p.locator(".mc-por-local");
    conferir(`B5, ${tela}: resumo de custo por pavimento e cômodo`, await resumo.count() === 1);
    if (await resumo.count()) {
      await resumo.scrollIntoViewIfNeeded();
      const geral = numero(await resumo.locator(".mc-grafico-topo b").innerText());
      const pavs = await resumo.locator("details.mc-local > summary .mc-barra-rotulo .num").allInnerTexts();
      conferir(`B5, ${tela}: a soma dos pavimentos fecha com o total do orçamento do estudo (${pavs.length} pavimentos)`, Math.abs(pavs.reduce((s, t) => s + numero(t.split("·")[0]), 0) - geral) < 0.011);
      await resumo.locator("details.mc-local > summary").first().click();
      const comodos = await resumo.locator("details.mc-local").first().locator("li .num").allInnerTexts();
      conferir(`B5, ${tela}: a soma dos cômodos fecha com o pavimento (${comodos.length} grupos)`, comodos.length > 0 && Math.abs(comodos.reduce((s, t) => s + numero(t), 0) - numero(pavs[0].split("·")[0])) < 0.011);
      await resumo.locator("details.mc-local").first().locator("li button").first().click();
      await p.waitForTimeout(500);
      await p.screenshot({ path: `${PASTA}depois-b5-custo-por-pavimento-${tela}.png` });
      console.log(`     depois-b5-custo-por-pavimento-${tela}.png`);
    }
    if (celular) conferir("B5, celular: sem rolagem lateral", await semRolagemLateral(p));
    await p.context().close();
  }
}

// ---------------------------------------------------------------------------
// B6: reunião com o fornecedor selecionado
// ---------------------------------------------------------------------------
if (partes.has("b6")) {
  const caminho = `/orcamentos/${ORCAMENTO}/contratacao`;
  const p = await pagina();
  await abrir(p, caminho);
  const item = p.locator("#reuniao .reuniao-item").first();
  conferir("B6: seção de reunião com o fornecedor selecionado", await item.count() === 1);
  if (await item.getAttribute("data-reuniao") === "sem") {
    await item.locator("summary", { hasText: "Marcar reunião" }).click();
    await item.locator("input[name=data]").fill(emDias(3));
    await item.locator("input[name=hora]").fill("14:30");
    await item.locator("input[name=local]").fill("Sala de reuniões da Secretaria de Obras");
    await item.locator("textarea[name=observacao]").fill("Cronograma de mobilização, canteiro e documentos para a assinatura do contrato.");
    await item.locator("form button", { hasText: "Marcar reunião" }).click();
    await p.locator("#reuniao .reuniao-item[data-reuniao=marcada]").waitFor();
  }
  const marcada = p.locator("#reuniao .reuniao-item[data-reuniao=marcada]").first();
  conferir("B6: a reunião marcada aparece para o órgão", /14:30/.test(await marcada.innerText()));
  await marcada.locator(".reuniao-aviso summary").click();
  const mensagem = await marcada.locator(".reuniao-mensagem").innerText();
  conferir("B6: mensagem pronta com data, hora e local", /14:30/.test(mensagem) && /Sala de reuniões/.test(mensagem));
  conferir("B6: botões de e-mail e WhatsApp, pela regra do envio manual", await marcada.locator(".reuniao-botoes button", { hasText: "E-mail" }).count() === 1 && await marcada.locator(".reuniao-botoes button", { hasText: "WhatsApp" }).count() === 1);
  await abrir(p, `/obras/${OBRA}`);
  conferir("B6: a reunião entra nas pendências da obra", /Realizar reunião com/.test(await p.locator("main").innerText()));
  await p.context().close();
  await nasDuasTelas("b6-contratacao", caminho, DIRECAO, async (q) => { await q.locator("#reuniao .reuniao-aviso summary").first().click().catch(() => undefined); });
  await nasDuasTelas("b6-pendencias-da-obra", `/obras/${OBRA}`);
  if (FORNECEDOR) {
    for (const celular of [false, true]) {
      const c = await navegador.newContext({ viewport: celular ? { width: 375, height: 800 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, isMobile: celular, hasTouch: celular });
      const f = await c.newPage();
      await f.goto(`${BASE}/login?perfil=fornecedor`);
      await f.fill("#f-email", FORNECEDOR);
      await f.fill("#f-senha", process.env.SENHA_DEMO ?? "");
      await Promise.all([f.waitForURL((u) => /^\/fornecedor/.test(u.pathname)), f.press("#f-senha", "Enter")]);
      await f.waitForLoadState("networkidle");
      if (!celular) conferir("B6: a reunião aparece na área do fornecedor", /14:30/.test(await f.locator("main").innerText()) && /Sala de reuniões/.test(await f.locator("main").innerText()));
      else conferir("B6, fornecedor: cabe em 375 px", await semRolagemLateral(f));
      await foto(f, `b6-area-do-fornecedor-${celular ? "celular" : "desktop"}`);
      await c.close();
    }
  }
}

// ---------------------------------------------------------------------------
// B9: vistoria na planta em grade
// ---------------------------------------------------------------------------
const baseVistoria = `/obras/${CONCLUIDA}/qualidade/vistoria`;
const PONTOS = [
  { quadro: "C3", descricao: "Fissura inclinada na alvenaria junto ao canto superior da janela, com cerca de 60 cm.", gravidade: "moderada", foto: "public/fotos/obra/armacao.jpg", legenda: "Fissura no canto da janela" },
  { quadro: "F4", descricao: "Infiltração no forro do corredor, com mancha de umidade e pintura descascando.", gravidade: "grave", foto: "public/fotos/obra/eletrocalha.jpg", legenda: "Mancha de umidade no forro" },
  { quadro: "H2", descricao: "Porta de madeira empenada, raspando no piso ao abrir.", gravidade: "leve", foto: "public/fotos/obra/porta.jpg", legenda: "Porta raspando no piso" },
  { quadro: "B6", descricao: "Tomada sem espelho na parede dos fundos.", gravidade: "leve", foto: null, legenda: null },
];
async function vistoriaAberta(p) {
  await abrir(p, baseVistoria);
  const link = p.locator(`a[href^="${baseVistoria}/"]`).first();
  return (await link.count()) ? (await link.getAttribute("href")) : null;
}

if (partes.has("b9")) {
  await nasDuasTelas("b9-aba-travada", `/obras/${OBRA}/qualidade/vistoria`);
  const t = await pagina();
  await abrir(t, `/obras/${OBRA}/qualidade/vistoria`);
  conferir("B9: a aba Vistoria fica travada com a obra em execução", await t.locator("[data-vistoria=travada]").count() === 1 && await t.locator("form").filter({ hasText: "Abrir vistoria" }).count() === 0);
  await t.context().close();

  const p = await pagina(FISCAL);
  let caminho = await vistoriaAberta(p);
  if (!caminho) {
    await nasDuasTelas("b9-nova-vistoria", baseVistoria, FISCAL);
    await abrir(p, baseVistoria);
    conferir("B9: a planta vem do estudo ligado à obra", await p.locator("select#vis-pav option").count() > 0);
    conferir("B9: também aceita a planta anexada em PDF ou imagem", await p.locator("label", { hasText: "Anexar a planta em PDF ou imagem" }).count() === 1);
    await p.fill("#vis-obs", "Vistoria para o recebimento provisório da obra.");
    await Promise.all([p.waitForURL((u) => new RegExp(`${baseVistoria}/[0-9a-f-]{36}$`).test(u.pathname)), p.locator("button", { hasText: "Abrir vistoria" }).click()]);
    caminho = new URL(p.url()).pathname;
  }
  await abrir(p, caminho);
  if (await p.locator(".vis-grade").count() && await p.locator("#concluir").count()) {
    conferir("B9: planta dividida em grade, com quadros para clicar", await p.locator(".vis-grade button.vis-celula").count() >= 4);
    await foto(p, "b9-planta-em-grade-desktop");
    for (const pt of PONTOS) {
      if (await p.locator(`.vis-celula.marcada[aria-label^="Quadro ${pt.quadro}:"]`).count()) continue;
      await p.locator(`.vis-celula[aria-label="Quadro ${pt.quadro}"]`).click();
      await p.fill("#pt-desc", pt.descricao);
      await p.selectOption("#pt-grav", pt.gravidade);
      if (pt.quadro === "C3") await foto(p, "b9-marcando-ponto-desktop");
      await p.locator("button", { hasText: "Marcar ponto" }).click();
      await p.locator(`.vis-celula.marcada[aria-label^="Quadro ${pt.quadro}:"]`).waitFor();
    }
    conferir("B9: os quadros clicados ficam em vermelho, numerados", await p.locator(".vis-celula.marcada").count() >= 3);
    const vermelho = await p.locator(".vis-celula.marcada").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    conferir(`B9: cor do quadro marcado (${vermelho})`, /rgba?\((1[5-9]\d|2\d\d), ?\d{1,2}, ?\d{1,2}/.test(vermelho));
    // Foto em cada ponto.
    for (const pt of PONTOS.filter((x) => x.foto)) {
      const li = p.locator(".vis-ponto", { hasText: `Quadro ${pt.quadro}` });
      if (await li.locator(".galeria img, img[src^='/fotos/']").count()) continue;
      await li.locator("input[aria-label='Legenda da foto']").fill(pt.legenda);
      await li.locator("input[type=file]").setInputFiles(resolve(pt.foto));
      await li.locator("img[src^='/fotos/']").first().waitFor({ timeout: 20000 });
    }
    conferir("B9: foto anexada ao ponto", await p.locator(".vis-ponto img[src^='/fotos/']").count() >= 3);
    // Cada ponto abriu uma não conformidade.
    const ncs = await p.locator(".vis-ponto a[href^='/nao-conformidades/']").count();
    conferir(`B9: cada ponto abriu uma não conformidade (${ncs} de ${await p.locator(".vis-ponto").count()})`, ncs === await p.locator(".vis-ponto").count());
    await foto(p, "b9-pontos-marcados-desktop");
    const cel = await pagina(FISCAL, true);
    await abrir(cel, caminho);
    conferir("B9, vistoria em andamento: cabe em 375 px", await semRolagemLateral(cel));
    conferir("B9, celular: os quadros da grade têm tamanho para o toque", await cel.locator(".vis-celula").first().evaluate((e) => e.getBoundingClientRect().width >= 24));
    await foto(cel, "b9-pontos-marcados-celular");
    await cel.context().close();
    // Antes de concluir: a contratada não responde (B10).
    const k = await pagina(CONTRATADA);
    await abrir(k, caminho);
    conferir("B10: antes de a vistoria ser concluída, a contratada não tem onde responder", await k.locator("textarea[name=causa]").count() === 0 && /abre depois que o inspetor concluir/.test(await k.locator("main").innerText()));
    await foto(k, "b10-contratada-antes-da-conclusao-desktop");
    await k.context().close();
    // Retirar um ponto (direção ou fiscal) e concluir.
    const li = p.locator(".vis-ponto", { hasText: "Quadro B6" });
    if (await li.count()) {
      await li.locator("summary", { hasText: "Retirar ponto" }).click();
      await li.locator("input[name=motivo]").fill("Espelho instalado durante a vistoria.");
      await li.locator("button", { hasText: "Retirar ponto" }).click();
      await p.locator(".vis-ponto", { hasText: "Quadro B6" }).waitFor({ state: "detached" });
      conferir("B9: ponto retirado sai da grade e fica no histórico", await p.locator("summary", { hasText: "Pontos retirados (1)" }).count() === 1);
    }
    await p.fill("#parecer", "Três pontos a corrigir antes do recebimento provisório.");
    await p.locator("button", { hasText: "Concluir vistoria" }).click();
    await p.locator("#concluir").waitFor({ state: "detached" });
  }
  await abrir(p, caminho);
  conferir("B9: vistoria concluída, sem marcar nem retirar pontos", await p.locator(".vis-grade button.vis-celula:not(.marcada)").count() === 0 && await p.locator("summary", { hasText: "Retirar ponto" }).count() === 0);
  await abrir(p, `/obras/${CONCLUIDA}/qualidade`);
  conferir("B9: as não conformidades da vistoria aparecem na Qualidade da obra", /Vistoria 01 · ponto 1/.test(await p.locator("main").innerText()));
  await foto(p, "b9-nao-conformidades-desktop");
  await p.context().close();
}

// ---------------------------------------------------------------------------
// B10: resposta da contratada e relatório comparativo
// ---------------------------------------------------------------------------
if (partes.has("b10")) {
  const k = await pagina(CONTRATADA);
  const caminho = await vistoriaAberta(k);
  conferir("B10: a contratada chega à vistoria pela obra", !!caminho);
  await abrir(k, caminho);
  if (await k.locator("#concluir-resposta").count()) {
    // Planta de correção: um PDF e uma imagem, gerados aqui.
    const dir = mkdtempSync(join(tmpdir(), "comando-b-"));
    const folha = await k.context().newPage();
    const desenho = (titulo, detalhe) => `<html><body style="margin:0;font-family:Arial"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="1190" height="842">
      <rect x="8" y="8" width="404" height="281" fill="#fff" stroke="#111" stroke-width="1.2"/><rect x="40" y="40" width="250" height="170" fill="none" stroke="#111" stroke-width="3"/>
      <line x1="165" y1="40" x2="165" y2="210" stroke="#111" stroke-width="2"/><line x1="40" y1="130" x2="165" y2="130" stroke="#111" stroke-width="2"/>
      <rect x="100" y="37" width="40" height="6" fill="#fff" stroke="#111"/><circle cx="120" cy="60" r="16" fill="none" stroke="#c0392b" stroke-width="2"/>
      <line x1="136" y1="60" x2="300" y2="60" stroke="#c0392b"/><text x="304" y="58" font-size="8" fill="#c0392b">${detalhe}</text>
      <rect x="300" y="240" width="112" height="49" fill="none" stroke="#111"/><text x="306" y="254" font-size="8" font-weight="bold">${titulo}</text>
      <text x="306" y="266" font-size="7">Construtora Exemplo Ltda</text><text x="306" y="277" font-size="7">Escala 1:50 · folha única</text></svg></body></html>`;
    await folha.setContent(desenho("Correção · ponto 1", "Grampeamento com tela e novo reboco"));
    await folha.pdf({ path: join(dir, "correcao-ponto-1.pdf"), width: "1190px", height: "842px", printBackground: true, pageRanges: "1" });
    await folha.setViewportSize({ width: 1190, height: 842 });
    await folha.setContent(desenho("Correção · ponto 2", "Troca do trecho de tubulação e novo forro"));
    await folha.screenshot({ path: join(dir, "correcao-ponto-2.png") });
    await folha.close();
    const RESPOSTAS = [
      { causa: "Ausência de contraverga na janela. A alvenaria trabalhou no canto do vão.", solucao: "Abrir a fissura, grampear com tela galvanizada, refazer o reboco e a pintura do pano. Prazo de 5 dias.", arquivo: join(dir, "correcao-ponto-1.pdf") },
      { causa: "Vazamento na conexão da tubulação de água fria acima do forro.", solucao: "Trocar a conexão, testar a estanqueidade por 24 horas e repor a placa do forro com pintura.", arquivo: join(dir, "correcao-ponto-2.png") },
      { causa: "Folha da porta absorveu umidade antes da pintura.", solucao: "Substituir a folha por outra seca e selada, regular as dobradiças e repintar.", arquivo: null },
    ];
    conferir("B10: com a vistoria concluída, a resposta abre ponto a ponto", await k.locator("textarea[name=causa]").count() === await k.locator(".vis-ponto").count());
    conferir("B10: não conclui a resposta com ponto sem responder", await k.locator("#concluir-resposta button").isDisabled());
    await foto(k, "b10-resposta-aberta-desktop");
    const pontos = await k.locator(".vis-ponto").count();
    for (let i = 0; i < pontos; i += 1) {
      const li = k.locator(".vis-ponto").nth(i);
      if (await li.locator("[data-resposta=respondido]").count()) continue;
      const r = RESPOSTAS[i % RESPOSTAS.length];
      await li.locator("textarea[name=causa]").fill(r.causa);
      await li.locator("textarea[name=solucao]").fill(r.solucao);
      if (r.arquivo) await li.locator("input[name=arquivo]").setInputFiles(r.arquivo);
      await li.locator("button", { hasText: "Salvar resposta" }).click();
      await k.locator(".vis-ponto").nth(i).locator("[data-resposta=respondido]").waitFor({ timeout: 30000 });
    }
    conferir("B10: causa, solução e planta salvas em cada ponto", await k.locator("[data-resposta=respondido]").count() === pontos);
    await foto(k, "b10-respostas-salvas-desktop");
    const cel = await pagina(CONTRATADA, true);
    await abrir(cel, caminho);
    conferir("B10, resposta: cabe em 375 px", await semRolagemLateral(cel));
    await foto(cel, "b10-respostas-salvas-celular");
    await cel.context().close();
    await k.locator("#concluir-resposta button").click();
    await k.locator("#comparativo").waitFor({ timeout: 20000 });
  }
  await abrir(k, caminho);
  conferir("B10: resposta concluída e fechada para alteração", await k.locator("textarea[name=causa]").count() === 0 && await k.locator("#comparativo").count() === 1);
  await k.context().close();

  // Reunião de apresentação (opcional), pelo inspetor.
  const p = await pagina(FISCAL);
  await abrir(p, caminho);
  if (await p.locator("#apresentacao summary", { hasText: "Marcar reunião de apresentação" }).count()) {
    await p.locator("#apresentacao summary").click();
    await p.fill("#ap-data", emDias(5));
    await p.fill("#ap-hora", "10:00");
    await p.fill("#ap-local", "Auditório da Secretaria de Obras");
    await p.locator("#apresentacao button", { hasText: "Marcar reunião" }).click();
    await p.locator("#apresentacao dl").waitFor();
  }
  conferir("B10: reunião de apresentação marcada", /10:00/.test(await p.locator("#apresentacao").innerText()));
  await foto(p, "b10-vistoria-respondida-desktop");
  // Relatório comparativo: sai pronto, sem montagem.
  await abrir(p, `${caminho}/comparativo`);
  const pares = await p.locator("[data-par]").count();
  conferir(`B10: relatório comparativo com um par por ponto (${pares})`, pares > 0 && pares === await p.locator("[data-lado=inspetor]").count() && pares === await p.locator("[data-lado=contratada]").count());
  const lado = await p.locator("[data-par]").first().evaluate((e) => { const [a, b] = e.querySelectorAll("[data-lado]"); const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return Math.abs(ra.top - rb.top) < 4 && rb.left >= ra.right - 1; });
  conferir("B10: vistoria e resposta lado a lado", lado);
  conferir("B10: o relatório traz a planta com os pontos, as fotos e a planta anexada", await p.locator(".rel .vis-celula.marcada, .rel .vis-grade .marcada").count() > 0 && await p.locator("[data-lado=inspetor] img").count() > 0 && await p.locator("[data-lado=contratada] img").count() > 0);
  conferir("B10: o relatório não tem campo para digitar", await p.locator(".rel input, .rel textarea, .rel select").count() === 0);
  await foto(p, "b10-relatorio-comparativo-desktop");
  await p.emulateMedia({ media: "print" });
  await p.pdf({ path: `${PASTA}relatorio-comparativo-da-vistoria.pdf`, format: "A4", printBackground: true });
  console.log("     relatorio-comparativo-da-vistoria.pdf");
  await p.context().close();
  const cel = await pagina(FISCAL, true);
  await abrir(cel, `${caminho}/comparativo`);
  conferir("B10, relatório: cabe em 375 px", await semRolagemLateral(cel));
  await foto(cel, "b10-relatorio-comparativo-celular");
  await abrir(cel, caminho);
  conferir("B10, vistoria respondida: cabe em 375 px", await semRolagemLateral(cel));
  await foto(cel, "b10-vistoria-respondida-celular");
  await cel.context().close();
  await nasDuasTelas("b9-lista-de-vistorias", baseVistoria, FISCAL);
}

await navegador.close();
console.log(falhas ? `\n${falhas} conferência(s) com erro.` : "\nTudo conferido.");
process.exitCode = falhas ? 1 : 0;
