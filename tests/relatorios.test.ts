import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool } from "../src/lib/db";
import { cadastrarContratoExistente, salvarEmpresa } from "../src/servicos/contratos";
import { registrarPagamentoNoContrato } from "../src/servicos/lancamentos";
import { criarObra, type Ator } from "../src/servicos/obras";
import { relatorios } from "../src/servicos/relatorios";
import { cnpjDeTeste, dadosObra, novoOrgao, novoUsuario } from "./apoio";

let direcao: Ator, eng: Ator;
let obraId: string, emp1: string, emp2: string;
const base = { regime: "preco_global" as const, dataAssinatura: "2026-02-10", vigenciaFim: "2027-02-10", objeto: "Contrato registrado", tipo: "obra" as const, acompanhamento: "global" as const };

beforeAll(async () => {
  const orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  eng = await novoUsuario(orgao, "engenheiro");
  obraId = await criarObra(direcao, dadosObra());
  emp1 = await salvarEmpresa(direcao, { razaoSocial: "Construtora Um", cnpj: cnpjDeTeste(Date.now() % 9_000_000 + 11), tipo: "contratada" });
  emp2 = await salvarEmpresa(direcao, { razaoSocial: "Projetos Dois", cnpj: cnpjDeTeste(Date.now() % 9_000_000 + 22), tipo: "contratada" });
  const k1 = await cadastrarContratoExistente(direcao, { ...base, empresaId: emp1, numero: "R-01", obraId, valor: "100.000,00" });
  await cadastrarContratoExistente(direcao, { ...base, tipo: "projeto", empresaId: emp2, numero: "R-02", obraId, valor: "20.000,00" });
  await cadastrarContratoExistente(direcao, { ...base, tipo: "servico", empresaId: emp1, numero: "R-03", valor: "5.000,00" });
  await registrarPagamentoNoContrato(direcao, { contratoId: k1, data: "2026-03-05", valor: "10.000,00", referencia: "2026-03", observacao: "Adiantamento" });
});
afterAll(fecharPool);

describe("relatórios gerenciais", () => {
  it("soma cada contrato uma vez, por obra, por empresa e no total", async () => {
    const r = await relatorios(direcao);
    expect(r.total.contratos).toBe(3);
    expect(r.total.contratado).toBe("125000.00");
    expect(r.total.pago).toBe("10000.00");
    const obra = r.obras.find((o) => o.obraId === obraId)!;
    expect(obra).toMatchObject({ contratos: 2, contratado: "120000.00", pago: "10000.00" });
    expect(r.obras.find((o) => o.obraId === null)).toMatchObject({ nome: "Contratos sem obra", contratos: 1, contratado: "5000.00" });
    expect(r.empresas.find((e) => e.empresaId === emp1)).toMatchObject({ contratos: 2, contratado: "105000.00" });
    expect(r.meses).toEqual([{ mes: "2026-03", medido: "0.00", pago: "10000.00", medidoAcumulado: "0.00", pagoAcumulado: "10000.00" }]);
  });

  it("filtra por obra e por empresa", async () => {
    expect((await relatorios(direcao, { obraId })).total.contratado).toBe("120000.00");
    expect((await relatorios(direcao, { empresaId: emp2 })).total.contratado).toBe("20000.00");
  });

  it("respeita o acesso: engenheiro sem vínculo não vê os contratos", async () => {
    expect((await relatorios(eng)).total.contratos).toBe(0);
  });
});
