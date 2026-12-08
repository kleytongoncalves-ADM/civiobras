import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { lerArquivo } from "../src/lib/importar-orcamento/ler";
import { numero, papelDoRotulo, reconhecer, tipoDaLinha } from "../src/lib/importar-orcamento/reconhecer";
import { conferir } from "../src/lib/importar-orcamento/conferir";

type Linha = (string | number | null | { formula: string; result?: number })[];

async function planilha(abas: Record<string, Linha[]>, mesclar: Record<string, string[]> = {}): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [nome, linhas] of Object.entries(abas)) {
    const ws = wb.addWorksheet(nome);
    linhas.forEach((l) => ws.addRow(l.map((v) => (v && typeof v === "object" ? { formula: v.formula, result: v.result } : v))));
    for (const m of mesclar[nome] ?? []) ws.mergeCells(m);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// Planilha de referência no formato mais comum (cabeçalho com dados gerais, sintética com grupos, analítica com
// "Composição / Composição Auxiliar / Insumo"). Itens reais do orçamento do CREA-RJ Rio das Ostras.
const SINTETICA: Linha[] = [
  ["PREFEITURA TESTE CIVIOBRAS"],
  ["Obra: UNIDADE CREA-RJ RIO DAS OSTRAS"],
  ["Bancos: SINAPI - 04/2026 - Rio de Janeiro (RJ) - Não desonerado", null, null, null, null, "BDI", 0.25],
  [],
  ["Item", "Código", "Banco", "Descrição", "Und", "Quant.", "Valor Unit", "Valor Unit com BDI", "Total"],
  ["1", null, null, "SERVIÇOS PRELIMINARES"],
  ["1.1", 103689, "SINAPI", "FORNECIMENTO E INSTALAÇÃO DE PLACA DE OBRA", "m²", 18, 512.63, 640.79, 11534.22],
  ["1.2", "97064", "SINAPI", "MONTAGEM E DESMONTAGEM DE ANDAIME TUBULAR", "m", 11, 43.44, 54.3, 597.3],
  ["1.3", "SBC 023100", "Próprio", "PROTEÇÃO DE PISO COM LONA", "m²", "301,01", "13,39", "16,74", "5.038,90"],
  ["2", null, null, "ALVENARIA E FECHAMENTO"],
  ["2.1", 103335, "SINAPI", "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 14X9X19", "m²", 361.6, 192.16, 240.2, 86856.32],
  ["2.2", "TC 05.15.0100", "SCO", "RETIRADA DE ENTULHO EM CAÇAMBA", "m³", 10, 139.05, 173.81, 1738.1],
  [],
  [null, null, null, "Total sem BDI", null, null, null, null, 84611.25],
  [null, null, null, "Total Geral", null, null, null, null, 105764.84],
];

const ANALITICA: Linha[] = [
  ["Composições analíticas"],
  [null, "Código", "Banco", "Descrição", "Tipo", "Und", "Quant.", "Valor Unit", "Total"],
  ["Composição", 103689, "SINAPI", "FORNECIMENTO E INSTALAÇÃO DE PLACA DE OBRA", "Serviços", "m²", 1, 512.63, 512.63],
  ["Insumo", 4417, "SINAPI", "SARRAFO NAO APARELHADO", "Material", "M", 2, 5.5, 11],
  ["Insumo", 4813, "SINAPI", "PLACA DE OBRA EM CHAPA GALVANIZADA", "Material", "m²", 1, 450.53, 450.53],
  ["Insumo", 88262, "SINAPI", "CARPINTEIRO DE FORMAS COM ENCARGOS", "Mão de Obra", "H", 1.5, 34.07, 51.1],
  [null, null, null, "MO sem LS =>", null, null, null, null, 51.1],
  ["Composição", 103335, "SINAPI", "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 14X9X19", "Serviços", "m²", 1, 192.16, 192.16],
  ["Composição Auxiliar", 87292, "SINAPI", "ARGAMASSA TRAÇO 1:2:8", "Serviços", "m³", 0.0109, 600, 6.54],
  ["Insumo", 7271, "SINAPI", "BLOCO CERAMICO 14X9X19", "Material", "UN", 27.5, 1.9, 52.25],
  ["Insumo", 88309, "SINAPI", "PEDREIRO COM ENCARGOS", "Mão de Obra", "H", 2.5, 37.43, 93.58],
  ["Insumo", 88316, "SINAPI", "SERVENTE COM ENCARGOS", "Mão de Obra", "H", 1.6, 24.87, 39.79],
  [null, null, null, "Valor do BDI =>", null, null, null, null, 48.04],
];

describe("leitura de números e rótulos", () => {
  it("lê valores no padrão brasileiro", () => {
    expect(numero("1.234,56")).toBe(1234.56);
    expect(numero("R$ 5.038,90")).toBe(5038.9);
    expect(numero("13,39")).toBe(13.39);
    expect(numero("25,00%")).toBe(25);
    expect(numero("0,0109")).toBe(0.0109);
    expect(numero("1.234")).toBe(1234);
    expect(numero("1.234", true)).toBe(1.234);
    expect(numero("abc")).toBeNull();
  });
  it("reconhece colunas pelos rótulos", () => {
    expect(papelDoRotulo("Valor Unit com BDI")).toBe("precoUnit");
    expect(papelDoRotulo("Custo unitário")).toBe("custoUnit");
    expect(papelDoRotulo("Valor Unit")).toBe("unitario");
    expect(papelDoRotulo("Und")).toBe("unidade");
    expect(papelDoRotulo("Quant.")).toBe("quantidade");
    expect(papelDoRotulo("Banco")).toBe("fonte");
    expect(papelDoRotulo("Total")).toBe("total");
    expect(papelDoRotulo("Coeficiente")).toBe("coeficiente");
  });
  it("classifica o tipo do insumo", () => {
    expect(tipoDaLinha("Insumo", "H", "PEDREIRO COM ENCARGOS")).toBe("mao_de_obra");
    expect(tipoDaLinha("", "CHP", "RETROESCAVADEIRA")).toBe("equipamento");
    expect(tipoDaLinha("Material", "UN", "BLOCO")).toBe("material");
  });
});

describe("planilha de referência: sintética e analítica em abas do mesmo arquivo", () => {
  it("reconstrói itens, composições, BDI, base e total", async () => {
    const bytes = await planilha({ "Orçamento Sintético": SINTETICA, "Analítico": ANALITICA }, { "Orçamento Sintético": ["A1:I1"] });
    const leitura = reconhecer(await lerArquivo("crea.xlsx", bytes));
    expect(leitura.abas.map((a) => a.tipo)).toEqual(["sintetica", "analitica"]);
    expect(leitura.itens).toHaveLength(5);
    expect(leitura.itens.map((i) => i.etapa)).toEqual(["SERVIÇOS PRELIMINARES", "SERVIÇOS PRELIMINARES", "SERVIÇOS PRELIMINARES", "ALVENARIA E FECHAMENTO", "ALVENARIA E FECHAMENTO"]);
    expect(leitura.itens.map((i) => i.fonte)).toEqual(["sinapi", "sinapi", "propria", "sinapi", "sco"]);
    expect(leitura.itens[2]).toMatchObject({ codigo: "SBC 023100", quantidade: 301.01, custoUnitario: 13.39 });
    expect(leitura.bdi?.valor).toBe(25);
    expect(leitura.bdi?.origem.celula).toBe("G3");
    expect(leitura.base).toMatchObject({ fonte: "sinapi", mes: "2026-04", uf: "RJ", regime: "nao_desonerado" });
    expect(leitura.totais.comBdi?.valor).toBe(105764.84);
    expect(leitura.totais.semBdi?.valor).toBe(84611.25);
    expect(leitura.composicoes).toHaveLength(2);
    const alv = leitura.composicoes[1];
    expect(alv.linhas).toHaveLength(4);
    expect(alv.linhas[0]).toMatchObject({ auxiliar: true, tipo: "servico", coeficiente: 0.0109 });

    const c = conferir(leitura);
    expect(c.bdi?.valor).toBe("25.00");
    expect(c.itens.map((i) => i.situacao)).toEqual(["ok", "sem_analitica", "sem_analitica", "arredondamento", "sem_analitica"]);
    expect(c.totais.custoDireto).toBe("84611.25");
    expect(c.regra).toBe("truncar");
    expect(Math.abs(Number(c.totais.comBdi) - 105764.84)).toBeLessThan(5);
    expect(c.totais.referencia).toBe("com");
    expect(c.totais.dentroDoArredondamento).toBe(true);
    expect(c.criticos).toEqual([]);
    expect(c.podeConcluir).toBe(true);
  });

  it("aceita dois arquivos separados", async () => {
    const s = await planilha({ Planilha: SINTETICA });
    const a = await planilha({ Composicoes: ANALITICA });
    const leitura = reconhecer([...(await lerArquivo("sintetica.xlsx", s)), ...(await lerArquivo("analitica.xlsx", a))]);
    expect(leitura.itens).toHaveLength(5);
    expect(leitura.composicoes).toHaveLength(2);
    expect(conferir(leitura).itens[0].situacao).toBe("ok");
  });

  it("só sintética gera rascunho; só analítica pede a sintética", async () => {
    const so = reconhecer(await lerArquivo("s.xlsx", await planilha({ Planilha: SINTETICA })));
    expect(conferir(so).podeConcluir).toBe(true);
    const an = reconhecer(await lerArquivo("a.xlsx", await planilha({ Analitica: ANALITICA })));
    const c = conferir(an);
    expect(c.soAnalitica).toBe(true);
    expect(c.podeConcluir).toBe(false);
  });
});

describe("casos difíceis", () => {
  it("fórmula sem valor gravado aponta a célula", async () => {
    const linhas = SINTETICA.map((l) => [...l]);
    linhas[6][8] = { formula: "F7*H7" };
    const leitura = reconhecer(await lerArquivo("f.xlsx", await planilha({ Planilha: linhas })));
    expect(leitura.formulasSemValor.map((f) => f.origem.celula)).toContain("I7");
    expect(conferir(leitura).criticos.some((c) => c.texto.includes("I7"))).toBe(true);
  });

  it("fórmula com resultado gravado vale pelo resultado", async () => {
    const linhas = SINTETICA.map((l) => [...l]);
    linhas[6][8] = { formula: "F7*H7", result: 11534.22 };
    const leitura = reconhecer(await lerArquivo("f.xlsx", await planilha({ Planilha: linhas })));
    expect(leitura.formulasSemValor).toEqual([]);
    expect(leitura.itens[0].totalArquivo).toBe(11534.22);
  });

  it("sem BDI na planilha pede o BDI", async () => {
    const linhas = SINTETICA.map((l, i) => (i === 2 ? ["Bancos: SINAPI - 04/2026"] : l));
    const c = conferir(reconhecer(await lerArquivo("x.xlsx", await planilha({ Planilha: linhas }))));
    expect(c.criticos.some((k) => k.ancora === "bdi")).toBe(true);
    const ok = conferir(reconhecer(await lerArquivo("x.xlsx", await planilha({ Planilha: linhas })), { bdi: "25" }), { bdi: "25" });
    expect(ok.criticos.find((k) => k.ancora === "bdi")).toBeUndefined();
  });

  it("código repetido: a base resolve; na mesma base com valores diferentes, fica ambíguo até escolher", async () => {
    const outraBase: Linha[] = [...ANALITICA, ["Composição", 103689, "SICRO", "PLACA DE OBRA (SICRO)", "Serviços", "m²", 1, 600, 600], ["Insumo", 1, "SICRO", "CHAPA", "Material", "m²", 1, 600, 600]];
    const porBase = conferir(reconhecer(await lerArquivo("r.xlsx", await planilha({ Planilha: SINTETICA, Analitica: outraBase }))));
    expect(porBase.itens[0].situacao).toBe("ok");
    const mesmaBase: Linha[] = [...ANALITICA, ["Composição", 103689, "SINAPI", "PLACA DE OBRA", "Serviços", "m²", 1, 600, 600], ["Insumo", 1, "SINAPI", "CHAPA", "Material", "m²", 1, 600, 600]];
    const leitura = reconhecer(await lerArquivo("r.xlsx", await planilha({ Planilha: SINTETICA, Analitica: mesmaBase })));
    const c = conferir(leitura);
    expect(c.itens[0].situacao).toBe("ambiguo");
    expect(c.podeConcluir).toBe(false);
    const escolhido = conferir(leitura, { escolhas: { "0": c.itens[0].candidatas[0] } });
    expect(escolhido.itens[0].situacao).toBe("ok");
  });

  it("linha incompleta bloqueia até sair da importação", async () => {
    const linhas = [...SINTETICA.slice(0, 13), ["2.3", "X1", "Próprio", "SERVIÇO SEM PREÇO", "un", 2, null, null, null], ...SINTETICA.slice(13)];
    const leitura = reconhecer(await lerArquivo("i.xlsx", await planilha({ Planilha: linhas })));
    const c = conferir(leitura);
    expect(c.itens[5].situacao).toBe("incompleto");
    expect(c.podeConcluir).toBe(false);
    expect(conferir(leitura, { excluidos: [5] }).itens[5].situacao).toBe("excluido");
  });

  it("diferença de total acima do arredondamento exige justificativa", async () => {
    const linhas = SINTETICA.map((l) => [...l]);
    linhas[14][8] = 106764.84;
    const leitura = reconhecer(await lerArquivo("d.xlsx", await planilha({ Planilha: linhas })));
    expect(conferir(leitura).criticos.some((k) => k.ancora === "totais")).toBe(true);
    expect(conferir(leitura, { aceiteDiferenca: "Planilha original com erro de soma" }).criticos.some((k) => k.ancora === "totais")).toBe(false);
  });

  it("preço único com BDI não recebe o BDI de novo", async () => {
    const linhas: Linha[] = [
      ["BDI 25,00%"],
      ["Item", "Código", "Descrição", "Unid.", "Quant.", "Preço unitário", "Total"],
      ["1", null, "SERVIÇOS"],
      ["1.1", "103689", "PLACA DE OBRA", "m²", 18, 640.79, 11534.22],
      [null, null, "TOTAL COM BDI", null, null, null, 11534.22],
    ];
    const leitura = reconhecer(await lerArquivo("u.xlsx", await planilha({ Planilha: linhas })));
    expect(leitura.abas[0].unitarioComBdi).toBe(true);
    expect(leitura.itens[0].custoUnitario).toBe(512.63);
    const c = conferir(leitura);
    expect(c.totais.comBdi).toBe("11534.22");
    expect(c.podeConcluir).toBe(true);
  });

  it("recusa .xls antigo e arquivo que não é planilha", async () => {
    await expect(lerArquivo("a.xls", Buffer.from("x"))).rejects.toThrow(/xlsx/);
    await expect(lerArquivo("a.xlsx", Buffer.from("nao e zip"))).rejects.toThrow(/válida/);
  });

  it("lê CSV com ponto e vírgula", async () => {
    const csv = "Item;Código;Descrição;Und;Quant.;Custo unitário;Total\n1;;SERVIÇOS\n1.1;103689;PLACA;m²;18;512,63;9227,34\n;;Total sem BDI;;;;9227,34\n";
    const leitura = reconhecer(await lerArquivo("a.csv", Buffer.from(csv)), {});
    expect(leitura.itens[0]).toMatchObject({ codigo: "103689", quantidade: 18, custoUnitario: 512.63 });
    expect(leitura.totais.semBdi?.valor).toBe(9227.34);
  });
});

describe("planilha exportada pelo próprio CiviObras", () => {
  it("volta igual: 9 itens, analítica por item e total com BDI", async () => {
    const bytes = readFileSync(join(__dirname, "fixtures", "importar", "civiobras-exportado.xlsx"));
    const leitura = reconhecer(await lerArquivo("civiobras-exportado.xlsx", bytes));
    const tipos = Object.fromEntries(leitura.abas.map((a) => [a.aba, a.tipo]));
    expect(tipos.Planilha).toBe("sintetica");
    expect(tipos["Analítica"]).toBe("analitica");
    expect(leitura.itens).toHaveLength(9);
    expect(leitura.composicoes).toHaveLength(9);
    const c = conferir(leitura, { bdi: "23.54" });
    expect(c.itens.filter((i) => i.situacao === "ok" || i.situacao === "arredondamento")).toHaveLength(9);
    expect(c.totais.comBdi).toBe("7317.26");
  });
});
