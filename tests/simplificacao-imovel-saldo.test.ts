import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi } from "../src/servicos/importador-sinapi";
import { obterContrato } from "../src/servicos/contratos";
import { conteudoDoImovel, criarImovel, linkPlanta3D, plantasDoImovel } from "../src/servicos/imoveis";
import {
  adicionarRetencao, aprovarMedicao, atestarMedicao, criarMedicao, obterMedicao, registrarNotaFiscal, registrarPagamento, salvarBoletim,
} from "../src/servicos/medicoes";
import { estornarPagamento, registrarPagamentoNoContrato } from "../src/servicos/lancamentos";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { abrirOrdemServico, listarOrdensServico } from "../src/servicos/ordens-servico";
import { ROTULO_SALDO_ABERTO, saldoAbertoDaObra, saldosAbertosDasObras, somarSaldosAbertos } from "../src/servicos/saldo-obra-concluida";
import { criarVeiculo, lotacoesEncerradasDoImovel, lotarVeiculo, veiculosDoImovel } from "../src/servicos/veiculos";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let orgao: string, direcao: Ator, fiscal: Ator, eng: Ator, engFora: Ator, financeiro: Ator, campo: Ator, contratada: Ator, outro: Ator;
let sede: string, posto: string, obraId: string, obraSemAcesso: string, contratoId: string, medicaoId: string;
const br = (v: number) => v.toFixed(2).replace(".", ",");
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

let tabela: string;
/** Planta gravada direto, como o modo construção grava: órgão, obra (ou nenhuma) e desenho. */
async function planta(a: Ator, nome: string, obra: string | null) {
  return comContexto({ usuarioId: a.id, orgaoId: a.orgaoId }, async (c) => (await c.query(
    "insert into estudo_planta (orgao_id, obra_id, nome, tipo, tabela_id, geometria) values ($1,$2,$3,'edificacao',$4,$5) returning id",
    [a.orgaoId, obra, nome, tabela, JSON.stringify({ versao: 1, terreno: { largura: 10, profundidade: 20 }, elementos: [], manuais: [] })])).rows[0].id as string);
}

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
    tabela = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  eng = await novoUsuario(orgao, "engenheiro");
  engFora = await novoUsuario(orgao, "engenheiro");
  financeiro = await novoUsuario(orgao, "financeiro");
  campo = await novoUsuario(orgao, "campo");
  contratada = await novoUsuario(orgao, "contratada");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  sede = await criarImovel(direcao, { nome: "Escola Horizonte", tipo: "unidade", municipio: "Niterói", endereco: "Rua A, 1" });
  posto = await criarImovel(direcao, { nome: "Posto Norte", tipo: "posto", municipio: "Niterói", endereco: "Rua B, 2" });
  obraId = await criarObra(direcao, dadosObra({ imovelId: sede, ordemServicoNumero: "OS 1", ordemServicoData: "2026-03-02", artNumero: "ART 1" }));
  obraSemAcesso = await criarObra(direcao, dadosObra({ imovelId: sede }));
  for (const [u, p] of [[fiscal, "fiscal"], [eng, "responsavel_tecnico"], [financeiro, "financeiro"]] as const) await vincular(direcao, obraId, u.id, p);
  contratoId = (await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: true })).contratoId!;
  await mudarSituacao(direcao, obraId, "em_execucao", "OS 1");
  const periodo = { periodoInicio: "2026-10-01", periodoFim: "2026-10-31" };
  const item = (await obterContrato(direcao, contratoId)).itens[0];
  medicaoId = await criarMedicao(eng, contratoId, periodo);
  await salvarBoletim(eng, medicaoId, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: item.quantidade, memoria: "Tudo" }] });
  await atestarMedicao(fiscal, medicaoId);
  const bruto = Number((await obterMedicao(direcao, medicaoId)).bruto);
  await adicionarRetencao(direcao, medicaoId, { tipo: "iss", base: br(bruto), aliquota: "5" });
  await aprovarMedicao(direcao, medicaoId);
});
afterAll(fecharPool);

describe("obra concluída com saldo financeiro em aberto", () => {
  it("soma só os saldos positivos, em centavos exatos (exemplo do plano)", () => {
    expect(somarSaldosAbertos([{ liquido: "174055.13", pago: "104433.07" }])).toBe("69622.06");
    // Pagamento a maior em uma medição não abate a outra.
    expect(somarSaldosAbertos([{ liquido: "100.10", pago: "0" }, { liquido: "50.00", pago: "80.00" }, { liquido: "0.20", pago: "0.10" }])).toBe("100.20");
    expect(somarSaldosAbertos([])).toBe("0.00");
  });

  it("não aparece enquanto a obra está em execução", async () => {
    expect(await saldoAbertoDaObra(direcao, obraId)).toBeNull();
  });

  it("concluída: mostra a medição, o valor e o próximo passo de cada perfil", async () => {
    await mudarSituacao(direcao, obraId, "concluida", "Termo de conclusão 01/2026");
    const m = await obterMedicao(direcao, medicaoId);
    const liquido = Number(m.liquido);
    const s = (await saldoAbertoDaObra(direcao, obraId))!;
    expect(ROTULO_SALDO_ABERTO).toBe("Obra concluída • saldo financeiro em aberto");
    expect(s.medicoes).toHaveLength(1);
    expect(s.medicoes[0]).toMatchObject({ id: medicaoId, contratoId });
    expect(Number(s.total)).toBeCloseTo(liquido, 2);
    expect(s.proximo).toMatchObject({ rotulo: "Registrar pagamento", href: `/contratos/${contratoId}?aba=pagamentos#a-pagar` });
    expect((await saldoAbertoDaObra(fiscal, obraId))!.proximo.rotulo).toBe("Ver pagamentos");
    // A situação física continua a mesma.
    expect((await comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) => c.query("select situacao::text as s from obra where id = $1", [obraId]))).rows[0].s).toBe("concluida");
  });

  it("só para quem consulta medições, dentro do acesso à obra e do próprio órgão", async () => {
    expect(await saldoAbertoDaObra(campo, obraId)).toBeNull();
    expect(await saldoAbertoDaObra(contratada, obraId)).toBeNull();
    expect(await saldoAbertoDaObra(engFora, obraId)).toBeNull();
    expect(await saldoAbertoDaObra(outro, obraId)).toBeNull();
    expect((await saldosAbertosDasObras(direcao, [obraId, obraSemAcesso])).size).toBe(1);
  });

  it("pagamento parcial reduz, quitação tira o aviso e o estorno traz de volta", async () => {
    const liquido = Number((await obterMedicao(direcao, medicaoId)).liquido);
    await registrarNotaFiscal(financeiro, medicaoId, { numero: "NF 10", data: hoje(), valor: br(Number((await obterMedicao(direcao, medicaoId)).bruto)) });
    const parte = Math.round(liquido * 60) / 100;
    await registrarPagamento(financeiro, medicaoId, { data: hoje(), valor: br(parte), ordemBancaria: "OB 1" });
    const depois = (await saldoAbertoDaObra(direcao, obraId))!;
    expect(Number(depois.total)).toBeCloseTo(liquido - parte, 2);
    expect(Number(depois.medicoes[0].pago)).toBeCloseTo(parte, 2);

    await registrarPagamento(financeiro, medicaoId, { data: hoje(), valor: br(liquido - parte), ordemBancaria: "OB 2" });
    expect(await saldoAbertoDaObra(direcao, obraId)).toBeNull();

    // Estorno do segundo pagamento: lançamento negativo ligado ao original.
    const segundo = await comContexto({ usuarioId: financeiro.id, orgaoId: orgao }, async (c) =>
      (await c.query("select id from pagamento where medicao_id = $1 and estorno_de is null order by criado_em desc, valor limit 1", [medicaoId])).rows[0].id as string);
    await estornarPagamento(financeiro, segundo, { data: hoje(), motivo: "Pagamento lançado em duplicidade" });
    const voltou = (await saldoAbertoDaObra(direcao, obraId))!;
    expect(Number(voltou.total)).toBeCloseTo(liquido - parte, 2);
  });

  it("pagamento sem medição ligada não abate o saldo", async () => {
    const antes = (await saldoAbertoDaObra(direcao, obraId))!.total;
    await registrarPagamentoNoContrato(financeiro, { contratoId, data: hoje(), valor: "10,00", referencia: hoje().slice(0, 7) });
    expect((await saldoAbertoDaObra(direcao, obraId))!.total).toBe(antes);
  });
});

describe("ficha do imóvel: plantas das obras e projeto 3D", () => {
  let daObra: string, daOutraObra: string;
  it("lista só as plantas de obras do imóvel, com a obra e a data", async () => {
    daObra = await planta(direcao, "Planta da escola", obraId);
    daOutraObra = await planta(direcao, "Planta do anexo", obraSemAcesso);
    await planta(direcao, "Planta solta", null);
    const todas = await plantasDoImovel(direcao, sede);
    expect(todas.map((p) => p.id).sort()).toEqual([daObra, daOutraObra].sort());
    expect(todas.find((p) => p.id === daObra)).toMatchObject({ obraId, nome: "Planta da escola" });
    expect(todas[0].alteradoEm).toBeInstanceOf(Date);
    expect(await plantasDoImovel(direcao, posto)).toEqual([]);
    expect(linkPlanta3D(sede, daObra)).toBe(`/estudos/${daObra}?vista=3d&imovel=${sede}`);
  });

  it("segue o acesso à obra e ao orçamento, e não cruza órgãos", async () => {
    // Engenheiro vinculado só à primeira obra vê só a planta dela.
    expect((await plantasDoImovel(eng, sede)).map((p) => p.id)).toEqual([daObra]);
    expect(await plantasDoImovel(engFora, sede)).toEqual([]);
    // Campo consulta imóveis, mas não orçamentos: nenhuma planta.
    expect(await plantasDoImovel(campo, sede)).toEqual([]);
    expect(await plantasDoImovel(outro, sede)).toEqual([]);
    // O conteúdo do imóvel continua o mesmo para cada um.
    expect((await conteudoDoImovel(eng, sede)).obras.map((o) => o.id)).toEqual([obraId]);
  });
});

describe("ficha do imóvel: veículos e ordens de serviço", () => {
  it("ordem aberta só pela obra aparece no imóvel quando a obra é vinculada depois", async () => {
    const solta = await criarObra(direcao, dadosObra({}));
    const os = await abrirOrdemServico(direcao, { tipo: "manutencao", titulo: "Trocar telhas", obraId: solta });
    expect((await listarOrdensServico(direcao, { imovel: posto })).map((o) => o.id)).not.toContain(os);
    await comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) => c.query("update obra set imovel_id = $2 where id = $1", [solta, posto]));
    const doPosto = await listarOrdensServico(direcao, { imovel: posto, abertas: true });
    expect(doPosto.map((o) => o.id)).toContain(os);
    expect(doPosto.find((o) => o.id === os)).toMatchObject({ imovelId: posto, imovelNome: "Posto Norte" });
    // Quem não alcança a obra não vê a ordem dela.
    expect((await listarOrdensServico(engFora, { imovel: posto })).map((o) => o.id)).not.toContain(os);
  });

  it("o veículo que muda de imóvel deixa o período no imóvel de origem", async () => {
    const v = await criarVeiculo(direcao, { placa: "RIO2A34", tipo: "utilitario", modelo: "Saveiro", imovelId: sede, inicio: "2026-01-10", responsavel: "Ana" });
    expect((await veiculosDoImovel(direcao, sede)).map((x) => x.id)).toContain(v);
    expect(await lotacoesEncerradasDoImovel(direcao, sede)).toEqual([]);
    await lotarVeiculo(direcao, v, { imovelId: posto, inicio: "2026-06-01", motivo: "Apoio à obra" });
    expect((await veiculosDoImovel(direcao, sede)).map((x) => x.id)).not.toContain(v);
    const antigas = await lotacoesEncerradasDoImovel(direcao, sede);
    expect(antigas).toHaveLength(1);
    expect(antigas[0]).toMatchObject({ veiculoId: v, inicio: "2026-01-10", fim: "2026-05-31", responsavel: "Ana", imovelAtualId: posto, imovelAtualNome: "Posto Norte" });
    expect(await lotacoesEncerradasDoImovel(outro, sede)).toEqual([]);
    expect(await lotacoesEncerradasDoImovel(contratada, sede)).toEqual([]);
  });
});
