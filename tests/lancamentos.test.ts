import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContexto, fecharPool } from "../src/lib/db";
import { obterContrato } from "../src/servicos/contratos";
import {
  cincoSituacoes, dadosParaPagar, estornarPagamento, lerAnexoDoPagamento, pagamentosDoContrato, registrarNotaFiscalNoContrato, registrarPagamentoNoContrato,
} from "../src/servicos/lancamentos";
import { aprovarMedicao, atestarMedicao, criarMedicao, extratoDoContrato, hoje, obterMedicao, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { painelPagamentos } from "../src/servicos/pagamentos";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, fiscal: Ator, financeiro: Ator, administrativo: Ator, eng: Ator;
let contratoId: string, medicaoId: string, obraId: string;
const br = (v: number) => v.toFixed(2).replace(".", ",");
const mesAtual = hoje().slice(0, 7);

beforeAll(async () => {
  const orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  financeiro = await novoUsuario(orgao, "financeiro");
  administrativo = await novoUsuario(orgao, "administrativo");
  eng = await novoUsuario(orgao, "engenheiro");
  obraId = await criarObra(direcao, dadosObra({ ordemServicoNumero: "OS 9", ordemServicoData: "2026-03-02", artNumero: "ART 9" }));
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  await vincular(direcao, obraId, eng.id, "responsavel_tecnico");
  await vincular(direcao, obraId, financeiro.id, "financeiro");
  await vincular(direcao, obraId, administrativo.id, "administrativo");
  const base = await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: true });
  contratoId = base.contratoId!;
  await mudarSituacao(direcao, obraId, "em_execucao", "OS 9");
  const periodo = { periodoInicio: "2026-03-02", periodoFim: "2026-03-31" };
  const item = (await obterContrato(direcao, contratoId)).itens[0];
  medicaoId = await criarMedicao(eng, contratoId, periodo);
  await salvarBoletim(eng, medicaoId, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: "2", memoria: "Parte" }] });
  await atestarMedicao(fiscal, medicaoId);
  await aprovarMedicao(direcao, medicaoId);
});
afterAll(fecharPool);

describe("pagamento registrado no contrato, com a medição como vínculo opcional", () => {
  it("registra pagamento sem medição, sem nota fiscal e sem empenho, com mês de referência e comprovante", async () => {
    const pdf = Buffer.from("%PDF-1.4\n% comprovante\n");
    const r = await registrarPagamentoNoContrato(administrativo, {
      contratoId, data: hoje(), valor: "100,00", referencia: mesAtual, observacao: "Adiantamento para mobilização",
      anexos: [{ nome: "comprovante.pdf", conteudo: pdf }],
    });
    expect(r.pagoNoContrato).toBe("100.00");
    const { lancamentos } = await pagamentosDoContrato(financeiro, contratoId);
    expect(lancamentos).toHaveLength(1);
    expect(lancamentos[0]).toMatchObject({ medicaoId: null, referencia: mesAtual, empenho: null, notaFiscal: null, observacao: "Adiantamento para mobilização" });
    expect(lancamentos[0].anexos).toHaveLength(1);
    const f = await lerAnexoDoPagamento(financeiro, lancamentos[0].anexos[0].id);
    expect(f?.bytes.equals(pdf)).toBe(true);
    // A medição aprovada continua devida: o adiantamento não quita a medição sozinho.
    const m = await obterMedicao(financeiro, medicaoId);
    expect(m.pago).toBe("0.00");
  });

  it("quem não registra pagamentos não registra; quem vê medições consulta", async () => {
    await expect(registrarPagamentoNoContrato(fiscal, { contratoId, data: hoje(), valor: "10,00" })).rejects.toThrow(SemPermissao);
    await expect(estornarPagamento(eng, "00000000-0000-0000-0000-000000000000", { data: hoje(), motivo: "x" })).rejects.toThrow(SemPermissao);
    expect((await pagamentosDoContrato(fiscal, contratoId)).lancamentos.length).toBe(1);
  });

  it("paga a medição com nota fiscal nova no mesmo registro e respeita o líquido da medição", async () => {
    const m = await obterMedicao(financeiro, medicaoId);
    await expect(registrarPagamentoNoContrato(financeiro, { contratoId, medicaoId, data: hoje(), valor: br(Number(m.liquido) + 1) }))
      .rejects.toThrow(/passa do valor líquido/);
    await expect(registrarPagamentoNoContrato(financeiro, {
      contratoId, medicaoId, data: hoje(), valor: "50,00", nota: { numero: "NF 10", data: hoje(), valor: "1,00" },
    })).rejects.toThrow(/valor aprovado nela/);
    await registrarPagamentoNoContrato(financeiro, {
      contratoId, medicaoId, data: hoje(), valor: "50,00", empenho: "2026NE1", nota: { numero: "NF 10", data: hoje(), valor: br(Number(m.valorNota)) },
    });
    const depois = await obterMedicao(financeiro, medicaoId);
    expect(depois.pago).toBe("50.00");
    expect(depois.notas.map((x) => x.numero)).toEqual(["NF 10"]);
    await expect(registrarNotaFiscalNoContrato(financeiro, { contratoId, numero: "nf 10", data: hoje(), valor: "5,00" })).rejects.toThrow(/já está registrada/);
  });

  it("nota fiscal sem medição entra no faturado e pode ser quitada depois", async () => {
    const notaId = await registrarNotaFiscalNoContrato(financeiro, { contratoId, numero: "NF 11", data: hoje(), valor: "30,00" });
    const d = await dadosParaPagar(financeiro, contratoId);
    expect(d.notas.map((x) => x.id)).toContain(notaId);
    await registrarPagamentoNoContrato(financeiro, { contratoId, notaFiscalId: notaId, data: hoje(), valor: "30,00" });
    expect((await dadosParaPagar(financeiro, contratoId)).notas.map((x) => x.id)).not.toContain(notaId);
  });

  it("o total pago não passa do valor atual do contrato", async () => {
    const d = await dadosParaPagar(financeiro, contratoId);
    await expect(registrarPagamentoNoContrato(financeiro, { contratoId, data: hoje(), valor: br(Number(d.disponivel) + 0.01) }))
      .rejects.toThrow(/passa do valor atual do contrato/);
  });

  it("estorno corrige o pagamento sem apagar: valor negativo, motivo e só uma vez", async () => {
    const antes = await cincoSituacoes(financeiro, contratoId);
    const { lancamentos } = await pagamentosDoContrato(financeiro, contratoId);
    const adiantamento = lancamentos.find((x) => x.observacao === "Adiantamento para mobilização")!;
    await expect(estornarPagamento(financeiro, adiantamento.id, { data: hoje(), motivo: " " })).rejects.toThrow(/motivo/);
    await estornarPagamento(financeiro, adiantamento.id, { data: hoje(), motivo: "Valor lançado em duplicidade" });
    await expect(estornarPagamento(financeiro, adiantamento.id, { data: hoje(), motivo: "de novo" })).rejects.toThrow(/já foi estornado/);
    const depois = await pagamentosDoContrato(financeiro, contratoId);
    const estorno = depois.lancamentos.find((x) => x.estornoDe === adiantamento.id)!;
    expect(estorno.valor).toBe("-100.00");
    expect(depois.lancamentos.find((x) => x.id === adiantamento.id)!.estornado).toBe(true);
    await expect(estornarPagamento(financeiro, estorno.id, { data: hoje(), motivo: "x" })).rejects.toThrow(/já é um estorno/);
    const s = await cincoSituacoes(financeiro, contratoId);
    expect(Number(s.pago)).toBeCloseTo(Number(antes.pago) - 100, 2);
    // Pagamento não muda nem sai do banco.
    await expect(comContexto({ usuarioId: financeiro.id, orgaoId: financeiro.orgaoId }, (c) => c.query("delete from pagamento where id = $1", [adiantamento.id])))
      .rejects.toThrow();
    await expect(comContexto({ usuarioId: financeiro.id, orgaoId: financeiro.orgaoId }, (c) => c.query("update pagamento set valor = 1 where id = $1", [adiantamento.id])))
      .rejects.toThrow();
  });

  it("as cinco situações ficam separadas e batem com os registros", async () => {
    const s = await cincoSituacoes(financeiro, contratoId);
    const m = await obterMedicao(financeiro, medicaoId);
    expect(s.medido).toBe(m.bruto);
    expect(Number(s.aprovado)).toBeCloseTo(Number(m.valorNota), 2);
    expect(Number(s.faturado)).toBeCloseTo(Number(m.valorNota) + 30, 2);
    expect(Number(s.pago)).toBeCloseTo(50 + 30, 2);
    expect(s.pagoSemMedicao).toBe("30.00");
    expect(Number(s.devido)).toBeCloseTo(Number(m.liquido) - 50, 2);
    const k = await obterContrato(financeiro, contratoId);
    expect(Number(s.saldoAExecutar)).toBeCloseTo(Number(k.valorContratual) - Number(m.bruto), 2);
    // O contrato e o extrato usam o mesmo pago.
    expect(Number(k.pago)).toBeCloseTo(Number(s.pago), 2);
    const e = await extratoDoContrato(financeiro, contratoId);
    expect(e.aPagar).toBe(s.devido);
  });

  it("a página Pagamentos lista os pagamentos sem medição pela referência e soma no pago", async () => {
    const porData = await painelPagamentos(financeiro, { criterio: "pagamento", de: mesAtual, ate: mesAtual, contratoId });
    expect(porData.pagamentos.some((g) => g.medicaoId === null)).toBe(true);
    expect(Number(porData.totais.pago)).toBeCloseTo(80, 2);
    const porCompetencia = await painelPagamentos(financeiro, { contratoId });
    expect(Number(porCompetencia.totais.pagoSemMedicao)).toBeCloseTo(30, 2);
    expect(Number(porCompetencia.totais.pago)).toBeCloseTo(80, 2);
  });
});
