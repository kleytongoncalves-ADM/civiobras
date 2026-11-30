import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { fecharPool, pool } from "../src/lib/db";
import { obterAditivo } from "../src/servicos/aditivos";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import type { Calendario } from "../src/servicos/cpm";
import { criarCronograma, gravarLinhaBase } from "../src/servicos/cronogramas";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { calcularImpacto, decidirPrazo, prepararAditivoDePrazo, quadroDePrazo, solicitarPrazo, type AtividadeDoPrazo } from "../src/servicos/prazos";
import { buscarComposicoes } from "../src/servicos/precos";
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
  empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Prazo Ltda", cnpj: "11.444.777/0001-61", tipo: "contratada" });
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
    orcamentoId: orc, empresaId, numero: `PZ-${Date.now()}-${++seq}`, objeto: "Muro", regime: "preco_unitario", natureza: "obra_nova",
    dataAssinatura: "2026-11-02", dataOrdemServico: "2026-11-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", gestorId: gestor.id, fiscalId: fiscal.id,
  });
  await assinarContrato(gestor, contratoId);
  const cid = await criarCronograma(eng, contratoId, { inicio: "2026-11-02", calendario: "corridos" });
  await gravarLinhaBase(eng, cid);
  const k = await obterContrato(gestor, contratoId);
  return { obraId, contratoId, cronogramaId: cid, alvenaria: k.itens[0], chapisco: k.itens[1] };
}


describe("prazo do contrato", () => {
  it("parada de 5 dias com 3 de folga atrasa a entrega em 2", () => {
    const at = (id: string, duracao: number): AtividadeDoPrazo => ({ id, codigo: id, nome: id, duracao, inicio: null, fim: null, folga: 0, critica: false });
    // Estrutura (10) -> Acabamento (8) -> Entrega (2). Pintura (5) corre ao lado do acabamento, com 3 dias de folga.
    const ats = [at("estrutura", 10), at("acabamento", 8), at("pintura", 5), at("entrega", 2)];
    const dep = (atividadeId: string, predecessoraId: string) => ({ atividadeId, predecessoraId, tipo: "TI" as const, defasagem: 0 });
    const deps = [dep("acabamento", "estrutura"), dep("pintura", "estrutura"), dep("entrega", "acabamento"), dep("entrega", "pintura")];
    const cal: Calendario = { tipo: "corridos", feriados: new Set() };
    const i = calcularImpacto(ats, deps, "2026-11-02", cal, "pintura", 5);
    expect(i).toMatchObject({ folgaAntes: 3, folgaConsumida: 3, atrasoDias: 2, terminoAntes: "2026-11-21", terminoDepois: "2026-11-23" });
    expect(i.afetadas.map((x) => x.codigo)).toEqual(["entrega"]);
    expect(calcularImpacto(ats, deps, "2026-11-02", cal, "pintura", 3)).toMatchObject({ atrasoDias: 0, afetadas: [] });
  });

  it("pedido deferido prepara o aditivo, e o prazo contratual só muda com a assinatura", async () => {
    const { contratoId } = await contratoComLinhaBase();
    const q = await quadroDePrazo(eng, contratoId);
    expect(q).toMatchObject({ prazoOriginalDias: 30, prazoVigenteDias: 30, fimContratual: "2026-12-01" });
    expect(q.atividades.length).toBeGreaterThan(0);
    const sim = await quadroDePrazo(eng, contratoId, { atividadeId: q.atividades[0].id, dias: 400 });
    expect(sim.impacto!.atrasoDias).toBeGreaterThan(0);

    await expect(solicitarPrazo(fiscal, contratoId, { diasSolicitados: 10, justificativa: "Chuva" })).rejects.toThrow();
    const id = await solicitarPrazo(eng, contratoId, { diasSolicitados: 10, justificativa: "Semana de chuva na pintura", atividadeId: q.atividades[0].id, diasParados: 5 });
    await expect(prepararAditivoDePrazo(eng, id)).rejects.toThrow(/deferido/);
    await expect(decidirPrazo(eng, id, { deferir: true, diasConcedidos: 10, parecer: "ok" })).rejects.toThrow();
    await expect(decidirPrazo(gestor, id, { deferir: true, diasConcedidos: 11, parecer: "ok" })).rejects.toThrow(/até o total solicitado/);
    await decidirPrazo(gestor, id, { deferir: true, diasConcedidos: 7, parecer: "Diário confirma 7 dias impraticáveis." });
    await expect(decidirPrazo(gestor, id, { deferir: false, parecer: "x" })).rejects.toThrow(/já foi decidido/);

    const aditivoId = await prepararAditivoDePrazo(eng, id);
    expect(await prepararAditivoDePrazo(eng, id)).toBe(aditivoId);
    expect(await obterAditivo(eng, aditivoId)).toMatchObject({ prazoDias: 7, situacao: "rascunho" });
    const depois = await quadroDePrazo(eng, contratoId);
    expect(depois.prazoVigenteDias).toBe(30);
    expect(depois.pedidos[0]).toMatchObject({ situacao: "deferido", diasConcedidos: 7, diasParados: 5, aditivoId });
    expect((await obterContrato(gestor, contratoId)).prazoExecucaoDias).toBe(30);
    await expect(quadroDePrazo(outro, contratoId)).rejects.toThrow();
  });
});
