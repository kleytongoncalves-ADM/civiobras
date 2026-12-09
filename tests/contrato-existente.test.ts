import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContexto, fecharPool } from "../src/lib/db";
import { cadastrarContratoExistente, ligarContratoAObra, listarContratos, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { cincoSituacoes, registrarPagamentoNoContrato } from "../src/servicos/lancamentos";
import { aprovarMedicao, atestarMedicao, criarMedicao, hoje, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { cnpjDeTeste, dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, administrativo: Ator, financeiro: Ator, eng: Ator, fiscal: Ator, eng2: Ator;
let obraId: string, empresaId: string, orcamentoId: string;
const base = { regime: "preco_global" as const, dataAssinatura: "2026-02-10", vigenciaFim: "2027-02-10", objeto: "Serviço já contratado" };

beforeAll(async () => {
  const orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  administrativo = await novoUsuario(orgao, "administrativo");
  financeiro = await novoUsuario(orgao, "financeiro");
  eng = await novoUsuario(orgao, "engenheiro");
  eng2 = await novoUsuario(orgao, "engenheiro");
  fiscal = await novoUsuario(orgao, "fiscal");
  obraId = await criarObra(direcao, dadosObra());
  await vincular(direcao, obraId, eng.id, "responsavel_tecnico");
  await vincular(direcao, obraId, administrativo.id, "administrativo");
  empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Existente", cnpj: cnpjDeTeste(Date.now() % 9_000_000 + 77), tipo: "contratada" });
  orcamentoId = (await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: false })).orcamentoId;
});
afterAll(fecharPool);

describe("contrato já existente, registrado como foi assinado", () => {
  it("registra contrato sem obra e sem orçamento, pelo valor global, já vigente", async () => {
    const id = await cadastrarContratoExistente(administrativo, {
      ...base, tipo: "servico", acompanhamento: "global", empresaId, numero: "CE-01/2026", valor: "120.000,00",
      gestorNome: "Maria Souza", fiscalNome: "João Lima",
    });
    const k = await obterContrato(administrativo, id);
    expect(k).toMatchObject({ situacao: "vigente", origem: "cadastro", obraId: null, orcamentoId: null, tipo: "servico", acompanhamento: "global",
      valorInicial: "120000.00", gestorNome: "Maria Souza", fiscalNome: "João Lima" });
    expect(k.itens).toHaveLength(1);
    expect(k.itens[0]).toMatchObject({ unidade: "R$", quantidade: "120000.0000", precoUnitario: "1.00" });
    // Financeiro (perfil central) vê; engenheiro sem vínculo não vê contrato sem obra.
    expect((await listarContratos(financeiro)).some((x) => x.id === id)).toBe(true);
    expect((await listarContratos(eng2)).some((x) => x.id === id)).toBe(false);
  });

  it("registra por etapas e soma o valor das etapas", async () => {
    const id = await cadastrarContratoExistente(direcao, {
      ...base, tipo: "obra", acompanhamento: "etapas", empresaId, numero: "CE-02/2026", obraId,
      etapas: [{ nome: "Fundações", valor: "30.000,00" }, { nome: "Estrutura", valor: "45.500,50" }, { nome: "", valor: "" }],
    });
    const k = await obterContrato(direcao, id);
    expect(k.valorInicial).toBe("75500.50");
    expect(k.itens.map((i) => i.descricao)).toEqual(["Fundações", "Estrutura"]);
    expect(k.obraId).toBe(obraId);
  });

  it("copia os itens de um orçamento que não precisa estar aprovado, com desconto, e não trava o orçamento", async () => {
    const id = await cadastrarContratoExistente(direcao, {
      ...base, tipo: "obra", acompanhamento: "itens", empresaId, numero: "CE-03/2026", obraId, orcamentoId, desconto: "10",
    });
    const k = await obterContrato(direcao, id);
    expect(k.itens.length).toBeGreaterThan(0);
    expect(k.orcamentoId).toBe(orcamentoId);
    // Outro contrato registrado pode citar o mesmo orçamento (ex.: dois contratos da mesma obra).
    const outro = await cadastrarContratoExistente(direcao, {
      ...base, tipo: "fornecimento", acompanhamento: "global", empresaId, numero: "CE-04/2026", obraId, orcamentoId, valor: "5.000,00",
    });
    expect(outro).toBeTruthy();
    // A obra soma cada contrato uma vez.
    const daObra = await listarContratos(direcao, { obraId });
    expect(daObra.map((x) => x.numero).sort()).toEqual(["CE-02/2026", "CE-03/2026", "CE-04/2026"]);
  });

  it("recusa o que não fecha: sem valor, datas faltando, número repetido, orçamento de outra obra", async () => {
    await expect(cadastrarContratoExistente(direcao, { ...base, tipo: "obra", acompanhamento: "global", empresaId, numero: "CE-09" }))
      .rejects.toThrow(/valor do contrato/);
    await expect(cadastrarContratoExistente(direcao, { ...base, vigenciaFim: "", tipo: "obra", acompanhamento: "global", empresaId, numero: "CE-09", valor: "1,00" }))
      .rejects.toThrow(/fim da vigência/);
    await expect(cadastrarContratoExistente(direcao, { ...base, tipo: "obra", acompanhamento: "global", empresaId, numero: "CE-01/2026", valor: "1,00" }))
      .rejects.toThrow(/Já existe/);
    const outraObra = await criarObra(direcao, dadosObra());
    await expect(cadastrarContratoExistente(direcao, { ...base, tipo: "obra", acompanhamento: "itens", empresaId, numero: "CE-10", obraId: outraObra, orcamentoId }))
      .rejects.toThrow(/não é desta obra/);
  });

  it("mede em reais sobre o valor global, paga, e depois liga o contrato a uma obra uma única vez", async () => {
    const id = await cadastrarContratoExistente(direcao, {
      ...base, tipo: "servico", acompanhamento: "global", empresaId, numero: "CE-05/2026", valor: "10.000,00", fiscalId: fiscal.id,
    });
    const item = (await obterContrato(direcao, id)).itens[0];
    const periodo = { periodoInicio: "2026-03-01", periodoFim: "2026-03-31" };
    const m = await criarMedicao(direcao, id, periodo);
    await salvarBoletim(direcao, m, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: "2.500,00", memoria: "25% do serviço" }] });
    await atestarMedicao(fiscal, m);
    await aprovarMedicao(direcao, m);
    await registrarPagamentoNoContrato(financeiro, { contratoId: id, medicaoId: m, data: hoje(), valor: "2.500,00" });
    const s = await cincoSituacoes(direcao, id);
    expect(s).toMatchObject({ medido: "2500.00", aprovado: "2500.00", pago: "2500.00", devido: "0.00" });

    await ligarContratoAObra(direcao, id, obraId);
    expect((await obterContrato(direcao, id)).obraId).toBe(obraId);
    await expect(ligarContratoAObra(direcao, id, obraId)).rejects.toThrow(/já está ligado/);
    // A linha do tempo da obra registra a ligação.
    const ev = await comContexto({ usuarioId: direcao.id, orgaoId: direcao.orgaoId }, (c) =>
      c.query("select resumo from obra_evento where obra_id = $1 and registro_id = $2", [obraId, id]));
    expect(ev.rows.map((r) => r.resumo)).toContain("Contrato CE-05/2026 ligado a esta obra.");
  });
});
