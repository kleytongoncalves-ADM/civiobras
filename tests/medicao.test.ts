import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { criarCronograma, gravarLinhaBase, obterCronograma } from "../src/servicos/cronogramas";
import {
  adicionarGlosa, adicionarRetencao, aprovarMedicao, atestarMedicao, cancelarMedicao, criarMedicao, devolverMedicao, extratoDoContrato,
  listarMedicoes, obterMedicao, registrarNotaFiscal, registrarPagamento, removerGlosa, salvarBoletim,
} from "../src/servicos/medicoes";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { SemPermissao } from "../src/servicos/permissoes";
import { buscarComposicoes } from "../src/servicos/precos";
import { enviarFoto, excluirFotoDaMedicao, fotosDaMedicao, lerFoto } from "../src/servicos/campo";
import { painelGerencial } from "../src/servicos/gerencial";
import { pastaDaMedicao, pastaDoContrato } from "../src/servicos/pastas-execucao";
import { simularPosicao } from "../src/servicos/posicoes";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

let orgao: string, eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, financeiro: Ator, outro: Ator;
let nd: string, empresaId: string;

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const { gravarCargaSinapi } = await import("../src/servicos/importador-sinapi");
    const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
    nd = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  orgao = await novoOrgao();
  eng = await novoUsuario(orgao, "engenheiro");
  direcao = await novoUsuario(orgao, "direcao");
  gestor = await novoUsuario(orgao, "gestor_contrato");
  fiscal = await novoUsuario(orgao, "fiscal");
  financeiro = await novoUsuario(orgao, "financeiro");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Medição Ltda", cnpj: "11.444.777/0001-61", tipo: "contratada" });
});
afterAll(fecharPool);

let seq = 0;
/** Contrato vigente com alvenaria 20 m² (R$ 87,33/m²) e chapisco 40 m², e cronograma com linha de base. */
async function contratoComLinhaBase() {
  const obraId = await criarObra(eng, dadosObra());
  await vincular(direcao, obraId, gestor.id, "gestor_contrato");
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  await vincular(direcao, obraId, financeiro.id, "financeiro");
  const orc = await criarOrcamento(eng, { obraId, nome: "Muro", tabelaId: nd });
  const etapa = await adicionarEtapa(eng, orc, "Alvenaria");
  const comp = async (busca: string) => (await buscarComposicoes(eng, { tabelaId: nd, busca }))[0];
  await adicionarComposicao(eng, orc, (await comp("alvenaria")).id, { etapaId: etapa, quantidade: "20" });
  await adicionarComposicao(eng, orc, (await comp("chapisco")).id, { etapaId: etapa, quantidade: "40" });
  await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
  await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: { [etapa]: { 1: "100" } } });
  await aprovarOrcamento(eng, orc);
  const contratoId = await criarContrato(gestor, {
    orcamentoId: orc, empresaId, numero: `MD-${Date.now()}-${++seq}`, objeto: "Muro", regime: "preco_unitario", natureza: "obra_nova",
    dataAssinatura: "2026-11-02", dataOrdemServico: "2026-11-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", gestorId: gestor.id, fiscalId: fiscal.id,
  });
  await assinarContrato(gestor, contratoId);
  const cid = await criarCronograma(eng, contratoId, { inicio: "2026-11-02", calendario: "corridos" });
  await gravarLinhaBase(eng, cid);
  const k = await obterContrato(gestor, contratoId);
  return { obraId, contratoId, cronogramaId: cid, alvenaria: k.itens[0], chapisco: k.itens[1] };
}

const periodo = { periodoInicio: "2026-11-02", periodoFim: "2026-11-15" };

describe("medição", () => {
  it("segue o fluxo elaborar, atestar e aprovar, baixa o saldo e leva o avanço ao cronograma", async () => {
    const { contratoId, cronogramaId, alvenaria, chapisco } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, id, { ...periodo, linhas: [
      { itemServicoId: alvenaria.id, quantidade: "8", memoria: "Pano A: 4,00 x 2,00", local: "Divisa norte" },
      { itemServicoId: chapisco.id, quantidade: "", memoria: "" },
    ] });
    let m = await obterMedicao(eng, id);
    expect(m.linhas.find((l) => l.itemServicoId === alvenaria.id)!.local).toBe("Divisa norte");
    expect(m.numero).toBe(1);
    expect(m.bruto).toBe("698.64");
    expect(m.linhas[0]).toMatchObject({ nesta: "8.0000", acumulado: "8.0000", saldo: "12.0000", pctAcumulado: 40 });
    expect(m.pendencias).toEqual([]);

    await expect(atestarMedicao(eng, id)).rejects.toThrow(SemPermissao);
    await expect(aprovarMedicao(gestor, id)).rejects.toThrow(/atestada/);
    await atestarMedicao(fiscal, id, "Conferido em campo");
    await expect(salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "9", memoria: "x" }] })).rejects.toThrow(/elaboração/);
    await expect(aprovarMedicao(fiscal, id)).rejects.toThrow(SemPermissao);
    await aprovarMedicao(gestor, id);

    m = await obterMedicao(eng, id);
    expect(m.situacao).toBe("aprovada");
    expect(m.valorBruto).toBe("698.64");
    expect(m.tramites.map((t) => t.acao)).toEqual(["elaborada", "atestada", "aprovada"]);
    const k = await obterContrato(gestor, contratoId);
    expect(k.medido).toBe("698.64");
    expect(Number(k.saldo)).toBeCloseTo(Number(k.valorInicial) - 698.64, 2);

    const c = await obterCronograma(eng, cronogramaId);
    const at = c.atividades.find((a) => a.itemServicoId === alvenaria.id)!;
    expect(at.avancoAtual).toBe(40);
    expect(at.avancos.at(-1)).toMatchObject({ origem: "medicao" });

    await expect(comContexto({ usuarioId: eng.id, orgaoId: orgao }, (x) => x.query("update item_medido set quantidade = 1 where medicao_id = $1", [id])))
      .rejects.toThrow(/elaboração/);
    await expect(comContexto({ usuarioId: eng.id, orgaoId: orgao }, (x) => x.query("update medicao set observacao = 'x' where id = $1", [id])))
      .rejects.toThrow(/ajuste/);
    await expect(cancelarMedicao(gestor, id, "erro")).rejects.toThrow(/ajuste/);
  });

  it("não deixa passar da quantidade contratada, exige memória e não sobrepõe períodos", async () => {
    const { contratoId, alvenaria } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await expect(salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "21", memoria: "x" }] })).rejects.toThrow(/passa da contratada/);
    await expect(salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "5", memoria: " " }] })).rejects.toThrow(/memória/);
    await expect(salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "-1", memoria: "x" }] })).rejects.toThrow(/negativa/);
    await expect(criarMedicao(eng, contratoId, { periodoInicio: "2026-11-16", periodoFim: "2026-11-20" })).rejects.toThrow(/andamento/);
    await expect(atestarMedicao(fiscal, id)).rejects.toThrow(/sem itens/);

    await salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "15", memoria: "Panos A a C" }] });
    await atestarMedicao(fiscal, id);
    await aprovarMedicao(gestor, id);
    await expect(criarMedicao(eng, contratoId, { periodoInicio: "2026-11-10", periodoFim: "2026-11-20" })).rejects.toThrow(/sobrepõe/);
    const id2 = await criarMedicao(eng, contratoId, { periodoInicio: "2026-11-16", periodoFim: "2026-11-20" });
    expect((await obterMedicao(eng, id2)).linhas[0]).toMatchObject({ anterior: "15.0000", saldo: "5.0000" });
    await expect(salvarBoletim(eng, id2, { periodoInicio: "2026-11-16", periodoFim: "2026-11-20", linhas: [{ itemServicoId: alvenaria.id, quantidade: "6", memoria: "x" }] }))
      .rejects.toThrow(/passa da contratada/);
  });

  it("glosa por quantidade calcula o valor pelo preço do item e respeita a quantidade medida", async () => {
    const { contratoId, alvenaria } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "10", memoria: "Pano A e B" }] });
    await expect(adicionarGlosa(fiscal, id, { motivo: "Sem item", quantidade: "2" })).rejects.toThrow(/Escolha o item/);
    await expect(adicionarGlosa(fiscal, id, { motivo: "Demais", quantidade: "11", itemServicoId: alvenaria.id })).rejects.toThrow(/passa da quantidade medida/);
    // 10 medidos a 87,33 = 873,30. Glosa de 2 = 174,66.
    await adicionarGlosa(fiscal, id, { motivo: "Pano B fora de prumo", quantidade: "2", itemServicoId: alvenaria.id });
    await expect(adicionarGlosa(fiscal, id, { motivo: "Demais", quantidade: "8,5", itemServicoId: alvenaria.id })).rejects.toThrow(/passa da quantidade medida/);
    const m = await obterMedicao(fiscal, id);
    expect(m).toMatchObject({ bruto: "873.30", glosa: "174.66", valorNota: "698.64" });
    expect(m.glosas[0]).toMatchObject({ quantidade: "2.0000", valor: "174.66" });
    expect(m.linhas.find((l) => l.itemServicoId === alvenaria.id)).toMatchObject({ glosada: "2.0000", valorGlosado: "174.66" });
    await expect(salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "1", memoria: "x" }] })).rejects.toThrow(/abaixo da glosada/);
  });

  it("calcula glosas, retenções e líquido, e controla nota fiscal e pagamento", async () => {
    const { contratoId, alvenaria } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "10", memoria: "Pano A e B" }] });
    // Bruto 873,30. Glosa de 73,30. ISS de 5% sobre 400,00 = 20,00. Líquido = 780,00.
    await atestarMedicao(fiscal, id);
    const g = await adicionarGlosa(fiscal, id, { motivo: "Junta fora do padrão", valor: "73,30", itemServicoId: alvenaria.id });
    expect(g).toBeUndefined();
    await expect(adicionarGlosa(fiscal, id, { motivo: "x", valor: "900" })).rejects.toThrow(/passam do valor medido/);
    await adicionarRetencao(gestor, id, { tipo: "iss", base: "400", aliquota: "5" });
    await expect(adicionarRetencao(gestor, id, { tipo: "outra", base: "10", aliquota: "1" })).rejects.toThrow(/Descreva/);
    let m = await obterMedicao(gestor, id);
    expect(m).toMatchObject({ bruto: "873.30", glosa: "73.30", retencao: "20.00", liquido: "780.00" });

    await expect(registrarPagamento(financeiro, id, { data: "2026-11-20", valor: "100", empenho: "2026NE001" })).rejects.toThrow(/aprovada/);
    await aprovarMedicao(gestor, id);
    await expect(adicionarGlosa(fiscal, id, { motivo: "x", valor: "1" })).rejects.toThrow(/aprovada/);
    await expect(removerGlosa(fiscal, id, m.glosas[0].id)).rejects.toThrow(/aprovada/);

    // Nota fiscal e empenho não são exigidos para registrar o pagamento.
    await registrarPagamento(financeiro, id, { data: hojeIso(), valor: "100" });
    await expect(registrarNotaFiscal(financeiro, id, { numero: "123", data: hojeIso(), valor: "873,30" })).rejects.toThrow(/menos as glosas/);
    await registrarNotaFiscal(financeiro, id, { numero: "123", data: hojeIso(), valor: "800,00" });
    await expect(registrarPagamento(eng, id, { data: hojeIso(), valor: "100", empenho: "2026NE001" })).rejects.toThrow(SemPermissao);
    await registrarPagamento(financeiro, id, { data: hojeIso(), valor: "400", empenho: "2026NE001", ordemBancaria: "OB 10" });
    m = await obterMedicao(financeiro, id);
    expect(m).toMatchObject({ pago: "500.00", aPagar: "280.00", situacaoPagamento: "parcial" });
    await expect(registrarPagamento(financeiro, id, { data: hojeIso(), valor: "280,01", empenho: "2026NE001" })).rejects.toThrow(/280,00/);
    await registrarPagamento(financeiro, id, { data: hojeIso(), valor: "280", empenho: "2026NE001" });
    expect((await obterMedicao(financeiro, id)).situacaoPagamento).toBe("paga");

    const e = await extratoDoContrato(gestor, contratoId);
    expect(e).toMatchObject({ medido: "873.30", glosado: "73.30", retido: "20.00", liquido: "780.00", pago: "780.00", aPagar: "0.00" });
    expect((await obterContrato(gestor, contratoId)).pago).toBe("780.00");
  });

  it("devolve com motivo, separa quem atesta de quem aprova e corrige por ajuste", async () => {
    const { contratoId, alvenaria } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "6", memoria: "Pano A" }] });
    await atestarMedicao(direcao, id);
    await expect(aprovarMedicao(direcao, id)).rejects.toThrow(/Quem atestou/);
    await expect(devolverMedicao(gestor, id, " ")).rejects.toThrow(/motivo/);
    await devolverMedicao(gestor, id, "Rever a área do pano A");
    let m = await obterMedicao(eng, id);
    expect(m.situacao).toBe("rascunho");
    expect(m.tramites.at(-1)).toMatchObject({ acao: "devolvida", observacao: "Rever a área do pano A" });
    await atestarMedicao(fiscal, id);
    await aprovarMedicao(direcao, id);

    await expect(criarMedicao(eng, contratoId, { ...periodo, ajuste: true })).rejects.toThrow(/motivo/);
    const aj = await criarMedicao(eng, contratoId, { ...periodo, ajuste: true, observacao: "Área do pano A medida a maior" });
    await expect(salvarBoletim(eng, aj, { ...periodo, observacao: "Área do pano A medida a maior", linhas: [{ itemServicoId: alvenaria.id, quantidade: "-7", memoria: "x" }] }))
      .rejects.toThrow(/negativa/);
    await salvarBoletim(eng, aj, { ...periodo, observacao: "Área do pano A medida a maior", linhas: [{ itemServicoId: alvenaria.id, quantidade: "-1", memoria: "Pano A: 5,00 m²" }] });
    await atestarMedicao(fiscal, aj);
    await aprovarMedicao(gestor, aj);
    m = await obterMedicao(eng, aj);
    expect(m).toMatchObject({ numero: 2, ajuste: true, bruto: "-87.33" });
    expect((await obterContrato(gestor, contratoId)).medido).toBe("436.65");
    expect((await listarMedicoes(gestor, { contratoId })).length).toBe(2);
  });

  it("isola por órgão e por perfil", async () => {
    const { contratoId } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await expect(obterMedicao(outro, id)).rejects.toThrow(/não encontrada/);
    await expect(criarMedicao(financeiro, contratoId, periodo)).rejects.toThrow(SemPermissao);
    await cancelarMedicao(eng, id, "Lançada por engano");
    expect((await obterMedicao(eng, id)).situacao).toBe("cancelada");
    const id2 = await criarMedicao(eng, contratoId, periodo);
    expect((await obterMedicao(eng, id2)).numero).toBe(2);
  });
  it("foto fica ligada ao item medido e não sai depois do atesto", async () => {
    const { obraId, contratoId, alvenaria, chapisco } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, id, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "5", memoria: "Pano A" }] });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
    const foto = (itemServicoId: string | null) => ({
      obraId, alvo: { medicaoId: id }, itemServicoId, legenda: "Pano A concluído", mime: "image/jpeg", largura: 1600, altura: 1200, conteudo: jpeg, miniatura: jpeg,
    });
    await expect(enviarFoto(eng, foto(null))).rejects.toThrow(/Escolha o item/);
    await expect(enviarFoto(eng, foto(chapisco.id))).rejects.toThrow(/não tem quantidade/);
    await expect(enviarFoto(financeiro, foto(alvenaria.id))).rejects.toThrow(SemPermissao);
    const f1 = await enviarFoto(eng, foto(alvenaria.id));
    const f2 = await enviarFoto(fiscal, foto(alvenaria.id));
    let fotos = await fotosDaMedicao(gestor, id);
    expect(fotos.map((f) => f.itemServicoId)).toEqual([alvenaria.id, alvenaria.id]);
    expect(await lerFoto(financeiro, f1, true)).toMatchObject({ mime: "image/jpeg" });
    expect(await fotosDaMedicao(outro, id)).toEqual([]);
    await excluirFotoDaMedicao(eng, f2);
    await atestarMedicao(fiscal, id);
    await expect(excluirFotoDaMedicao(eng, f1)).rejects.toThrow(/atestada/);
    await expect(enviarFoto(eng, foto(alvenaria.id))).rejects.toThrow(/em elaboração/);
    fotos = await fotosDaMedicao(gestor, id);
    expect(fotos).toHaveLength(1);
  });

  it("mostra o mesmo total na tela, no Excel, na posição do contrato e no painel gerencial", async () => {
    const { obraId, contratoId, alvenaria, chapisco } = await contratoComLinhaBase();
    const id = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, id, { ...periodo, linhas: [
      { itemServicoId: alvenaria.id, quantidade: "10", memoria: "Panos A e B" }, { itemServicoId: chapisco.id, quantidade: "12,5", memoria: "Face externa" },
    ] });
    await adicionarGlosa(fiscal, id, { motivo: "Pano B fora de prumo", quantidade: "2", itemServicoId: alvenaria.id });
    await atestarMedicao(fiscal, id);
    await adicionarRetencao(gestor, id, { tipo: "iss", base: "400", aliquota: "5" });
    await aprovarMedicao(gestor, id);
    const antes = await obterMedicao(gestor, id);
    await registrarNotaFiscal(financeiro, id, { numero: "NF 77", data: hojeIso(), valor: (Number(antes.bruto) - Number(antes.glosa)).toFixed(2).replace(".", ",") });
    await registrarPagamento(financeiro, id, { data: hojeIso(), valor: "300", empenho: "2026NE010" });

    // Tela: ficha do contrato, medição e extrato.
    const k = await obterContrato(gestor, contratoId);
    const m = await obterMedicao(gestor, id);
    const extrato = await extratoDoContrato(gestor, contratoId);
    // Excel: os mesmos arquivos que as rotas entregam.
    const quem = { orgao: "Órgão de teste", nome: "Teste" };
    const celula = (wb: Awaited<ReturnType<typeof pastaDoContrato>>, aba: string, rotulo: string) => {
      let achado: number | null = null;
      wb.getWorksheet(aba)!.eachRow((linha) => {
        const valores = (linha.values as unknown[]).filter((v) => v != null && v !== "")
          .map((v) => (typeof v === "object" && v && "result" in v ? (v as { result: unknown }).result : v));
        if (valores[0] === rotulo) achado = Number(valores.filter((v) => typeof v === "number").at(-1));
      });
      if (achado == null) throw new Error(`"${rotulo}" não está na aba ${aba}.`);
      return achado as number;
    };
    const xlsK = await pastaDoContrato(k, quem);
    const xlsM = await pastaDaMedicao(m, quem);
    // Posição do contrato (relatório impresso) e painel gerencial.
    const posicao = await simularPosicao(gestor, contratoId, hojeIso());
    const painel = (await painelGerencial(direcao)).obras.find((o) => o.id === obraId)!;

    const centavos = (v: string | number) => Math.round(Number(v) * 100);
    const iguais = (indicador: string, canais: Record<string, string | number>) => {
      const valores = Object.entries(canais).map(([canal, v]) => [canal, centavos(v)] as const);
      for (const [canal, v] of valores) expect(v, `${indicador}: ${canal} difere de ${valores[0][0]}`).toBe(valores[0][1]);
    };
    iguais("Valor do contrato", { tela: k.valorContratual, excel: celula(xlsK, "Planilha", "Valor do contrato"), extrato: extrato.valorContrato, posicao: posicao.contratado, painel: painel.contratado });
    iguais("Soma dos itens", { tela: k.valorContratual, itens: k.itens.reduce((s, i) => s + centavos(i.total), 0) / 100, etapas: k.etapas.reduce((s, e) => s + centavos(e.total), 0) / 100 });
    iguais("Medido", { contrato: k.medido, medicao: m.bruto, excel: celula(xlsM, "Boletim", "Valor medido"), extrato: extrato.medido, posicao: posicao.medido, painel: painel.medido });
    iguais("Glosado", { medicao: m.glosa, extrato: extrato.glosado, posicao: posicao.glosado });
    iguais("Retido", { medicao: m.retencao, extrato: extrato.retido, posicao: posicao.retido });
    iguais("Líquido", { medicao: m.liquido, excel: celula(xlsM, "Demonstrativo", "Líquido a pagar"), extrato: extrato.liquido, posicao: posicao.liquido });
    iguais("Pago", { contrato: k.pago, medicao: m.pago, extrato: extrato.pago, posicao: posicao.pago, painel: painel.pago });
    iguais("Falta pagar", { medicao: m.aPagar, excel: celula(xlsM, "Demonstrativo", "Falta pagar"), extrato: extrato.aPagar, posicao: posicao.aPagar, painel: painel.aPagar });
    iguais("Saldo a medir", { contrato: k.saldo, extrato: extrato.saldo, posicao: posicao.saldoAMedir, painel: painel.saldo });
  });
});

function hojeIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
