import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi } from "../src/servicos/importador-sinapi";
import { criarObra, DadosInvalidos, editarObra, listarObras, mudarSituacao, obterObra, validarObra, vincular, type Ator } from "../src/servicos/obras";
import { criarImovel, financeiroDoImovel, periodoPedido, somarPorIntervencao, type FinanceiroObraImovel } from "../src/servicos/imoveis";
import { obterContrato } from "../src/servicos/contratos";
import { painelGerencial } from "../src/servicos/gerencial";
import { aprovarMedicao, atestarMedicao, criarMedicao, hoje, obterMedicao, registrarNotaFiscal, registrarPagamento, salvarBoletim } from "../src/servicos/medicoes";
import { panoramaDasObras } from "../src/servicos/panorama-obras";
import { lerIntervencao, rotuloIntervencao } from "../src/servicos/rotulos";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let orgao: string, direcao: Ator, adm: Ator, fiscal: Ator, financeiro: Ator;

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
  } finally { c.release(); }
  orgao = await novoOrgao("Órgão das intervenções");
  direcao = await novoUsuario(orgao, "direcao");
  adm = await novoUsuario(orgao, "administrativo");
  fiscal = await novoUsuario(orgao, "fiscal");
  financeiro = await novoUsuario(orgao, "financeiro");
});
afterAll(fecharPool);

describe("intervenção da obra (B4)", () => {
  it("lê o filtro e o rótulo, e recusa valor fora da lista", () => {
    expect(lerIntervencao("reforma")).toBe("reforma");
    expect(lerIntervencao("nenhuma")).toBe("nenhuma");
    expect(lerIntervencao("demolicao")).toBeUndefined();
    expect(lerIntervencao("")).toBeUndefined();
    expect(rotuloIntervencao("inspecao_pos_obra")).toBe("Inspeção pós-obra");
    expect(rotuloIntervencao(null)).toBe("Não informada");
    expect(validarObra(dadosObra({ intervencao: "demolicao" as never }))).toHaveProperty("intervencao");
    expect(validarObra(dadosObra({ intervencao: "manutencao" }))).toEqual({});
  });

  it("grava a intervenção sem mexer no tipo, permite trocar e deixar em branco", async () => {
    await expect(criarObra(direcao, dadosObra({ intervencao: "outra" as never }))).rejects.toBeInstanceOf(DadosInvalidos);
    const id = await criarObra(direcao, dadosObra({ tipo: "pavimentacao", intervencao: "manutencao" }));
    let o = await obterObra(direcao, id);
    expect(o).toMatchObject({ tipo: "pavimentacao", intervencao: "manutencao" });
    await editarObra(direcao, id, { ...o, intervencao: "reforma" });
    o = await obterObra(direcao, id);
    expect(o).toMatchObject({ tipo: "pavimentacao", intervencao: "reforma" });
    await editarObra(direcao, id, { ...o, intervencao: null });
    expect((await obterObra(direcao, id)).intervencao).toBeNull();
  });

  it("filtra a lista de obras, o panorama e o painel gerencial pela intervenção", async () => {
    const o2 = await novoOrgao("Órgão do filtro de intervenção");
    const d2 = await novoUsuario(o2, "direcao");
    const nova = await criarObra(d2, dadosObra({ intervencao: "obra_nova" }));
    const reforma = await criarObra(d2, dadosObra({ intervencao: "reforma" }));
    const inspecao = await criarObra(d2, dadosObra({ intervencao: "inspecao_pos_obra" }));
    const antiga = await criarObra(d2, dadosObra());

    expect((await listarObras(d2, { intervencao: "reforma" })).map((o) => o.id)).toEqual([reforma]);
    expect((await listarObras(d2, { intervencao: "nenhuma" })).map((o) => o.id)).toEqual([antiga]);
    expect((await listarObras(d2, { intervencao: "invalida" }))).toHaveLength(4);
    expect((await listarObras(d2)).find((o) => o.id === nova)!.intervencao).toBe("obra_nova");

    const p = await panoramaDasObras(d2, { intervencao: "inspecao_pos_obra" });
    expect(p.obras.map((o) => o.id)).toEqual([inspecao]);
    expect(p.obras[0].intervencao).toBe("inspecao_pos_obra");
    expect((await panoramaDasObras(d2, { intervencao: "nenhuma" })).obras.map((o) => o.id)).toEqual([antiga]);
    expect((await panoramaDasObras(d2)).obras).toHaveLength(4);

    // O painel gerencial só lista obras da licitação ao recebimento: licita duas e filtra.
    for (const id of [nova, reforma]) { await mudarSituacao(d2, id, "orcada", "Orçamento 01/2026"); await mudarSituacao(d2, id, "licitada", "Edital 01/2026"); }
    expect((await painelGerencial(d2, { intervencao: "reforma" })).obras.map((o) => o.id)).toEqual([reforma]);
    expect((await painelGerencial(d2, {})).obras.map((o) => o.id).sort()).toEqual([nova, reforma].sort());
    expect((await painelGerencial(d2, { intervencao: "nenhuma" })).obras).toHaveLength(0);
  });
});

describe("relatório do imóvel por intervenção e período (B3)", () => {
  it("converte mês e ano em primeiro e último dia e mantém o intervalo", () => {
    expect(periodoPedido({ mes: "2026-02" })).toEqual({ de: "2026-02-01", ate: "2026-02-28", modo: "mes" });
    expect(periodoPedido({ mes: "2024-02" })).toMatchObject({ ate: "2024-02-29" });
    expect(periodoPedido({ ano: "2025" })).toEqual({ de: "2025-01-01", ate: "2025-12-31", modo: "ano" });
    expect(periodoPedido({ de: "2026-01-10", ate: "2026-03-05" })).toEqual({ de: "2026-01-10", ate: "2026-03-05", modo: "intervalo" });
    expect(periodoPedido({ mes: "2026-13", ano: "abc" })).toEqual({ modo: "tudo" });
    expect(periodoPedido({})).toEqual({ modo: "tudo" });
  });

  it("agrupa por intervenção na ordem do cadastro, com as obras sem o campo por último", () => {
    const obra = (intervencao: FinanceiroObraImovel["intervencao"], v: number): FinanceiroObraImovel => ({
      id: String(v), codigo: `O${v}`, nome: "", situacao: "em_execucao", intervencao, contratos: 1, contratado: v * 10, medido: v, pago: v, aPagar: 0, saldo: 0,
      orcado: v * 12, medidoNoPeriodo: v * 2, pagoNoPeriodo: v,
    });
    const r = somarPorIntervencao([obra(null, 1), obra("reforma", 2), obra("obra_nova", 3), obra("reforma", 4)]);
    expect(r.map((l) => l.intervencao)).toEqual(["obra_nova", "reforma", null]);
    expect(r[1]).toMatchObject({ obras: 2, contratado: 60, orcado: 72, medidoNoPeriodo: 12, pagoNoPeriodo: 6 });
    expect(somarPorIntervencao([])).toEqual([]);
  });

  it("separa orçado, contratado, medido e pago por intervenção, e o total bate com as medições e os pagamentos do período", async () => {
    const imovelId = await criarImovel(adm, { nome: `Unidade das intervenções ${Date.now()}`, tipo: "unidade", municipio: "Macaé" });
    const reforma = await criarObra(direcao, dadosObra({ imovelId, intervencao: "reforma" }));
    const manutencao = await criarObra(direcao, dadosObra({ imovelId, intervencao: "manutencao" }));
    const semCampo = await criarObra(direcao, dadosObra({ imovelId }));
    const hj = hoje();
    const pagos: Record<string, number> = { [reforma]: 300, [manutencao]: 120 };
    const medidos: Record<string, number> = {};
    for (const obraId of [reforma, manutencao]) {
      await vincular(direcao, obraId, fiscal.id, "fiscal");
      await vincular(direcao, obraId, financeiro.id, "financeiro");
      const base = await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, contratada: true });
      const k = await obterContrato(direcao, base.contratoId!);
      const periodo = { periodoInicio: "2026-03-02", periodoFim: "2026-03-31" };
      const med = await criarMedicao(direcao, base.contratoId!, periodo);
      await salvarBoletim(direcao, med, { ...periodo, linhas: [{ itemServicoId: k.itens[0].id, quantidade: obraId === reforma ? "4" : "2", memoria: "Parcial" }] });
      await atestarMedicao(fiscal, med);
      await aprovarMedicao(direcao, med);
      const m = await obterMedicao(direcao, med);
      medidos[obraId] = Number(m.valorBruto ?? m.valorNota);
      await registrarNotaFiscal(financeiro, med, { numero: `NF-${obraId.slice(0, 4)}`, data: hj, valor: Number(m.valorNota).toFixed(2).replace(".", ",") });
      await registrarPagamento(financeiro, med, { data: hj, valor: pagos[obraId].toFixed(2).replace(".", ","), empenho: "2026NE9" });
    }

    const f = await financeiroDoImovel(direcao, imovelId, periodoPedido({ mes: hj.slice(0, 7) }));
    expect(f.porIntervencao.map((l) => l.intervencao)).toEqual(["reforma", "manutencao", null]);
    const [r, m, n] = f.porIntervencao;
    expect(r).toMatchObject({ obras: 1, pagoNoPeriodo: 300 });
    expect(m).toMatchObject({ obras: 1, pagoNoPeriodo: 120 });
    expect(n).toMatchObject({ obras: 1, contratado: 0, medidoNoPeriodo: 0, pagoNoPeriodo: 0 });
    expect(r.contratado).toBeGreaterThan(0);
    expect(r.orcado).toBeGreaterThan(0);
    // Critério de pronto: o total do relatório bate com a soma das medições e dos pagamentos das obras no período.
    const soma = (g: (l: (typeof f.porIntervencao)[number]) => number) => f.porIntervencao.reduce((s, l) => s + g(l), 0);
    expect(soma((l) => l.pagoNoPeriodo)).toBeCloseTo(f.noPeriodo.pago, 2);
    expect(soma((l) => l.medidoNoPeriodo)).toBeCloseTo(f.noPeriodo.medido, 2);
    expect(f.noPeriodo.pago).toBeCloseTo(420, 2);
    expect(soma((l) => l.contratado)).toBeCloseTo(f.totais.contratado, 2);
    expect(f.pagamentos.reduce((s, p) => s + p.valor, 0)).toBeCloseTo(420, 2);
    const noBanco = await comContexto({ usuarioId: direcao.id, orgaoId: direcao.orgaoId }, (c) => c.query(
      `select coalesce(sum(m.valor_bruto), 0)::float8 as medido,
              coalesce((select sum(p.valor) from pagamento p join medicao x on x.id = p.medicao_id join contrato y on y.id = x.contrato_id
                         where y.obra_id = any($1::uuid[])), 0)::float8 as pago
         from medicao m join contrato k on k.id = m.contrato_id
        where k.obra_id = any($1::uuid[]) and m.situacao = 'aprovada'`, [[reforma, manutencao, semCampo]]));
    expect(f.noPeriodo.medido).toBeCloseTo(noBanco.rows[0].medido, 2);
    expect(f.noPeriodo.pago).toBeCloseTo(noBanco.rows[0].pago, 2);
    expect(medidos[reforma] + medidos[manutencao]).toBeCloseTo(f.noPeriodo.medido, 2);
    expect(f.obras.find((o) => o.id === reforma)).toMatchObject({ intervencao: "reforma", pagoNoPeriodo: 300 });

    // Fora do período, medido e pago zeram; orçado e contratado continuam, por serem a posição atual.
    const fora = await financeiroDoImovel(direcao, imovelId, periodoPedido({ ano: "2020" }));
    expect(fora.porIntervencao.find((l) => l.intervencao === "reforma")).toMatchObject({ pagoNoPeriodo: 0, medidoNoPeriodo: 0, contratado: r.contratado });
  });
});
