/**
 * Conferência na tela do imóvel como área de trabalho, no computador (1440 × 900) e no celular (375 px):
 * cadastro do imóvel, abas da ficha, veículo com lotação, ordem de serviço do começo ao fim, estoque próprio,
 * orçamento básico e importação de planilhas com conferência e gravação. Grava dados no banco local.
 *
 * Uso: BASE=http://localhost:3000 SENHA_DEMO=... PLANILHA=/caminho/planilha.xlsx node scripts/robo-imovel-area.mjs [pasta das fotos]
 * A planilha de exemplo sai de: npx tsx scripts/gerar-planilha-exemplo.ts planilha.xlsx
 */
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3000";
const PASTA = (process.argv[2] || "telas-imovel").replace(/\/?$/, "/");
const navegador = await chromium.launch();
async function pagina(largura, altura, celular = false) {
  const c = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, isMobile: celular, hasTouch: celular });
  const p = await c.newPage();
  p.on("dialog", (d) => d.accept());
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", "direcao@teste.civiobras.com.br");
  await p.fill("input[name=senha]", process.env.SENHA_DEMO ?? "");
  await Promise.all([p.waitForURL((u) => !/login/.test(u.pathname), { timeout: 60000 }), p.press("input[name=senha]", "Enter")]);
  return p;
}
let falhas = 0;
const conferir = (texto, ok) => { if (!ok) falhas += 1; console.log(`${ok ? "ok  " : "ERRO"} ${texto}`); };
const foto = (p, nome) => p.screenshot({ path: `${PASTA}${nome}.png`, fullPage: true });
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const ir = async (p, url) => { await p.goto(`${BASE}${url}`, { timeout: 90000 }); await p.waitForLoadState("networkidle").catch(() => undefined); };
const semErro = async (p) => !(await p.locator("text=Application error").count()) && !(await p.locator("text=Unhandled Runtime Error").count());

const p = await pagina(1440, 900);

// Imóvel
await ir(p, "/imoveis/novo");
const nome = `Sede de teste ${Date.now().toString().slice(-5)}`;
await p.fill("#nome", nome);
await p.selectOption("#tipo", "sede");
await p.fill("#endereco", "Rua Exemplo, 100");
await p.fill("#municipio", "Rio das Ostras");
await p.fill("#latitude", "-22,5271");
await p.fill("#longitude", "-41,9450");
await Promise.all([p.waitForURL(/\/imoveis\/[0-9a-f-]{36}/, { timeout: 60000 }), p.click("button.botao-primario")]);
const imovel = p.url().match(/imoveis\/([0-9a-f-]{36})/)[1];
conferir("imóvel cadastrado", !!imovel);

await ir(p, `/imoveis/${imovel}`);
conferir("ficha em abas com visão geral", await p.locator(".aba", { hasText: "Visão geral" }).count() === 1 && await p.locator("text=Pede atenção").count() === 1);
conferir("atalhos para começar", await p.locator(".escolha").count() >= 4);
await foto(p, "01-imovel-visao-geral");

// Veículo
await ir(p, `/veiculos/novo?imovel=${imovel}`);
const placa = `RJX${Math.floor(Math.random() * 9)}A${String(Math.floor(Math.random() * 90) + 10)}`;
await p.fill("#placa", placa);
await p.selectOption("#tipo", "caminhonete");
await p.fill("#marca", "Toyota");
await p.fill("#modelo", "Hilux CD 4x4");
await p.fill("#anoFabricacao", "2023");
await p.fill("#anoModelo", "2024");
await p.fill("#responsavel", "Carlos Souza");
await Promise.all([p.waitForURL(/aba=veiculos/, { timeout: 60000 }), p.click("button.botao-primario")]);
conferir("veículo lotado aparece na aba Veículos", await p.locator("td", { hasText: placa }).count() === 1);
await foto(p, "02-imovel-veiculos");
await ir(p, `/veiculos/novo?imovel=${imovel}`);
await p.fill("#placa", placa);
await p.fill("#modelo", "Outro");
await p.click("button.botao-primario");
await p.waitForSelector(".aviso-erro", { timeout: 30000 });
conferir("placa repetida é recusada", (await p.locator(".aviso-erro").innerText()).includes("placa"));

// Ordem de serviço
await ir(p, `/ordens-servico/nova?imovel=${imovel}`);
await p.fill("#titulo", "Trocar lâmpadas do 2º andar");
await p.selectOption("#prioridade", "alta");
await p.fill("#descricao", "Doze lâmpadas queimadas no corredor.");
await Promise.all([p.waitForURL(/ordens-servico\/[0-9a-f-]{36}/, { timeout: 60000 }), p.click("button.botao-primario")]);
conferir("OS aberta e numerada", /OS \d{3}\/\d{4}/.test(await p.locator("h1").innerText()));
await p.click("button:has-text('Iniciar')");
await p.waitForSelector("text=Em andamento", { timeout: 30000 });
await p.fill("input[name=texto] >> nth=0", "Doze lâmpadas LED trocadas.");
await p.click("button:has-text('Concluir')");
await p.waitForSelector(".etiqueta:has-text('Concluída')", { timeout: 30000 });
conferir("OS iniciada e concluída com o que foi feito", await p.locator("text=Doze lâmpadas LED trocadas.").count() >= 1);
await foto(p, "03-os-concluida");

// Estoque próprio
await ir(p, `/imoveis/${imovel}?aba=estoque`);
await p.selectOption("#mov-tipo", "ajuste_entrada");
await p.selectOption("#mov-material", { index: 1 });
await p.fill("#mov-qtd", "40");
await p.fill("#mov-custo", "18,90");
await p.fill("#mov-obs", "Inventário inicial do almoxarifado");
await p.click("button:has-text('Registrar movimento')");
await p.waitForSelector(".aviso-ok", { timeout: 30000 });
await ir(p, `/imoveis/${imovel}?aba=estoque`);
conferir("entrada aparece no estoque próprio", await p.locator("td.dir.num", { hasText: "40,00" }).count() >= 1);
await p.fill("input[name=minimo] >> nth=0", "50");
await p.fill("input[name=local] >> nth=0", "Almoxarifado térreo");
await p.click("form:has(input[name=minimo]) button >> nth=0");
await p.waitForTimeout(1500);
await ir(p, `/imoveis/${imovel}?aba=estoque`);
conferir("abaixo do mínimo sinalizado", await p.locator(".etiqueta", { hasText: "Abaixo do mínimo" }).count() === 1);
await foto(p, "04-imovel-estoque");

// Orçamento básico
await ir(p, `/orcamentos/basico?imovel=${imovel}`);
await p.fill("#objeto", "Reparo do telhado do almoxarifado");
const linha = (i) => p.locator(".tabela-basico tbody tr").nth(i).locator("input");
await linha(0).nth(0).fill("Telha de fibrocimento ondulada 6 mm, inclusive fixação");
await linha(0).nth(1).fill("m²");
await linha(0).nth(2).fill("48");
await linha(0).nth(3).fill("72,35");
await linha(0).nth(4).fill("SINAPI 94207");
await linha(1).nth(0).fill("Calha em chapa galvanizada");
await linha(1).nth(1).fill("m");
await linha(1).nth(2).fill("12");
await linha(1).nth(3).fill("118,40");
await linha(1).nth(4).fill("Cotação de 05/12/2026");
await foto(p, "05-orcamento-basico");
await Promise.all([p.waitForURL(/orcamentos\/[0-9a-f-]{36}/, { timeout: 60000 }), p.click("button:has-text('Criar orçamento')")]);
conferir("orçamento básico criado e aberto", await semErro(p));

// Importação
await ir(p, `/orcamentos/importar?imovel=${imovel}`);
await p.setInputFiles("input[type=file]", process.env.PLANILHA);
await p.click("button:has-text('Enviar e conferir')");
// Em rodadas seguintes o mesmo arquivo já foi importado: o aviso aparece e a importação segue com "importar de novo".
await Promise.race([p.waitForURL(/orcamentos\/importar\/[0-9a-f-]{36}/, { timeout: 90000 }), p.waitForSelector("text=Importar de novo mesmo assim", { timeout: 90000 })]);
if (!/importar\/[0-9a-f-]{36}/.test(p.url())) {
  await p.check("input[name=repetir]");
  await p.setInputFiles("input[type=file]", process.env.PLANILHA);
  await Promise.all([p.waitForURL(/orcamentos\/importar\/[0-9a-f-]{36}/, { timeout: 90000 }), p.click("button:has-text('Enviar e conferir')")]);
}
conferir("conferência aberta", await p.locator("text=Itens reconhecidos").count() === 1);
conferir("pronta para gravar", await p.locator("text=Pronta para gravar").count() === 1);
conferir("origem de cada item (arquivo, aba, linha)", await p.locator("text=aba Orçamento Sintético, célula D7").count() >= 1);
await foto(p, "06-importacao-conferencia");
const conferencia = p.url();
await ir(p, `/orcamentos/importar?imovel=${imovel}`);
await p.setInputFiles("input[type=file]", process.env.PLANILHA);
await p.click("button:has-text('Enviar e conferir')");
await p.waitForSelector("text=Importar de novo mesmo assim", { timeout: 60000 });
conferir("reenvio do mesmo arquivo é avisado", true);
await ir(p, conferencia.replace(BASE, ""));
await Promise.all([p.waitForURL(/orcamentos\/[0-9a-f-]{36}(?!.*importar)/, { timeout: 90000 }), p.click("button:has-text('Gravar orçamento')")]);
await ir(p, `${p.url().replace(BASE, "").split("?")[0]}/dados`);
conferir("BDI da planilha travado com a origem", await p.locator("text=BDI travado").count() === 1 && await p.locator("text=G3").count() >= 1);
await foto(p, "07-orcamento-importado-dados");

await ir(p, `/imoveis/${imovel}?aba=orcamentos`);
conferir("os dois orçamentos aparecem no imóvel", await p.locator("text=Reparo do telhado do almoxarifado").count() === 1 && await p.locator("tbody tr").count() >= 2);
await foto(p, "08-imovel-orcamentos");
await ir(p, `/imoveis/${imovel}?aba=os`); await foto(p, "09-imovel-os");
await ir(p, `/imoveis/${imovel}?aba=historico`);
conferir("histórico com veículo e OS", await p.locator("text=lotado neste imóvel").count() === 1 && await p.locator("text=concluída").count() >= 1);
await ir(p, "/veiculos"); await foto(p, "10-veiculos");
await ir(p, "/ordens-servico?situacao=todas"); await foto(p, "11-ordens-servico");

// Celular
const m = await pagina(375, 800, true);
for (const [url, nomeFoto] of [[`/imoveis/${imovel}`, "c1-imovel"], [`/imoveis/${imovel}?aba=estoque`, "c2-estoque"], [`/imoveis/${imovel}?aba=veiculos`, "c3-veiculos"],
  [conferencia.replace(BASE, ""), "c4-conferencia"], [`/orcamentos/basico?imovel=${imovel}`, "c5-basico"], ["/ordens-servico?situacao=todas", "c6-os"], ["/veiculos", "c7-veiculos"]]) {
  await ir(m, url);
  conferir(`celular sem rolagem lateral: ${nomeFoto}`, await semRolagemLateral(m));
  conferir(`celular sem erro: ${nomeFoto}`, await semErro(m));
  await foto(m, nomeFoto);
}
await navegador.close();
console.log(falhas ? `${falhas} falha(s)` : "tudo certo");
process.exit(falhas ? 1 : 0);
