import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool } from "../src/lib/db";
import { cadastrarContratoExistente, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { cincoSituacoes, registrarPagamentoNoContrato } from "../src/servicos/lancamentos";
import { aprovarMedicao, atestarMedicao, criarMedicao, extratoDoContrato, hoje, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, obterObra, vincular, type Ator } from "../src/servicos/obras";
import { registrarObraEmAndamento, registrarSaldoInicial, saldoInicialDoContrato } from "../src/servicos/saldo-inicial";
import { cnpjDeTeste, dadosObra, novoOrgao, novoUsuario } from "./apoio";

let direcao: Ator, fiscal: Ator, financeiro: Ator, campo: Ator;
let obraId: string, empresaId: string;
const base = { regime: "preco_unitario" as const, dataAssinatura: "2026-01-10", vigenciaFim: "2027-06-30", tipo: "obra" as const };

beforeAll(async () => {
  const orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  financeiro = await novoUsuario(orgao, "financeiro");
  campo = await novoUsuario(orgao, "campo");
  obraId = await criarObra(direcao, dadosObra());
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  await vincular(direcao, obraId, financeiro.id, "financeiro");
  empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora em Andamento", cnpj: cnpjDeTeste(Date.now() % 9_000_000 + 55), tipo: "contratada" });
});
afterAll(fecharPool);

describe("obra que já estava em andamento", () => {
  it("passa direto a em execução, sem exigir orçamento, contrato, OS ou ART feitos no sistema", async () => {
    await expect(registrarObraEmAndamento(campo, obraId, { dataCorte: "2026-05-31", executadoPct: "40", documento: "OS 12/2026" })).rejects.toThrow();
    await expect(registrarObraEmAndamento(direcao, obraId, { dataCorte: "2026-05-31", executadoPct: "140", documento: "OS" })).rejects.toThrow(/entre 0 e 100/);
    await registrarObraEmAndamento(direcao, obraId, { dataCorte: "2026-05-31", executadoPct: "40", documento: "OS 12/2026" });
    const o = await obterObra(direcao, obraId);
    expect(o.situacao).toBe("em_execucao");
    await expect(registrarObraEmAndamento(direcao, obraId, { dataCorte: "2026-05-31", documento: "OS" })).rejects.toThrow(/já passou/);
  });

  it("registra o saldo inicial do contrato: medição inicial aprovada, pago anterior e executado informado", async () => {
    const id = await cadastrarContratoExistente(direcao, {
      ...base, acompanhamento: "etapas", empresaId, numero: "AND-01/2026", objeto: "Reforma em andamento", obraId, fiscalId: fiscal.id,
      etapas: [{ nome: "Demolição", valor: "20.000,00" }, { nome: "Alvenaria", valor: "80.000,00" }],
    });
    const r = await registrarSaldoInicial(direcao, id, { dataCorte: "2026-05-31", executadoPct: "45", medidoValor: "40.000,00", pagoValor: "42.000,00" });
    expect(r.medidoLancado).toBe("40000.00");
    // Valor que não fecha na fração exata dos itens: o item em reais absorve o arredondamento.
    const g = await cadastrarContratoExistente(direcao, {
      ...base, acompanhamento: "global", empresaId, numero: "AND-03/2026", objeto: "Global", obraId, fiscalId: fiscal.id, valor: "1.850.000,00",
    });
    expect((await registrarSaldoInicial(direcao, g, { dataCorte: "2026-05-31", medidoValor: "698.300,00" })).medidoLancado).toBe("698300.00");
    const s = await cincoSituacoes(direcao, id);
    expect(s).toMatchObject({ executado: "45000.00", executadoOrigem: "saldo_inicial", medido: "40000.00", pago: "42000.00", devido: "0.00", pagoSemMedicao: "2000.00", saldoAExecutar: "60000.00" });
    const si = await saldoInicialDoContrato(direcao, id);
    expect(si).toMatchObject({ dataCorte: "2026-05-31", medidoValor: "40000.00", pagoValor: "42000.00" });
    // Só uma vez.
    await expect(registrarSaldoInicial(direcao, id, { dataCorte: "2026-05-31", pagoValor: "1,00" })).rejects.toThrow(/já tem saldo inicial/);

    // Depois do corte, a medição seguinte parte do saldo de cada item.
    const itens = (await obterContrato(direcao, id)).itens;
    const periodo = { periodoInicio: "2026-06-01", periodoFim: "2026-06-30" };
    const m = await criarMedicao(direcao, id, periodo);
    await expect(salvarBoletim(direcao, m, { ...periodo, linhas: [{ itemServicoId: itens[0].id, quantidade: "12.000,01", memoria: "Resto" }] })).rejects.toThrow(/passa da contratada/);
    await salvarBoletim(direcao, m, { ...periodo, linhas: [{ itemServicoId: itens[1].id, quantidade: "8.000,00", memoria: "Junho" }] });
    await atestarMedicao(fiscal, m);
    await aprovarMedicao(direcao, m);
    const ex = await extratoDoContrato(direcao, id);
    expect(ex.medicoes.length).toBe(2);
    await registrarPagamentoNoContrato(financeiro, { contratoId: id, medicaoId: m, data: hoje(), valor: "8.000,00" });
    expect((await cincoSituacoes(direcao, id)).pago).toBe("50000.00");
  });

  it("recusa saldo inicial depois de já haver medição registrada, e o que passa do contrato", async () => {
    const id = await cadastrarContratoExistente(direcao, {
      ...base, acompanhamento: "global", empresaId, numero: "AND-02/2026", objeto: "Outro", obraId, fiscalId: fiscal.id, valor: "10.000,00",
    });
    await expect(registrarSaldoInicial(direcao, id, { dataCorte: "2026-05-31", medidoValor: "10.000,01" })).rejects.toThrow(/passa do valor do contrato/);
    await expect(registrarSaldoInicial(direcao, id, { dataCorte: "2025-12-31", medidoValor: "1.000,00" })).rejects.toThrow(/anterior à assinatura/);
    await expect(registrarSaldoInicial(direcao, id, { dataCorte: "2026-05-31" })).rejects.toThrow(/ao menos/);
    await registrarPagamentoNoContrato(financeiro, { contratoId: id, data: hoje(), valor: "100,00" });
    await expect(registrarSaldoInicial(direcao, id, { dataCorte: "2026-05-31", pagoValor: "1.000,00" })).rejects.toThrow(/já tem medições ou pagamentos/);
  });
});
