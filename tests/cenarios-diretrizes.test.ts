/**
 * As seis situações reais do documento de diretrizes (09/12), de ponta a ponta nos serviços:
 * obra existente, só orçamento, pagamento externo, obra em andamento, aditivo e relatório consolidado.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { assinarAditivo, criarAditivo, obterAditivo, salvarAditivo } from "../src/servicos/aditivos";
import { cadastrarContratoExistente, listarContratos, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { cincoSituacoes, registrarPagamentoNoContrato } from "../src/servicos/lancamentos";
import { aprovarMedicao, atestarMedicao, criarMedicao, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, obterObra, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, criarOrcamento, obterOrcamento } from "../src/servicos/orcamentos";
import { buscarComposicoes } from "../src/servicos/precos";
import { relatorios } from "../src/servicos/relatorios";
import { registrarObraEmAndamento, registrarSaldoInicial } from "../src/servicos/saldo-inicial";
import { cnpjDeTeste, dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, financeiro: Ator, fiscal: Ator, orcamentista: Ator;
let tabelaId: string;
let orgao: string, obraId: string, empresaId: string, contratoObra: string, contratoProjeto: string;
const base = { regime: "preco_global" as const, dataAssinatura: "2026-03-02", vigenciaFim: "2027-03-01" };

beforeAll(async () => {
  orgao = await novoOrgao("Prefeitura dos cenários");
  direcao = await novoUsuario(orgao, "direcao");
  financeiro = await novoUsuario(orgao, "financeiro");
  fiscal = await novoUsuario(orgao, "fiscal");
  orcamentista = await novoUsuario(orgao, "engenheiro");
  // Base de preços de teste, a mesma dos outros testes.
  const ref = await prepararExecucao(direcao, await criarObra(direcao, dadosObra()), { fiscalId: fiscal.id, contratada: false });
  tabelaId = (await obterOrcamento(direcao, ref.orcamentoId)).tabelaId;
  empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Cenário", cnpj: cnpjDeTeste(Date.now() % 9_000_000 + 91), tipo: "contratada" });
});
afterAll(fecharPool);

const contar = async (tabela: string, cond: string, v: unknown[]) =>
  Number((await pool().query(`select count(*) from ${tabela} where ${cond}`, v)).rows[0].count);

describe("cenários reais das diretrizes", () => {
  it("1. cadastra uma obra existente sem refazer orçamento, cotação ou contratação", async () => {
    obraId = await criarObra(direcao, dadosObra({ nome: "Creche Jardim Atlântico" }));
    await vincular(direcao, obraId, fiscal.id, "fiscal");
    await vincular(direcao, obraId, financeiro.id, "financeiro");
    await registrarObraEmAndamento(direcao, obraId, { dataCorte: "2026-11-30", executadoPct: "40", documento: "OS 18/2026" });
    contratoObra = await cadastrarContratoExistente(direcao, { ...base, tipo: "obra", acompanhamento: "global", empresaId, numero: "CJA-01/2026",
      objeto: "Construção da creche", obraId, valor: "200.000,00", fiscalId: fiscal.id, gestorNome: "Ana Prado" });
    await registrarSaldoInicial(direcao, contratoObra, { dataCorte: "2026-11-30", executadoPct: "40", medidoValor: "80.000,00", pagoValor: "60.000,00" });
    expect((await obterObra(direcao, obraId)).situacao).toBe("em_execucao");
    expect(await contar("orcamento", "obra_id = $1", [obraId])).toBe(0);
    expect(await cincoSituacoes(direcao, contratoObra)).toMatchObject({ executado: "80000.00", medido: "80000.00", pago: "60000.00", devido: "20000.00" });
  });

  it("2. elabora um orçamento sozinho, sem obra e sem contrato", async () => {
    const antes = await contar("contrato", "orgao_id = $1", [orgao]);
    const id = await criarOrcamento(orcamentista, { obraId: null, nome: "Reforma da quadra", tabelaId });
    const etapa = await adicionarEtapa(orcamentista, id, "Alvenaria");
    const comp = (await buscarComposicoes(orcamentista, { tabelaId, busca: "alvenaria" }))[0];
    await adicionarComposicao(orcamentista, id, comp.id, { etapaId: etapa, quantidade: "25" });
    const o = await obterOrcamento(orcamentista, id);
    expect(o.obraId).toBeNull();
    expect(Number(o.totais.total)).toBeGreaterThan(0);
    expect(await contar("contrato", "orgao_id = $1", [orgao])).toBe(antes);
  });

  it("3. registra um pagamento feito fora do sistema, sem medição e sem transação bancária", async () => {
    await registrarPagamentoNoContrato(financeiro, { contratoId: contratoObra, data: "2026-12-05", valor: "20.000,00", referencia: "2026-12", observacao: "Pago pelo banco da prefeitura" });
    const s = await cincoSituacoes(direcao, contratoObra);
    expect(s).toMatchObject({ pago: "80000.00", medido: "80000.00", pagoSemMedicao: "20000.00" });
  });

  it("4. acompanha a obra em andamento: nova medição depois do saldo inicial, executado e medido separados", async () => {
    const item = (await obterContrato(direcao, contratoObra)).itens[0];
    const periodo = { periodoInicio: "2026-12-01", periodoFim: "2026-12-08" };
    const m = await criarMedicao(direcao, contratoObra, periodo);
    await salvarBoletim(direcao, m, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: "30.000,00", memoria: "Estrutura do bloco B" }] });
    await atestarMedicao(fiscal, m);
    await aprovarMedicao(direcao, m);
    const s = await cincoSituacoes(direcao, contratoObra);
    expect(s.medido).toBe("110000.00");
    // O executado continua vindo do saldo inicial informado: medir não muda o executado.
    // Devido conta só o que falta nas medições: o pagamento sem medição do passo 3 não quita medição nenhuma.
    expect(s).toMatchObject({ executado: "80000.00", executadoOrigem: "saldo_inicial", pago: "80000.00", devido: "50000.00" });
  });

  it("5. cadastra e assina um aditivo de valor e prazo", async () => {
    const item = (await obterContrato(direcao, contratoObra)).itens[0];
    const d = { objeto: "Muro de divisa", justificativa: "Serviço não previsto pedido pela fiscalização", prazoDias: 30, novaVigencia: "2027-04-30" };
    const id = await criarAditivo(direcao, contratoObra, d);
    await salvarAditivo(direcao, id, { ...d, linhas: [{ itemServicoId: item.id, variacao: "20.000,00" }] });
    expect((await obterAditivo(direcao, id)).pendencias).toEqual([]);
    await assinarAditivo(direcao, id, "2026-12-09");
    const k = (await listarContratos(direcao, { obraId })).find((x) => x.id === contratoObra)!;
    expect(k.valorContratual).toBe("220000.00");
    expect(k.vigenciaFim).toBe("2027-04-30");
    // O executado informado no saldo inicial (40% em 30/11) não cresce com o aditivo assinado depois.
    expect((await cincoSituacoes(direcao, contratoObra)).executado).toBe("80000.00");
  });

  it("6. relatório consolidado de vários contratos, com dois contratos na mesma obra sem duplicar", async () => {
    contratoProjeto = await cadastrarContratoExistente(direcao, { ...base, tipo: "projeto", acompanhamento: "global", empresaId, numero: "CJA-02/2026",
      objeto: "Projeto complementar", obraId, valor: "15.000,00" });
    await cadastrarContratoExistente(direcao, { ...base, tipo: "servico", acompanhamento: "global", empresaId, numero: "MAN-03/2026", objeto: "Manutenção predial", valor: "48.000,00" });
    const r = await relatorios(direcao);
    expect(r.total.contratos).toBe(3);
    expect(r.total.contratado).toBe("283000.00");
    expect(r.total.pago).toBe("80000.00");
    const obra = r.obras.find((o) => o.obraId === obraId)!;
    expect(obra).toMatchObject({ contratos: 2, contratado: "235000.00", medido: "110000.00", pago: "80000.00" });
    expect(r.obras.find((o) => o.obraId === null)).toMatchObject({ contratos: 1, contratado: "48000.00" });
    // As permissões valem: o fiscal sem vínculo à obra não vê os contratos dela.
    const outro = await novoUsuario(orgao, "engenheiro");
    expect((await relatorios(outro)).total.contratos).toBe(0);
    expect(contratoProjeto).toBeTruthy();
  });
});
