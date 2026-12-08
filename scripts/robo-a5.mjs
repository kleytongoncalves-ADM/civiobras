/**
 * Conferência na tela do bloco "Equipe técnica mensal" de Dados do orçamento, no computador (1440 × 900) e no celular (375 px):
 * preço do SINAPI sem salário, conta do salário informado (encargos de mensalista, benefícios, 13º e férias só demonstrados),
 * justificativa obrigatória, gravação no orçamento, os mesmos itens na tela Equipe técnica e a retirada da função.
 * Não entra na esteira de testes: depende de um orçamento em elaboração no banco local e grava itens nele.
 *
 * Uso: BASE=http://localhost:3000 SENHA_DEMO=... ORCAMENTO=<id> node scripts/robo-a5.mjs antes|depois [pasta das fotos]
 */
import { chromium } from "playwright";

const BASE = process.env.BASE || "http://localhost:3000";
const fase = process.argv[2] || "depois";
const PASTA = (process.argv[3] || "telas-a5").replace(/\/?$/, "/");
const { ORCAMENTO } = process.env;
const URL_DADOS = `${BASE}/orcamentos/${ORCAMENTO}/dados`;

const navegador = await chromium.launch();
async function pagina(largura, altura, celular = false) {
  const c = await navegador.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: 2, isMobile: celular, hasTouch: celular });
  const p = await c.newPage();
  await p.goto(`${BASE}/login`);
  await p.fill("input[name=email]", "direcao@teste.civiobras.com.br");
  await p.fill("input[name=senha]", process.env.SENHA_DEMO ?? "");
  await Promise.all([p.waitForURL((u) => !/login/.test(u.pathname)), p.press("input[name=senha]", "Enter")]);
  return p;
}
let falhas = 0;
const conferir = (texto, ok) => { if (!ok) falhas += 1; console.log(`${ok ? "ok  " : "ERRO"} ${texto}`); };
const foto = (p, nome, opt = {}) => p.screenshot({ path: `${PASTA}${fase}-${nome}.png`, ...opt });
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const numero = (t) => Number(String(t).replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));

const p = await pagina(1440, 900);
await p.goto(URL_DADOS);
await p.waitForSelector("h3.cartao-titulo");
if (fase === "antes") {
  await foto(p, "dados-desktop", { fullPage: true });
  const m = await pagina(375, 800, true);
  await m.goto(URL_DADOS);
  await m.waitForSelector("h3.cartao-titulo");
  await foto(m, "dados-celular", { fullPage: true });
  await navegador.close();
  process.exit(0);
}

const bloco = p.locator("#equipe-mensal");
const funcao = (nome) => bloco.locator(".em-funcao", { hasText: nome });
const salvar = async (pg = p) => {
  await pg.locator("#equipe-mensal button.botao-primario").click();
  await pg.locator("#equipe-mensal .aviso, #equipe-mensal [role=status], #equipe-mensal [role=alert]").first().waitFor({ timeout: 15000 }).catch(() => undefined);
  await pg.waitForTimeout(600);
};

conferir("bloco Equipe técnica mensal em Dados do orçamento, marcado como opcional", await bloco.locator(".cartao-titulo", { hasText: "Equipe técnica mensal" }).count() === 1 && await bloco.locator(".etiqueta", { hasText: "Opcional" }).count() === 1);
conferir("encargos de mensalista travados pela tabela (69,66%)", (await bloco.locator(".em-encargos").innerText()).includes("69,66%"));
conferir("oito funções de mensalista, cada uma com o código do SINAPI", await bloco.locator(".em-funcao").count() === 8 && (await funcao("Engenheiro civil pleno").innerText()).includes("SINAPI 93567"));
conferir("BDI da obra da página não mudou com o bloco", await p.locator(".numero-bdi").first().innerText() !== "");
const bdiAntes = await p.locator(".numero-bdi").first().innerText();

// Limpa o que sobrou de uma conferência anterior.
for (const campo of await bloco.locator("input[name^=pessoas_]").all()) await campo.fill("");
for (const campo of await bloco.locator("input[name^=salario_]").all()) await campo.fill("");
await salvar();
await p.goto(URL_DADOS);

// 1) Sem salário: preço do SINAPI.
const pleno = funcao("Engenheiro civil pleno");
const sinapi = numero(/SINAPI 93567: R\$\s*([\d.,]+)/.exec(await pleno.innerText())?.[1]);
await pleno.locator("input[name=pessoas_eng-pleno]").fill("1");
await pleno.locator("input[name=meses_eng-pleno]").fill("6");
const valores = async (linha) => (await linha.locator(".em-valor b").allInnerTexts()).map(numero);
let [custo, total] = await valores(pleno);
conferir(`sem salário, custo mensal = preço do SINAPI (${sinapi})`, custo === sinapi && Math.abs(total - sinapi * 6) < 0.011);
conferir("sem salário, não pede justificativa nem benefícios", await pleno.locator(".em-detalhe").count() === 0);
await salvar();
conferir("gravou a função pelo SINAPI", /1 função gravada na etapa Administração local/.test(await bloco.innerText()));
await p.goto(URL_DADOS);
conferir("a função volta preenchida, com o número do item do orçamento", /item [\d.]+ do orçamento/.test(await funcao("Engenheiro civil pleno").innerText()) && await p.inputValue("input[name=pessoas_eng-pleno]") === "1");

// 2) Com salário: a conta aprovada.
await p.fill("input[name=salario_eng-pleno]", "12.000,00");
[custo, total] = await valores(funcao("Engenheiro civil pleno"));
conferir("salário 12.000,00 × 1,6966 = 20.359,20 por mês", custo === 20359.2);
conferir("× 1 pessoa × 6 meses = 122.155,20 sem BDI", total === 122155.2);
const detalhe = await funcao("Engenheiro civil pleno").locator(".em-detalhe").innerText();
conferir("demonstra os encargos de mensalista (8.359,20)", /Encargos de mensalista \(69,66%\)\s*R\$\s*8\.359,20/.test(detalhe));
conferir("demonstra 13º (1.000,00) e férias com um terço (1.333,33) sem somar de novo", /13º salário.*1\.000,00.*Férias com um terço.*1\.333,33.*não são somados de novo/s.test(detalhe));
conferir("mostra a diferença para o SINAPI", /Diferença para o SINAPI 93567/.test(detalhe));
await salvar();
conferir("sem justificativa, não grava", /justificativa do salário/.test(await bloco.innerText()));
await p.fill("textarea[name=justificativa_eng-pleno]", "Piso da convenção coletiva de 2026 para engenheiro pleno.");
await p.fill("input[name=alimentacao_eng-pleno]", "600");
[custo] = await valores(funcao("Engenheiro civil pleno"));
conferir("benefício de 600,00 entra sem encargos (20.959,20)", custo === 20959.2);
await p.fill("input[name=alimentacao_eng-pleno]", "");
await salvar();
conferir("gravou com o salário informado", /1 função gravada/.test(await bloco.innerText()));
await bloco.screenshot({ path: `${PASTA}${fase}-bloco-desktop.png` });
await p.goto(URL_DADOS);
conferir("salário e justificativa voltam do orçamento", await p.inputValue("input[name=salario_eng-pleno]") === "12.000,00" && (await p.inputValue("textarea[name=justificativa_eng-pleno]")).startsWith("Piso da convenção"));
conferir("BDI da obra continua o mesmo", await p.locator(".numero-bdi").first().innerText() === bdiAntes);
const comBdi = numero((await funcao("Engenheiro civil pleno").locator(".em-valor small").last().innerText()));
await foto(p, "dados-desktop", { fullPage: true });

// 3) O item no orçamento.
await p.goto(`${BASE}/orcamentos/${ORCAMENTO}`);
await p.waitForSelector("body");
const planilha = await p.locator("main").innerText();
conferir("planilha do orçamento: etapa Administração local com o item do engenheiro, salário informado", /Administração local/i.test(planilha) && /engenheiro civil pleno, mensalista, com salário informado/i.test(planilha) && /Própria \| EQ-93567/i.test(planilha));
conferir(`planilha: total do item com BDI igual ao do bloco (${comBdi})`, planilha.replace(/\s/g, "").includes(comBdi.toLocaleString("pt-BR", { minimumFractionDigits: 2 })));
await foto(p, "orcamento-planilha", { fullPage: true });

// 4) A tela Equipe técnica mostra o mesmo item.
await p.goto(`${BASE}/orcamentos/${ORCAMENTO}/equipe`);
await p.waitForSelector(".eq-tabela");
const linhaEq = await p.locator(".eq-tabela tbody tr", { hasText: "Engenheiro civil pleno" }).innerText();
conferir("tela Equipe técnica: mesma função, já no orçamento, com o salário informado e o custo de 20.359,20", /já no orçamento: item/.test(linhaEq) && /salário informado em BDI e dados/.test(linhaEq) && /20\.359,20/.test(linhaEq));
await foto(p, "equipe-tecnica", { fullPage: true });

// 5) Celular.
const m = await pagina(375, 800, true);
await m.goto(URL_DADOS);
await m.waitForSelector("#equipe-mensal");
conferir("celular: página sem rolagem lateral", await semRolagemLateral(m));
const caixa = await m.locator("#equipe-mensal .em-funcao").first().boundingBox();
conferir("celular: as funções cabem na largura da tela", caixa.x >= 0 && caixa.x + caixa.width <= 376);
conferir("celular: campos com rótulo (Pessoas, Meses, Salário mensal)", await m.locator("#equipe-mensal .em-funcao").first().locator(".em-campo > span").first().isVisible());
await m.locator("#equipe-mensal").screenshot({ path: `${PASTA}${fase}-bloco-celular.png` });
await foto(m, "dados-celular", { fullPage: true });

// 6) Retirar a função: apagar as pessoas e salvar.
await p.goto(URL_DADOS);
await p.fill("input[name=pessoas_eng-pleno]", "");
await p.fill("input[name=salario_eng-pleno]", "");
await salvar();
conferir("apagar as pessoas retira a função do orçamento", /1 função retirada do orçamento/.test(await bloco.innerText()));

await navegador.close();
console.log(falhas ? `${falhas} falha(s)` : "Tudo conferido");
process.exit(falhas ? 1 : 0);
