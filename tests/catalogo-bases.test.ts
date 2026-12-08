/**
 * Catálogo das bases (SINAPI, SICRO e SCO) no modo construção: busca por código e por característica,
 * mesmo código em fontes diferentes, item ausente, registro sem preço, dupla contagem, item avulso e
 * ligado ao elemento levado ao orçamento sem duplicar, e o levantamento de cobertura.
 * Usa UF ES e códigos 99xxxx próprios para não cruzar com as bases dos outros testes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi, type CargaSinapi } from "../src/servicos/importador-sinapi";
import type { Ator } from "../src/servicos/obras";
import { basesParaEstudo, buscarNoCatalogo, coberturaDasBases, conferirDuplicidade, fichaDoRegistro, listaDeCompras, type BaseUsada } from "../src/servicos/catalogo-bases";
import { criarEstudo, gerarOrcamento, obterEstudo, precosDoEstudo, salvarGeometria } from "../src/servicos/estudos-planta";
import { obterOrcamento } from "../src/servicos/orcamentos";
import type { Geometria } from "../src/servicos/planta/quantitativos";
import type { TipoInsumo } from "../src/servicos/precos";
import { novoOrgao, novoUsuario } from "./apoio";

let eng: Ator, tabSinapi: string, tabSicro: string, bases: BaseUsada[];

function carga(mes: string, insumos: [string, string, string, TipoInsumo, string][], comps: [string, string, string][], analitico: CargaSinapi["analitico"]): CargaSinapi {
  const c: CargaSinapi = {
    uf: "ES", mes, arquivos: ["Teste do catálogo"], insumos: new Map(), composicoes: new Map(),
    precos: { desonerado: new Map(), nao_desonerado: new Map() }, custos: { desonerado: new Map(), nao_desonerado: new Map() }, analitico, avisos: [],
  };
  for (const [codigo, descricao, unidade, tipo, preco] of insumos) {
    c.insumos.set(codigo, { descricao, unidade, tipo, grupo: null });
    if (preco) { c.precos.desonerado.set(codigo, { preco, origem: "Teste" }); c.precos.nao_desonerado.set(codigo, { preco, origem: "Teste" }); }
  }
  for (const [codigo, descricao, unidade] of comps) c.composicoes.set(codigo, { descricao, unidade, grupo: null });
  return c;
}

beforeAll(async () => {
  const sinapi = carga("2026-10-01", [
    ["990001", "TUBO DE CONCRETO ARMADO PARA AGUAS PLUVIAIS, CLASSE PA-1, COM ENCAIXE PONTA E BOLSA, DIAMETRO NOMINAL DE 400 MM", "M", "material", "180.00"],
    ["990002", "TUBO PVC, SERIE NORMAL, ESGOTO PREDIAL, DN 100 MM", "M", "material", "30.00"],
    ["990003", "PEDREIRO COM ENCARGOS COMPLEMENTARES", "H", "mao_de_obra", "25.00"],
    ["990004", "SERVENTE COM ENCARGOS COMPLEMENTARES", "H", "mao_de_obra", "18.00"],
    ["990005", "ANEL DE BORRACHA PARA TUBO DE ESGOTO DN 100 MM", "UN", "material", ""],
  ], [
    ["990100", "TUBO DE CONCRETO PARA REDES COLETORAS DE ÁGUAS PLUVIAIS, DIÂMETRO DE 400 MM, JUNTA RÍGIDA - FORNECIMENTO E ASSENTAMENTO. AF_12/2015", "M"],
    ["990101", "ASSENTAMENTO DE TUBO DE CONCRETO PARA REDES COLETORAS DE ÁGUAS PLUVIAIS, DIÂMETRO DE 400 MM, JUNTA RÍGIDA. AF_12/2015", "M"],
    ["990102", "TUBO DE PVC PARA REDE COLETORA DE ESGOTO DE PAREDE MACIÇA, DN 100 MM, JUNTA ELÁSTICA - FORNECIMENTO E ASSENTAMENTO. AF_01/2021", "M"],
    ["990103", "TUBO DE PVC PARA REDE COLETORA DE ESGOTO, DN 100 MM, COM ANEL - FORNECIMENTO E ASSENTAMENTO", "M"],
    ["990104", "ESCAVAÇÃO MECANIZADA DE VALA COM RETROESCAVADEIRA (CAPACIDADE 0,26 M3), PROFUNDIDADE ATÉ 1,5 M", "M3"],
  ], [
    { composicao: "990100", tipo: "insumo", item: "990001", coeficiente: "1.03" },
    { composicao: "990100", tipo: "insumo", item: "990003", coeficiente: "0.4" },
    { composicao: "990101", tipo: "insumo", item: "990003", coeficiente: "0.4" },
    { composicao: "990101", tipo: "insumo", item: "990004", coeficiente: "0.4" },
    { composicao: "990102", tipo: "insumo", item: "990002", coeficiente: "1.02" },
    { composicao: "990102", tipo: "insumo", item: "990003", coeficiente: "0.2" },
    { composicao: "990104", tipo: "insumo", item: "990004", coeficiente: "0.3" },
    // Insumo sem preço na competência: a composição aparece, mas sem preço válido.
    { composicao: "990103", tipo: "insumo", item: "990005", coeficiente: "1" },
  ]);
  const sicro = carga("2019-01-01", [
    ["M9901", "Tubo de concreto armado D = 100 mm - classe PA1", "m", "material", "41.00"],
    ["P9901", "Servente", "h", "mao_de_obra", "17.00"],
  ], [
    ["990200", "Tubo de concreto armado D = 100 mm - classe PA1 - fornecimento e assentamento", "m"],
    // Mesmo código de uma composição SINAPI: a fonte faz parte da identidade.
    ["990102", "Dreno longitudinal profundo para corte em solo - DPS 01", "m"],
  ], [
    { composicao: "990200", tipo: "insumo", item: "M9901", coeficiente: "1" },
    { composicao: "990200", tipo: "insumo", item: "P9901", coeficiente: "0.5" },
    { composicao: "990102", tipo: "insumo", item: "P9901", coeficiente: "1.2" },
  ]);
  const c = await pool().connect();
  try {
    await c.query("begin");
    tabSinapi = (await gravarCargaSinapi(c, sinapi, "sinapi")).find((x) => x.regime === "desonerado")!.tabelaId;
    tabSicro = (await gravarCargaSinapi(c, sicro, "sicro")).find((x) => x.regime === "desonerado")!.tabelaId;
    // Cadastrada sem composição analítica (como 182 composições da SINAPI 10/2026).
    await c.query("select set_config('app.carga_precos', 'sim', true)");
    await c.query(`insert into composicao (orgao_id, fonte, codigo, descricao, unidade, aprovada) values (null, 'sinapi', '990105', 'LOCAÇÃO DE ROLO COMPACTADOR (SEM ESTRUTURA)', 'H', true) on conflict do nothing`);
    await c.query("update tabela_preco set situacao = 'liberada' where id = any($1)", [[tabSinapi, tabSicro]]);
    await c.query("commit");
  } finally { c.release(); }
  eng = await novoUsuario(await novoOrgao("Órgão do catálogo"), "engenheiro");
  bases = await basesParaEstudo(eng, tabSinapi);
});
afterAll(fecharPool);

describe("bases do estudo", () => {
  it("usa a base principal e a SICRO da mesma UF, avisando o regime", () => {
    expect(bases.map((b) => b.fonte)).toEqual(expect.arrayContaining(["sinapi", "sicro"]));
    expect(bases.find((b) => b.principal)!.tabelaId).toBe(tabSinapi);
    expect(bases.find((b) => b.fonte === "sicro")!.tabelaId).toBe(tabSicro);
  });
});

describe("busca no catálogo", () => {
  it("por código: o código exato vem primeiro, com fonte, unidade, preço e competência", async () => {
    const r = await buscarNoCatalogo(eng, { bases, termo: "990100", todo: true });
    expect(r.registros[0]).toMatchObject({ fonte: "sinapi", codigo: "990100", unidade: "M", situacao: "com_preco", mes: "2026-10", regime: "desonerado", localidade: "ES" });
    expect(Number(r.registros[0].custo)).toBeCloseTo(1.03 * 180 + 0.4 * 25, 2);
  });

  it("por característica: DN 100 nominal e D = 100 mm informado aparecem distintos, só nas fontes onde existem", async () => {
    for (const termo of ["tubo DN 100", "DN100", "tubo 100 mm"]) {
      const r = await buscarNoCatalogo(eng, { bases, termo, todo: true });
      const sinapi = r.registros.find((x) => x.codigo === "990102" && x.fonte === "sinapi")!;
      const sicro = r.registros.find((x) => x.codigo === "990200")!;
      expect(sinapi.diametro).toBe("nominal");
      expect(sicro.diametro).toBe("dimensao");
      expect(Object.keys(r.porFonte).sort()).toEqual(["sicro", "sinapi"]);
      // A DN 400 não entra numa busca de 100.
      expect(r.registros.some((x) => x.codigo === "990100")).toBe(false);
    }
  });

  it("item que existe numa fonte só", async () => {
    const r = await buscarNoCatalogo(eng, { bases, termo: "990200", todo: true });
    expect(r.porFonte).toEqual({ sicro: 1 });
    expect(r.registros[0].ref).toBe("sicro:990200");
  });

  it("mesmo código em bases diferentes: duas referências distintas", async () => {
    const r = await buscarNoCatalogo(eng, { bases, termo: "990102", todo: true });
    const refs = r.registros.filter((x) => x.codigo === "990102").map((x) => x.ref).sort();
    expect(refs).toEqual(["990102", "sicro:990102"]);
  });

  it("sem correspondência: nada é inventado", async () => {
    const r = await buscarNoCatalogo(eng, { bases, termo: "xyzabc tubo", todo: true });
    expect(r.total).toBe(0);
    expect(r.registros).toEqual([]);
  });

  it("registro sem preço é tratado à parte do ausente", async () => {
    const semInsumo = (await buscarNoCatalogo(eng, { bases, termo: "990103", todo: true })).registros[0];
    expect(semInsumo).toMatchObject({ situacao: "sem_preco", custo: null });
    expect(semInsumo.motivo).toMatch(/insumo\(s\) sem preço/);
    const semEstrutura = (await buscarNoCatalogo(eng, { bases, termo: "990105", todo: true })).registros[0];
    expect(semEstrutura).toMatchObject({ situacao: "sem_preco" });
    expect(semEstrutura.motivo).toMatch(/sem composição analítica/);
  });

  it("caminho por tipo de obra: drenagem / condução encontra tubos", async () => {
    const r = await buscarNoCatalogo(eng, { bases, termo: "990", contexto: "drenagem", disciplina: "conducao" });
    expect(r.registros.some((x) => x.codigo === "990100")).toBe(true);
    // Escavação não é condução.
    expect(r.registros.some((x) => x.codigo === "990104")).toBe(false);
  });

  it("filtro pela unidade do serviço ao trocar referência", async () => {
    const r = await buscarNoCatalogo(eng, { bases, termo: "990", todo: true, unidade: "M3" });
    expect(r.registros.map((x) => x.codigo)).toEqual(["990104"]);
  });
});

describe("ficha e dupla contagem", () => {
  it("a ficha mostra o que a composição já inclui", async () => {
    const f = await fichaDoRegistro(eng, "990100", bases);
    expect(f.materiaisIncluidos.map((m) => m.codigo)).toContain("990001");
    expect(f.incluiMaoDeObra).toBe(true);
    expect(f.linhas).toHaveLength(2);
  });

  it("insumo que a composição já fornece é dupla contagem certa; dois assentamentos do mesmo diâmetro, provável", async () => {
    const tubo = await conferirDuplicidade(eng, "i:sinapi:990001", [{ ref: "990100", rotulo: "Tubo" }], bases);
    expect(tubo[0]).toMatchObject({ nivel: "certo" });
    const assent = await conferirDuplicidade(eng, "990101", [{ ref: "990100", rotulo: "Tubo" }], bases);
    expect(assent[0]).toMatchObject({ nivel: "provavel" });
    expect(await conferirDuplicidade(eng, "990104", [{ ref: "990100", rotulo: "Tubo" }], bases)).toEqual([]);
  });
});

describe("lista de compras", () => {
  it("explode os serviços em materiais, deixa mão de obra fora e conta uma vez o material lançado em dobro", async () => {
    const l = await listaDeCompras(eng, [
      { ref: "990100", quantidade: 10, nome: "Tubo de concreto 400 mm", unidade: "M" },
      { ref: "i:sinapi:990001", quantidade: 10, nome: "Tubo avulso", unidade: "M" },
      { ref: "990102", quantidade: 5, nome: "Tubo PVC 100", unidade: "M" },
      { ref: "sicro:990200", quantidade: 4, nome: "Tubo SICRO", unidade: "m" },
      { ref: "990105", quantidade: 2, nome: "Rolo", unidade: "H" },
      // Unidade do desenho diferente da referência: não entra (o orçamento também deixa pendente).
      { ref: "990104", quantidade: 3, nome: "Escavação", unidade: "M" },
    ], bases);
    const concreto = l.linhas.find((x) => x.codigo === "990001")!;
    expect(concreto.quantidade).toBeCloseTo(10.3, 4);
    expect(concreto.total).toBeCloseTo(1854, 2);
    expect(concreto.duplicado).toEqual({ quantidade: 10, valor: 1800 });
    expect(concreto.origens.map((o) => o.via).sort()).toEqual(["composicao", "direto"]);
    expect(l.linhas.find((x) => x.codigo === "990002")!.quantidade).toBeCloseTo(5.1, 4);
    const sicro = l.linhas.find((x) => x.codigo === "M9901")!;
    expect(sicro).toMatchObject({ fonte: "sicro", quantidade: 4, total: 164 });
    expect(l.linhas.some((x) => x.natureza === "mao_de_obra")).toBe(false);
    expect(l.semEstrutura).toEqual(["990105"]);
    expect(l.duplicado).toBe(1800);
    expect(l.total).toBeCloseTo(1854 + 153 + 164, 2);
  });
});

describe("item do catálogo no estudo e no orçamento", () => {
  const desenho = (largura: number): Geometria => ({
    versao: 1, terreno: { largura: 30, profundidade: 30 }, config: { estrutura: { ligada: false, soleira: 0 } },
    elementos: [{ id: "esc1", item: "escavacao", situacao: "executar", pontos: [[0, 0], [largura, 0], [largura, 4], [0, 4]], fechado: true, props: { profundidade: 0.5, "omitir:escavacao": 1 } }],
    manuais: [
      // Componente ligado ao perímetro da escavação, de outra fonte.
      { id: "m1", codigo: "sicro:990200", nome: "Tubo de concreto D = 100 mm", unidade: "m", quantidade: 0, etapa: "Drenagem", elementoId: "esc1", medida: "perimetro" },
      // Serviço direto com quantidade informada, insumo.
      { id: "m2", codigo: "i:sinapi:990002", nome: "Tubo PVC DN 100", unidade: "M", quantidade: 12, etapa: "Drenagem" },
      // Mesmo elemento, composição da base principal, volume com fator.
      { id: "m3", codigo: "990104", nome: "Escavação de vala", unidade: "M3", quantidade: 0, etapa: "Movimento de terra", elementoId: "esc1", medida: "volume", fator: 1.1 },
    ],
  });

  it("guarda, reabre, gera com a fonte certa e não duplica ao gerar de novo", async () => {
    const id = await criarEstudo(eng, { nome: "Rede de teste", tipo: "drenagem", tabelaId: tabSinapi, largura: 30, profundidade: 30 });
    let e = await obterEstudo(eng, id);
    await salvarGeometria(eng, id, desenho(10), e.revisao);
    e = await obterEstudo(eng, id);
    expect(e.geometria.manuais!.find((m) => m.id === "m1")).toMatchObject({ elementoId: "esc1", medida: "perimetro", codigo: "sicro:990200" });
    expect(e.geometria.manuais!.find((m) => m.id === "m3")).toMatchObject({ fator: 1.1 });

    const { precos } = await precosDoEstudo(eng, e);
    expect(precos["sicro:990200"]).toMatchObject({ fonte: "sicro", tabelaId: tabSicro, tipo: "composicao" });
    expect(precos["i:sinapi:990002"]).toMatchObject({ fonte: "sinapi", tipo: "insumo" });

    const { agrupar, quantitativos } = await import("../src/servicos/planta/quantitativos");
    const linhas = agrupar(quantitativos(e.geometria).lancamentos, precos);
    expect(linhas.filter((l) => l.unitario == null || l.unidadeDiferente).map((l) => `${l.codigo} ${l.unidade}`)).toEqual([]);
    const r1 = await gerarOrcamento(eng, id);
    expect(r1.criados).toBe(3);
    let o = await obterOrcamento(eng, r1.orcamentoId);
    const itens = () => o.etapas.flatMap((x) => x.itens);
    expect(itens().find((i) => i.codigo === "990200")!.quantidade).toBe("28.0000"); // perímetro 2 × (10 + 4)
    expect(itens().find((i) => i.codigo === "990002")!.quantidade).toBe("12.0000");
    expect(itens().find((i) => i.codigo === "990104")!.quantidade).toBe("22.0000"); // 10 × 4 × 0,5 × 1,1

    const r2 = await gerarOrcamento(eng, id);
    expect(r2).toMatchObject({ criados: 0, atualizados: 0, removidos: 0 });

    // Mudar o elemento atualiza só o que depende dele.
    e = await obterEstudo(eng, id);
    await salvarGeometria(eng, id, desenho(12), e.revisao);
    const r3 = await gerarOrcamento(eng, id);
    expect(r3).toMatchObject({ criados: 0, atualizados: 2, removidos: 0 });
    o = await obterOrcamento(eng, r1.orcamentoId);
    expect(itens()).toHaveLength(3);
    expect(itens().find((i) => i.codigo === "990200")!.quantidade).toBe("32.0000");
  });

  it("recusa referência mal formada no estudo", async () => {
    const id = await criarEstudo(eng, { nome: "Inválido", tipo: "drenagem", tabelaId: tabSinapi, largura: 30, profundidade: 30 });
    const e = await obterEstudo(eng, id);
    const g = desenho(10);
    g.manuais![1] = { ...g.manuais![1], codigo: "x:'; drop" };
    await expect(salvarGeometria(eng, id, g, e.revisao)).rejects.toThrow(/Referência de item inválida/);
  });
});

describe("cobertura das bases", () => {
  it("conta carregados, pesquisáveis e utilizáveis por tabela e lista os sem preço com o motivo", async () => {
    const c = await coberturaDasBases(eng, true);
    const t = c.tabelas.find((x) => x.tabelaId === tabSinapi)!;
    expect(t.composicoes.carregadas).toBeGreaterThanOrEqual(6);
    expect(t.composicoes.pesquisaveis).toBe(t.composicoes.carregadas);
    expect(c.pendencias.some((p) => p.codigo === "990105" && /sem composição analítica/.test(p.motivo))).toBe(true);
    expect(c.pendencias.some((p) => p.codigo === "990103" && /sem preço/.test(p.motivo))).toBe(true);
    expect(c.pendencias.some((p) => p.codigo === "990005" && p.tipo === "insumo")).toBe(true);
    expect(c.confundiveis.some((x) => x.codigo === "990102")).toBe(true);
    expect(c.matriz.length).toBeGreaterThan(40);
  });
});
