// Cenas do vídeo narrado: 21 capítulos em seis partes, contando a Reforma da Escola Municipal Horizonte do cadastro
// ao encerramento. Cada capítulo tem tomadas curtas (cortes de 3 a 5 s). "f" é a frase da narração em que a tomada
// começa (1.5 = no meio da frase 1). Tudo roda nas cópias locais: 3100 sem obra, 3101 orçamento em elaboração,
// 3102 obra em execução e 3103 obra perto do fim. Nada aqui toca o banco de produção.
export const OBRA = "b224f267-8c2e-1256-ac55-f3b52c125a7c";
export const ORC = "0f97195b-5519-78e8-095f-4896d894438d";
const O = `/orcamentos/${ORC}`;
const B = `/obras/${OBRA}`;

export const PERFIS = {
  direcao: "helena.duarte@vilaexemplo.exemplo",
  engenheiro: "carla.nogueira@vilaexemplo.exemplo",
  gestor: "marcos.teixeira@vilaexemplo.exemplo",
  fiscal: "rafael.pinto@vilaexemplo.exemplo",
  financeiro: "paulo.mendes@vilaexemplo.exemplo",
  campo: "sebastiao.lima@vilaexemplo.exemplo",
  fornecedor: "vendas@materiaislitoral.exemplo",
};
export const SENHA = process.env.SENHA_DEMO ?? "Demo@2026";

export const PARTES = {
  1: "Parte 1 · Começo", 2: "Parte 2 · Planejar a obra", 3: "Parte 3 · Executar a obra",
  4: "Parte 4 · Acompanhar", 5: "Parte 5 · Além da obra", 6: "Parte 6 · Fim da obra",
};

const papel = (a, role, name, o = {}) => a.p.getByRole(role, { name, ...o });
const txt = (a, t) => a.p.getByText(t, { exact: false });
/** Caixa (cartão, seção) mais próxima que contém o texto. */
const cartao = (a, t) => a.p.locator("section, article, .cartao, [class*=cartao], [class*=card], div[class]").filter({ has: a.p.getByText(t, { exact: false }) }).last();
const secao = (a, id) => a.p.locator(`#${id}`).first();

export const CAPITULOS = [
  // ---------------------------------------------------------------- Parte 1
  {
    id: "abertura", parte: 1, titulo: "Abertura", pre: 1.6, pos: 1.4, semQuadro: true,
    tomadas: [{ f: 0, tela: "abertura" }],
  },
  {
    id: "acesso", parte: 1, titulo: "Acesso e perfis",
    tomadas: [
      { f: 0, porta: 3102, url: "/login", async acao(a) {
        await a.ate(1.6);
        await a.digitar('input[name="email"]', PERFIS.direcao, { atraso: 8, depois: 80 });
        await a.digitar('input[name="senha"]', SENHA, { atraso: 25, depois: 120 });
        await a.clicar("button.botao-primario", { depois: 300 });
      } },
      { f: 1, porta: 3102, perfil: "fiscal", url: "/inicio", async acao(a) {
        const tira = await a.moldura("aside nav, nav", { rotulo: "Menu do fiscal" });
        await a.pausa(1500); tira();
        await a.moldura(txt(a, "Rafael Pinto").first().locator(".."), { rotulo: "Perfil: Fiscal", embaixo: true });
      } },
      { f: 1.55, porta: 3102, perfil: "direcao", url: `${B}/linha-do-tempo`, async acao(a) {
        await a.rolar(160, { ms: 500 });
        await a.moldura(a.p.locator("main li, main article").filter({ hasText: /Rafael Pinto|Marcos Teixeira|Paulo Mendes/ }).first(), { rotulo: "Quem fez e quando" });
      } },
    ],
  },
  // ---------------------------------------------------------------- Parte 2
  {
    id: "cadastro", parte: 2, titulo: "Cadastro da obra",
    tomadas: [
      { f: 0, porta: 3100, perfil: "direcao", url: "/obras/nova", async acao(a) {
        await a.ate(1.3);
        await a.digitar("#codigo", "OB-2026-006", { atraso: 10, depois: 60 });
        await a.digitar("#nome", "REFORMA DA ESCOLA MUNICIPAL HORIZONTE", { atraso: 8, depois: 60 });
        await a.escolher("#tipo", "reforma", { depois: 150 });
        await a.digitar("#municipio", "Vila Exemplo", { atraso: 10, depois: 60 });
        await a.preencher("#dataInicioPrevista", "2026-10-05", { depois: 60 });
        await a.preencher("#dataFimPrevista", "2027-09-25", { depois: 120 });
        await a.clicar(papel(a, "button", "Cadastrar obra"), { depois: 200 });
      } },
      { f: 1, porta: 3101, perfil: "direcao", url: B, async acao(a) {
        await a.moldura(cartao(a, "MINHA PRÓXIMA AÇÃO"), { rotulo: "Próxima ação", folga: 4 });
        await a.pausa(1600);
        a.limpar();
        await a.rolar(txt(a, "Pendências").first(), { ms: 600, margem: 140 });
        await a.moldura(txt(a, "Pendências").first().locator(".."), { rotulo: "O que falta" });
      } },
    ],
  },
  {
    id: "orcamento", parte: 2, titulo: "Orçamento SINAPI, SICRO e SCO-Rio", pausas: { 0: 0.6 },
    tomadas: [
      { f: 0, porta: 3101, perfil: "direcao", url: `${O}/montar`, async prep(a) { await a.rolar('input[type="search"], main input[name="busca"]', { ms: 0, margem: 260 }); },
        async acao(a) {
          await a.ate(1.4);
          await a.digitar('main input[type="search"], main input[name="busca"]', "pintura", { atraso: 30, depois: 100 });
          await a.clicar(papel(a, "button", "Procurar"), { depois: 400 });
          const card = txt(a, "Serviços prontos").last().locator("xpath=following::img[1]/ancestor::*[contains(., 'Selecionar')][1]");
          await a.rolar(txt(a, "Serviços prontos").last(), { ms: 700, margem: 110 });
          await a.moldura(card, { rotulo: "Código, fonte e preço" });
          await a.zoom(card, 1.3, { dy: 0.6 });
        } },
      { f: 0.75, porta: 3101, perfil: "direcao", url: `${O}/montar`, async acao(a) {
        await a.moldura(txt(a, "Total geral (com BDI)").first().locator(".."), { rotulo: "Total do orçamento" });
        await a.contar(txt(a, "Total geral (com BDI)").first().locator("xpath=following-sibling::*[1]"));
      } },
      { f: 1, porta: 3101, perfil: "direcao", url: "@item-maior", async acao(a) {
        await a.moldura(txt(a, "Valores").first().locator(".."), { rotulo: "Código, fonte e preço" });
        await a.pausa(1600); a.limpar();
        await a.rolar(txt(a, "Composição analítica").first(), { ms: 700 });
        await a.moldura(txt(a, "Composição analítica").first().locator(".."), { rotulo: "Composição aberta" });
      } },
    ],
  },
  {
    id: "bdi", parte: 2, titulo: "BDI e encargos",
    tomadas: [
      { f: 0, porta: 3101, perfil: "direcao", url: `${O}/dados`, async prep(a) { await a.rolar(txt(a, "BDI da obra").first(), { ms: 0, margem: 120 }); },
        async acao(a) {
          await a.ate(1.5);
          await a.moldura(txt(a, "BDI da obra").first().locator(".."), { rotulo: "Cada parcela, com a origem" });
          await a.zoom(txt(a, "BDI da obra").first().locator(".."), 1.3, { dy: 0.3 });
        } },
      { f: 1, porta: 3101, perfil: "direcao", url: `${O}/abc`, async acao(a) {
        const total = txt(a, "Total com BDI").first().locator("..");
        await a.moldura(total, { rotulo: "Total fechado", embaixo: true });
        await a.contar(total.locator("strong, b, [class*=valor], div").filter({ hasText: /R\$/ }).first(), 1300);
      } },
    ],
  },
  {
    id: "abc", parte: 2, titulo: "Curva ABC e conferência",
    tomadas: [
      { f: 0, porta: 3101, perfil: "direcao", url: `${O}/abc/relatorio`, async prep(a) { await a.rolar(a.grafico("Valor por item"), { ms: 0, margem: 120 }); },
        async acao(a) {
          await a.ate(1.4);
          await a.desenhar(a.grafico("Valor por item"), 1800);
          await a.moldura(a.grafico("Valor por item"), { rotulo: "Poucos itens, quase todo o custo" });
        } },
      { f: 1, porta: 3101, perfil: "direcao", url: O, async acao(a) {
        const pend = txt(a, "Pendências").first().locator("..");
        await a.rolar(pend, { ms: 500, margem: 160 });
        await a.moldura(pend, { rotulo: "Trava a aprovação" });
      } },
    ],
  },
  {
    id: "cotacao", parte: 2, titulo: "Cotação com fornecedores", pausas: { 0: 0.5 },
    tomadas: [
      { f: 0, porta: 3102, perfil: "engenheiro", url: "@cotacao-aberta/fornecedores", async acao(a) {
        await a.ate(1.5);
        const grade = txt(a, "Materiais Litoral Ltda (simulada)").first().locator("xpath=ancestor::*[count(.//*[normalize-space(text())='Copiar mensagem']) >= 3][1]");
        await a.rolar(grade, { ms: 700, margem: 90 });
        await a.moldura(grade, { rotulo: "Três fornecedores convidados" });
      } },
      { f: 1, porta: 3102, perfil: "fornecedor", url: "@link-fornecedor", async prep(a) {
        if (await a.p.locator('input[name="senha"]').isVisible().catch(() => false)) {
          await a.p.fill('input[name="email"]', PERFIS.fornecedor);
          await a.p.fill('input[name="senha"]', SENHA);
          await a.p.getByRole("button", { name: "Entrar" }).evaluate((e) => e.click());
          await a.p.waitForLoadState("networkidle");
          await a.p.evaluate(() => window.__fx?.esconder('input[value*="/cotacao/"], input[value*="localhost"]'));
        }
        const informar = papel(a, "button", "Informar preços");
        for (let i = 0; i < 6 && !(await a.p.getByLabel(/^Preço por/).count()); i += 1) {
          await a.pausa(500);
          if (await informar.isVisible().catch(() => false)) await informar.evaluate((e) => e.click()).catch(() => {});
        }
        await a.pausa(400);
      }, async acao(a) {
        const precos = a.p.getByLabel(/^Preço por/);
        const marcas = a.p.getByLabel("Marca ou fabricante");
        const refs = a.id("select preco_referencia from solicitacao_material where solicitacao_id = (select id from solicitacao_cotacao where situacao = 'aberta') order by ordem").split("\n").map(Number);
        for (let i = 0; i < await precos.count(); i += 1) {
          await a.digitar(precos.nth(i), (refs[i] * [0.95, 0.99, 0.93][i % 3]).toFixed(2).replace(".", ","), { atraso: 14, depois: 40 });
          await a.digitar(marcas.nth(i), ["Marca Litoral", "Fabricante Sul", "Aços Exemplo"][i % 3], { atraso: 8, depois: 40 });
        }
        for (const nome of [/Revis|Continuar|Próximo/, /Enviar/]) {
          const b = papel(a, "button", nome).last();
          if (await b.isVisible().catch(() => false)) await a.clicar(b, { depois: 500 });
        }
      } },
      { f: 1.6, porta: 3102, perfil: "engenheiro", url: "@cotacao-fechada/relatorio", async prep(a) { await a.rolar(a.grafico("Maiores economias"), { ms: 0, margem: 140 }); },
        async acao(a) {
          await a.desenhar(a.grafico("Maiores economias"), 1500);
          await a.moldura(a.grafico("Maiores economias"), { rotulo: "Economia em relação à referência" });
        } },
    ],
  },
  {
    id: "contrato", parte: 2, titulo: "Contrato e aditivo",
    tomadas: [
      { f: 0, porta: 3102, perfil: "gestor", url: "@contrato", async acao(a) {
        await a.ate(1.4);
        const sf = secao(a, "sf-titulo").locator("..");
        await a.rolar(sf, { ms: 600, margem: 120 });
        await a.moldura(sf, { rotulo: "Contrato 045/2026" });
        await a.contar(sf.locator("xpath=.//*[starts-with(normalize-space(text()),'R$')]"), 1100);
      } },
      { f: 1, porta: 3102, perfil: "gestor", url: "@aditivo", async acao(a) {
        const ef = txt(a, "Efeitos deste termo").first().locator("..");
        await a.rolar(ef, { ms: 500, margem: 120 });
        await a.moldura(ef, { rotulo: "Antes e depois do aditivo" });
        await a.contar(ef.locator("xpath=.//*[starts-with(normalize-space(text()),'R$')]"), 1100);
      } },
    ],
  },
  {
    id: "cronograma", parte: 2, titulo: "Cronograma, Gantt e caminho crítico",
    tomadas: [
      { f: 0, porta: 3102, perfil: "direcao", url: `${B}/cronograma`, async prep(a) { await a.rolar("#grafico", { ms: 0, margem: 20 }); },
        async acao(a) { await a.ate(1.3); await a.desenhar("#grafico", 1800); } },
      { f: 1, porta: 3102, perfil: "direcao", url: `${B}/cronograma`, async prep(a) { await a.rolar(txt(a, "Caminho crítico").first(), { ms: 0, margem: 200 }); },
        async acao(a) {
          await a.moldura(txt(a, "Caminho crítico").first().locator(".."), { rotulo: "Sem folga: não pode atrasar" });
          await a.zoom(txt(a, "Caminho crítico").first(), 1.4);
        } },
    ],
  },
  // ---------------------------------------------------------------- Parte 3
  {
    id: "diario", parte: 3, titulo: "Diário de obra no celular", pausas: { 0: 1.2, 1: 1.2 },
    tomadas: [
      { f: 0, celular: true, porta: 3102, perfil: "campo", url: "/campo", async acao(a) {
        await a.ate(1.4);
        await a.rede(false);
        await a.clicar(papel(a, "button", "Lançar"), { depois: 400 });
        const selects = a.p.locator("main select");
        if (await selects.count()) { await a.escolher(selects.nth(0), "bom", { depois: 150 }); await a.escolher(selects.nth(1), "nublado", { depois: 150 }); }
        await a.digitar(a.p.locator("main textarea").first(), "Pintura das salas 5 a 8 e revisão das esquadrias.", { atraso: 12, depois: 200 });
        const foto = a.p.locator('main input[type="file"]').first();
        if (await foto.count()) await foto.setInputFiles(a.arquivo("public/fotos/obra/pintura.jpg")).catch(() => {});
        await a.clicar(papel(a, "button", "Guardar para envio"), { depois: 600 });
        await a.ate(9.6);
        await a.rede(true);
        await a.pausa(500);
        const enviar = papel(a, "button", /Enviar/).first();
        if (await enviar.isVisible().catch(() => false)) await a.clicar(enviar, { depois: 600 });
      } },
      { f: 2, porta: 3102, perfil: "fiscal", url: "@diario-assinado", async prep(a) { await a.rolar("#assinaturas", { ms: 0, margem: 200 }); },
        async acao(a) { await a.moldura("#assinaturas", { rotulo: "Assinado pelo login" }); } },
    ],
  },
  {
    id: "qualidade", parte: 3, titulo: "Qualidade e segurança",
    tomadas: [
      { f: 0, porta: 3102, perfil: "fiscal", url: "@inspecao", async prep(a) { await a.rolar(txt(a, "Checklist").first(), { ms: 0, margem: 80 }); },
        async acao(a) { await a.ate(1.4); await a.moldura(txt(a, "Checklist").first().locator(".."), { rotulo: "Inspeção da pintura" }); } },
      { f: 0.55, porta: 3102, perfil: "fiscal", url: `${B}/seguranca`, async prep(a) { await a.rolar("#ocorrencias", { ms: 0, margem: 120 }); },
        async acao(a) { await a.moldura(secao(a, "ocorrencias").locator(".."), { rotulo: "Ocorrência de segurança" }); } },
    ],
  },
  {
    id: "suprimentos", parte: 3, titulo: "Suprimentos e equipes",
    tomadas: [
      { f: 0, porta: 3102, perfil: "engenheiro", url: `${B}/suprimentos`, async prep(a) { await a.rolar(a.p.locator("main h2").filter({ hasText: "Suprimentos" }).first(), { ms: 0, margem: 100 }); }, async acao(a) {
        await a.ate(1.4);
        const estoque = papel(a, "link", "Estoque e consumo").or(papel(a, "button", "Estoque e consumo")).first();
        await a.clicar(estoque, { depois: 400 });
        await a.rolar(a.p.locator("main table").first(), { ms: 700, margem: 150 });
        await a.moldura(a.p.locator("main table").first(), { rotulo: "Estoque da obra" });
      } },
      { f: 0.6, porta: 3102, perfil: "engenheiro", url: `${B}/equipes`, async prep(a) { await a.rolar("#equipe-alocada", { ms: 0, margem: 120 }); },
        async acao(a) { await a.moldura(secao(a, "equipe-alocada").locator(".."), { rotulo: "Quem está na obra" }); } },
    ],
  },
  {
    id: "documentos", parte: 3, titulo: "Documentos",
    tomadas: [
      { f: 0, porta: 3102, perfil: "engenheiro", url: `${B}/documentos`, async prep(a) { await a.rolar("#exigencias", { ms: 0, margem: 120 }); },
        async acao(a) {
          await a.ate(1.4);
          await a.moldura(secao(a, "exigencias").locator(".."), { rotulo: "Exigências da obra" });
          await a.pausa(1500);
          await a.zoom(a.p.locator("#exigencias ~ * li, main li").filter({ hasText: /Falta|Pendente|Anexar/ }).first(), 1.35);
        } },
    ],
  },
  {
    id: "medicao", parte: 3, titulo: "Medição e pagamento", pausas: { 0: 0.5, 1: 0.8 },
    tomadas: [
      { f: 0, porta: 3102, perfil: "fiscal", url: "@medicao", async prep(a) { await a.rolar("#form-boletim", { ms: 0, margem: 40 }); },
        async acao(a) { await a.ate(1.3); await a.rolar(420, { ms: 1600 }); } },
      { f: 1, porta: 3102, perfil: "fiscal", url: "@medicao/boletim", async prep(a) { await a.rolar(txt(a, "Resumo executivo").first(), { ms: 0, margem: 160 }); },
        async acao(a) {
          const cards = txt(a, "Retenções").first().locator("xpath=ancestor::*[.//*[contains(text(),'Líquido a pagar')]][1]");
          await a.moldura(cards, { rotulo: "Bruto, retenções e líquido" });
          await a.contar(cards.locator("xpath=.//*[starts-with(normalize-space(text()),'R$')]"), 1300);
        } },
      { f: 2, porta: 3102, perfil: "fiscal", url: "@medicao", async prep(a) { await a.rolar("#tramitacao", { ms: 0, margem: 60 }); },
        async acao(a) {
          await a.moldura(secao(a, "tramitacao").locator(".."), { rotulo: "Aprovada" });
          await a.pausa(1700); a.limpar();
          await a.rolar("#pagamento", { ms: 700, margem: 60 });
          await a.moldura(secao(a, "pagamento").locator(".."), { rotulo: "Pagamento registrado" });
        } },
    ],
  },
  // ---------------------------------------------------------------- Parte 4
  {
    id: "graficos", parte: 4, titulo: "Gráficos", pausas: { 0: 0.6, 1: 1.0, 2: 0.4, 3: 1.0, 4: 1.0, 5: 1.0, 6: 0.8 },
    tomadas: [
      { f: 0, porta: 3102, perfil: "direcao", url: "/gerencial", async acao(a) { await a.ate(1.4); await a.contar("main strong, main [class*=valor]", 1200); } },
      { f: 1, porta: 3102, perfil: "direcao", url: "/gerencial", async acao(a) {
        const sem = txt(a, "obra · crítica").first().locator("xpath=ancestor::*[.//*[contains(text(),'em dia')]][1]");
        await a.moldura(sem, { rotulo: "Vermelho, amarelo e verde" });
        await a.pausa(1800); a.limpar();
        await a.rolar(txt(a, "Vigência do contrato encerrada").first(), { ms: 700, margem: 240 });
        await a.moldura(txt(a, "Vigência do contrato encerrada").first(), { rotulo: "Motivo do alerta" });
      } },
      { f: 2, porta: 3102, perfil: "direcao", url: `${B}/cronograma`, async prep(a) { await a.rolar("#curva-s", { ms: 0, margem: 20 }); },
        async acao(a) { await a.desenhar("#curva-s", 2000); await a.moldura(a.p.locator("#curva-s ~ * svg, #curva-s svg").first(), { rotulo: "Previsto x realizado" }); } },
      { f: 4, porta: 3102, perfil: "direcao", url: "/gerencial/relatorio", async prep(a) { await a.rolar(a.grafico("Medido e pago por mês"), { ms: 0, margem: 140 }); },
        async acao(a) { await a.desenhar(a.grafico("Medido e pago por mês"), 1600); await a.moldura(a.grafico("Medido e pago por mês"), { rotulo: "Medido e pago por mês" }); } },
      { f: 5, porta: 3102, perfil: "engenheiro", url: "@cotacao-fechada/relatorio", async prep(a) { await a.rolar(a.grafico("Maiores economias"), { ms: 0, margem: 140 }); },
        async acao(a) {
          await a.desenhar(a.grafico("Maiores economias"), 1500); await a.moldura(a.grafico("Maiores economias"), { rotulo: "Economia sobre a referência" });
        } },
      { f: 6, porta: 3102, perfil: "direcao", url: "/gerencial", async acao(a) {
        await a.moldura(a.p.locator("#f-tipo").locator("xpath=ancestor::form[1]"), { rotulo: "Filtros" });
        await a.escolher("#f-sit", { index: 0 }, { depois: 200 }).catch(() => {});
        const opcoes = await a.p.locator("#f-sit option").allTextContents();
        const paralisada = opcoes.find((o) => /Paralisada/i.test(o));
        if (paralisada) await a.escolher("#f-sit", { label: paralisada }, { depois: 200 });
        a.limpar();
        await a.clicar(papel(a, "button", "Filtrar"), { depois: 600 });
        await a.moldura(txt(a, "Obra paralisada").first(), { rotulo: "Obra parada" });
      } },
      { f: 7, porta: 3102, perfil: "direcao", url: "/gerencial/relatorio", async prep(a) { await a.rolar(txt(a, "Resumo executivo").first(), { ms: 0, margem: 40 }); },
        async acao(a) {
          const resumo = txt(a, "Resumo executivo").first().locator("xpath=ancestor::*[.//*[contains(text(),'Saldo a medir')]][1]");
          await a.moldura(resumo, { rotulo: "Atraso, custo e obra parada num só resumo", folga: 4 });
          await a.contar(resumo.locator("xpath=.//*[starts-with(normalize-space(text()),'R$')]"), 1300);
        } },
    ],
  },
  {
    id: "relatorios", parte: 4, titulo: "Relatórios", pausas: { 0: 0.8, 1: 1.2, 2: 1.2 },
    tomadas: [
      { f: 0, porta: 3102, perfil: "direcao", url: "/relatorios", async acao(a) { await a.ate(1.4); await a.moldura(".rel-abas", { rotulo: "Relatórios do órgão" }); } },
      { f: 1, porta: 3102, perfil: "fiscal", url: "@medicao/boletim", async acao(a) {
        await a.moldura(papel(a, "button", "Imprimir ou salvar PDF").or(papel(a, "link", "Imprimir ou salvar PDF")).first().locator(".."), { rotulo: "PDF ou Excel", embaixo: true });
        await a.pausa(1900); a.limpar();
        const cab = txt(a, "PREFEITURA MUNICIPAL DE").first().locator("xpath=ancestor::*[.//*[contains(text(),'APROVAÇÃO') or contains(text(),'Aprovação')]][1]");
        await a.moldura(cab, { rotulo: "Órgão, obra, período e data" });
        await a.zoom(cab, 1.2, { dy: 0.3 });
      } },
      { f: 2, tela: "mosaico" },
      { f: 3, porta: 3102, perfil: "direcao", url: `${O}/planilhas`, async prep(a) { await a.rolar(txt(a, "Planilha orçamentária sintética").first(), { ms: 0, margem: 160 }); },
        async acao(a) { await a.rolar(500, { ms: 2200 }); } },
    ],
  },
  // ---------------------------------------------------------------- Parte 5
  {
    id: "estudos", parte: 5, titulo: "Estudos, planta e 3D",
    tomadas: [
      { f: 0, porta: 3102, perfil: "engenheiro", url: "@estudo", async prep(a) {
        const ok = papel(a, "button", "Confirmar");
        if (await ok.isVisible().catch(() => false)) { await ok.evaluate((e) => e.click()); await a.pausa(800); }
        await a.pausa(5000);
      }, async acao(a) {
        await a.ate(1.6);
        await a.moldura(txt(a, "Subtotal com preço").first().locator(".."), { rotulo: "Custo com as tabelas oficiais" });
        await a.pausa(1800); a.limpar();
        await a.clicar(papel(a, "button", /^3D$/).or(papel(a, "tab", /^3D$/)).first(), { depois: 300 });
      } },
    ],
  },
  {
    id: "patrimonio", parte: 5, titulo: "Imóveis, veículos e ordens de serviço",
    tomadas: [
      { f: 0, porta: 3102, perfil: "direcao", url: "@imovel", async acao(a) { await a.ate(1.4); await a.moldura("main h1", { rotulo: "Imóvel da prefeitura", embaixo: true }); } },
      { f: 1, porta: 3102, perfil: "direcao", url: "@imovel", async acao(a) {
        await a.moldura('main a.indicador[href$="aba=os"]', { rotulo: "1 ordem em aberto" });
        await a.pausa(1500); a.limpar();
        await a.clicar('main a.aba[href$="aba=os"]', { depois: 500 });
        await a.moldura(a.p.locator("main tr, main li").filter({ hasText: /lâmpadas/i }).first(), { rotulo: "Troca das luminárias do corredor" });
      } },
      { f: 2, porta: 3102, perfil: "direcao", url: "/veiculos", async acao(a) { await a.moldura(a.p.locator("#lista-veiculos li, #lista-veiculos tr").first(), { rotulo: "Veículo da prefeitura" }); } },
    ],
  },
  {
    id: "administracao", parte: 5, titulo: "Administração e auditoria",
    tomadas: [
      { f: 0, porta: 3102, perfil: "direcao", url: "/administracao/usuarios", async acao(a) {
        await a.ate(1.4);
        await a.moldura(a.p.locator("main select[id$='-perfil']").first().locator("xpath=ancestor::*[self::li or self::tr or self::article][1]"), { rotulo: "Perfil de cada pessoa" });
      } },
      { f: 1, porta: 3102, perfil: "direcao", url: "/administracao/auditoria", async acao(a) {
        await a.moldura(a.p.locator("main li, main tbody tr").first(), { rotulo: "Quem, o quê e quando" });
        await a.pausa(1600);
        await a.rolar(260, { ms: 900 });
      } },
    ],
  },
  // ---------------------------------------------------------------- Parte 6
  {
    id: "encerramento", parte: 6, titulo: "Encerramento da obra",
    tomadas: [
      { f: 0, porta: 3103, perfil: "direcao", url: B, async prep(a) { await a.rolar("#encerramento", { ms: 0, margem: 100 }); },
        async acao(a) {
          await a.ate(1.4);
          await a.moldura(secao(a, "encerramento").locator(".."), { rotulo: "Lista do encerramento" });
          await a.pausa(2200); a.limpar();
          await a.zoom(secao(a, "encerramento"), 1.3, { dy: 0.5 });
        } },
      { f: 2, porta: 3103, perfil: "direcao", url: `${B}/linha-do-tempo`, async acao(a) { await a.moldura(a.p.locator("main li, main article").first(), { rotulo: "Tudo registrado" }); } },
    ],
  },
  {
    id: "fechamento", parte: 6, titulo: "Resumo final", pos: 3.4, semQuadro: true,
    tomadas: [{ f: 0, tela: "fechamento" }],
  },
];

/** Endereços que dependem de ids gerados no banco local (consulta a cópia da porta). */
export function resolver(consultar, url) {
  if (!url.startsWith("@")) return url;
  const [chave, ...resto] = url.slice(1).split("/");
  const sql = {
    "cotacao-aberta": ["/cotacoes/", "select id from solicitacao_cotacao where situacao = 'aberta' limit 1"],
    "cotacao-fechada": ["/cotacoes/", "select id from solicitacao_cotacao where situacao <> 'aberta' order by criado_em limit 1"],
    contrato: ["/contratos/", "select id from contrato where numero = '045/2026'"],
    aditivo: ["/aditivos/", "select id from aditivo limit 1"],
    medicao: ["/medicoes/", "select m.id from medicao m join contrato k on k.id = m.contrato_id where k.numero = '045/2026' and m.numero = 1"],
    estudo: ["/estudos/", "select id from estudo_planta limit 1"],
    imovel: ["/imoveis/", "select id from imovel limit 1"],
    inspecao: ["/inspecoes/", "select id from inspecao limit 1"],
    "diario-assinado": ["/diario/", "select id from diario where numero = 4 limit 1"],
    "item-maior": [`${O}/itens/`, `select id from orcamento_item where orcamento_id = '${ORC}' and fonte = 'sinapi' order by quantidade * custo_unitario desc limit 1`],
  }[chave];
  if (!sql) throw new Error(`Endereço desconhecido: ${url}`);
  const id = consultar(sql[1]);
  if (!id) throw new Error(`Não achei o registro de ${chave}`);
  return `${sql[0]}${id}${resto.length ? `/${resto.join("/")}` : ""}`;
}
