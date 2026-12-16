// Roteiro dos 19 capítulos da demonstração. Cada capítulo grava o sistema de verdade, rodando nas cópias locais
// (3100: sem obra; 3101: orçamento em elaboração; 3102: obra em execução). Nada aqui toca o banco de produção.
// Cada legenda vale até a próxima; o tempo é marcado pelo próprio robô durante a gravação.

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
  administrativo: "juliana.reis@vilaexemplo.exemplo",
  campo: "sebastiao.lima@vilaexemplo.exemplo",
  fornecedor: "vendas@materiaislitoral.exemplo",
};
export const SENHA = process.env.SENHA_DEMO ?? "Demo@2026";

const papel = (a, role, name, o = {}) => a.p.getByRole(role, { name, ...o });
const texto = (a, t) => a.p.getByText(t, { exact: false });


export const CAPITULOS = [
  {
    id: "abertura", titulo: "Abertura e login", porta: 3102, perfil: null, inicio: "/login",
    async acoes(a) {
      a.legenda("CiviObras: gestão de obras públicas, do orçamento ao encerramento.");
      await a.pausa(1800);
      a.legenda("Cada pessoa entra com o próprio login e perfil: direção, engenharia, fiscal, financeiro e contratada.");
      await a.digitar('input[name="email"]', PERFIS.direcao, { atraso: 35 });
      await a.digitar('input[name="senha"]', SENHA, { atraso: 70 });
      a.legenda("Aqui entra a diretora de obras da Prefeitura de Vila Exemplo, uma cidade fictícia.");
      await a.clicar("button.botao-primario", { depois: 1800 });
      await a.mover(papel(a, "link", "Painel gerencial"), { ms: 900 });
      await a.pausa(1200);
    },
  },
  {
    id: "painel", titulo: "Painel gerencial", porta: 3102, perfil: "direcao", inicio: "/gerencial",
    async acoes(a) {
      a.legenda("O painel gerencial reúne indicadores, situação das obras e alertas.");
      await a.pausa(1600);
      await a.mover(texto(a, "Obras").nth(1), { ms: 800 });
      await a.rolar(400);
      a.legenda("Cada obra aparece com semáforo de prazo, custo e pendências.");
      await a.pausa(1400);
      await a.mover(papel(a, "link", /documentos obrigatórios/), { ms: 800 });
      a.legenda("Os alertas levam direto ao que falta resolver, como documentos obrigatórios.");
      await a.pausa(1600);
      await a.rolar(texto(a, "Agenda de vencimentos"));
      a.legenda("A agenda mostra os próximos vencimentos de contratos, garantias e prazos.");
      await a.pausa(2000);
    },
  },
  {
    id: "obra", titulo: "Cadastro da obra", porta: 3100, perfil: "direcao", inicio: "/obras/nova",
    async acoes(a) {
      a.legenda("Toda obra começa pelo cadastro: código, nome, tipo, local e datas previstas.");
      await a.digitar('input[name="codigo"]', "OB-2026-006", { atraso: 40 });
      await a.digitar('input[name="nome"]', "REFORMA DA ESCOLA MUNICIPAL HORIZONTE", { atraso: 28 });
      await a.escolher('select[name="tipo"]', "reforma");
      await a.digitar('input[name="municipio"]', "Vila Exemplo", { atraso: 40 });
      a.legenda("Os dados ficam disponíveis para orçamento, contrato, medições e relatórios.");
      await a.preencher('input[name="dataInicioPrevista"]', "2026-10-05");
      await a.preencher('input[name="dataFimPrevista"]', "2027-09-25");
      await a.clicar(papel(a, "button", "Cadastrar obra"), { depois: 2000 });
      a.legenda("Obra cadastrada. A partir daqui, tudo fica ligado a ela.");
      await a.pausa(1800);
    },
  },
  {
    id: "orcamento", titulo: "Orçamento com SINAPI, SICRO e SCO-Rio", porta: 3101, perfil: "direcao", inicio: `${O}/montar`,
    async acoes(a) {
      a.legenda("O orçamento usa as bases oficiais SINAPI, SICRO e SCO-Rio, com a data-base sempre à vista.");
      await a.mover(papel(a, "button", "Bases de preços").or(papel(a, "link", "Bases de preços")), { ms: 900 });
      await a.pausa(1500);
      a.legenda("A busca aceita código ou descrição do serviço.");
      const busca = a.p.locator('main input[type="search"], main input[name="busca"]').first();
      await a.digitar(busca, "101156", { atraso: 90 });
      await a.p.keyboard.press("Enter");
      await a.p.waitForLoadState("networkidle").catch(() => {});
      await a.pausa(1600);
      a.legenda("Cada composição mostra fonte, código, unidade e preço da base escolhida.");
      await a.rolar(260);
      await a.pausa(2200);
    },
  },
  {
    id: "bdi", titulo: "BDI e encargos", porta: 3101, perfil: "direcao", inicio: `${O}/dados`,
    async acoes(a) {
      a.legenda("BDI e encargos sociais seguem a tabela de referência, com o cálculo aberto.");
      await a.pausa(1200);
      await a.rolar(texto(a, "BDI").nth(1));
      await a.pausa(1400);
      a.legenda("Cada parcela aparece com sua origem, e o BDI fora da faixa do TCU gera aviso.");
      await a.rolar(320);
      await a.pausa(2200);
      a.legenda("Os percentuais predefinidos ficam travados e visíveis, com a fonte indicada.");
      await a.rolar(320);
      await a.pausa(2000);
    },
  },
  {
    id: "abc", titulo: "Curva ABC e conferência", porta: 3101, perfil: "direcao", inicio: `${O}/abc`,
    async acoes(a) {
      a.legenda("A curva ABC mostra quais serviços concentram o custo da obra.");
      await a.pausa(1600);
      await a.rolar(300);
      await a.pausa(1400);
      await a.clicar(papel(a, "link", "Insumos"), { depois: 1400 });
      a.legenda("Também por insumo, para saber onde negociar e conferir.");
      await a.pausa(1200);
      await a.ir(`${O}`, { esperar: 700 });
      a.legenda("Antes de aprovar, o sistema lista o que trava: item sem preço, cronograma, cotações, responsável técnico.");
      await a.mover(papel(a, "link", /Revisar e aprovar/).or(papel(a, "button", /Revisar e aprovar/)), { ms: 900 });
      await a.pausa(2600);
    },
  },
  {
    id: "cotacao", titulo: "Cotação por link", porta: 3102, perfil: "engenheiro", inicio: "@cotacao-aberta/fornecedores",
    async acoes(a, extra) {
      a.legenda("A pesquisa de preços é enviada aos fornecedores por link individual.");
      await a.pausa(1000);
      const link = await a.p.locator('main input[readonly][value^="/cotacao/"], main input[value^="/cotacao/"]').nth(2).inputValue();
      await a.mover(papel(a, "button", "Copiar link").nth(2), { ms: 900 });
      await a.p.evaluate(() => window.__demoCursor?.clique());
      await a.pausa(800);
      a.legenda("O fornecedor abre o link, entra na área do fornecedor e informa os preços.");
      await extra.fornecedor(link);
      a.legenda("Com as três respostas, a equipe encerra o recebimento e abre o comparativo.");
      await a.p.reload({ waitUntil: "networkidle" });
      await a.pausa(600);
      await a.clicar(papel(a, "button", "Encerrar recebimento"), { depois: 900 });
      const confirmar = papel(a, "button", /Encerrar/).last();
      if (await confirmar.isVisible().catch(() => false)) await a.clicar(confirmar, { depois: 1200 });
      await a.clicar(papel(a, "link", "Comparativo"), { depois: 1400 });
      a.legenda("O comparativo mostra o preço de cada fornecedor contra a referência oficial.");
      await a.rolar(300);
      await a.pausa(2200);
    },
  },
  {
    id: "contrato", titulo: "Contrato e aditivo", porta: 3102, perfil: "gestor", inicio: "@contrato",
    async acoes(a) {
      a.legenda("O contrato nasce do orçamento aprovado, com planilha, prazos e garantias.");
      await a.pausa(1400);
      await a.clicar(papel(a, "link", /Planilha/).first(), { depois: 1200 });
      await a.rolar(260);
      await a.pausa(1000);
      a.legenda("Alterações ficam registradas em termos aditivos, com os efeitos antes da assinatura.");
      await a.topo(500);
      await a.clicar(papel(a, "link", /Alterações|Aditivos/).first(), { depois: 1200 });
      const aditivo = a.p.locator('main a[href^="/aditivos/"]').first();
      await a.clicar(aditivo, { depois: 1500 });
      a.legenda("Acréscimos, supressões e prazo, com o limite legal calculado.");
      await a.rolar(320);
      await a.pausa(2200);
    },
  },
  {
    id: "cronograma", titulo: "Cronograma, caminho crítico e curva S", porta: 3102, perfil: "direcao", inicio: `${B}/cronograma`,
    async acoes(a) {
      a.legenda("O cronograma é acompanhado semana a semana, com o avanço real lançado em campo.");
      await a.pausa(1400);
      await a.rolar(texto(a, "Caminho crítico").first());
      a.legenda("O caminho crítico mostra as atividades sem folga.");
      await a.mover(texto(a, "Caminho crítico").first(), { ms: 700 });
      await a.pausa(1600);
      await a.rolar("#grafico");
      a.legenda("O Gantt compara o previsto com o executado.");
      await a.pausa(2400);
      await a.rolar("#curva-s");
      a.legenda("A curva S mostra o avanço físico e financeiro acumulado.");
      await a.pausa(2600);
    },
  },
  {
    id: "medicao", titulo: "Medição e pagamento", porta: 3102, perfil: "fiscal", inicio: "@medicao",
    async acoes(a) {
      a.legenda("A medição registra o que foi executado no período, item por item.");
      await a.pausa(1600);
      await a.rolar(320);
      await a.pausa(1200);
      a.legenda("O boletim segue para conferência e aprovação, com cada etapa assinada pelo login.");
      await a.rolar("#tramitacao");
      await a.pausa(2000);
      a.legenda("Depois vêm nota fiscal, retenções e o registro do pagamento.");
      await a.rolar("#pagamento");
      await a.pausa(2400);
    },
  },
  {
    id: "diario", titulo: "Diário no celular, sem internet", celular: true, porta: 3102, perfil: "campo", inicio: "/campo",
    async acoes(a, extra) {
      a.legenda("No canteiro, o diário de obra é preenchido pelo celular.");
      await a.pausa(1200);
      await extra.offline(true);
      a.legenda("Mesmo sem internet: o lançamento fica guardado no aparelho.");
      await a.pausa(900);
      await a.clicar(papel(a, "button", "Lançar"), { depois: 900 });
      const selects = a.p.locator("main select");
      await a.escolher(selects.nth(0), "bom");
      await a.escolher(selects.nth(1), "nublado");
      await a.digitar(a.p.locator("main textarea").first(), "Pintura das salas 5 a 8 e revisão das esquadrias.", { atraso: 30 });
      await a.clicar(papel(a, "button", "Guardar para envio"), { depois: 1400 });
      a.legenda("Quando a conexão volta, o diário é enviado ao sistema.");
      await extra.offline(false);
      await a.pausa(1200);
      const enviar = papel(a, "button", /Enviar/).first();
      if (await enviar.isVisible().catch(() => false)) await a.clicar(enviar, { depois: 1800 });
      else await a.pausa(1800);
      await a.rolar(texto(a, "Aguardando envio").first());
      await a.pausa(1800);
    },
  },
  {
    id: "qualidade", titulo: "Qualidade e segurança", porta: 3102, perfil: "fiscal", inicio: `${B}/qualidade`,
    async acoes(a) {
      a.legenda("A fiscalização registra inspeções por checklist, ensaios e não conformidades.");
      await a.pausa(1200);
      await a.rolar(texto(a, "Inspeções por checklist").first());
      const inspecao = a.p.locator('main a[href^="/inspecoes/"]').first();
      await a.clicar(inspecao, { depois: 1400 });
      a.legenda("Cada item do checklist fica conforme ou não conforme, com data e local.");
      await a.rolar(300);
      await a.pausa(1600);
      await a.ir(`${B}/seguranca`, { esperar: 700 });
      a.legenda("Na segurança: ocorrências, entrega de EPI e inspeções pelas NRs.");
      await a.rolar(texto(a, "Entrega de EPI").first());
      await a.pausa(1600);
      await a.rolar(texto(a, "Não conformidades de segurança").first());
      await a.pausa(1600);
    },
  },
  {
    id: "suprimentos", titulo: "Suprimentos e equipes", porta: 3102, perfil: "engenheiro", inicio: `${B}/suprimentos`,
    async acoes(a) {
      a.legenda("Suprimentos controla pedidos, recebimentos e estoque de materiais da obra.");
      await a.pausa(1600);
      await a.rolar(320);
      await a.pausa(1600);
      await a.ir(`${B}/equipes`, { esperar: 700 });
      a.legenda("Equipes reúne mão de obra e equipamentos presentes no canteiro.");
      await a.pausa(1400);
      await a.rolar(300);
      await a.pausa(2000);
    },
  },
  {
    id: "documentos", titulo: "Documentos", porta: 3102, perfil: "engenheiro", inicio: `${B}/documentos`,
    async acoes(a) {
      a.legenda("Cada obra tem a lista dos documentos exigidos: ART, alvará, licenças, projetos.");
      await a.pausa(1600);
      const linha = a.p.locator("main li, main tr").filter({ hasText: /execução/ }).filter({ has: a.p.getByRole("link", { name: "Anexar" }) }).first();
      await a.clicar(linha.getByRole("link", { name: "Anexar" }), { depois: 900 });
      a.legenda("Ao anexar, o arquivo fica ligado à obra, com número, validade e responsável.");
      const form = a.p.locator("#enviar");
      await a.digitar(form.locator('input[name="titulo"]'), "ART de execução da reforma", { atraso: 30 });
      await a.digitar(form.locator('input[name="numero"]'), "RJ20260000123", { atraso: 40 });
      const prof = form.locator('input[name="profissional"]');
      if (await prof.isVisible().catch(() => false)) await a.digitar(prof, "Carla Nogueira", { atraso: 35 });
      await form.locator('input[type="file"]').setInputFiles(new URL("./ART-exemplo.pdf", import.meta.url).pathname);
      await a.mover(form.locator('input[type="file"]'), { ms: 600 });
      await a.pausa(500);
      await a.clicar(form.getByRole("button", { name: /Enviar/ }), { depois: 1600 });
      a.legenda("Depois, qualquer documento é encontrado pela busca do topo.");
      await a.digitar('header input[name="q"], input[name="q"]', "ART de execução", { atraso: 70 });
      await a.p.keyboard.press("Enter");
      await a.p.waitForLoadState("networkidle").catch(() => {});
      await a.pausa(2400);
    },
  },
  {
    id: "relatorios", titulo: "Relatórios", porta: 3102, perfil: "direcao", inicio: "/relatorios",
    async acoes(a) {
      a.legenda("Os relatórios saem no modelo do CiviObras, para imprimir, salvar em PDF ou baixar em Excel.");
      await a.pausa(1600);
      await a.rolar(300);
      await a.pausa(1200);
      await a.ir(`${O}/planilhas`, { esperar: 900 });
      a.legenda("Planilha sintética, analítica e memória de cálculo do orçamento.");
      await a.pausa(1400);
      await a.rolar(300);
      await a.pausa(1400);
      await a.ir(`${B}/diario`, { esperar: 900 });
      a.legenda("O diário de obra vira RDO para impressão ou planilha.");
      await a.mover(papel(a, "link", /Imprimir|Relatório/).first(), { ms: 800 });
      await a.pausa(2000);
    },
  },
  {
    id: "estudos", titulo: "Estudos, planta e 3D", porta: 3102, perfil: "engenheiro", inicio: "@estudo",
    async acoes(a) {
      a.legenda("No modo construção, a equipe desenha a planta e o sistema orça cada elemento.");
      await a.pausa(3200);
      a.legenda("Cada parede, piso e esquadria tem composição oficial com preço.");
      await a.pausa(3000);
      const tresD = papel(a, "button", /3D/).first();
      if (await tresD.isVisible().catch(() => false)) await a.clicar(tresD, { depois: 3000 });
      a.legenda("A vista 3D mostra o que foi orçado. Projetos IFC também podem ser lidos no orçamento.");
      await a.pausa(2600);
    },
  },
  {
    id: "patrimonio", titulo: "Imóveis, veículos e ordens de serviço", porta: 3102, perfil: "direcao", inicio: "@imovel",
    async acoes(a) {
      a.legenda("Os imóveis do órgão têm ficha própria, com obras, veículos e manutenção.");
      await a.pausa(1800);
      await a.rolar(300);
      await a.pausa(1000);
      await a.ir("/veiculos", { esperar: 700 });
      a.legenda("A frota fica registrada com placa, patrimônio e uso.");
      await a.pausa(1600);
      await a.ir("/ordens-servico", { esperar: 700 });
      a.legenda("Ordens de serviço controlam manutenção e apoio, com prioridade e prazo.");
      await a.pausa(2400);
    },
  },
  {
    id: "administracao", titulo: "Administração e auditoria", porta: 3102, perfil: "direcao", inicio: "/administracao/usuarios",
    async acoes(a) {
      a.legenda("A administração cadastra os usuários e define o perfil de cada um.");
      await a.pausa(1600);
      await a.mover(a.p.locator("main select").first(), { ms: 800 });
      await a.pausa(1600);
      await a.ir("/administracao/auditoria", { esperar: 800 });
      a.legenda("A auditoria guarda quem alterou o quê, quando e qual era o valor anterior.");
      await a.pausa(1600);
      await a.rolar(300);
      await a.pausa(2000);
    },
  },
  {
    id: "encerramento", titulo: "Resumo e encerramento", porta: 3102, perfil: "direcao", inicio: B,
    async acoes(a) {
      a.legenda("O resumo da obra reúne custo, prazo, medições, pendências e próximos passos.");
      await a.pausa(1800);
      await a.rolar(300);
      a.legenda("Perto do fim, esta tela mostra o checklist de encerramento: medição final, pagamentos, termos, garantias e ART.");
      await a.pausa(2600);
      await a.clicar(papel(a, "link", "Histórico").first(), { depois: 1200 });
      a.legenda("O histórico guarda cada passo da obra, do cadastro ao último pagamento.");
      await a.rolar(260);
      await a.pausa(2000);
      a.legenda("CiviObras: obras públicas organizadas do começo ao fim.");
      await a.pausa(2400);
    },
  },
];

/** Resolve os endereços que dependem de ids gerados no banco local (consulta a cópia da porta do capítulo). */
export function resolverInicio(consultar, inicio) {
  if (!inicio.startsWith("@")) return inicio;
  const [chave, resto] = inicio.slice(1).split("/");
  const sql = {
    "cotacao-aberta": ["/cotacoes/", "select id from solicitacao_cotacao where situacao = 'aberta' limit 1"],
    contrato: ["/contratos/", "select id from contrato limit 1"],
    medicao: ["/medicoes/", "select id from medicao order by numero limit 1"],
    estudo: ["/estudos/", "select id from estudo_planta limit 1"],
    imovel: ["/imoveis/", "select id from imovel limit 1"],
  }[chave];
  const id = consultar(sql[1]);
  if (!id) throw new Error(`Não achei o registro de ${chave}`);
  return `${sql[0]}${id}${resto ? `/${resto}` : ""}`;
}
