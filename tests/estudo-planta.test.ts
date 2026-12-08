import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi } from "../src/servicos/importador-sinapi";
import { criarObra, type Ator } from "../src/servicos/obras";
import { aplicarImportacao, listarImportacoes, obterImportacao, lerParteDoPdf, importacaoDoPrefixo } from "../src/servicos/plantas-importadas";
import { adicionarComposicao, aprovarOrcamento, editarItem, etapaPeloNome, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { criarEstudo, gerarOrcamento, obterEstudo, planoDeGeracao, precosDoEstudo, salvarGeometria } from "../src/servicos/estudos-planta";
import { buscarComposicoes } from "../src/servicos/precos";
import type { Geometria } from "../src/servicos/planta/quantitativos";
import { novoOrgao, novoUsuario } from "./apoio";

let eng: Ator, direcao: Ator, outro: Ator, tabela: string;

beforeAll(async () => {
  // Base com os códigos que o catálogo usa (alvenaria e porta), montada com os insumos de demonstração.
  const carga = cargaDemonstracao();
  carga.mes = "2026-08-01";
  carga.composicoes.set("103328", { descricao: "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 9X19X19 CM", unidade: "M2", grupo: "Alvenaria" });
  carga.analitico.push({ composicao: "103328", tipo: "composicao", item: "D-1104", coeficiente: "1" });
  carga.composicoes.set("91332", { descricao: "KIT DE PORTA DE MADEIRA 80X210 CM", unidade: "UN", grupo: "Esquadrias" });
  carga.analitico.push({ composicao: "91332", tipo: "insumo", item: "D-0201", coeficiente: "20" });
  // Verga sobre o vão da porta (o vão mais 30 cm de apoio de cada lado).
  carga.composicoes.set("105024", { descricao: "VERGA PRÉ-MOLDADA PARA PORTAS", unidade: "M", grupo: "Alvenaria" });
  carga.analitico.push({ composicao: "105024", tipo: "insumo", item: "D-0201", coeficiente: "1" });
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await gravarCargaSinapi(c, carga, "demonstracao");
    await c.query("commit");
    tabela = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  const orgao = await novoOrgao();
  eng = await novoUsuario(orgao, "engenheiro");
  direcao = await novoUsuario(orgao, "direcao");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
});
afterAll(fecharPool);

const desenho = (comprimento: number): Geometria => ({
  versao: 1, terreno: { largura: 20, profundidade: 30 }, manuais: [],
  // Só alvenaria, porta (sem fechadura) e a verga dela: a estrutura automática fica desligada.
  config: { estrutura: { ligada: false, soleira: 0 } },
  elementos: [
    { id: "p1", item: "parede", situacao: "executar", pontos: [[0, 0], [comprimento, 0]], props: { revestir: "0" } },
    { id: "d1", item: "porta", situacao: "executar", hospedeiro: "p1", posicao: 2, props: { fechadura: "nenhuma" } },
  ],
});

describe("estudo de planta levado ao orçamento", () => {
  it("cria o estudo sem obra, gera obra e orçamento, e gerar de novo não duplica", async () => {
    const id = await criarEstudo(eng, { nome: "Guarita", tipo: "edificacao", tabelaId: tabela, largura: 12, profundidade: 10 });
    let e = await obterEstudo(eng, id);
    expect(e.obraId).toBeNull();
    await salvarGeometria(eng, id, desenho(4), e.revisao);
    e = await obterEstudo(eng, id);

    const { precos } = await precosDoEstudo(eng, e);
    expect(precos["103328"].unitario).toBeGreaterThan(0);

    const plano = await planoDeGeracao(eng, id);
    expect(plano.acoes.filter((x) => x.tipo === "criar").map((x) => x.codigo).sort()).toEqual(["103328", "105024", "91332"]);

    const r1 = await gerarOrcamento(eng, id);
    expect(r1).toMatchObject({ criados: 3, atualizados: 0, removidos: 0 });
    let o = await obterOrcamento(eng, r1.orcamentoId);
    const itens = () => o.etapas.flatMap((x) => x.itens);
    expect(itens().find((i) => i.codigo === "103328")!.quantidade).toBe("9.5200"); // 4 × 2,80 − 0,80 × 2,10
    expect(itens().find((i) => i.codigo === "103328")!.memoria).toContain("porta");
    // O total do orçamento é o mesmo da prévia (mesmos preços com BDI).
    expect(Number(o.totais.total)).toBeCloseTo(plano.total, 2);

    const r2 = await gerarOrcamento(eng, id);
    expect(r2).toMatchObject({ criados: 0, atualizados: 0, removidos: 0, orcamentoId: r1.orcamentoId, obraId: r1.obraId });
    o = await obterOrcamento(eng, r1.orcamentoId);
    expect(itens()).toHaveLength(3);

    // Estender a parede para 4,50 m atualiza só a alvenaria.
    e = await obterEstudo(eng, id);
    await salvarGeometria(eng, id, desenho(4.5), e.revisao);
    const r3 = await gerarOrcamento(eng, id);
    expect(r3).toMatchObject({ criados: 0, atualizados: 1 });
    o = await obterOrcamento(eng, r1.orcamentoId);
    expect(itens().find((i) => i.codigo === "103328")!.quantidade).toBe("10.9200");
  });

  it("preserva item lançado à mão e aponta conflito quando o item gerado foi alterado no orçamento", async () => {
    const id = await criarEstudo(eng, { nome: "Sala", tipo: "reforma", tabelaId: tabela, largura: 12, profundidade: 10 });
    await salvarGeometria(eng, id, desenho(4), 1);
    const r1 = await gerarOrcamento(eng, id);
    let o = await obterOrcamento(eng, r1.orcamentoId);
    const alv = o.etapas.flatMap((x) => x.itens).find((i) => i.codigo === "103328")!;
    await editarItem(eng, r1.orcamentoId, alv.id, { quantidade: "15" });
    const manual = (await buscarComposicoes(eng, { tabelaId: tabela, busca: "chapisco" }))[0];
    await adicionarComposicao(eng, r1.orcamentoId, manual.id, { etapaId: await etapaPeloNome(eng, r1.orcamentoId, "Extras"), quantidade: "3" });

    const plano = await planoDeGeracao(eng, id);
    expect(plano.acoes.find((x) => x.codigo === "103328")!.tipo).toBe("conflito");
    const r2 = await gerarOrcamento(eng, id);
    expect(r2.conflitos).toBe(1);
    o = await obterOrcamento(eng, r1.orcamentoId);
    const todos = o.etapas.flatMap((x) => x.itens);
    expect(todos.find((i) => i.codigo === "103328")!.quantidade).toBe("15.0000");
    expect(todos.some((i) => i.codigo === manual.codigo)).toBe(true);
  });

  it("planta de orçamento aprovado vira proposta de revisão numa nova versão, sem duplicar", async () => {
    const id = await criarEstudo(direcao, { nome: "Recepção", tipo: "reforma", tabelaId: tabela, largura: 12, profundidade: 10 });
    await salvarGeometria(direcao, id, desenho(4), 1);
    const r1 = await gerarOrcamento(direcao, id);
    const o1 = await obterOrcamento(direcao, r1.orcamentoId);
    await salvarDadosGerais(direcao, r1.orcamentoId, { ...o1, responsavelTecnico: "Eng. Teste", registroProfissional: "CREA-RJ 1" });
    await salvarCronograma(direcao, r1.orcamentoId, { periodos: 1, unidadePeriodo: "mes", percentuais: Object.fromEntries(o1.etapas.map((x) => [x.id, { 1: "100" }])) });
    await aprovarOrcamento(direcao, r1.orcamentoId);
    const e = await obterEstudo(direcao, id);
    await salvarGeometria(direcao, id, desenho(5), e.revisao);
    const r2 = await gerarOrcamento(direcao, id);
    expect(r2.novaVersao).toBe(true);
    expect(r2.orcamentoId).not.toBe(r1.orcamentoId);
    expect(r2).toMatchObject({ criados: 0, atualizados: 1 });
    const o2 = await obterOrcamento(direcao, r2.orcamentoId);
    expect(o2.etapas.flatMap((x) => x.itens)).toHaveLength(3);
  });

  it("outro órgão não vê o estudo e a revisão antiga não sobrescreve a nova", async () => {
    const id = await criarEstudo(eng, { nome: "Isolado", tipo: "edificacao", tabelaId: tabela, largura: 12, profundidade: 10 });
    await expect(obterEstudo(outro, id)).rejects.toThrow(/não encontrado/);
    await salvarGeometria(eng, id, desenho(3), 1);
    await expect(salvarGeometria(eng, id, desenho(2), 1)).rejects.toThrow(/outra janela/);
  });

  it("planta anexada segue o acesso do estudo: quem não é da obra não lê nem aplica o arquivo", async () => {
    const obra = await criarObra(eng, { codigo: `OB-PL-${Date.now() % 100000}`, nome: "Obra com planta", tipo: "edificacao", formaExecucao: "contratada" });
    const id = await criarEstudo(eng, { nome: "Planta da obra", tipo: "edificacao", tabelaId: tabela, largura: 12, profundidade: 10, obraId: obra });
    const orgaoId = eng.orgaoId;
    const hash = "ab".repeat(32);
    const imp = await comContexto({ usuarioId: eng.id, orgaoId }, async (c) => (await c.query(
      `insert into planta_importada (orgao_id, estudo_id, arquivo, hash, tamanho, paginas, versao_leitor, leitura)
       values ($1, $2, 'planta.pdf', $3, 1000, 1, '1', '{"folhas":[]}') returning id`, [orgaoId, id, hash])).rows[0].id as string);
    const colega = await novoUsuario(orgaoId, "engenheiro");

    // Quem criou a obra está vinculado e alcança a planta; a direção vê todas.
    expect(await listarImportacoes(eng, id)).toHaveLength(1);
    expect((await obterImportacao(direcao, imp)).arquivo).toBe("planta.pdf");

    // Engenheiro do mesmo órgão, sem vínculo com a obra: nada do estudo nem do arquivo.
    await expect(obterEstudo(colega, id)).rejects.toThrow(/não encontrado/);
    await expect(listarImportacoes(colega, id)).rejects.toThrow(/não encontrado/);
    await expect(obterImportacao(colega, imp)).rejects.toThrow(/não encontrada/);
    await expect(aplicarImportacao(colega, imp, { revisao: 1 })).rejects.toThrow(/não encontrada/);
    await expect(importacaoDoPrefixo(colega, id, `p${hash.slice(0, 7)}`)).rejects.toThrow(/não encontrado/);
    expect(await lerParteDoPdf(colega, imp, 0)).toBeNull();
  });

  it("exemplo abre com o desenho pronto e abrir de novo leva ao mesmo estudo", async () => {
    const id = await criarEstudo(eng, { exemplo: "predio", nome: "", tipo: "", tabelaId: tabela, largura: 0, profundidade: 0 });
    const e = await obterEstudo(eng, id);
    expect(e.nome).toBe("Prédio de 4 pavimentos com 8 apartamentos");
    expect(e.tipo).toBe("edificacao");
    expect(e.geometria.pavimentos).toHaveLength(4);
    expect(await criarEstudo(eng, { exemplo: "predio", nome: "", tipo: "", tabelaId: tabela, largura: 0, profundidade: 0 })).toBe(id);
    await expect(criarEstudo(eng, { exemplo: "nao-existe", nome: "", tipo: "", tabelaId: tabela, largura: 0, profundidade: 0 })).rejects.toThrow(/Exemplo/);
  });
});
