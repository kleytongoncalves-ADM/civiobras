import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { ANALITICA, planilha, SINTETICA } from "./dados/planilhas-importacao";
import { fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi } from "../src/servicos/importador-sinapi";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { obterOrcamento } from "../src/servicos/orcamentos";
import { criarImovel } from "../src/servicos/imoveis";
import {
  concluirImportacao, descartarImportacao, enviarPlanilhas, ImportacaoRepetida, importacaoDoOrcamento, obterImportacao, salvarAjustes,
} from "../src/servicos/importacao-orcamento";
import { criarVeiculo, editarVeiculo, encerrarLotacao, listarVeiculos, lotarVeiculo, obterVeiculo, veiculosDoImovel } from "../src/servicos/veiculos";
import { definirMinimoImovel, estoqueDoImovel, registrarMovimentoImovel } from "../src/servicos/estoque-imovel";
import { salvarMaterial } from "../src/servicos/suprimentos";
import { abrirOrdemServico, andamentoOrdemServico, listarOrdensServico, obterOrdemServico } from "../src/servicos/ordens-servico";
import { podeAbrir, SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

let orgao: string, direcao: Ator, adm: Ator, eng: Ator, fiscal: Ator, contratada: Ator, outro: Ator;
let tabela: string, sede: string, posto: string;
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const ontem = () => new Date(Date.now() - 86_400_000 - 3 * 3_600_000).toISOString().slice(0, 10);

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
    tabela = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  adm = await novoUsuario(orgao, "administrativo");
  eng = await novoUsuario(orgao, "engenheiro");
  fiscal = await novoUsuario(orgao, "fiscal");
  contratada = await novoUsuario(orgao, "contratada");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  sede = await criarImovel(adm, { nome: "Sede Centro", tipo: "sede", municipio: "Rio de Janeiro", endereco: "Rua A, 1" });
  posto = await criarImovel(adm, { nome: "Posto Macaé", tipo: "posto", municipio: "Macaé", endereco: "Rua B, 2" });
});
afterAll(fecharPool);

describe("importação de planilhas sintética e analítica", () => {
  it("envia, confere e conclui um orçamento com custo, BDI e preço iguais aos da planilha", async () => {
    const bytes = await planilha({ "Orçamento Sintético": SINTETICA, "Analítico": ANALITICA });
    const id = await enviarPlanilhas(eng, { arquivos: [{ nome: "crea.xlsx", conteudo: bytes }], imovelId: sede });
    const m = await obterImportacao(eng, id);
    expect(m.situacao).toBe("conferencia");
    expect(m.conferencia.podeConcluir).toBe(true);
    expect(m.arquivos).toHaveLength(1);

    // O mesmo arquivo de novo é avisado; com "repetir" passa.
    await expect(enviarPlanilhas(eng, { arquivos: [{ nome: "crea.xlsx", conteudo: bytes }], imovelId: sede })).rejects.toBeInstanceOf(ImportacaoRepetida);

    const orc = await concluirImportacao(eng, id, { nome: "Reforma da sede", tabelaId: tabela });
    // Segundo clique não gera outro orçamento.
    await expect(concluirImportacao(eng, id, { nome: "Reforma da sede", tabelaId: tabela })).rejects.toThrow(/já virou orçamento/);

    const o = await obterOrcamento(eng, orc);
    expect(o.situacao).toBe("rascunho");
    expect(o.bdiObraPct).toBe("25.00");
    expect(o.bdiImportado?.origem).toMatch(/G3/);
    expect(o.arredondamento).toBe("truncar");
    expect(o.totais.custo).toBe("84611.25");
    expect(Math.abs(Number(o.totais.total) - 105764.84)).toBeLessThan(5);
    expect(o.etapas.map((e) => e.nome)).toEqual(["SERVIÇOS PRELIMINARES", "ALVENARIA E FECHAMENTO"]);
    expect(o.etapas[0].itens[0].custoUnitario).toBe("512.63");
    const origem = await importacaoDoOrcamento(eng, orc);
    expect(origem?.id).toBe(id);

    const repetida = await enviarPlanilhas(eng, { arquivos: [{ nome: "crea.xlsx", conteudo: bytes }], imovelId: sede, repetir: true });
    await descartarImportacao(eng, repetida);
    await expect(concluirImportacao(eng, repetida, { nome: "x", tabelaId: tabela })).rejects.toThrow(/descartada/);
  });

  it("pendência crítica bloqueia a conclusão até ser resolvida", async () => {
    const semBdi = SINTETICA.map((l, i) => (i === 2 ? [l[0]] : l));
    const id = await enviarPlanilhas(eng, { arquivos: [{ nome: "sem-bdi.xlsx", conteudo: await planilha({ Planilha: semBdi }) }] });
    expect((await obterImportacao(eng, id)).conferencia.podeConcluir).toBe(false);
    await expect(concluirImportacao(eng, id, { nome: "Sem BDI", tabelaId: tabela })).rejects.toThrow();
    await salvarAjustes(eng, id, { ...(await obterImportacao(eng, id)).ajustes, bdi: "25" });
    expect((await obterImportacao(eng, id)).conferencia.podeConcluir).toBe(true);
  });

  it("quem não edita orçamento não importa; outro órgão não vê", async () => {
    const bytes = await planilha({ Planilha: SINTETICA });
    await expect(enviarPlanilhas(fiscal, { arquivos: [{ nome: "f.xlsx", conteudo: bytes }] })).rejects.toBeInstanceOf(SemPermissao);
    const id = await enviarPlanilhas(eng, { arquivos: [{ nome: "outro.xlsx", conteudo: Buffer.concat([bytes]) }], repetir: true });
    await expect(obterImportacao(outro, id)).rejects.toThrow();
    expect(podeAbrir(fiscal, "/orcamentos/importar")).toBe(false);
    expect(podeAbrir(eng, "/orcamentos/importar")).toBe(true);
  });
});

describe("veículos", () => {
  it("cadastra com lotação, recusa placa repetida e não deixa lotações se sobreporem", async () => {
    const v = await criarVeiculo(adm, { placa: "abc-1d23", tipo: "caminhonete", modelo: "Hilux", anoFabricacao: 2022, anoModelo: 2023, imovelId: sede, inicio: "2026-01-10" });
    expect((await obterVeiculo(direcao, v)).placa).toBe("ABC1D23");
    await expect(criarVeiculo(adm, { placa: "ABC1D23", tipo: "automovel", modelo: "Gol" })).rejects.toThrow(/placa/i);
    await expect(criarVeiculo(adm, { placa: "XYZ9999", tipo: "automovel", modelo: "Gol", anoFabricacao: 2024, anoModelo: 2022 })).rejects.toThrow();

    await lotarVeiculo(adm, v, { imovelId: posto, inicio: "2026-06-01", responsavel: "João" });
    const ficha = await obterVeiculo(direcao, v);
    expect(ficha.lotacoes).toHaveLength(2);
    expect(ficha.lotacoes.find((l) => l.imovelId === sede)?.fim).toBe("2026-05-31");
    expect((await veiculosDoImovel(direcao, posto)).map((x) => x.id)).toContain(v);
    expect((await veiculosDoImovel(direcao, sede)).map((x) => x.id)).not.toContain(v);
    // Lotação começando antes da atual sobrepõe o histórico.
    await expect(lotarVeiculo(adm, v, { imovelId: sede, inicio: "2026-03-01" })).rejects.toThrow();

    await encerrarLotacao(adm, v, hoje());
    expect((await listarVeiculos(direcao, { imovel: "sem" })).map((x) => x.id)).toContain(v);
    await editarVeiculo(adm, v, { placa: "ABC1D23", tipo: "caminhonete", modelo: "Hilux", situacao: "baixado" });
    await expect(lotarVeiculo(adm, v, { imovelId: sede })).rejects.toThrow();
  });

  it("só direção e administrativo cadastram; contratada não vê", async () => {
    await expect(criarVeiculo(eng, { placa: "QWE1234", tipo: "automovel", modelo: "Onix" })).rejects.toBeInstanceOf(SemPermissao);
    await expect(listarVeiculos(contratada)).rejects.toBeInstanceOf(SemPermissao);
  });
});

describe("estoque do imóvel", () => {
  it("entrada, consumo, transferência para outro imóvel e mínimo com local", async () => {
    const mat = await salvarMaterial(direcao, null, { descricao: "Lâmpada LED 9 W", unidade: "UN" });
    await registrarMovimentoImovel(adm, sede, { tipo: "ajuste_entrada", materialId: mat, quantidade: "50", data: ontem(), custoUnitario: "12", observacao: "Inventário inicial" });
    await registrarMovimentoImovel(adm, sede, { tipo: "saida", materialId: mat, quantidade: "5", data: hoje(), observacao: "Troca no 2º andar" });
    await registrarMovimentoImovel(adm, sede, { tipo: "transferencia_saida", materialId: mat, quantidade: "10", data: hoje(), destino: `imovel:${posto}`, observacao: "Reposição" });
    await expect(registrarMovimentoImovel(adm, sede, { tipo: "saida", materialId: mat, quantidade: "100", data: hoje(), observacao: "x" })).rejects.toThrow();
    await expect(registrarMovimentoImovel(adm, sede, { tipo: "perda", materialId: mat, quantidade: "1", data: hoje() })).rejects.toThrow(/justificativa/);
    await definirMinimoImovel(adm, sede, mat, { minimo: "40", local: "Almoxarifado térreo" });

    const s = (await estoqueDoImovel(direcao, sede))!;
    const linha = s.proprio.find((l) => l.materialId === mat)!;
    expect(linha.saldo).toBe(35);
    expect(linha.local).toBe("Almoxarifado térreo");
    expect(linha.abaixoMinimo).toBe(true);
    const p = (await estoqueDoImovel(direcao, posto))!;
    expect(p.proprio.find((l) => l.materialId === mat)?.saldo).toBe(10);
    expect(await estoqueDoImovel(contratada, sede)).toBeNull();
  });
});

describe("ordens de serviço", () => {
  it("manutenção no imóvel: abre numerada, inicia, conclui com o que foi feito", async () => {
    const id = await abrirOrdemServico(adm, { tipo: "manutencao", titulo: "Trocar disjuntor do QDC", imovelId: sede, prioridade: "alta" });
    const os = await obterOrdemServico(direcao, id);
    expect(os.numero).toBeGreaterThan(0);
    expect(os.situacao).toBe("aberta");
    await andamentoOrdemServico(adm, id, "iniciar");
    await expect(andamentoOrdemServico(adm, id, "concluir")).rejects.toThrow();
    await andamentoOrdemServico(adm, id, "concluir", "Disjuntor de 40 A substituído");
    expect((await obterOrdemServico(direcao, id)).situacao).toBe("concluida");
    expect((await listarOrdensServico(direcao, { imovel: sede })).map((o) => o.id)).toContain(id);
  });

  it("execução de obra exige contrato vigente e segue o acesso da obra", async () => {
    const obra = await criarObra(direcao, { ...dadosObra(), imovelId: sede });
    await expect(abrirOrdemServico(eng, { tipo: "manutencao", titulo: "Vistoria", obraId: obra })).rejects.toThrow(/fora do seu acesso/);
    await vincular(direcao, obra, eng.id, "responsavel_tecnico");
    const id = await abrirOrdemServico(eng, { tipo: "manutencao", titulo: "Vistoria", obraId: obra });
    expect((await obterOrdemServico(direcao, id)).imovelId).toBe(sede);
    await expect(abrirOrdemServico(eng, { tipo: "execucao", titulo: "Executar", obraId: obra, contratoId: "00000000-0000-0000-0000-000000000000" })).rejects.toThrow();
    await expect(abrirOrdemServico(fiscal, { tipo: "manutencao", titulo: "x", imovelId: sede })).rejects.toBeInstanceOf(SemPermissao);
    await expect(listarOrdensServico(contratada)).rejects.toBeInstanceOf(SemPermissao);
  });
});
