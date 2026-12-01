import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContexto, fecharPool } from "../src/lib/db";
import { adicionarGarantia, obterContrato } from "../src/servicos/contratos";
import { encerramentoDaObra, encerrarContrato, liberarGarantia, situacaoDoEncerramento } from "../src/servicos/encerramento";
import {
  adicionarRetencao, aprovarMedicao, atestarMedicao, criarMedicao, hoje, obterMedicao, registrarNotaFiscal, registrarPagamento, salvarBoletim,
} from "../src/servicos/medicoes";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { painelPagamentos, registrarRecolhimento } from "../src/servicos/pagamentos";
import { pendenciasDaObra } from "../src/servicos/pendencias-obra";
import { tarefasDaObra } from "../src/servicos/tarefas-obra";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, fiscal: Ator, financeiro: Ator, eng: Ator, gestor: Ator, outro: Ator;
let orgao: string, obraId: string, contratoId: string, medicaoId: string;
const br = (v: number) => v.toFixed(2).replace(".", ",");
const chaves = async (a: Ator) => (await tarefasDaObra(a, obraId)).todas.map((t) => t.chave.split(":").slice(0, 1).concat(t.chave.split(":").slice(-1)).join(":"));
const passo = async (chave: string) => (await encerramentoDaObra(direcao, obraId)).passos.find((p) => p.chave === chave);

// Contrato de 10 m² todo medido na medição 01 (ISS e caução retidos), com seguro-garantia.
beforeAll(async () => {
  orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  financeiro = await novoUsuario(orgao, "financeiro");
  eng = await novoUsuario(orgao, "engenheiro");
  gestor = await novoUsuario(orgao, "gestor_contrato");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  obraId = await criarObra(direcao, dadosObra({ ordemServicoNumero: "OS 7", ordemServicoData: "2026-03-02", artNumero: "ART 7" }));
  for (const [u, p] of [[fiscal, "fiscal"], [eng, "responsavel_tecnico"], [financeiro, "financeiro"], [gestor, "gestor_contrato"]] as const) await vincular(direcao, obraId, u.id, p);
  contratoId = (await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: true })).contratoId!;
  await adicionarGarantia(direcao, contratoId, { modalidade: "seguro_garantia", valor: "500,00", documento: "Apólice 77", inicio: "2026-03-01", vencimento: "2027-05-31" });
  await mudarSituacao(direcao, obraId, "em_execucao", "OS 7");
  const periodo = { periodoInicio: "2026-10-01", periodoFim: "2026-10-31" };
  const item = (await obterContrato(direcao, contratoId)).itens[0];
  medicaoId = await criarMedicao(eng, contratoId, periodo);
  await salvarBoletim(eng, medicaoId, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: item.quantidade, memoria: "Tudo" }] });
  await atestarMedicao(fiscal, medicaoId);
  const bruto = Number((await obterMedicao(direcao, medicaoId)).bruto);
  await adicionarRetencao(direcao, medicaoId, { tipo: "iss", base: br(bruto / 2), aliquota: "5" });
  await adicionarRetencao(direcao, medicaoId, { tipo: "caucao", base: br(bruto), aliquota: "5" });
  await aprovarMedicao(direcao, medicaoId);
});
afterAll(fecharPool);

describe("do fim da execução ao encerramento do contrato", () => {
  it("tudo medido: pede a conclusão da obra e não pede nova medição", async () => {
    const t = await chaves(direcao);
    expect(t).toContain("obra:concluir");
    expect(t.some((c) => c === "medicao:abrir")).toBe(false);
    const e = await encerramentoDaObra(direcao, obraId);
    expect(e.mostrar).toBe(true);
    expect((await passo("medido"))?.ok).toBe(true);
    expect((await passo("conclusao"))?.ok).toBe(false);
    expect((await passo("pagamentos"))?.detalhe).toMatch(/a pagar em 1 medição/);
    await expect(encerramentoDaObra(outro, obraId)).rejects.toThrow();
  });

  it("conclusão e recebimentos, cada um com o seu termo e a próxima tarefa", async () => {
    await mudarSituacao(direcao, obraId, "concluida", "Termo de conclusão 01/2026");
    expect(await chaves(gestor)).toContain("obra:recebimento-provisorio");
    await mudarSituacao(gestor, obraId, "recebida_provisoriamente", "Termo de recebimento provisório 01/2026");
    const prov = await passo("provisorio");
    expect(prov).toMatchObject({ ok: false, detalhe: expect.stringMatching(/Termo de recebimento provisório 01\/2026 em .* · falta anexar o termo/) });
    expect(prov?.href).toContain("categoria=termo&tipo=Termo%20de%20recebimento%20provis%C3%B3rio#enviar");
    expect(await chaves(direcao)).toContain("obra:recebimento-definitivo");
    await expect(encerrarContrato(direcao, contratoId, { data: hoje(), documento: "TE 1" })).rejects.toThrow(/recebimento definitivo/);
    await mudarSituacao(direcao, obraId, "recebida_definitivamente", "Termo de recebimento definitivo 01/2026");
  });

  it("o termo de encerramento espera o pagamento e o recolhimento dos tributos", async () => {
    expect((await situacaoDoEncerramento(direcao, contratoId)).impedimentos).toEqual([
      { texto: "Há medição aprovada com saldo a pagar.", href: `/pagamentos?contrato=${contratoId}#a-pagar` },
      { texto: "Há tributo retido sem recolhimento registrado.", href: `/pagamentos?contrato=${contratoId}#retencoes` },
    ]);
    expect(await chaves(direcao)).not.toContain("contrato:encerrar");
    await expect(encerrarContrato(direcao, contratoId, { data: hoje(), documento: "TE 1" })).rejects.toThrow(/saldo a pagar/);
    const m = await obterMedicao(financeiro, medicaoId);
    await registrarNotaFiscal(financeiro, medicaoId, { numero: "NF-77", data: hoje(), valor: br(Number(m.valorNota)) });
    await registrarPagamento(financeiro, medicaoId, { data: hoje(), valor: br(Number(m.liquido)), empenho: "2026NE0077", ordemBancaria: "2026OB0077" });
    await expect(encerrarContrato(direcao, contratoId, { data: hoje(), documento: "TE 1" })).rejects.toThrow(/tributo retido/);
    const iss = (await painelPagamentos(financeiro, { contratoId })).retencoes.find((r) => r.tipo === "iss")!;
    await registrarRecolhimento(financeiro, iss.id, { data: hoje(), documento: "DAM 77" });
    expect((await situacaoDoEncerramento(direcao, contratoId)).impedimentos).toEqual([]);
    const t = await chaves(gestor);
    expect(t).toEqual(expect.arrayContaining(["contrato:encerrar", "caucao:" + contratoId, "garantia:" + contratoId]));
  });

  it("o contrato só passa a encerrado com o termo gravado", async () => {
    await expect(comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) => c.query("update contrato set situacao = 'encerrado' where id = $1", [contratoId])))
      .rejects.toThrow(/termo de encerramento/);
    await expect(encerrarContrato(financeiro, contratoId, { data: hoje(), documento: "TE 1" })).rejects.toThrow();
    await expect(encerrarContrato(direcao, contratoId, { data: "2099-01-01", documento: "TE 1" })).rejects.toThrow(/futura/);
    await expect(encerrarContrato(direcao, contratoId, { data: hoje(), documento: " " })).rejects.toThrow(/termo/);
  });

  it("encerra, registra no contrato e deixa caução e garantia como tarefa até a liberação", async () => {
    await encerrarContrato(gestor, contratoId, { data: hoje(), documento: "Termo de encerramento 01/2026", observacao: "Sem pendências" });
    const k = await obterContrato(direcao, contratoId);
    expect(k.situacao).toBe("encerrado");
    const s = await situacaoDoEncerramento(direcao, contratoId);
    expect(s.termo).toMatchObject({ documento: "Termo de encerramento 01/2026", observacao: "Sem pendências", data: hoje() });
    await expect(encerrarContrato(gestor, contratoId, { data: hoje(), documento: "TE 2" })).rejects.toThrow();
    expect((await passo("contrato"))).toMatchObject({ ok: true, detalhe: expect.stringMatching(/^Termo de encerramento 01\/2026 em /) });
    expect(await chaves(gestor)).toEqual(expect.arrayContaining(["caucao:" + contratoId, "garantia:" + contratoId]));

    const g = k.garantias[0];
    await expect(liberarGarantia(financeiro, g.id, { data: hoje(), documento: "Ofício 9" })).rejects.toThrow();
    await expect(liberarGarantia(direcao, g.id, { data: "2026-02-01", documento: "Ofício 9" })).rejects.toThrow(/anterior ao início/);
    await liberarGarantia(gestor, g.id, { data: hoje(), documento: "Ofício 9" });
    await expect(liberarGarantia(direcao, g.id, { data: hoje(), documento: "Ofício 10" })).rejects.toThrow(/já foi registrada/);
    expect((await obterContrato(direcao, contratoId)).garantias[0]).toMatchObject({ liberadaEm: hoje(), liberacaoDocumento: "Ofício 9" });
    await expect(comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) => c.query("update garantia set valor = 1 where id = $1", [g.id]))).rejects.toThrow(/não pode ser alterada/);

    const caucao = (await painelPagamentos(financeiro, { contratoId })).retencoes.find((r) => r.tipo === "caucao")!;
    await registrarRecolhimento(financeiro, caucao.id, { data: hoje(), documento: "Devolução 1" });
    expect(await chaves(direcao)).toEqual([]);
    expect((await pendenciasDaObra(direcao, obraId)).contrato ?? []).toEqual([]);
    const e = await encerramentoDaObra(direcao, obraId);
    expect(e.passos.filter((p) => !p.ok).map((p) => p.chave)).toEqual(["provisorio", "definitivo", "art"]);
  });
});
