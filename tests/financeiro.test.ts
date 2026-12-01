import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContexto, fecharPool } from "../src/lib/db";
import { buscaGeral, lerTermo } from "../src/servicos/busca-geral";
import { pendenciasDaObra } from "../src/servicos/pendencias-obra";
import { obterContrato } from "../src/servicos/contratos";
import {
  adicionarGlosa, adicionarRetencao, aprovarMedicao, atestarMedicao, criarMedicao, obterMedicao, registrarNotaFiscal, registrarPagamento, salvarBoletim,
} from "../src/servicos/medicoes";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { consultaDoRecorte, descreverRecorte, lerRecorte, painelPagamentos, registrarRecolhimento } from "../src/servicos/pagamentos";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, fiscal: Ator, financeiro: Ator, eng: Ator, outro: Ator;
let orgao: string, contratoId: string, medicaoId: string, obraId: string;
let m: Awaited<ReturnType<typeof obterMedicao>>;
const br = (v: number) => v.toFixed(2).replace(".", ",");
const n = (v: string) => Math.round(Number(v) * 100);

// Medição de outubro, aprovada em novembro, paga parte em novembro e o resto em dezembro; ISS recolhido em dezembro.
beforeAll(async () => {
  orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  financeiro = await novoUsuario(orgao, "financeiro");
  eng = await novoUsuario(orgao, "engenheiro");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  obraId = await criarObra(direcao, dadosObra({ ordemServicoNumero: "OS 9", ordemServicoData: "2026-03-02", artNumero: "ART 9" }));
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  await vincular(direcao, obraId, eng.id, "responsavel_tecnico");
  await vincular(direcao, obraId, financeiro.id, "financeiro");
  contratoId = (await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: true })).contratoId!;
  await mudarSituacao(direcao, obraId, "em_execucao", "OS 9");
  const periodo = { periodoInicio: "2026-10-01", periodoFim: "2026-10-31" };
  const item = (await obterContrato(direcao, contratoId)).itens[0];
  medicaoId = await criarMedicao(eng, contratoId, periodo);
  await salvarBoletim(eng, medicaoId, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: "6", memoria: "Pano A" }] });
  await atestarMedicao(fiscal, medicaoId);
  const bruto = Number((await obterMedicao(direcao, medicaoId)).bruto);
  await adicionarGlosa(direcao, medicaoId, { motivo: "Arremate pendente", valor: "10,00" });
  await adicionarRetencao(direcao, medicaoId, { tipo: "iss", base: br(bruto / 2), aliquota: "5" });
  await adicionarRetencao(direcao, medicaoId, { tipo: "caucao", base: br(bruto), aliquota: "5" });
  await aprovarMedicao(direcao, medicaoId);
  await comContexto({ usuarioId: null, orgaoId: orgao }, async (c) => {
    await c.query("alter table medicao disable trigger medicao_protegida");
    await c.query("update medicao set aprovada_em = '2026-11-05 10:00-03' where id = $1", [medicaoId]);
    await c.query("alter table medicao enable trigger medicao_protegida");
  });
  m = await obterMedicao(financeiro, medicaoId);
  await registrarNotaFiscal(financeiro, medicaoId, { numero: "NF-1010", data: "2026-11-06", valor: br(Number(m.valorNota)) });
  await registrarPagamento(financeiro, medicaoId, { data: "2026-11-20", valor: "100,00", empenho: "2026NE0101", ordemBancaria: "2026OB0101" });
  await registrarPagamento(financeiro, medicaoId, { data: "2026-12-01", valor: br(Number(m.liquido) - 100), empenho: "2026NE0101", ordemBancaria: "2026OB0202" });
  const iss = (await painelPagamentos(financeiro)).retencoes.find((r) => r.tipo === "iss")!;
  await registrarRecolhimento(financeiro, iss.id, { data: "2026-12-01", documento: "DAM 55" });
});
afterAll(fecharPool);

describe("financeiro por competência e por data do pagamento", () => {
  it("competência de outubro: tudo o que foi medido, glosado, retido e pago pelos serviços de outubro", async () => {
    const p = await painelPagamentos(financeiro, { de: "2026-10", ate: "2026-10" });
    const t = p.totais;
    expect(p.medicoes.map((x) => x.id)).toEqual([medicaoId]);
    expect([t.medido, t.glosado, t.retido, t.liquido]).toEqual([m.bruto, "10.00", m.retencao, m.liquido]);
    expect(n(t.aprovado)).toBe(n(m.bruto) + n(m.reajuste) - 1000);
    expect(n(t.aprovado) - n(t.retido)).toBe(n(t.liquido));
    expect(t.pago).toBe(m.liquido);
    expect([t.aPagar, t.medicoesAPagar]).toEqual(["0.00", 0]);
    expect(p.pagamentos.map((g) => g.data)).toEqual(["2026-12-01", "2026-11-20"]);
    const iss = p.retencoes.find((r) => r.tipo === "iss")!, caucao = p.retencoes.find((r) => r.tipo === "caucao")!;
    expect([t.recolhido, t.aRecolher, t.caucaoEmGarantia]).toEqual([iss.valor, "0.00", caucao.valor]);
    expect((await painelPagamentos(financeiro, { competencia: "2026-11" })).medicoes).toEqual([]);
  });

  it("data do pagamento: novembro pagou R$ 100,00, dezembro o resto e o recolhimento; a conta do saldo fecha", async () => {
    const out = await painelPagamentos(financeiro, { criterio: "pagamento", de: "2026-10", ate: "2026-10" });
    expect([out.totais.pago, out.totais.aPagar, out.totais.aRecolher, out.medicoes.length]).toEqual(["0.00", "0.00", "0.00", 0]);

    const nov = await painelPagamentos(financeiro, { criterio: "pagamento", de: "2026-11", ate: "2026-11" });
    const iss = nov.retencoes.find((r) => r.tipo === "iss")!;
    expect(nov.medicoes.map((x) => x.id)).toEqual([medicaoId]);
    expect(nov.pagamentos.map((g) => g.valor)).toEqual(["100.00"]);
    expect(nov.totais.pago).toBe("100.00");
    expect(nov.totais.aPagarInicio).toBe("0.00");
    expect(n(nov.totais.aPagar)).toBe(n(m.liquido) - 10000);
    expect(nov.aPagar[0].pago).toBe("100.00");
    expect([nov.totais.recolhido, nov.totais.aRecolher]).toEqual(["0.00", iss.valor]);
    expect(iss).toMatchObject({ recolhidaEm: "2026-12-01", noPeriodo: false });

    const dez = await painelPagamentos(financeiro, { criterio: "pagamento", de: "2026-12", ate: "2026-12" });
    expect(dez.medicoes).toEqual([]);
    expect(dez.totais.aPagarInicio).toBe(nov.totais.aPagar);
    expect(n(dez.totais.pago)).toBe(n(m.liquido) - 10000);
    expect([dez.totais.aPagar, dez.totais.recolhido, dez.totais.aRecolher]).toEqual(["0.00", iss.valor, "0.00"]);
    for (const x of [nov, dez]) expect(n(x.totais.aPagarInicio!) + n(x.totais.liquido) - n(x.totais.pago)).toBe(n(x.totais.aPagar));

    const tudo = await painelPagamentos(financeiro, { criterio: "pagamento", de: "2026-10", ate: "2026-12" });
    expect([tudo.totais.pago, tudo.totais.recolhido, tudo.totais.liquido]).toEqual([m.liquido, iss.valor, m.liquido]);
  });

  it("filtra por contrato e contratada, descreve o recorte e não mostra outro órgão", async () => {
    const p = await painelPagamentos(financeiro, { criterio: "pagamento", de: "2026-11", ate: "2026-11", contratoId });
    expect(p.opcoes.contratos.map((k) => k.id)).toEqual([contratoId]);
    expect(p.opcoes.meses).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(descreverRecorte(p)).toMatch(/^Pagamentos e recolhimentos nov\/2026 · contrato /);
    expect(consultaDoRecorte(p.recorte)).toBe(`criterio=pagamento&de=2026-11&ate=2026-11&contrato=${contratoId}`);
    expect(lerRecorte({ de: "2026-12", ate: "2026-10" })).toMatchObject({ de: "2026-10", ate: "2026-12", criterio: "competencia" });
    const vazio = await painelPagamentos(financeiro, { contratoId: "00000000-0000-0000-0000-000000000000" });
    expect([vazio.medicoes.length, vazio.pagamentos.length, vazio.retencoes.length]).toEqual([0, 0, 0]);
    expect((await painelPagamentos(outro)).medicoes).toEqual([]);
  });

  it("busca: cada palavra em qualquer ordem, medição pelo número e situação, empenho e ordem bancária", async () => {
    expect(lerTermo("Medição nº 03 aprovada")).toMatchObject({ numeroMedicao: 3, palavras: ["medicao", "aprovada"] });
    const r = await buscaGeral(financeiro, "Medição 01 aprovada");
    expect(r.medicoes.map((x) => x.id)).toEqual([medicaoId]);
    expect(r.direto).toBe(`/medicoes/${medicaoId}`);
    expect((await buscaGeral(financeiro, "paga medição 1")).direto).toBe(`/medicoes/${medicaoId}`);
    const nada = await buscaGeral(financeiro, "medição 02");
    expect([nada.medicoes.length, nada.direto]).toEqual([0, null]);
    expect((await buscaGeral(financeiro, "medição 01 em elaboração")).medicoes).toEqual([]);
    const ob = await buscaGeral(financeiro, "ordem bancária 2026ob0202");
    expect(ob.medicoes[0].linha).toMatch(/ordem bancária 2026OB0202/);
    expect(ob.direto).toBeNull();
    expect((await buscaGeral(financeiro, "2026NE0101 empenho")).medicoes.map((x) => x.id)).toEqual([medicaoId]);
    expect((await buscaGeral(outro, "Medição 01 aprovada")).medicoes).toEqual([]);
  });

  it("pendência de documento abre o formulário com a exigência já escolhida", async () => {
    const p = await pendenciasDaObra(direcao, obraId);
    const art = p.documentos?.find((x) => x.texto.startsWith("ART ou RRT de execução"));
    expect(art).toMatchObject({ acao: "Anexar", href: `/obras/${obraId}/documentos?exigencia=art_execucao#enviar`, grave: true });
    const vendo = await pendenciasDaObra(fiscal, obraId);
    expect(vendo.documentos?.find((x) => x.texto.startsWith("ART ou RRT de execução"))?.acao).toMatch(/Anexar|Ver/);
  });
});
