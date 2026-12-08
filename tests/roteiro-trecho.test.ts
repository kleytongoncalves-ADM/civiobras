/**
 * Orçamento por trecho (vias públicas e estruturas especiais): unidade real da composição, memória de cálculo,
 * vários trechos sem duplicar item, preço ausente vira pendência (nunca zero), inclusão repetida, retirada,
 * alteração feita na planilha e o caminho manual a partir do mapa.
 * Usa UF AP e códigos reais do catálogo só nesta UF, para não cruzar com as bases dos outros testes.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi, type CargaSinapi } from "../src/servicos/importador-sinapi";
import type { Ator } from "../src/servicos/obras";
import { aprovarOrcamento, criarOrcamento, editarItem, obterOrcamento } from "../src/servicos/orcamentos";
import { incluirServico, lerTrechos, obterRoteiro, removerServico, resolverConflito, salvarTrechos } from "../src/servicos/roteiro-orcamento";
import { calcularServico, linkSemMapa, temRoteiro, trechosDoLink } from "../src/servicos/planta/roteiro-tipo";
import { tiposDaCategoria } from "../src/servicos/planta/tipos-obra";
import { novoOrgao, novoUsuario } from "./apoio";

const RUAS = [
  { trecho: "Rua A", comprimento: 100, largura: 7 },
  { trecho: "Rua B", comprimento: 50, largura: 6 },
];

describe("conta por trecho (sem banco)", () => {
  it("vias e especiais têm o roteiro; contenção aparece nas duas categorias", () => {
    expect(temRoteiro("manutencao-viaria")).toBe(true);
    expect(temRoteiro("casa")).toBe(false);
    expect(tiposDaCategoria("especiais").map((t) => t.id)).toContain("contencao");
  });

  it("recapeamento usa m², m³ e t·km com a memória de cada trecho", () => {
    const r = calcularServico("recapeamento", { espRevestimento: 0.05 }, RUAS);
    const por = Object.fromEntries(r.servicos.map((s) => [s.ref, s]));
    expect(por["sinapi:106134"]).toMatchObject({ unidade: "M2", quantidade: 1000 });
    expect(por["sinapi:95995"]).toMatchObject({ unidade: "M3", quantidade: 50 });
    expect(por["sinapi:95995"].memorias[0]).toMatch(/^Rua A: 100,00 m × 7,00 m × 0,05 m = 35,00 m³/);
    expect(por["sinapi:95995"].memorias[1]).toMatch(/^Rua B: .*= 15,00 m³/);
    expect(r.parametros).toContain("5 cm = 0,05 m");
  });

  it("meio-fio conta os dois lados e campo vazio fica no padrão", () => {
    const r = calcularServico("guia", { altura: "" }, [{ trecho: "Rua A", comprimento: 100, lados: 2 }]);
    expect(r.servicos[0]).toMatchObject({ ref: "sinapi:94273", unidade: "M", quantidade: 200 });
  });

  it("o mapa leva tipo, endereço e ruas (nomes repetidos numerados) para o novo orçamento", () => {
    const href = linkSemMapa({ tipo: "manutencao-viaria", local: "Rua X", ruas: [
      { nome: "Rua X", comprimento: 120.456, largura: 7 }, { nome: "Rua X", comprimento: 30, largura: 6.4 },
    ] });
    const q = new URL(href, "http://x").searchParams;
    expect(q.get("tipo")).toBe("manutencao-viaria");
    expect(trechosDoLink(q.getAll("t"))).toEqual([
      { nome: "Rua X", comprimento: 120.46, largura: 7 }, { nome: "Rua X (2)", comprimento: 30, largura: 6.4 },
    ]);
    expect(trechosDoLink(["Sem medida|abc|7", "|10|5"])).toEqual([]);
  });
});

let eng: Ator, direcao: Ator, tab: string;

function carga(): CargaSinapi {
  const c: CargaSinapi = {
    uf: "AP", mes: "2026-10-01", arquivos: ["Teste do roteiro"], insumos: new Map(), composicoes: new Map(),
    precos: { desonerado: new Map(), nao_desonerado: new Map() }, custos: { desonerado: new Map(), nao_desonerado: new Map() }, avisos: [],
    analitico: [
      { composicao: "94273", tipo: "insumo", item: "980001", coeficiente: "1" },
      { composicao: "106134", tipo: "insumo", item: "980002", coeficiente: "1" },
      { composicao: "105757", tipo: "insumo", item: "980002", coeficiente: "0.2" },
      { composicao: "95995", tipo: "insumo", item: "980003", coeficiente: "1" },
      { composicao: "95878", tipo: "insumo", item: "980002", coeficiente: "0.01" },
      // Insumo sem preço: a composição existe, mas sem preço confirmado.
      { composicao: "104387", tipo: "insumo", item: "980004", coeficiente: "1" },
    ],
  };
  const insumos: [string, string, string, string][] = [
    ["980001", "GUIA DE CONCRETO PRE-MOLDADA", "M", "40.00"], ["980002", "SERVICO DE TESTE", "H", "10.00"],
    ["980003", "CONCRETO ASFALTICO", "M3", "2000.00"], ["980004", "CBUQ PARA REMENDO", "M3", ""],
  ];
  for (const [codigo, descricao, unidade, preco] of insumos) {
    c.insumos.set(codigo, { descricao, unidade, tipo: "material", grupo: null });
    if (preco) for (const r of ["desonerado", "nao_desonerado"] as const) c.precos[r].set(codigo, { preco, origem: "Teste" });
  }
  const comps: [string, string, string][] = [
    ["94273", "ASSENTAMENTO DE GUIA (MEIO-FIO) EM TRECHO RETO", "M"], ["106134", "FRESAGEM DE PAVIMENTO ASFALTICO", "M2"],
    ["105757", "EXECUCAO DE PINTURA DE LIGACAO", "M2"], ["95995", "EXECUCAO DE PAVIMENTO COM CONCRETO ASFALTICO", "M3"],
    ["95878", "TRANSPORTE COM CAMINHAO BASCULANTE", "TXKM"], ["104387", "REMENDO PROFUNDO COM CBUQ", "M3"],
  ];
  for (const [codigo, descricao, unidade] of comps) c.composicoes.set(codigo, { descricao, unidade, grupo: null });
  return c;
}

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    tab = (await gravarCargaSinapi(c, carga(), "sinapi")).find((x) => x.regime === "desonerado")!.tabelaId;
    await c.query("update tabela_preco set situacao = 'liberada' where id = $1", [tab]);
    await c.query("commit");
  } finally { c.release(); }
  const orgao = await novoOrgao("Órgão do roteiro");
  eng = await novoUsuario(orgao, "engenheiro");
  direcao = await novoUsuario(orgao, "direcao");
});
afterAll(fecharPool);

async function novo() {
  const id = await criarOrcamento(eng, { obraId: null, nome: "Recapeamento", tabelaId: tab, tipoConstrucao: "manutencao-viaria" });
  await salvarTrechos(eng, id, lerTrechos([{ nome: "Rua A", comprimento: 100, largura: 7 }, { nome: "Rua B", comprimento: 50, largura: 6 }]));
  return id;
}
const itens = async (id: string) => (await obterOrcamento(eng, id)).etapas.flatMap((e) => e.itens);

describe("orçamento por trecho (banco)", () => {
  it("consolida os trechos num item por composição, com a memória e a referência", async () => {
    const id = await novo();
    await incluirServico(eng, id, { item: "recapeamento", valores: { espRevestimento: 0.05 }, linhas: RUAS });
    await incluirServico(eng, id, { item: "guia", valores: {}, linhas: [{ trecho: "Rua A", comprimento: 100, lados: 2 }] });
    const lista = await itens(id);
    const cbuq = lista.filter((i) => i.codigo === "95995");
    expect(cbuq).toHaveLength(1);
    expect(Number(cbuq[0].quantidade)).toBe(50);
    expect(cbuq[0].memoria).toContain("Rua A: 100,00 m × 7,00 m × 0,05 m = 35,00 m³");
    expect(Number(lista.find((i) => i.codigo === "94273")!.quantidade)).toBe(200);
    expect(lista.every((i) => !i.semPreco)).toBe(true);
  });

  it("incluir de novo o mesmo serviço (clique duplo) atualiza em vez de duplicar", async () => {
    const id = await novo();
    const { servicoId } = await incluirServico(eng, id, { item: "guia", valores: {}, linhas: [{ trecho: "Rua A", comprimento: 100, lados: 1 }] });
    await incluirServico(eng, id, { id: servicoId, item: "guia", valores: {}, linhas: [{ trecho: "Rua A", comprimento: 100, lados: 1 }] });
    expect((await obterRoteiro(eng, id)).servicos).toHaveLength(1);
    expect((await itens(id)).filter((i) => i.codigo === "94273")).toHaveLength(1);
  });

  it("preço ausente fica pendente, fora da planilha, e trava a aprovação", async () => {
    const id = await novo();
    const r = await incluirServico(eng, id, { item: "tapaBuraco", valores: {}, linhas: [], diretas: { [calcularServico("tapaBuraco", {}, [{ trecho: "x", comprimento: 1, largura: 1 }]).servicos[0].regra]: 3.5 } });
    expect(r.pendentes).toBe(1);
    expect((await itens(id)).some((i) => i.codigo === "104387")).toBe(false);
    const o = await obterOrcamento(eng, id);
    expect(o.pendencias.join(" ")).toMatch(/sem preço confirmado/);
    await expect(aprovarOrcamento(direcao, id)).rejects.toThrow();
  });

  it("retirar o serviço tira os itens que só ele gerava", async () => {
    const id = await novo();
    const { servicoId } = await incluirServico(eng, id, { item: "guia", valores: {}, linhas: [{ trecho: "Rua A", comprimento: 80, lados: 1 }] });
    await removerServico(eng, id, servicoId);
    expect(await itens(id)).toHaveLength(0);
  });

  it("quantidade mudada na planilha não é sobrescrita: vira conflito até a pessoa escolher", async () => {
    const id = await novo();
    await incluirServico(eng, id, { item: "guia", valores: {}, linhas: [{ trecho: "Rua A", comprimento: 100, lados: 1 }] });
    const guia = (await itens(id)).find((i) => i.codigo === "94273")!;
    await editarItem(eng, id, guia.id, { quantidade: "120" });
    await salvarTrechos(eng, id, lerTrechos([{ nome: "Rua A", comprimento: 100, largura: 7 }, { nome: "Rua B", comprimento: 50, largura: 6 }]));
    const e = await obterRoteiro(eng, id);
    expect(e.conflitos?.length).toBe(1);
    expect(Number((await itens(id)).find((i) => i.codigo === "94273")!.quantidade)).toBe(120);
    expect((await obterOrcamento(eng, id)).pendencias.join(" ")).toMatch(/alterado na planilha/);
    await resolverConflito(eng, id, e.conflitos![0].chave, "calculada");
    expect(Number((await itens(id)).find((i) => i.codigo === "94273")!.quantidade)).toBe(100);
  });
});
