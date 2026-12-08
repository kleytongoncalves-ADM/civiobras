import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { fecharPool, pool } from "../src/lib/db";
import { equivalentes, termosDaBusca } from "../src/lib/sinonimos";
import { calcularCpm } from "../src/servicos/cpm";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { etapaCanonica, etapaExistente, etapaSugerida, mesmaEtapa, sugerirSequencia, ETAPAS_DA_OBRA, ETAPA_DO_ASSUNTO } from "../src/servicos/etapas-obra";
import { lerCodigoEstruturado } from "../src/servicos/importador-sinapi";
import { coberturaDasClasses, linhasDoCatalogo, validarGrupo } from "../src/servicos/matriz-classificacao";
import { aprovarMedicao, atestarMedicao, criarMedicao, medicaoPorEtapa, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import {
  adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, etapaPeloNome, obterOrcamento, salvarCronograma, salvarDadosGerais,
} from "../src/servicos/orcamentos";
import { aplicarSequenciaUsual, prazoEstimado } from "../src/servicos/prazo-estimado";
import { buscarComposicoes, classificacaoDaComposicao, opcoesDeFiltro } from "../src/servicos/precos";
import { CATALOGO } from "../src/servicos/planta/catalogo";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

afterAll(fecharPool);

describe("nomes usuais na busca da base", () => {
  it("mantém expressões de mais de uma palavra e amplia pelos nomes oficiais", () => {
    expect(termosDaBusca("boca de lobo dupla")).toEqual(["boca de lobo", "dupla"]);
    expect(termosDaBusca("caixa d'água 1000")).toEqual(["caixa d'água", "1000"]);
    expect(equivalentes("Reboco")).toEqual(expect.arrayContaining(["massa única", "emboço"]));
    expect(equivalentes("meio-fio")).toContain("guia");
    expect(equivalentes("parede")).toEqual(["parede"]);
  });
});

describe("código estruturado do SINAPI", () => {
  it("aceita o formato do manual e recusa o resto", () => {
    expect(lerCodigoEstruturado(" 01.pare.alve.010/01 ")).toBe("01.PARE.ALVE.010/01");
    expect(lerCodigoEstruturado("103316")).toBeNull();
    expect(lerCodigoEstruturado("01.PAREDE.010/01")).toBeNull();
  });
});

describe("etapas da obra", () => {
  it("todo assunto e toda etapa do catálogo do modo construção caem numa etapa da lista", () => {
    for (const e of Object.values(ETAPA_DO_ASSUNTO)) expect(ETAPAS_DA_OBRA).toContain(e);
    const fora = new Set(CATALOGO.flatMap((i) => i.regras.map((r) => r.etapa)).filter((e) => !etapaCanonica(e)));
    expect([...fora]).toEqual([]);
  });

  it("reconhece o nome antigo do assunto e o nome do modo construção como a mesma etapa", () => {
    expect(mesmaEtapa("Alvenaria e vedações", "Paredes e vedações")).toBe(true);
    expect(mesmaEtapa("Revestimentos e forros", "REVESTIMENTOS")).toBe(true);
    expect(mesmaEtapa("Pintura · Superior", "Pintura · Térreo")).toBe(false);
    expect(mesmaEtapa("Pintura · Superior", "Pintura · Superior")).toBe(true);
    expect(mesmaEtapa("Pintura", "Pisos")).toBe(false);
    expect(etapaSugerida("alvenaria", "Alvenaria e vedações")).toBe("Paredes e vedações");
    expect(etapaSugerida(null, "Etapa própria")).toBe("Etapa própria");
    expect(etapaExistente([{ id: "1", nome: "Alvenaria e vedações" }], "Paredes e vedações")?.id).toBe("1");
  });

  it("sugere a sequência usual sem ciclo, pulando etapas que não existem", () => {
    const etapas = ["Serviços preliminares", "Fundações", "Alvenaria e vedações", "Cobertura", "Revestimentos", "Pintura", "Administração local", "Etapa própria"]
      .map((nome, i) => ({ ordem: i + 1, nome }));
    const s = sugerirSequencia(etapas);
    expect(s.get(3)).toEqual([2]); // paredes depois da fundação
    expect(s.get(4)).toEqual([3]); // cobertura depois das paredes (a estrutura não existe: herda dela)
    expect(s.get(6)).toEqual([5]); // pintura depois do revestimento (esquadrias e pisos não existem)
    expect(s.has(7)).toBe(false); // administração corre a obra toda
    expect(s.has(8)).toBe(false); // nome próprio fica sem sugestão
    const deps = [...s].flatMap(([o, ps]) => ps.map((p) => ({ atividadeId: String(o), predecessoraId: String(p), tipo: "TI" as const, defasagem: 0 })));
    expect(() => calcularCpm(etapas.map((e) => ({ id: String(e.ordem), duracao: 1 })), deps)).not.toThrow();
  });

  it("a sequência completa com todas as etapas não forma ciclo", () => {
    const etapas = ETAPAS_DA_OBRA.map((nome, i) => ({ ordem: i + 1, nome }));
    const s = sugerirSequencia(etapas);
    const deps = [...s].flatMap(([o, ps]) => ps.map((p) => ({ atividadeId: String(o), predecessoraId: String(p), tipo: "TI" as const, defasagem: 0 })));
    expect(() => calcularCpm(etapas.map((e) => ({ id: String(e.ordem), duracao: 1 })), deps)).not.toThrow();
  });
});

describe("matriz do catálogo", () => {
  it("toda regra do catálogo vira linha com código, medida, unidade e etapa", () => {
    const linhas = linhasDoCatalogo();
    const regras = CATALOGO.reduce((s, i) => s + i.regras.length, 0);
    expect(linhas.length).toBeGreaterThanOrEqual(regras * 0.9);
    for (const l of linhas) {
      expect(l.codigo).toBeTruthy();
      expect(l.medida).toBeTruthy();
      expect(l.etapaNaLista).toBe(true);
    }
    const parede = linhas.filter((l) => l.item === "parede");
    expect(parede.find((l) => l.codigo === "103328")).toMatchObject({ unidadeRegra: "M2", etapa: "Paredes e vedações" });
  });
});

let orgao: string, eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, nd: string;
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
});

/** Composições públicas do SINAPI só para conferir a classificação (sem preço: códigos fora da faixa real). */
async function semearSinapi(linhas: { codigo: string; grupo: string; estruturado?: string }[]) {
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.carga_precos', 'sim', true)");
    // Hoje todo grupo SINAPI tem classe conferida; um grupo ambíguo só de teste exercita a revisão.
    await c.query(`insert into grupo_classe (grupo, situacao, candidatas) values ('Grupo ambíguo de teste', 'a_revisar', '{REVE,PARE}') on conflict do nothing`);
    for (const l of linhas) {
      await c.query(
        `insert into composicao (orgao_id, fonte, codigo, descricao, unidade, grupo, codigo_estruturado)
         values (null, 'sinapi', $1, $2, 'M2', $3, $4) on conflict do nothing`, [l.codigo, `SERVIÇO DE TESTE ${l.codigo}`, l.grupo, l.estruturado ?? null]);
    }
    await c.query("select classificar_oficial('sinapi')");
    await c.query("commit");
  } finally { c.release(); }
  const r = await pool().query("select codigo, classe, classe_origem, assunto_id from composicao where fonte = 'sinapi' and codigo = any($1)", [linhas.map((l) => l.codigo)]);
  return new Map(r.rows.map((x) => [x.codigo, x]));
}

describe("classe oficial na base de preços", () => {
  it("usa o código estruturado quando existe, o grupo quando a correspondência é única e deixa em branco os ambíguos", async () => {
    const m = await semearSinapi([
      { codigo: "9900601", grupo: "Alvenaria de Vedação" },
      { codigo: "9900602", grupo: "Grupo ambíguo de teste" },
      { codigo: "9900603", grupo: "Grupo ambíguo de teste", estruturado: "01.REVE.FORR.010/01" },
      { codigo: "9900604", grupo: "Livro SINAPI: Cálculos e Parâmetros" },
      { codigo: "9900605", grupo: "Grupo que a Caixa ainda não publicou" },
    ]);
    expect(m.get("9900601")).toMatchObject({ classe: "PARE", classe_origem: "grupo", assunto_id: "alvenaria" });
    expect(m.get("9900602")).toMatchObject({ classe: null, classe_origem: null });
    expect(m.get("9900603")).toMatchObject({ classe: "REVE", classe_origem: "arquivo" });
    expect(m.get("9900604")?.classe).toBeNull();
    expect(m.get("9900605")?.classe).toBeNull();

    const id = (await pool().query("select id from composicao where fonte = 'sinapi' and codigo = '9900601'")).rows[0].id;
    const cl = await classificacaoDaComposicao(eng, id);
    expect(cl).toMatchObject({ classe: { sigla: "PARE", origem: "grupo" }, macrotema: { numero: 1, pelo: "grupo" }, caminho: ["Alvenaria de Vedação"], assunto: "Alvenaria e vedações" });
    const amb = (await pool().query("select id from composicao where fonte = 'sinapi' and codigo = '9900602'")).rows[0].id;
    expect((await classificacaoDaComposicao(eng, amb)).revisao).toMatchObject({ situacao: "a_revisar", candidatas: ["REVE", "PARE"] });
  });

  it("a validação pela plataforma registra quem validou e reclassifica o grupo; desfazer volta para revisão", async () => {
    const dono = (await pool().query(
      "insert into dono_plataforma (nome, email, senha_hash) values ('Dono Teste', $1, 'x') returning id, nome", [`dono${Date.now()}@teste.br`])).rows[0];
    await validarGrupo(dono, "sinapi", "Grupo ambíguo de teste", "REVE");
    let r = (await pool().query("select classe, classe_origem from composicao where fonte = 'sinapi' and codigo = '9900602'")).rows[0];
    expect(r).toEqual({ classe: "REVE", classe_origem: "grupo" });
    const g = (await coberturaDasClasses(eng)).revisar.find((x) => x.grupo === "Grupo ambíguo de teste")!;
    expect(g).toMatchObject({ situacao: "validado", classe: "REVE", validadoPor: "Dono Teste" });
    await expect(validarGrupo(dono, "sinapi", "Grupo ambíguo de teste", "XXXX")).rejects.toThrow(/classes oficiais/);
    await expect(validarGrupo(dono, "sinapi", "Alvenaria de Vedação", "PARE")).rejects.toThrow(/não encontrado/);
    await validarGrupo(dono, "sinapi", "Grupo ambíguo de teste", null);
    r = (await pool().query("select classe from composicao where fonte = 'sinapi' and codigo = '9900602'")).rows[0];
    expect(r.classe).toBeNull();
    // O código estruturado continua mandando.
    r = (await pool().query("select classe from composicao where fonte = 'sinapi' and codigo = '9900603'")).rows[0];
    expect(r.classe).toBe("REVE");
  });

  it("classifica SICRO pelo grupo de serviço do DNIT e SCO-Rio pela família, com validação nas duas bases", async () => {
    const c = await pool().connect();
    try {
      await c.query("begin");
      await c.query("select set_config('app.carga_precos', 'sim', true)");
      for (const [fonte, codigo] of [["sicro", "4099901"], ["sicro", "5299901"], ["sicro", "2699901"], ["sco", "BP 99.05.0001"], ["sco", "RV 99.05.0001"]])
        await c.query(`insert into composicao (orgao_id, fonte, codigo, descricao, unidade) values (null, $1, $2, $3, 'm²') on conflict do nothing`,
          [fonte, codigo, `Serviço de teste ${codigo}`]);
      await c.query("select classificar_oficial('sicro')");
      await c.query("select classificar_oficial('sco')");
      await c.query("commit");
    } finally { c.release(); }
    const cl = async (fonte: string, codigo: string) =>
      (await pool().query("select id, classe, classe_origem from composicao where orgao_id is null and fonte = $1 and codigo = $2", [fonte, codigo])).rows[0];
    expect(await cl("sicro", "4099901")).toMatchObject({ classe: "PAVI", classe_origem: "grupo" });
    expect((await cl("sicro", "5299901")).classe).toBeNull();
    expect((await cl("sicro", "2699901")).classe).toBeNull();
    expect(await cl("sco", "BP 99.05.0001")).toMatchObject({ classe: "PAVI", classe_origem: "grupo" });
    expect((await cl("sco", "RV 99.05.0001")).classe).toBeNull();

    const pav = await classificacaoDaComposicao(eng, (await cl("sicro", "4099901")).id);
    expect(pav).toMatchObject({ classe: { sigla: "PAVI" }, macrotema: null, caminho: ["Grupo 40 · Serviços de Pavimentação"] });
    const sinal = await classificacaoDaComposicao(eng, (await cl("sicro", "5299901")).id);
    expect(sinal.revisao).toMatchObject({ situacao: "a_revisar", candidatas: ["URBA", "PAVI"] });

    const cob = await coberturaDasClasses(eng);
    expect(cob.fontes.map((f) => f.fonte)).toEqual(["sinapi", "sicro", "sco"]);
    expect(cob.revisar.find((g) => g.fonte === "sicro" && g.grupo === "26")).toMatchObject({ situacao: "sem_classe", nome: "Serviços de Aparelho de Mudança de Via" });

    const dono = (await pool().query(
      "insert into dono_plataforma (nome, email, senha_hash) values ('Dona SCO', $1, 'x') returning id, nome", [`dono-sco${Date.now()}@teste.br`])).rows[0];
    await validarGrupo(dono, "sco", "RV", "REVE");
    expect(await cl("sco", "RV 99.05.0001")).toMatchObject({ classe: "REVE", classe_origem: "grupo" });
    await expect(validarGrupo(dono, "sicro", "26", "SEDI")).rejects.toThrow(/não encontrado/);
    await expect(validarGrupo(dono, "orse", "RV", "REVE")).rejects.toThrow(/Base/);
    await validarGrupo(dono, "sco", "RV", null);
    expect((await cl("sco", "RV 99.05.0001")).classe).toBeNull();
  });

  it("filtra por grupo, unidade e papel, e procura pelo nome usual", async () => {
    const ops = await opcoesDeFiltro(eng, nd);
    expect(ops.unidades.length).toBeGreaterThan(0);
    const todas = await buscarComposicoes(eng, { tabelaId: nd, limite: 100 });
    const auxiliares = await buscarComposicoes(eng, { tabelaId: nd, limite: 100, papel: "auxiliar" });
    const principais = await buscarComposicoes(eng, { tabelaId: nd, limite: 100, papel: "principal" });
    expect(auxiliares.length + principais.length).toBe(todas.length);
    expect(auxiliares.every((k) => (k.usadaEm ?? 0) > 0)).toBe(true);
    const m2 = await buscarComposicoes(eng, { tabelaId: nd, limite: 100, unidade: "m2" });
    expect(m2.every((k) => k.unidade.toUpperCase() === "M2")).toBe(true);
    // "reboco" encontra a massa única/emboço pela descrição oficial
    const reboco = await buscarComposicoes(eng, { tabelaId: nd, busca: "reboco" });
    const oficial = await buscarComposicoes(eng, { tabelaId: nd, busca: "emboço" });
    expect(reboco.map((k) => k.id)).toEqual(expect.arrayContaining(oficial.map((k) => k.id)));
  });
});

let seq = 0;
async function orcamentoComEtapas() {
  const obraId = await criarObra(eng, dadosObra());
  await vincular(direcao, obraId, gestor.id, "gestor_contrato");
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  const orc = await criarOrcamento(eng, { obraId, nome: "Sequência", tabelaId: nd });
  const comp = async (busca: string) => (await buscarComposicoes(eng, { tabelaId: nd, busca }))[0];
  const alv = await adicionarEtapa(eng, orc, "Alvenaria e vedações");
  const rev = await adicionarEtapa(eng, orc, "Revestimentos");
  await adicionarComposicao(eng, orc, (await comp("alvenaria")).id, { etapaId: alv, quantidade: "20" });
  await adicionarComposicao(eng, orc, (await comp("chapisco")).id, { etapaId: rev, quantidade: "40" });
  return { obraId, orc, alv, rev };
}

describe("etapas no orçamento", () => {
  it("o modo construção reaproveita a etapa equivalente em vez de criar outra", async () => {
    const { orc, alv } = await orcamentoComEtapas();
    expect(await etapaPeloNome(eng, orc, "Paredes e vedações")).toBe(alv);
    const nova = await etapaPeloNome(eng, orc, "Pintura");
    expect((await obterOrcamento(eng, orc)).etapas.map((e) => e.nome)).toEqual(["Alvenaria e vedações", "Revestimentos", "Pintura"]);
    expect(nova).toBeTruthy();
  });

  it("sugere e aplica a sequência usual só nas etapas sem dependência", async () => {
    const { orc } = await orcamentoComEtapas();
    let p = await prazoEstimado(eng, orc);
    expect(p.etapas.find((e) => e.nome === "Revestimentos")!.sugerida).toBe("1");
    expect(p.etapas.find((e) => e.nome.endsWith("Alvenaria e vedações"))!.sugerida).toBe("");
    expect(await aplicarSequenciaUsual(eng, orc)).toBe(1);
    p = await prazoEstimado(eng, orc);
    expect(p.etapas.find((e) => e.nome === "Revestimentos")).toMatchObject({ dependeDe: "1", sugerida: "" });
    expect(await aplicarSequenciaUsual(eng, orc)).toBe(0);
  });
});

describe("medição por etapa", () => {
  it("mostra contratado, última medição, acumulado e saldo por etapa, só com medições aprovadas", async () => {
    const { orc } = await orcamentoComEtapas();
    await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
    const o = await obterOrcamento(eng, orc);
    await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: Object.fromEntries(o.etapas.map((e) => [e.id, { 1: "100" }])) });
    await aprovarOrcamento(eng, orc);
    const empresaId = await salvarEmpresa(direcao, { razaoSocial: `Construtora Etapas ${++seq}`, cnpj: "04.252.011/0001-10", tipo: "contratada" }).catch(async () =>
      (await pool().query("select id from empresa where cnpj = '04252011000110' limit 1")).rows[0].id);
    const contratoId = await criarContrato(gestor, {
      orcamentoId: orc, empresaId, numero: `ET-${Date.now()}`, objeto: "Etapas", regime: "preco_unitario", natureza: "obra_nova",
      dataAssinatura: "2026-11-02", dataOrdemServico: "2026-11-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", gestorId: gestor.id, fiscalId: fiscal.id,
    });
    await assinarContrato(gestor, contratoId);
    const k = await obterContrato(gestor, contratoId);
    const [alvenaria, chapisco] = k.itens;
    const periodo = { periodoInicio: "2026-11-02", periodoFim: "2026-11-15" };

    const m1 = await criarMedicao(eng, contratoId, periodo);
    await salvarBoletim(eng, m1, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "8", memoria: "4 x 2" }, { itemServicoId: chapisco.id, quantidade: "", memoria: "" }] });
    // Antes de aprovar, nada conta.
    let v = await medicaoPorEtapa(gestor, contratoId);
    expect(v.ultimaMedicao).toBeNull();
    expect(v.etapas.find((e) => e.nome.endsWith("Alvenaria e vedações"))!.itens[0]).toMatchObject({ acumulado: "0.0000", saldo: "20.0000" });
    await atestarMedicao(fiscal, m1, "ok");
    await aprovarMedicao(gestor, m1);

    const periodo2 = { periodoInicio: "2026-11-16", periodoFim: "2026-11-30" };
    const m2 = await criarMedicao(eng, contratoId, periodo2);
    await salvarBoletim(eng, m2, { ...periodo2, linhas: [{ itemServicoId: alvenaria.id, quantidade: "5", memoria: "Pano B" }, { itemServicoId: chapisco.id, quantidade: "10", memoria: "Face A" }] });
    await atestarMedicao(fiscal, m2, "ok");
    await aprovarMedicao(gestor, m2);

    v = await medicaoPorEtapa(gestor, contratoId);
    expect(v.ultimaMedicao).toBe(2);
    const alv = v.etapas.find((e) => e.nome.endsWith("Alvenaria e vedações"))!;
    expect(alv.itens[0]).toMatchObject({ contratado: "20.0000", ultimo: "5.0000", acumulado: "13.0000", saldo: "7.0000", pct: 65 });
    const rev = v.etapas.find((e) => e.nome.endsWith("Revestimentos"))!;
    expect(rev.itens[0]).toMatchObject({ contratado: "40.0000", ultimo: "10.0000", acumulado: "10.0000", saldo: "30.0000", pct: 25 });
    expect(Number(alv.saldo)).toBeCloseTo(Number(alv.valorContratado) - Number(alv.valorAcumulado), 2);
    expect(v.etapas.map((e) => e.nome)).toEqual(["1. Alvenaria e vedações", "2. Revestimentos"]);
  });
});
