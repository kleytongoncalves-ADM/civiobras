import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool } from "../src/lib/db";
import { perfilDaEmpresa, salvarPerfilDaEmpresa, vocabulario } from "../src/servicos/empresa";
import { dadosParaPagar } from "../src/servicos/lancamentos";
import { cadastrarContratoExistente, salvarEmpresa } from "../src/servicos/contratos";
import { criarObra, mudarSituacao, type Ator } from "../src/servicos/obras";
import { pendenciasDaObra } from "../src/servicos/pendencias-obra";
import { cnpjDeTeste, dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, eng: Ator, fiscal: Ator;
let publicoDir: Ator, publicoFiscal: Ator;

beforeAll(async () => {
  const orgao = await novoOrgao("Construtora privada de teste");
  direcao = await novoUsuario(orgao, "direcao");
  eng = await novoUsuario(orgao, "engenheiro");
  fiscal = await novoUsuario(orgao, "fiscal");
  const outro = await novoOrgao("Prefeitura de teste");
  publicoDir = await novoUsuario(outro, "direcao");
  publicoFiscal = await novoUsuario(outro, "fiscal");
});
afterAll(fecharPool);

describe("perfil da empresa", () => {
  it("começa público e contratante; só direção ou administrador muda", async () => {
    expect(await perfilDaEmpresa(direcao)).toEqual({ setor: "publico", papel: "contratante" });
    await expect(salvarPerfilDaEmpresa(eng, { setor: "privado", papel: "executora" })).rejects.toThrow();
    await expect(salvarPerfilDaEmpresa(direcao, { setor: "outro", papel: "executora" })).rejects.toThrow(/setor/);
    await salvarPerfilDaEmpresa(direcao, { setor: "privado", papel: "executora" });
    expect(await perfilDaEmpresa(eng)).toEqual({ setor: "privado", papel: "executora" });
    expect(vocabulario({ papel: "executora" })).toMatchObject({ pagamentos: "Recebimentos", registrarPagamento: "Registrar recebimento" });
  });

  it("no setor privado a obra inicia sem ordem de serviço, ART e fiscal, e as pendências não cobram isso", async () => {
    const id = await criarObra(direcao, dadosObra({ formaExecucao: "direta" }));
    await prepararExecucao(direcao, id, { fiscalId: fiscal.id, contratada: false });
    await mudarSituacao(direcao, id, "em_execucao", "Início combinado com o cliente");
    const p = await pendenciasDaObra(direcao, id);
    const textos = Object.values(p).flat().map((x) => x!.texto).join(" | ");
    expect(textos).not.toMatch(/fiscal|ordem de serviço|processo administrativo/);
    expect(textos).toMatch(/ART ou RRT/);
  });

  it("no setor público continua exigindo ordem de serviço, ART e fiscal", async () => {
    const id = await criarObra(publicoDir, dadosObra({ formaExecucao: "direta" }));
    await prepararExecucao(publicoDir, id, { fiscalId: publicoFiscal.id, contratada: false });
    await expect(mudarSituacao(publicoDir, id, "em_execucao", "OS")).rejects.toThrow(/ordem de serviço/);
  });

  it("o formulário de pagamento esconde o empenho no privado e fala em recebimento na executora", async () => {
    const empresaId = await salvarEmpresa(direcao, { razaoSocial: "Cliente Privado", cnpj: cnpjDeTeste(Date.now() % 9_000_000 + 55), tipo: "contratada" });
    const k = await cadastrarContratoExistente(direcao, { regime: "preco_global", tipo: "obra", acompanhamento: "global", empresaId, numero: "PV-01",
      objeto: "Obra para cliente", valor: "50.000,00", dataAssinatura: "2026-02-01", vigenciaFim: "2027-02-01" });
    const d = await dadosParaPagar(direcao, k);
    expect(d).toMatchObject({ publico: false, executora: true });
    expect(d.contrato.obra).toBe("Sem obra");
  });
});
