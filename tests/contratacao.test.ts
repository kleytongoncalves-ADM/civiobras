import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { fecharPool, pool } from "../src/lib/db";
import { ajustar, dec, mul, texto } from "../src/lib/decimal";
const vezes = (preco: string, fator: string) => texto(ajustar(mul(dec(preco), dec(fator)), 2, "arredondar"));
import {
  autorizarContratacao, calcularProposta, cancelarContratacao, classificar, conferenciaDoContrato, contratacaoDoOrcamento, descontoEfetivo, iniciarContratacao,
  apurarLotes, julgarProposta, lancarProposta, lotesDoOrcamento, obterContratacao, salvarContratacao, salvarPrecosDaProposta,
} from "../src/servicos/contratacoes";
import { cadastrarFornecedor, fornecedorDaSessao, mensagensDoFornecedor } from "../src/servicos/fornecedores";
import { convidarParaASelecao, convitesDaSelecao, enviarPropostaPeloPortal, retirarConviteDaSelecao, selecaoDoFornecedor, selecoesDoFornecedor } from "../src/servicos/portal-selecao";
import { criarContrato, justificarDiferencas, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { adicionarPendenciaDaReuniao, registrarReuniao, resolverPendenciaDaReuniao, reunioesDoContrato } from "../src/servicos/formalizacao";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { faseDaObra } from "../src/servicos/panorama-obras";
import { buscarComposicoes } from "../src/servicos/precos";
import { dadosObra, novoOrgao, novoUsuario, CADASTRO_FORNECEDOR } from "./apoio";

let eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, outro: Ator;
let nd: string, alfa: string, beta: string, gama: string;

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const { gravarCargaSinapi } = await import("../src/servicos/importador-sinapi");
    const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
    nd = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  const orgao = await novoOrgao();
  eng = await novoUsuario(orgao, "engenheiro");
  direcao = await novoUsuario(orgao, "direcao");
  gestor = await novoUsuario(orgao, "gestor_contrato");
  fiscal = await novoUsuario(orgao, "fiscal");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  // O portal só mostra a seleção à conta cujo e-mail confere com o cadastrado pelo órgão (domínio da empresa).
  alfa = await salvarEmpresa(direcao, { razaoSocial: "Alfa Construções Ltda", cnpj: "11.444.777/0001-61", tipo: "contratada", email: "contato@construtora.exemplo" });
  beta = await salvarEmpresa(direcao, { razaoSocial: "Beta Engenharia Ltda", cnpj: "11.222.333/0001-81", tipo: "contratada", email: "obras@construtora.exemplo" });
  gama = await salvarEmpresa(direcao, { razaoSocial: "Gama Obras Ltda", cnpj: "45.997.418/0001-53", tipo: "contratada", email: "gama@construtora.exemplo" });
});
afterAll(fecharPool);

/** Orçamento aprovado com alvenaria 20 m² e chapisco 40 m². */
async function orcamentoAprovado() {
  const obraId = await criarObra(eng, dadosObra());
  await vincular(direcao, obraId, gestor.id, "gestor_contrato");
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  const orc = await criarOrcamento(eng, { obraId, nome: "Muro", tabelaId: nd });
  const etapa = await adicionarEtapa(eng, orc, "Alvenaria");
  const comp = async (busca: string) => (await buscarComposicoes(eng, { tabelaId: nd, busca }))[0];
  await adicionarComposicao(eng, orc, (await comp("alvenaria")).id, { etapaId: etapa, quantidade: "20" });
  await adicionarComposicao(eng, orc, (await comp("chapisco")).id, { etapaId: etapa, quantidade: "40" });
  await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
  await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: { [etapa]: { 1: "100" } } });
  await aprovarOrcamento(eng, orc);
  return { obraId, orc, o: await obterOrcamento(eng, orc) };
}

let seq = 0;
const contrato = (orc: string, extra: Record<string, unknown> = {}) => ({
  orcamentoId: orc, numero: `CT-${Date.now()}-${++seq}`, objeto: "Muro", regime: "preco_unitario" as const, natureza: "obra_nova" as const,
  dataAssinatura: "2026-11-02", vigenciaFim: "2027-06-30", gestorId: gestor.id, fiscalId: fiscal.id, ...extra,
});

describe("cálculo da proposta", () => {
  const itens = [{ id: "a", quantidade: "20", precoUnitario: "87.33" }, { id: "b", quantidade: "40", precoUnitario: "10.00" }];

  it("desconto linear aplica o percentual item a item e soma os totais", () => {
    const r = calcularProposta(itens, "arredondar", { forma: "desconto", desconto: dec(10) });
    expect(texto(r.linhas.get("a")!.preco)).toBe("78.60");
    expect(texto(r.total)).toBe("1932.00");
    expect(texto(r.referencia)).toBe("2146.60");
  });

  it("preços por item valem como informados e o desconto efetivo sai do total", () => {
    const r = calcularProposta(itens, "arredondar", { forma: "itens", desconto: dec(0), precos: new Map([["a", dec("80")], ["b", dec("10")]]) });
    expect(texto(r.total)).toBe("2000.00");
    expect(texto(r.desconto, 4)).toBe(texto(descontoEfetivo(dec("2000"), dec("2146.60")), 4));
    expect(Number(texto(r.desconto, 4))).toBeCloseTo(6.8294, 3);
  });

  it("classifica pelo menor preço, deixa as desclassificadas por último e desempata pela data", () => {
    const p = (id: string, valorTotal: string, situacao: "classificada" | "desclassificada" = "classificada", recebidaEm = "2026-11-10") =>
      ({ id, valorTotal, desconto: "0", situacao, recebidaEm });
    const r = classificar([p("cara", "900"), p("fora", "100", "desclassificada"), p("empate-depois", "500", "classificada", "2026-11-12"), p("empate-antes", "500")], "menor_preco");
    expect(r.map((x) => [x.id, x.posicao])).toEqual([["empate-antes", 1], ["empate-depois", 2], ["cara", 3], ["fora", null]]);
  });
});

describe("seleção da contratada", () => {
  it("compara propostas, autoriza a vencedora e o contrato nasce da proposta", async () => {
    const { obraId, orc, o } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "selecao");
    await expect(iniciarContratacao(eng, orc, "direta")).rejects.toThrow(/já tem uma escolha/);
    const pAlfa = await lancarProposta(eng, id, { empresaId: alfa, desconto: "5", prazoDias: 90, recebidaEm: "2026-11-10" });
    const pBeta = await lancarProposta(eng, id, { empresaId: beta, desconto: "12,5", prazoDias: 120, recebidaEm: "2026-11-11" });
    const pGama = await lancarProposta(eng, id, { empresaId: gama, desconto: "20", prazoDias: 60 });
    await expect(lancarProposta(eng, id, { empresaId: alfa, desconto: "6" })).rejects.toThrow(/já tem proposta/);

    let k = await obterContratacao(eng, id);
    expect(k.propostas.map((p) => p.empresaNome)).toEqual(["Gama Obras Ltda", "Beta Engenharia Ltda", "Alfa Construções Ltda"]);
    await expect(julgarProposta(eng, id, pGama, "desclassificada", "")).rejects.toThrow(/motivo/);
    await julgarProposta(eng, id, pGama, "desclassificada", "Não apresentou a qualificação técnica.");
    k = await obterContratacao(eng, id);
    expect(k.propostas[0].id).toBe(pBeta);
    expect(k.propostas[2].posicao).toBeNull();

    // Enquanto não há autorização, o contrato não é cadastrado.
    await expect(criarContrato(gestor, contrato(orc, { empresaId: alfa }))).rejects.toThrow(/ainda não foi autorizada/);
    await expect(autorizarContratacao(eng, id)).rejects.toThrow();
    await expect(autorizarContratacao(gestor, id, { vencedoraId: pGama })).rejects.toThrow(/classificada/);
    await expect(autorizarContratacao(gestor, id, { vencedoraId: pAlfa })).rejects.toThrow(/Justifique/);
    await autorizarContratacao(gestor, id);
    k = await obterContratacao(eng, id);
    expect(k.situacao).toBe("autorizada");
    expect(k.vencedora?.empresaId).toBe(beta);
    await expect(lancarProposta(eng, id, { empresaId: alfa, desconto: "30" }, pAlfa)).rejects.toThrow(/autorizado/);
    await expect(julgarProposta(eng, id, pAlfa, "desclassificada", "x")).rejects.toThrow(/autorizado/);

    // O próximo passo da obra aponta para o contrato.
    const fase = faseDaObra(obraId, {
      situacaoObra: "orcada", orcamentos: [{ id: orc, numero: 1, versao: 1, situacao: "aprovado", itens: 2, total: o.totais.total }], cotacoes: [],
      contrato: null, medido: "0", medicoes: 0, pago: "0", contratacao: { situacao: "autorizada", empresa: "Beta Engenharia Ltda" },
    });
    expect(fase.proximo?.rotulo).toBe("Cadastrar contrato");

    // Empresa, desconto e prazo vêm da proposta, mesmo que o formulário mande outros.
    const contratoId = await criarContrato(gestor, contrato(orc, { empresaId: alfa, desconto: "0" }));
    const c = await obterContrato(gestor, contratoId);
    expect(c.empresaId).toBe(beta);
    expect(c.origem).toBe("selecao");
    expect(c.prazoExecucaoDias).toBe(120);
    expect(c.valorInicial).toBe(k.vencedora!.valorTotal);
    expect(Number(c.desconto)).toBe(12.5);
    const conf = await conferenciaDoContrato(gestor, contratoId);
    expect(conf.totalProposta).toBe(c.valorInicial);
    expect(conf.diferencas).toEqual([]);
    expect(conf.linhas.every((l) => l.precoContrato === l.precoProposta)).toBe(true);
    await expect(cancelarContratacao(gestor, id, "Erro")).rejects.toThrow(/foi cadastrado a partir/);
    await expect(conferenciaDoContrato(outro, contratoId)).rejects.toThrow();
  });

  it("preços por item alimentam a planilha contratual", async () => {
    const { orc, o } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "selecao");
    const p = await lancarProposta(eng, id, { empresaId: alfa, desconto: "0", prazoDias: 45 });
    const itens = o.etapas.flatMap((e) => e.itens);
    await expect(salvarPrecosDaProposta(eng, id, p, { [itens[0].id]: "80,00" })).rejects.toThrow(/preço do item/);
    await salvarPrecosDaProposta(eng, id, p, { [itens[0].id]: "80,00", [itens[1].id]: itens[1].precoUnitario.replace(".", ",") });
    const k = await obterContratacao(eng, id);
    expect(k.propostas[0].forma).toBe("itens");
    await expect(autorizarContratacao(gestor, id)).rejects.toThrow(/única proposta/);
    await autorizarContratacao(gestor, id, { justificativa: "Única interessada após duas publicações." });
    const contratoId = await criarContrato(gestor, contrato(orc, { prazoExecucaoDias: 60 }));
    const c = await obterContrato(gestor, contratoId);
    expect(c.itens[0].precoUnitario).toBe("80.00");
    expect(c.itens[1].precoUnitario).toBe(itens[1].precoUnitario);
    expect(c.valorInicial).toBe(k.propostas[0].valorTotal);
    // Prazo diferente do da proposta pede justificativa antes de assinar.
    expect(c.pendencias).toContain("Prazo diferente do da proposta aceita, sem justificativa.");
    const conf = await conferenciaDoContrato(gestor, contratoId);
    expect(conf.diferencas[0]).toMatch(/45 dias na proposta e 60 dias no contrato/);
    await justificarDiferencas(gestor, contratoId, "Prazo ajustado ao período de chuvas.");
    expect((await obterContrato(gestor, contratoId)).pendencias).not.toContain("Prazo diferente do da proposta aceita, sem justificativa.");
  });

  it("proposta acima do orçamento não é autorizada", async () => {
    const { orc, o } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "selecao");
    const acima = (Number(o.totais.total) * 1.1).toFixed(2).replace(".", ",");
    await lancarProposta(eng, id, { empresaId: alfa, valorTotal: acima });
    const k = await obterContratacao(eng, id);
    expect(k.propostas[0].acimaDaReferencia).toBe(true);
    await expect(autorizarContratacao(gestor, id, { justificativa: "Única" })).rejects.toThrow(/acima do orçamento/);
    await cancelarContratacao(gestor, id, "Sem proposta válida.");
    expect(await contratacaoDoOrcamento(eng, orc)).toBeNull();
    // Cancelada a escolha, o contrato volta a poder nascer direto do orçamento.
    const contratoId = await criarContrato(gestor, contrato(orc, { empresaId: alfa, desconto: "3" }));
    expect((await obterContrato(gestor, contratoId)).origem).toBe("orcamento");
  });
});

describe("contratação direta e processo externo", () => {
  it("contratação direta exige hipótese, fundamento, justificativa do preço e razão da escolha", async () => {
    const { orc } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "direta");
    await lancarProposta(eng, id, { empresaId: alfa, desconto: "2", prazoDias: 30 });
    await expect(lancarProposta(eng, id, { empresaId: beta, desconto: "4" })).rejects.toThrow(/única proposta/);
    expect((await obterContratacao(eng, id)).pendencias).toHaveLength(4);
    await expect(autorizarContratacao(gestor, id)).rejects.toThrow(/Hipótese/);
    await salvarContratacao(eng, id, {
      objeto: "Muro", hipotese: "Dispensa em razão do valor", fundamento: "Lei 14.133/2021, art. 75, I",
      justificativaPreco: "Preço abaixo do orçamento de referência SINAPI.", razaoEscolha: "Menor preço entre três consultadas.",
    });
    await autorizarContratacao(gestor, id);
    const contratoId = await criarContrato(gestor, contrato(orc));
    expect((await obterContrato(gestor, contratoId)).origem).toBe("direta");
  });

  it("processo externo vincula o resultado pelo valor total", async () => {
    const { orc, o } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "externo");
    const total = (Number(o.totais.total) * 0.9).toFixed(2);
    await lancarProposta(eng, id, { empresaId: gama, valorTotal: total.replace(".", ","), prazoDias: 90 });
    await expect(autorizarContratacao(gestor, id)).rejects.toThrow(/processo/);
    await salvarContratacao(eng, id, { objeto: "Muro", processoExterno: "E-12/001/2026", modalidadeExterna: "Concorrência", dataResultado: "2026-11-20" });
    await autorizarContratacao(gestor, id);
    const k = await obterContratacao(eng, id);
    // O total é a soma dos itens com o desconto: fica a centavos do valor informado.
    expect(Math.abs(Number(k.vencedora!.valorTotal) - Number(total))).toBeLessThan(1);
    await expect(obterContratacao(outro, id)).rejects.toThrow();
  });
});

describe("reunião de formalização", () => {
  it("registra a reunião, as pendências e a resolução", async () => {
    const { orc } = await orcamentoAprovado();
    const contratoId = await criarContrato(gestor, contrato(orc, { empresaId: alfa }));
    await expect(registrarReuniao(gestor, contratoId, { data: "2026-11-25", participantes: "" })).rejects.toThrow(/participantes/);
    await expect(registrarReuniao(fiscal, contratoId, { data: "2026-11-25", participantes: "Fiscal" })).rejects.toThrow();
    const r = await registrarReuniao(gestor, contratoId, { data: "2026-11-25", local: "Sede", participantes: "Gestor\nPreposto da contratada", pauta: "Início", ata: "Definido o canteiro." });
    await adicionarPendenciaDaReuniao(gestor, contratoId, r, { descricao: "Entregar a ART de execução", responsavel: "Contratada", prazo: "2026-12-01" });
    let lista = await reunioesDoContrato(gestor, contratoId);
    expect(lista[0].pendencias).toHaveLength(1);
    expect(lista[0].pendencias[0].resolvidaEm).toBeNull();
    await resolverPendenciaDaReuniao(gestor, contratoId, lista[0].pendencias[0].id, true);
    lista = await reunioesDoContrato(gestor, contratoId);
    expect(lista[0].pendencias[0].resolvidaEm).not.toBeNull();
    await expect(reunioesDoContrato(outro, contratoId)).rejects.toThrow();
  });
});

/** Orçamento aprovado com duas etapas: alvenaria 20 m² e chapisco 40 m². */
async function orcamentoEmDuasEtapas() {
  const obraId = await criarObra(eng, dadosObra());
  await vincular(direcao, obraId, gestor.id, "gestor_contrato");
  const orc = await criarOrcamento(eng, { obraId, nome: "Muro em lotes", tabelaId: nd });
  const e1 = await adicionarEtapa(eng, orc, "Alvenaria");
  const e2 = await adicionarEtapa(eng, orc, "Revestimento");
  const comp = async (busca: string) => (await buscarComposicoes(eng, { tabelaId: nd, busca }))[0];
  await adicionarComposicao(eng, orc, (await comp("alvenaria")).id, { etapaId: e1, quantidade: "20" });
  await adicionarComposicao(eng, orc, (await comp("chapisco")).id, { etapaId: e2, quantidade: "40" });
  await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
  await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: { [e1]: { 1: "100" }, [e2]: { 1: "100" } } });
  await aprovarOrcamento(eng, orc);
  return { obraId, orc, o: await obterOrcamento(eng, orc) };
}

describe("seleção por lote ou por item", () => {
  it("apura cada lote com quem cotou tudo dentro do orçamento", () => {
    const etapas = [
      { id: "e1", ordem: 1, nome: "Alvenaria", itens: [{ id: "a", numero: "1.1", descricao: "Alvenaria", quantidade: "20", precoUnitario: "100.00" }, { id: "b", numero: "1.2", descricao: "Verga", quantidade: "10", precoUnitario: "50.00" }] },
      { id: "e2", ordem: 2, nome: "Revestimento", itens: [{ id: "c", numero: "2.1", descricao: "Chapisco", quantidade: "40", precoUnitario: "10.00" }] },
    ];
    const propostas = [
      { id: "linear", situacao: "classificada" as const, forma: "desconto" as const, desconto: "5", recebidaEm: "2026-11-01" },
      { id: "parcial", situacao: "classificada" as const, forma: "itens" as const, desconto: "0", precos: new Map([["a", dec("90")], ["c", dec("8")]]), recebidaEm: "2026-11-02" },
      { id: "cara", situacao: "classificada" as const, forma: "itens" as const, desconto: "0", precos: new Map([["c", dec("11")]]) },
      { id: "fora", situacao: "desclassificada" as const, forma: "desconto" as const, desconto: "50" },
    ];
    const porLote = apurarLotes(lotesDoOrcamento(etapas, "lote"), propostas, "arredondar");
    // No lote 1 a parcial não cotou a verga: só a linear concorre. No lote 2 vence a parcial; a cara fica acima do orçamento.
    expect(porLote.map((l) => [l.lote.rotulo, l.vencedora, l.lances.length, l.acima.length])).toEqual([["1. Alvenaria", "linear", 1, 0], ["2. Revestimento", "parcial", 2, 1]]);
    expect(texto(porLote[0].lances[0].valor)).toBe("2375.00");
    expect(texto(porLote[1].referencia)).toBe("400.00");
    const porItem = apurarLotes(lotesDoOrcamento(etapas, "item"), propostas, "arredondar");
    expect(porItem.map((l) => l.vencedora)).toEqual(["parcial", "linear", "parcial"]);
    expect(lotesDoOrcamento(etapas, "global")).toEqual([]);
  });

  it("cada empresa vencedora recebe um contrato só com o lote que venceu", async () => {
    const { orc, o } = await orcamentoEmDuasEtapas();
    const [alv, chap] = o.etapas.map((e) => e.itens[0]);
    const id = await iniciarContratacao(eng, orc, "selecao");
    await salvarContratacao(eng, id, { objeto: "Muro", julgamento: "lote" });
    await lancarProposta(eng, id, { empresaId: alfa, desconto: "5", prazoDias: 90, recebidaEm: "2026-11-03" });
    const pBeta = await lancarProposta(eng, id, { empresaId: beta, desconto: "0", prazoDias: 60, recebidaEm: "2026-11-04" });
    const barato = vezes(chap.precoUnitario, "0.8");
    await salvarPrecosDaProposta(eng, id, pBeta, { [chap.id]: barato.replace(".", ",") });
    const pGama = await lancarProposta(eng, id, { empresaId: gama, desconto: "0", recebidaEm: "2026-11-05" });
    await salvarPrecosDaProposta(eng, id, pGama, { [alv.id]: vezes(alv.precoUnitario, "1.2").replace(".", ",") });
    await expect(salvarContratacao(eng, id, { objeto: "Muro", julgamento: "global" })).rejects.toThrow(/antes das propostas/);

    let k = await obterContratacao(eng, id);
    expect(k.lotes.map((l) => [l.lances[0]?.empresaNome, l.acima])).toEqual([["Alfa Construções Ltda", 1], ["Beta Engenharia Ltda", 0]]);
    expect(k.vencedoras.map((v) => [v.empresaNome, v.lotes]).sort()).toEqual([["Alfa Construções Ltda", 1], ["Beta Engenharia Ltda", 1]]);
    expect(k.propostas.find((p) => p.empresaId === gama)).toMatchObject({ lotesCotados: 1, lotesVencidos: 0 });
    expect(k.pendencias).toEqual([]);

    await autorizarContratacao(direcao, id);
    k = await obterContratacao(eng, id);
    expect(k.situacao).toBe("autorizada");

    await expect(criarContrato(direcao, contrato(orc))).rejects.toThrow(/qual empresa vencedora/);
    const cBeta = await criarContrato(direcao, contrato(orc, { propostaId: pBeta, prazoExecucaoDias: 60 }));
    const kb = await obterContrato(direcao, cBeta);
    expect(kb.itens.map((i) => [i.descricao, i.precoUnitario])).toEqual([[chap.descricao, barato]]);
    expect(kb.valorInicial).toBe(vezes(barato, "40"));
    const conf = await conferenciaDoContrato(direcao, cBeta);
    expect([conf.linhas.length, conf.diferencas, conf.totalProposta]).toEqual([1, [], kb.valorInicial]);

    // A outra vencedora é a única que falta: o contrato dela dispensa a escolha.
    const cAlfa = await criarContrato(direcao, contrato(orc, { prazoExecucaoDias: 90 }));
    const ka = await obterContrato(direcao, cAlfa);
    expect(ka.itens.map((i) => i.descricao)).toEqual([alv.descricao]);
    expect(ka.empresaNome).toBe("Alfa Construções Ltda");
    await expect(criarContrato(direcao, contrato(orc))).rejects.toThrow(/já têm contrato/);
    k = await obterContratacao(eng, id);
    expect(k.vencedoras.every((v) => v.contratoId)).toBe(true);
  });

  it("por item, o item sem proposta válida fica fora e a autorização exige alguma vencedora", async () => {
    const { orc, o } = await orcamentoEmDuasEtapas();
    const [alv] = o.etapas.map((e) => e.itens[0]);
    const id = await iniciarContratacao(eng, orc, "selecao");
    await salvarContratacao(eng, id, { objeto: "Muro", julgamento: "item" });
    const p = await lancarProposta(eng, id, { empresaId: alfa, desconto: "0", prazoDias: 30 });
    await salvarPrecosDaProposta(eng, id, p, { [alv.id]: vezes(alv.precoUnitario, "1.5").replace(".", ",") });
    expect((await obterContratacao(eng, id)).pendencias).toEqual(["Nenhum item tem proposta dentro do orçamento."]);
    await salvarPrecosDaProposta(eng, id, p, { [alv.id]: alv.precoUnitario.replace(".", ",") });
    const k = await obterContratacao(eng, id);
    expect(k.lotes.map((l) => !!l.vencedoraId)).toEqual([true, false]);
    await expect(autorizarContratacao(direcao, id)).rejects.toThrow(/única proposta/);
    await autorizarContratacao(direcao, id, { justificativa: "Só uma empresa atendeu ao convite." });
    const c = await criarContrato(direcao, contrato(orc));
    expect((await obterContrato(direcao, c)).itens.length).toBe(1);
  });
});

describe("proposta enviada pela empresa pelo portal", () => {
  const conta = async (cnpj: string, n: number) => {
    const s = await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, documento: cnpj, razaoSocial: `Construtora do Portal ${n}`, nome: "Rui Propostas", email: `rui.${n}.${Date.now()}@construtora.exemplo`, senha: "Forn@123", uf: "RJ" }, `10.9.0.${n}`);
    return (await fornecedorDaSessao(s.token))!;
  };

  it("a convidada vê a seleção, envia, reenvia e acompanha o resultado", async () => {
    const { orc, o } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "selecao");
    const fAlfa = await conta("11444777000161", 1);
    const intruso = await conta("45997418000153", 2);
    expect((await convidarParaASelecao(eng, id, alfa)).temConta).toBe(true);
    await expect(convidarParaASelecao(eng, id, alfa)).rejects.toThrow(/já foi convidada/);
    await expect(convidarParaASelecao(fiscal, id, beta)).rejects.toThrow();
    expect((await mensagensDoFornecedor(fAlfa)).some((m) => m.selecaoId && /seleção de obra/.test(m.titulo))).toBe(true);

    const [s] = await selecoesDoFornecedor(fAlfa);
    expect(s).toMatchObject({ estado: "aberta", objeto: (await obterContratacao(eng, id)).objeto });
    expect(await selecoesDoFornecedor(intruso)).toEqual([]);
    expect(await selecaoDoFornecedor(intruso, s.conviteId)).toBeNull();
    const pagina = (await selecaoDoFornecedor(fAlfa, s.conviteId))!;
    expect([pagina.referencia, pagina.aceitaEnvio, pagina.proposta]).toEqual([o.totais.total, true, null]);

    const itens = o.etapas.flatMap((e) => e.itens);
    const caro = Object.fromEntries(itens.map((i) => [i.id, vezes(i.precoUnitario, "1.5").replace(".", ",")]));
    await expect(enviarPropostaPeloPortal(fAlfa, s.conviteId, { forma: "itens", precos: caro, prazoDias: "90" })).rejects.toThrow(/acima do orçamento/);
    await expect(enviarPropostaPeloPortal(fAlfa, s.conviteId, { forma: "desconto", desconto: "7" })).rejects.toThrow(/prazo de execução/);
    await enviarPropostaPeloPortal(fAlfa, s.conviteId, { forma: "desconto", desconto: "7", prazoDias: "90" });
    const reenvio = await enviarPropostaPeloPortal(fAlfa, s.conviteId, { forma: "desconto", desconto: "8,5", prazoDias: "80", observacao: "Preço revisto" });

    let k = await obterContratacao(eng, id);
    expect(k.propostas).toHaveLength(1);
    expect(k.propostas[0]).toMatchObject({ peloPortal: true, valorTotal: reenvio.valor, prazoDias: 80, desconto: "8.5000" });
    expect((await convitesDaSelecao(eng, id))[0]).toMatchObject({ temConta: true, enviadaEm: expect.any(Date), abertoEm: expect.any(Date) });
    // O órgão julga, mas não altera nem remove o que a empresa enviou.
    await expect(lancarProposta(eng, id, { empresaId: alfa, desconto: "20" }, k.propostas[0].id)).rejects.toThrow(/pelo portal/);
    await expect(retirarConviteDaSelecao(eng, id, s.conviteId)).rejects.toThrow(/já enviou/);

    await lancarProposta(eng, id, { empresaId: beta, desconto: "3", prazoDias: 100 });
    await autorizarContratacao(direcao, id);
    k = await obterContratacao(eng, id);
    expect(k.vencedora?.empresaId).toBe(alfa);
    const depois = (await selecaoDoFornecedor(fAlfa, s.conviteId))!;
    expect([depois.estado, depois.aceitaEnvio, depois.resultado?.venceu]).toEqual(["vencedora", false, true]);
    await expect(enviarPropostaPeloPortal(fAlfa, s.conviteId, { forma: "desconto", desconto: "9", prazoDias: "80" })).rejects.toThrow(/encerrada/);
  });

  it("depois do prazo o portal não recebe mais", async () => {
    const { orc } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "selecao");
    await salvarContratacao(eng, id, { objeto: "Muro", prazoPropostas: "2020-01-01" });
    await convidarParaASelecao(eng, id, beta);
    const fBeta = await conta("11222333000181", 3);
    const [s] = await selecoesDoFornecedor(fBeta);
    expect(s.estado).toBe("encerrada");
    await expect(enviarPropostaPeloPortal(fBeta, s.conviteId, { forma: "desconto", desconto: "5", prazoDias: "60" })).rejects.toThrow(/prazo para enviar/);
    await retirarConviteDaSelecao(eng, id, s.conviteId);
    expect(await selecoesDoFornecedor(fBeta)).toEqual([]);
  });

  it("conta criada com o CNPJ por quem não é da empresa não vê a seleção", async () => {
    const { orc } = await orcamentoAprovado();
    const id = await iniciarContratacao(eng, orc, "selecao");
    const delta = await salvarEmpresa(direcao, { razaoSocial: "Delta Construtora Ltda", cnpj: "60.701.190/0001-04", tipo: "contratada", email: "propostas@delta.exemplo" });
    const s = await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, documento: "60701190000104", razaoSocial: "Delta", nome: "Outra pessoa", email: `alguem.${Date.now()}@gmail.com`, senha: "Forn@123" }, "10.9.0.9");
    const falso = (await fornecedorDaSessao(s.token))!;
    expect((await convidarParaASelecao(eng, id, delta)).temConta).toBe(false);
    expect(await selecoesDoFornecedor(falso)).toEqual([]);
    expect(await mensagensDoFornecedor(falso)).toEqual([]);
  });
});
