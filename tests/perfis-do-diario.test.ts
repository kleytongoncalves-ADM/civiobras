import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { registrarAvancoSemanal } from "../src/servicos/acompanhamento-semanal";
import {
  abrirDiario, adicionarLinha, assinarDiario, complementarDiario, configuracaoDoDiario, diariosSemVisto, obterDiario, painelDiarios, pendenciasDeCampo, resumoDiarios,
  salvarConfiguracaoDoDiario, salvarDiario, vistarDiario,
} from "../src/servicos/campo";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { criarCronograma, gravarLinhaBase, obterCronograma } from "../src/servicos/cronogramas";
import { dadosParaCampo, receberPacote, type PacoteCampo } from "../src/servicos/diario-campo";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import {
  conferirPerfisDoDiario, ehPadraoDoDiario, nomesDosPerfis, PADRAO_DO_DIARIO, PERFIS_DO_DIARIO, podeConfigurarDiario, podeNoDiario,
} from "../src/servicos/perfis-do-diario";
import { pode, SemPermissao } from "../src/servicos/permissoes";
import { buscarComposicoes } from "../src/servicos/precos";
import { PERFIS, type Perfil } from "../src/servicos/rotulos";
import { tarefasDaObra } from "../src/servicos/tarefas-obra";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";
import { randomUUID } from "node:crypto";

const quem = (perfil: Perfil, administrador = false) => ({ perfil, administrador });

describe("regras de quem preenche e quem dá o visto", () => {
  it("o padrão é o comportamento de hoje, perfil por perfil", () => {
    expect(PADRAO_DO_DIARIO).toEqual({ preenchem: ["direcao", "engenheiro", "fiscal", "campo", "contratada"], visto: ["direcao", "gestor_contrato", "fiscal"] });
    for (const p of PERFIS) {
      // Sem configuração na obra, a resposta é a da matriz de permissões.
      expect(podeNoDiario(quem(p), null, "preenchem")).toBe(pode(quem(p), "diario.lancar"));
      expect(podeNoDiario(quem(p), null, "visto")).toBe(pode(quem(p), "diario.visto"));
      expect(podeNoDiario(quem(p), undefined, "preenchem")).toBe(pode(quem(p), "diario.lancar"));
    }
    expect(ehPadraoDoDiario(null)).toBe(true);
    expect(ehPadraoDoDiario({ preenchem: ["contratada", "campo", "fiscal", "engenheiro", "direcao"], visto: ["fiscal", "gestor_contrato", "direcao"] })).toBe(true);
    expect(ehPadraoDoDiario({ preenchem: ["direcao", "campo"], visto: ["direcao", "fiscal"] })).toBe(false);
  });

  it("só entra quem já consulta o diário, e a direção fica sempre", () => {
    expect(PERFIS_DO_DIARIO).toEqual(["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "campo", "contratada"]);
    expect(PERFIS_DO_DIARIO.every((p) => pode(quem(p), "diario.ver"))).toBe(true);
    expect(conferirPerfisDoDiario({ preenchem: ["campo", "administrativo"], visto: ["engenheiro"] }))
      .toEqual({ preenchem: ["direcao", "administrativo", "campo"], visto: ["direcao", "engenheiro"] });
    // Lista vazia ainda deixa um perfil em cada uma: a direção.
    expect(conferirPerfisDoDiario({ preenchem: [], visto: [] })).toEqual({ preenchem: ["direcao"], visto: ["direcao"] });
    expect(() => conferirPerfisDoDiario({ preenchem: ["financeiro"], visto: [] })).toThrow(/Financeiro não consulta o diário/);
    expect(() => conferirPerfisDoDiario({ preenchem: [], visto: ["dono"] })).toThrow(/Perfil inválido/);
  });

  it("com configuração vale o que foi marcado; direção e administrador sempre podem", () => {
    const cfg = { preenchem: ["direcao", "administrativo"] as Perfil[], visto: ["direcao", "engenheiro"] as Perfil[] };
    expect(podeNoDiario(quem("administrativo"), cfg, "preenchem")).toBe(true);
    expect(podeNoDiario(quem("fiscal"), cfg, "preenchem")).toBe(false);
    expect(podeNoDiario(quem("fiscal"), cfg, "visto")).toBe(false);
    expect(podeNoDiario(quem("engenheiro"), cfg, "visto")).toBe(true);
    expect(podeNoDiario(quem("direcao"), { preenchem: [], visto: [] }, "visto")).toBe(true);
    expect(podeNoDiario(quem("financeiro", true), cfg, "preenchem")).toBe(true);
    expect(PERFIS.filter((p) => podeConfigurarDiario(quem(p)))).toEqual(["direcao"]);
    expect(podeConfigurarDiario(quem("campo", true))).toBe(true);
    expect(nomesDosPerfis(["fiscal", "direcao", "gestor_contrato"])).toBe("Direção, Gestor de contrato e Fiscal");
  });
});

// ---------------------------------------------------------------------------
// Com o banco
// ---------------------------------------------------------------------------
let orgao: string, nd: string, empresaId: string;
let eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, financeiro: Ator, campo: Ator, administrativo: Ator, admin: Ator;
const consulta = (sql: string, p: unknown[]) => comContexto({ usuarioId: null, orgaoId: orgao }, async (c) => (await c.query(sql, p)).rows);

let seq = 0;
async function obraEmExecucao() {
  const obraId = await criarObra(eng, dadosObra({ ordemServicoNumero: "OS 001/2026", ordemServicoData: "2026-11-02", artNumero: "RJ2026000123" }));
  for (const [u, p] of [[gestor, "gestor_contrato"], [fiscal, "fiscal"], [financeiro, "financeiro"], [campo, "campo"], [administrativo, "administrativo"]] as const) await vincular(direcao, obraId, u.id, p);
  const orc = await criarOrcamento(eng, { obraId, nome: "Muro", tabelaId: nd });
  const etapa = await adicionarEtapa(eng, orc, "Alvenaria");
  const comp = async (busca: string) => (await buscarComposicoes(eng, { tabelaId: nd, busca }))[0];
  await adicionarComposicao(eng, orc, (await comp("alvenaria")).id, { etapaId: etapa, quantidade: "20" });
  await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
  await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: { [etapa]: { 1: "100" } } });
  await aprovarOrcamento(eng, orc);
  const contratoId = await criarContrato(gestor, {
    orcamentoId: orc, empresaId, numero: `PD-${Date.now()}-${++seq}`, objeto: "Muro", regime: "preco_unitario", natureza: "obra_nova",
    dataAssinatura: "2026-11-02", dataOrdemServico: "2026-11-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", dataBase: "2026-10-01",
    gestorId: gestor.id, fiscalId: fiscal.id,
  });
  await assinarContrato(gestor, contratoId);
  const cronoId = await criarCronograma(eng, contratoId, { inicio: "2026-11-02" });
  await gravarLinhaBase(eng, cronoId);
  await mudarSituacao(eng, obraId, "em_execucao", "OS 001/2026");
  const k = await obterContrato(gestor, contratoId);
  const atividade = (await obterCronograma(eng, cronoId)).atividades.find((x) => x.itemServicoId === k.itens[0].id)!;
  return { obraId, cronoId, atividade };
}

const pacote = (a: Ator, obraId: string, data: string): PacoteCampo => ({
  chave: randomUUID(), obraId, data, usuarioId: a.id, registradoEm: new Date().toISOString(), climaManha: "bom", climaTarde: "bom", condicao: "praticavel",
  relato: "Alvenaria do trecho 1.", linhas: [{ tipo: "efetivo", funcao: "Pedreiro", empresa: null, quantidade: 2 }], assinar: false, comoComplemento: false,
} as PacoteCampo);

describe("perfis do diário por obra", () => {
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
    campo = await novoUsuario(orgao, "campo");
    administrativo = await novoUsuario(orgao, "administrativo");
    admin = await novoUsuario(orgao, "administrativo", { administrador: true });
    empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Perfis Ltda", cnpj: "04.252.011/0001-10", tipo: "contratada" });
  });
  afterAll(fecharPool);

  it("sem configuração nada muda: cada perfil preenche e dá o visto como hoje", async () => {
    const { obraId } = await obraEmExecucao();
    const cfg = await configuracaoDoDiario(fiscal, obraId);
    expect(cfg).toMatchObject({ ...PADRAO_DO_DIARIO, padrao: true, podeConfigurar: false, alteradoEm: null, alteradoPor: null });
    expect(await consulta("select 1 from obra_diario_perfis where obra_id = $1", [obraId])).toHaveLength(0);
    await expect(configuracaoDoDiario(financeiro, obraId)).rejects.toThrow(SemPermissao);

    // Preencher: direção, engenheiro, fiscal e campo abrem e lançam; gestor, administrativo e financeiro não.
    const id = await abrirDiario(campo, obraId, "2026-11-10");
    for (const a of [direcao, eng, fiscal, campo]) {
      expect((await resumoDiarios(a, obraId, "2026-11")).podeLancar).toBe(true);
      expect((await obterDiario(a, id)).podeEditar).toBe(true);
      await adicionarLinha(a, id, { tipo: "efetivo", funcao: `Servente ${a.perfil}`, quantidade: 1 });
    }
    for (const a of [gestor, administrativo]) {
      expect((await resumoDiarios(a, obraId, "2026-11")).podeLancar).toBe(false);
      expect((await obterDiario(a, id)).podeEditar).toBe(false);
      await expect(abrirDiario(a, obraId, "2026-11-11")).rejects.toThrow(SemPermissao);
      await expect(adicionarLinha(a, id, { tipo: "efetivo", funcao: "Pintor", quantidade: 1 })).rejects.toThrow(SemPermissao);
      expect(await receberPacote(a, pacote(a, obraId, "2026-11-11"))).toMatchObject({ situacao: "recusado", mensagem: "Seu perfil não lança diário." });
    }
    await expect(abrirDiario(financeiro, obraId, "2026-11-11")).rejects.toThrow(SemPermissao);
    await expect(dadosParaCampo({ ...gestor, nome: "G", orgaoNome: "O" })).rejects.toThrow(SemPermissao);
    expect((await dadosParaCampo({ ...campo, nome: "C", orgaoNome: "O" })).obras.map((o) => o.id)).toContain(obraId);

    // Visto: direção, gestor e fiscal; nunca quem assinou.
    await salvarDiario(campo, id, { climaManha: "bom", climaTarde: "bom", condicao: "praticavel", relato: "Alvenaria." });
    await assinarDiario(eng, id);
    for (const a of [eng, campo, administrativo]) {
      expect((await obterDiario(a, id)).podeVisto).toBe(false);
      await expect(vistarDiario(a, id, null)).rejects.toThrow(SemPermissao);
      expect((await diariosSemVisto(a)).map((d) => d.id)).not.toContain(id);
    }
    for (const a of [direcao, gestor, fiscal]) {
      expect((await obterDiario(a, id)).podeVisto).toBe(true);
      expect((await diariosSemVisto(a)).map((d) => d.id)).toContain(id);
    }
    const tarefas = async (a: Ator) => (await tarefasDaObra(a, obraId)).todas.find((t) => t.chave === "diario:visto")!;
    expect(await tarefas(fiscal)).toMatchObject({ minha: true, responsavel: "fiscal Pessoa fiscal" });
    expect((await tarefas(eng)).minha).toBe(false);
    await vistarDiario(gestor, id, "Conferido.");
    expect((await obterDiario(fiscal, id)).vistoPor).toBe("Pessoa gestor_contrato");
  });

  it("só a direção ou um administrador configura, e a mudança fica na linha do tempo", async () => {
    const { obraId } = await obraEmExecucao();
    const escolha = { preenchem: ["administrativo", "campo"], visto: ["engenheiro"] };
    for (const a of [eng, fiscal, gestor, campo, administrativo, financeiro]) {
      await expect(salvarConfiguracaoDoDiario(a, obraId, escolha)).rejects.toThrow(SemPermissao);
    }
    await expect(salvarConfiguracaoDoDiario(direcao, obraId, { preenchem: ["financeiro"], visto: [] })).rejects.toThrow(/não consulta o diário/);
    // Marcar exatamente o padrão não cria configuração.
    expect(await salvarConfiguracaoDoDiario(direcao, obraId, PADRAO_DO_DIARIO)).toBe("igual");
    expect(await consulta("select 1 from obra_diario_perfis where obra_id = $1", [obraId])).toHaveLength(0);

    expect(await salvarConfiguracaoDoDiario(direcao, obraId, escolha)).toBe("gravada");
    const cfg = await configuracaoDoDiario(direcao, obraId);
    expect(cfg).toMatchObject({ preenchem: ["direcao", "administrativo", "campo"], visto: ["direcao", "engenheiro"], padrao: false, podeConfigurar: true, alteradoPor: "Pessoa direcao" });
    expect(cfg.alteradoEm).toBeInstanceOf(Date);
    expect(await salvarConfiguracaoDoDiario(direcao, obraId, escolha)).toBe("igual");
    // O administrador do sistema também altera.
    expect(await salvarConfiguracaoDoDiario(admin, obraId, { preenchem: ["campo"], visto: ["engenheiro", "fiscal"] })).toBe("gravada");
    const eventos = await consulta("select resumo, usuario_id from obra_evento where obra_id = $1 and resumo like 'Diário de obra: preenchem%' order by quando", [obraId]);
    expect(eventos).toEqual([
      { resumo: "Diário de obra: preenchem direção, administrativo, equipe de campo; dão o visto direção, engenheiro.", usuario_id: direcao.id },
      { resumo: "Diário de obra: preenchem direção, equipe de campo; dão o visto direção, engenheiro, fiscal.", usuario_id: admin.id },
    ]);
    // O banco guarda as mesmas travas.
    const direto = (preenchem: string, visto: string) => comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) =>
      c.query(`update obra_diario_perfis set preenchem = '${preenchem}'::perfil_usuario[], visto = '${visto}'::perfil_usuario[] where obra_id = $1`, [obraId]));
    await expect(direto("{campo}", "{direcao}")).rejects.toThrow(/fora do permitido/);
    await expect(direto("{direcao,financeiro}", "{direcao}")).rejects.toThrow(/fora do permitido/);
    await expect(comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) => c.query("delete from obra_diario_perfis where obra_id = $1", [obraId]))).rejects.toThrow();
    // Outro órgão não enxerga a configuração.
    const outro = await novoOrgao("Outro órgão");
    expect(await comContexto({ usuarioId: null, orgaoId: outro }, async (c) => (await c.query("select 1 from obra_diario_perfis")).rowCount)).toBe(0);
  });

  it("com configuração valem os perfis marcados, só nesta obra e só para os próximos lançamentos", async () => {
    const { obraId, cronoId, atividade } = await obraEmExecucao();
    const outra = await obraEmExecucao();
    // Antes da mudança: o fiscal preenche e dá o visto.
    const antigo = await abrirDiario(fiscal, obraId, "2026-11-10");
    await salvarDiario(fiscal, antigo, { climaManha: "bom", climaTarde: "bom", condicao: "praticavel", relato: "Alvenaria do trecho 1." });
    await assinarDiario(eng, antigo);
    await vistarDiario(fiscal, antigo, "Conferido em campo.");
    const aberto = await abrirDiario(fiscal, obraId, "2026-11-11");

    await salvarConfiguracaoDoDiario(direcao, obraId, { preenchem: ["administrativo", "campo"], visto: ["engenheiro"] });

    // Diário assinado e com visto fica como está.
    expect(await obterDiario(direcao, antigo)).toMatchObject({ situacao: "assinado", vistoPor: "Pessoa fiscal", vistoObservacao: "Conferido em campo." });
    // Preencher: agora administrativo e campo (e a direção); fiscal e engenheiro não.
    for (const a of [administrativo, campo, direcao, admin]) {
      expect((await obterDiario(a, aberto)).podeEditar).toBe(true);
      await adicionarLinha(a, aberto, { tipo: "efetivo", funcao: `Servente ${a.id.slice(0, 4)}`, quantidade: 1 });
    }
    for (const a of [fiscal, eng]) {
      expect((await obterDiario(a, aberto)).podeEditar).toBe(false);
      expect((await resumoDiarios(a, obraId, "2026-11")).podeLancar).toBe(false);
      await expect(adicionarLinha(a, aberto, { tipo: "efetivo", funcao: "Pintor", quantidade: 1 })).rejects.toThrow(/não preenche o diário desta obra/);
      await expect(abrirDiario(a, obraId, "2026-11-12")).rejects.toThrow(SemPermissao);
      await expect(salvarDiario(a, aberto, { climaManha: "bom", climaTarde: "bom", condicao: "praticavel", relato: "x" })).rejects.toThrow(SemPermissao);
      await expect(registrarAvancoSemanal(a, obraId, { cronogramaId: cronoId, atividadeId: atividade.id, semana: "2026-11-16", quantidade: "2" })).rejects.toThrow(SemPermissao);
      expect(await receberPacote(a, pacote(a, obraId, "2026-11-12"))).toMatchObject({ situacao: "recusado", mensagem: "Seu perfil não preenche o diário desta obra." });
    }
    expect((await registrarAvancoSemanal(administrativo, obraId, { cronogramaId: cronoId, atividadeId: atividade.id, semana: "2026-11-16", quantidade: "2" })).percentual).toBe(10);
    expect(await receberPacote(administrativo, pacote(administrativo, obraId, "2026-11-12"))).toMatchObject({ situacao: "enviado" });
    // O celular leva só as obras em que a pessoa preenche.
    const obrasDe = async (a: Ator) => (await dadosParaCampo({ ...a, nome: "N", orgaoNome: "O" })).obras.map((o) => o.id);
    expect(await obrasDe(fiscal)).toEqual(expect.arrayContaining([outra.obraId]));
    expect(await obrasDe(fiscal)).not.toContain(obraId);
    expect(await obrasDe(administrativo)).toEqual([obraId]);
    const painel = await painelDiarios(fiscal);
    expect(painel.linhas.find((l) => l.obra.id === obraId)!.podeLancar).toBe(false);
    expect(painel.linhas.find((l) => l.obra.id === outra.obraId)!.podeLancar).toBe(true);

    // A assinatura não muda: o engenheiro continua assinando, e o administrativo não assina.
    await salvarDiario(campo, aberto, { climaManha: "bom", climaTarde: "bom", condicao: "praticavel", relato: "Alvenaria do trecho 2." });
    await expect(assinarDiario(administrativo, aberto)).rejects.toThrow(SemPermissao);
    await expect(assinarDiario(fiscal, aberto)).rejects.toThrow(SemPermissao);
    await assinarDiario(direcao, aberto);

    // Visto: agora o engenheiro (e a direção, que aqui assinou); fiscal e gestor não.
    for (const a of [fiscal, gestor]) {
      expect((await obterDiario(a, aberto)).podeVisto).toBe(false);
      await expect(vistarDiario(a, aberto, null)).rejects.toThrow(/não dá o visto no diário desta obra/);
      expect((await diariosSemVisto(a)).map((d) => d.id)).not.toContain(aberto);
    }
    expect((await pendenciasDeCampo(fiscal)).some((p) => /seu visto/.test(p.texto))).toBe(false);
    expect((await obterDiario(direcao, aberto)).podeVisto).toBe(false); // quem assinou não dá o visto
    expect((await diariosSemVisto(eng)).map((d) => d.id)).toContain(aberto);
    const tarefa = (await tarefasDaObra(eng, obraId)).todas.find((t) => t.chave === "diario:visto")!;
    expect(tarefa).toMatchObject({ minha: true, responsavel: "direção e engenheiro responsável", responsavelId: null });
    expect((await tarefasDaObra(fiscal, obraId)).todas.find((t) => t.chave === "diario:visto")!.minha).toBe(false);
    // Quem só consulta ainda não complementa; quem dá o visto, sim.
    await expect(complementarDiario(fiscal, aberto, "Complemento do fiscal.")).rejects.toThrow(SemPermissao);
    await complementarDiario(eng, aberto, "Conferido com a equipe de campo.");
    await vistarDiario(eng, aberto, "Conferido.");
    expect((await obterDiario(eng, aberto)).vistoPor).toBe("Pessoa engenheiro");

    // A configuração não dá acesso a quem não participa da obra.
    const semVinculo = await novoUsuario(orgao, "administrativo");
    await expect(abrirDiario(semVinculo, obraId, "2026-11-13")).rejects.toThrow(/fora do seu acesso/);
    expect(await obrasDe(semVinculo).catch((e) => (e instanceof SemPermissao ? [] : Promise.reject(e)))).toEqual([]);

    // A outra obra segue o padrão.
    expect((await configuracaoDoDiario(fiscal, outra.obraId)).padrao).toBe(true);
    const la = await abrirDiario(fiscal, outra.obraId, "2026-11-10");
    await adicionarLinha(fiscal, la, { tipo: "efetivo", funcao: "Pedreiro", quantidade: 2 });
    await expect(abrirDiario(administrativo, outra.obraId, "2026-11-11")).rejects.toThrow(SemPermissao);

    // Voltar ao padrão devolve o comportamento de hoje.
    expect(await salvarConfiguracaoDoDiario(direcao, obraId, PADRAO_DO_DIARIO)).toBe("gravada");
    expect((await configuracaoDoDiario(direcao, obraId)).padrao).toBe(true);
    const novo = await abrirDiario(fiscal, obraId, "2026-11-13");
    expect((await obterDiario(fiscal, novo)).podeEditar).toBe(true);
    await expect(abrirDiario(administrativo, obraId, "2026-11-14")).rejects.toThrow(SemPermissao);
  });
});
