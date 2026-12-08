/**
 * Motivo do "Sem preço" na lista de Montar orçamento e o serviço equivalente com preço em outra base.
 * Usa UF MG e códigos 97xxxx próprios para não cruzar com as bases dos outros testes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { ehEquivalente, motivoSemPreco, palavrasChave, semelhanca } from "../src/lib/sem-preco";
import { alternativasComPreco, buscarServicos } from "../src/servicos/assistente";
import { gravarCargaSinapi, type CargaSinapi } from "../src/servicos/importador-sinapi";
import type { Ator } from "../src/servicos/obras";
import type { TipoInsumo } from "../src/servicos/precos";
import { novoOrgao, novoUsuario } from "./apoio";

let eng: Ator, tabSinapi: string, tabSicro: string;

function carga(mes: string, insumos: [string, string, string, TipoInsumo, string][], comps: [string, string, string][], analitico: CargaSinapi["analitico"]): CargaSinapi {
  const c: CargaSinapi = {
    uf: "MG", mes, arquivos: ["Teste do sem preço"], insumos: new Map(), composicoes: new Map(),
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
    ["970001", "TINTA EPOXI PARA PISO, BICOMPONENTE", "L", "material", ""],
    ["970002", "PINTOR COM ENCARGOS COMPLEMENTARES", "H", "mao_de_obra", "24.00"],
    ["970003", "TINTA ACRILICA PREMIUM PARA PISO", "L", "material", "32.00"],
  ], [
    // Insumo sem preço: a composição aparece sem preço válido.
    ["970100", "PINTURA DE PISO COM TINTA EPÓXI, APLICAÇÃO MANUAL, 2 DEMÃOS, INCLUSO PRIMER EPÓXI. AF_05/2021", "M2"],
    // Cadastrada sem composição analítica.
    ["970101", "PINTURA DE PISO COM TINTA EPÓXI ANTIDERRAPANTE, 3 DEMÃOS", "M2"],
    // Com preço.
    ["970102", "PINTURA DE PISO COM TINTA ACRÍLICA, APLICAÇÃO MANUAL, 2 DEMÃOS", "M2"],
    // Sem preço e sem equivalente em outra base.
    ["970103", "REVESTIMENTO DE PISO VINÍLICO EM MANTA, ESPESSURA 2 MM", "M2"],
  ], [
    { composicao: "970100", tipo: "insumo", item: "970001", coeficiente: "0.3" },
    { composicao: "970100", tipo: "insumo", item: "970002", coeficiente: "0.25" },
    { composicao: "970102", tipo: "insumo", item: "970003", coeficiente: "0.3" },
    { composicao: "970102", tipo: "insumo", item: "970002", coeficiente: "0.2" },
    { composicao: "970103", tipo: "insumo", item: "970001", coeficiente: "1" },
  ]);
  const sicro = carga("2032-03-01", [
    ["M9701", "Tinta epóxi para piso", "l", "material", "58.00"],
    ["P9701", "Pintor", "h", "mao_de_obra", "22.00"],
    ["M9702", "Tinta epóxi especial", "l", "material", ""],
  ], [
    ["970200", "Pintura de piso com tinta epóxi, aplicação manual, 2 demãos", "m2"],
    // Parecida, mas em outra unidade: não é equivalente.
    ["970201", "Pintura de piso com tinta epóxi, aplicação manual, 2 demãos", "m"],
    // Parecida, mas também sem preço: não serve de alternativa.
    ["970202", "Pintura de piso com tinta epóxi antiderrapante, 3 demãos", "m2"],
  ], [
    { composicao: "970200", tipo: "insumo", item: "M9701", coeficiente: "0.3" },
    { composicao: "970200", tipo: "insumo", item: "P9701", coeficiente: "0.25" },
    { composicao: "970201", tipo: "insumo", item: "M9701", coeficiente: "0.1" },
    { composicao: "970202", tipo: "insumo", item: "M9702", coeficiente: "0.3" },
  ]);
  const c = await pool().connect();
  try {
    await c.query("begin");
    tabSinapi = (await gravarCargaSinapi(c, sinapi, "sinapi")).find((x) => x.regime === "nao_desonerado")!.tabelaId;
    tabSicro = (await gravarCargaSinapi(c, sicro, "sicro")).find((x) => x.regime === "nao_desonerado")!.tabelaId;
    await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }
  eng = await novoUsuario(await novoOrgao(), "engenheiro");
});
afterAll(fecharPool);

describe("motivo do sem preço e serviço equivalente", () => {
  it("diz o motivo de cada caso e nada quando há preço", () => {
    expect(motivoSemPreco({ tipo: "composicao", insumos: 0 })).toBe("Cadastrada sem composição analítica nesta competência");
    expect(motivoSemPreco({ tipo: "composicao", insumos: 3, semPreco: 2 })).toBe("2 insumo(s) sem preço nesta competência");
    expect(motivoSemPreco({ tipo: "composicao", insumos: 3, semPreco: 0, valor: "0.00" })).toBe("Custo zero nesta competência");
    expect(motivoSemPreco({ tipo: "composicao", insumos: 3, semPreco: 0, valor: null, semPublicado: true })).toBe("Custo não publicado pela base nesta competência");
    expect(motivoSemPreco({ tipo: "composicao", insumos: 3, semPreco: 0, valor: "12.50" })).toBeNull();
    expect(motivoSemPreco({ tipo: "insumo", valor: null })).toBe("Sem preço nesta competência");
    expect(motivoSemPreco({ tipo: "insumo", valor: "0" })).toBe("Preço zero nesta competência");
    expect(motivoSemPreco({ tipo: "insumo", valor: "9.90" })).toBeNull();
  });

  it("reconhece equivalente pela unidade, pelas medidas e pelas palavras do serviço", () => {
    expect(palavrasChave("PINTURA DE PISO COM TINTA EPÓXI, APLICAÇÃO MANUAL, 2 DEMÃOS. AF_05/2021")).toEqual({ palavras: ["pintura", "piso", "tinta", "epoxi", "manual", "demao"], medidas: ["2"] });
    const origem = { descricao: "PINTURA DE PISO COM TINTA EPÓXI, APLICAÇÃO MANUAL, 2 DEMÃOS, INCLUSO PRIMER EPÓXI. AF_05/2021", unidade: "M2" };
    expect(ehEquivalente(origem, { descricao: "Pintura de piso com tinta epóxi, aplicação manual, 2 demãos", unidade: "m2" })).toBe(true);
    expect(ehEquivalente(origem, { descricao: "Pintura de piso com tinta epóxi, aplicação manual, 2 demãos", unidade: "m" })).toBe(false);
    expect(ehEquivalente(origem, { descricao: "Pintura de piso com tinta epóxi, aplicação manual, 3 demãos", unidade: "m2" })).toBe(false);
    expect(ehEquivalente(origem, { descricao: "Pintura de parede com tinta látex", unidade: "m2" })).toBe(false);
    // Tubo de 100 mm não equivale ao de 400 mm, mesmo com o resto igual.
    expect(semelhanca("Tubo de concreto DN 400 mm", "Tubo de concreto DN 100 mm")).toBe(0);
  });

  it("a lista traz o motivo de cada serviço sem preço e só oferece outra base quando há equivalente com preço válido", async () => {
    const servicos = await buscarServicos(eng, { tabelaIds: [tabSinapi], busca: "piso", limite: 40 });
    const por = (codigo: string) => servicos.find((k) => k.codigo === codigo)!;
    expect(por("970100").motivo).toBe("1 insumo(s) sem preço nesta competência");
    expect(por("970101").motivo).toBe("Cadastrada sem composição analítica nesta competência");
    expect(por("970102")).toMatchObject({ motivo: null, custo: "14.40" });
    // Todo item sem preço tem motivo, e todo item com motivo está sem preço.
    for (const k of servicos.filter((x) => x.codigo.startsWith("9701"))) expect(!!k.motivo).toBe(k.custo == null || Number(k.custo) <= 0);

    const alt = await alternativasComPreco(eng, servicos, [{ tabelaId: tabSinapi, fonte: "sinapi" }, { tabelaId: tabSicro, fonte: "sicro" }]);
    // 970100: equivalente no SICRO com preço (0,3 × 58 + 0,25 × 22 = 22,90).
    expect(alt[`${por("970100").id}-${tabSinapi}`]).toMatchObject({ fonte: "sicro", codigo: "970200", tabelaId: tabSicro, custo: "22.90", unidade: "m2" });
    // 970101: o parecido do SICRO também está sem preço; 970103: não há parecido. Nenhum link.
    expect(alt[`${por("970101").id}-${tabSinapi}`]).toBeUndefined();
    expect(alt[`${por("970103").id}-${tabSinapi}`]).toBeUndefined();
    // Serviço com preço não recebe alternativa, e sem outra base liberada não há o que oferecer.
    expect(alt[`${por("970102").id}-${tabSinapi}`]).toBeUndefined();
    expect(await alternativasComPreco(eng, servicos, [{ tabelaId: tabSinapi, fonte: "sinapi" }])).toEqual({});
  });
});
