import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool } from "../src/lib/db";
import { assinarAditivo, criarAditivo, salvarAditivo } from "../src/servicos/aditivos";
import { buscaGeral } from "../src/servicos/busca-geral";
import { obterContrato } from "../src/servicos/contratos";
import { repartirDias } from "../src/servicos/cronogramas";
import {
  adicionarRetencao, aprovarMedicao, atestarMedicao, criarMedicao, hoje, listarMedicoes, obterMedicao, registrarNotaFiscal, registrarPagamento, salvarBoletim,
} from "../src/servicos/medicoes";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { painelPagamentos, registrarRecolhimento } from "../src/servicos/pagamentos";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, fiscal: Ator, gestor: Ator, financeiro: Ator, eng: Ator;
let contratoId: string, medicaoId: string, obraId: string;
const br = (v: number) => v.toFixed(2).replace(".", ",");

beforeAll(async () => {
  const orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  gestor = await novoUsuario(orgao, "gestor_contrato");
  financeiro = await novoUsuario(orgao, "financeiro");
  eng = await novoUsuario(orgao, "engenheiro");
  obraId = await criarObra(direcao, dadosObra({ ordemServicoNumero: "OS 1", ordemServicoData: "2026-03-02", artNumero: "ART 1" }));
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  await vincular(direcao, obraId, eng.id, "responsavel_tecnico");
  await vincular(direcao, obraId, financeiro.id, "financeiro");
  await vincular(direcao, obraId, gestor.id, "gestor_contrato");
  const base = await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: true });
  contratoId = base.contratoId!;
  await mudarSituacao(direcao, obraId, "em_execucao", "OS 1");
  const periodo = { periodoInicio: "2026-03-02", periodoFim: "2026-03-31" };
  const item = (await obterContrato(direcao, contratoId)).itens[0];
  medicaoId = await criarMedicao(eng, contratoId, periodo);
  await salvarBoletim(eng, medicaoId, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: "5", memoria: "Metade" }] });
  await atestarMedicao(fiscal, medicaoId);
  const bruto = Number((await obterMedicao(direcao, medicaoId)).bruto);
  await adicionarRetencao(direcao, medicaoId, { tipo: "iss", base: br(bruto / 2), aliquota: "5" });
  await adicionarRetencao(direcao, medicaoId, { tipo: "caucao", base: br(bruto), aliquota: "5" });
  await aprovarMedicao(direcao, medicaoId);
});
afterAll(fecharPool);

describe("pagamentos", () => {
  it("separa a pagar, pago, retido, a recolher e caução, com os mesmos filtros nos quadros e nas listas", async () => {
    const m = await obterMedicao(financeiro, medicaoId);
    let p = await painelPagamentos(financeiro);
    expect(p.totais.aPagar).toBe(m.liquido);
    expect(p.totais.pago).toBe("0.00");
    expect(p.totais.retido).toBe(m.retencao);
    const iss = p.retencoes.find((r) => r.tipo === "iss")!, caucao = p.retencoes.find((r) => r.tipo === "caucao")!;
    expect(p.totais.aRecolher).toBe(iss.valor);
    expect(p.totais.caucaoEmGarantia).toBe(caucao.valor);
    expect(p.opcoes.competencias).toEqual(["2026-03"]);

    await registrarNotaFiscal(financeiro, medicaoId, { numero: "NF-7788", data: hoje(), valor: br(Number(m.valorNota)) });
    await registrarPagamento(financeiro, medicaoId, { data: hoje(), valor: "100,00", empenho: "2026NE4455" });
    p = await painelPagamentos(financeiro, { competencia: "2026-03", obraId });
    expect(p.totais.pago).toBe("100.00");
    expect(Number(p.totais.aPagar)).toBeCloseTo(Number(m.liquido) - 100, 2);
    expect((await painelPagamentos(financeiro, { competencia: "2026-04" })).medicoes).toEqual([]);

    await expect(registrarRecolhimento(fiscal, iss.id, { data: hoje(), documento: "DAM 1" })).rejects.toThrow(SemPermissao);
    await expect(registrarRecolhimento(financeiro, iss.id, { data: "2099-01-01", documento: "DAM 1" })).rejects.toThrow(/futura/);
    await registrarRecolhimento(financeiro, iss.id, { data: hoje(), documento: "DAM 1" });
    await expect(registrarRecolhimento(financeiro, iss.id, { data: hoje(), documento: "DAM 2" })).rejects.toThrow(/já tem recolhimento/);
    p = await painelPagamentos(financeiro);
    expect(p.totais.aRecolher).toBe("0.00");
    expect(p.totais.recolhido).toBe(iss.valor);
    expect(p.totais.caucaoEmGarantia).toBe(caucao.valor);
  });

  it("a busca acha a medição pela nota fiscal e pelo empenho e avisa quando há mais resultados", async () => {
    expect((await buscaGeral(financeiro, "nf-7788")).medicoes.map((x) => x.id)).toEqual([medicaoId]);
    const r = await buscaGeral(financeiro, "2026NE4455");
    expect(r.medicoes[0].linha).toMatch(/empenho 2026NE4455/);
    expect(r.mais).toEqual([]);
  });

  it("recusa gravar o boletim por cima do que outra pessoa salvou", async () => {
    const periodo = { periodoInicio: "2026-04-01", periodoFim: "2026-04-30" };
    const id = await criarMedicao(eng, contratoId, periodo);
    const item = (await obterContrato(direcao, contratoId)).itens[0];
    const aberta = await obterMedicao(eng, id);
    await salvarBoletim(eng, id, { ...periodo, versao: aberta.versao, linhas: [{ itemServicoId: item.id, quantidade: "1", memoria: "A" }] });
    await expect(salvarBoletim(fiscal, id, { ...periodo, versao: aberta.versao, linhas: [{ itemServicoId: item.id, quantidade: "2", memoria: "B" }] }))
      .rejects.toThrow(/Outra pessoa salvou/);
    const nova = await obterMedicao(eng, id);
    await salvarBoletim(fiscal, id, { ...periodo, versao: nova.versao, linhas: [{ itemServicoId: item.id, quantidade: "2", memoria: "B" }] });
  });

  it("aditivo com data de eficácia só libera medição cujo período termina a partir dela", async () => {
    const item = (await obterContrato(direcao, contratoId)).itens[0];
    const d = { objeto: "Acréscimo", justificativa: "Trecho adicional pedido pela fiscalização" };
    const ad = await criarAditivo(direcao, contratoId, d);
    await salvarAditivo(direcao, ad, { ...d, linhas: [{ itemServicoId: item.id, variacao: "2" }] });
    await expect(assinarAditivo(direcao, ad, "2026-04-10", "2026-04-01")).rejects.toThrow(/anterior à assinatura/);
    await assinarAditivo(direcao, ad, "2026-04-10", "2026-06-01");
    const abril = await obterMedicao(eng, (await listarMedicoes(eng, { contratoId })).find((x) => x.numero === 2)!.id);
    expect(abril.linhas.find((l) => l.itemServicoId === item.id)!.contratado).toBe("10.0000");
    await expect(salvarBoletim(eng, abril.id, { periodoInicio: "2026-04-01", periodoFim: "2026-04-30", linhas: [{ itemServicoId: item.id, quantidade: "6", memoria: "x" }] }))
      .rejects.toThrow(/passa da contratada/);
    await salvarBoletim(eng, abril.id, { periodoInicio: "2026-04-01", periodoFim: "2026-06-30", linhas: [{ itemServicoId: item.id, quantidade: "6", memoria: "x" }] });
  });
});

describe("cronograma", () => {
  it("reparte os dias na proporção do valor, com pelo menos um dia por atividade e soma exata", () => {
    expect(repartirDias(10, [1, 1])).toEqual([5, 5]);
    expect(repartirDias(10, [9, 1, 0])).toEqual([7, 2, 1]);
    expect(repartirDias(2, [5, 5, 5])).toEqual([1, 1, 1]);
    expect(repartirDias(360, Array.from({ length: 353 }, (_, i) => i + 1)).reduce((s, x) => s + x, 0)).toBe(360);
  });
});
