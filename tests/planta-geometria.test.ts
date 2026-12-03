import { describe, expect, it } from "vitest";
import { area, areaFechada, comprimento, comprimentoFace, flechaPeloPonto, flechaPeloRaio, trechos, type Ponto } from "../src/servicos/planta/geometria";
import { agrupar, quantitativos, totalDe, sobreposicao, valorDoElemento, type Elemento, type Geometria, type Preco } from "../src/servicos/planta/quantitativos";
import { codigosDoCatalogo } from "../src/servicos/planta/catalogo";

const geo = (elementos: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 20, profundidade: 30 }, elementos });
const preco = (codigo: string, unidade: string, unitario: number): Preco => ({ codigo, descricao: codigo, unidade, unitario, composicaoId: codigo });
const parede = (id: string, pontos: Ponto[], flechas: number[] = [], props: Record<string, number | string> = {}): Elemento =>
  ({ id, item: "parede", situacao: "executar", pontos, flechas, props: { revestir: "0", ...props } });
const qtd = (g: Geometria, regra: string, el?: string) =>
  quantitativos(g).lancamentos.filter((l) => l.regra === regra && (!el || l.elementoId === el)).reduce((s, l) => s + l.quantidade, 0);

describe("Geometria do modo construção", () => {
  it("semicírculo com raio de eixo de 2,00 m tem comprimento desenvolvido de 6,28 m", () => {
    const f = flechaPeloRaio([0, 0], [4, 0], 2, 1);
    expect(f).toBeCloseTo(2, 6);
    const ts = trechos([[0, 0], [4, 0]], [f]);
    expect(comprimento(ts)).toBeCloseTo(2 * Math.PI, 6);
    expect(comprimento(ts).toFixed(2)).toBe("6.28");
    // Flecha à esquerda: a face A fica do lado de fora da curva e é mais longa.
    expect(comprimentoFace(ts[0], 0.15, "A")).toBeCloseTo(Math.PI * 2.075, 6);
    expect(comprimentoFace(ts[0], 0.15, "B")).toBeCloseTo(Math.PI * 1.925, 6);
  });

  it("o cursor dá a curvatura do arco e quase reto vira reta", () => {
    expect(flechaPeloPonto([0, 0], [4, 0], [2, 1.5])).toBeCloseTo(1.5);
    expect(flechaPeloPonto([0, 0], [4, 0], [2, -0.01])).toBe(0);
  });

  it("área com lado curvo soma o segmento circular", () => {
    // Quadrado 4×4 com o lado de cima em semicírculo para fora: 16 + π·2²/2.
    const pts: Ponto[] = [[0, 0], [4, 0], [4, 4], [0, 4]];
    const ts = trechos(pts, [0, 0, -2, 0], true);
    expect(area(ts)).toBeCloseTo(16 + 2 * Math.PI, 6);
  });

  it("área fechada pelas paredes, inclusive com parede curva", () => {
    const ts = [
      trechos([[0, 0], [4, 0], [4, 3]]),
      trechos([[4, 3], [0, 3]], [-1]), // curva para fora (para cima)
      trechos([[0, 3], [0, 0]]),
    ];
    const r = areaFechada(ts, [2, 1.5]);
    expect(r).not.toBeNull();
    const a = area(trechos(r!.pontos, r!.flechas, true));
    // Segmento circular de corda 4 e flecha 1: r = 2,5; θ = 4·atan(0,5).
    const t = 4 * Math.atan(0.5);
    expect(a).toBeCloseTo(12 + (2.5 ** 2 / 2) * (t - Math.sin(t)), 6);
    expect(areaFechada(ts, [10, 10])).toBeNull();
  });

  it("dois cômodos com parede comum encostada no meio das outras (encontro em T)", () => {
    const ts = [trechos([[0, 0], [8, 0], [8, 3], [0, 3]], [], true), trechos([[4, 0], [4, 3]])];
    const esq = areaFechada(ts, [2, 1.5])!, dir = areaFechada(ts, [6, 1.5])!;
    expect(area(trechos(esq.pontos, esq.flechas, true))).toBeCloseTo(12, 6);
    expect(area(trechos(dir.pontos, dir.flechas, true))).toBeCloseTo(12, 6);
  });
});

describe("Quantitativos e preço durante o desenho", () => {
  const precos = { "103328": preco("103328", "M2", 120) };

  it("trechos sobrepostos por duas paredes anteriores descontam a união uma única vez", () => {
    const a = parede("a", [[0, 0], [2, 0]]), b = parede("b", [[1, 0], [3, 0]]);
    const c = parede("c", [[0, 0], [5, 0]]);
    expect(sobreposicao(geo([a, b, c]), c).comprimento).toBe(3);
  });

  it("desconta somente a parte da janela dentro da parede e indica o vão fora do limite", () => {
    const p = parede("p", [[0, 0], [4, 0]]);
    const janela: Elemento = { id: "j", item: "janela", situacao: "executar", hospedeiro: "p", posicao: 3.75,
      props: { largura: 1, altura: 1, peitoril: 2.3 } };
    const r = quantitativos(geo([p, janela]));
    expect(r.lancamentos.find((l) => l.elementoId === "p" && l.codigo === "103328")?.quantidade).toBeCloseTo(11.2 - 0.75 * 0.5);
    expect(r.avisos.some((a) => a.elementoId === "j" && a.texto.includes("largura"))).toBe(true);
  });

  it("usa na prévia do elemento a mesma unidade aceita no orçamento", () => {
    const { lancamentos } = quantitativos(geo([parede("p", [[0, 0], [4, 0]])]));
    const incompat = { "103328": preco("103328", "M3", 120) };
    expect(valorDoElemento(lancamentos, incompat, "p")).toBe(0);
    expect(valorDoElemento(lancamentos, precos, "p")).toBe(1344);
  });

  it("parede de 4,00 m × 2,80 m a R$ 120/m² dá 11,20 m² e R$ 1.344,00; estender para 4,50 m soma 1,40 m² e R$ 168,00", () => {
    const g1 = geo([parede("p1", [[0, 0], [4, 0]])]);
    const l1 = agrupar(quantitativos(g1).lancamentos, precos);
    expect(l1.find((l) => l.codigo === "103328")!.quantidade).toBe(11.2);
    expect(totalDe(l1)).toBe(1344);
    const g2 = geo([parede("p1", [[0, 0], [4.5, 0]])]);
    const l2 = agrupar(quantitativos(g2).lancamentos, precos);
    expect(l2.find((l) => l.codigo === "103328")!.quantidade - 11.2).toBeCloseTo(1.4, 6);
    expect(totalDe(l2) - totalDe(l1)).toBeCloseTo(168, 6);
  });

  it("parede curva mede pelo comprimento desenvolvido", () => {
    const g = geo([parede("p1", [[0, 0], [4, 0]], [flechaPeloRaio([0, 0], [4, 0], 2, 1)])]);
    expect(qtd(g, "alvenaria")).toBeCloseTo(2 * Math.PI * 2.8, 3);
    expect(quantitativos(g).lancamentos[0].memoria).toContain("desenvolvido");
  });

  it("porta encaixada desconta o vão da parede e gera o kit; faces de chapisco descontam nos dois lados", () => {
    const g = geo([
      parede("p1", [[0, 0], [4, 0]], [], { revestir: "2" }),
      { id: "d1", item: "porta", situacao: "executar", hospedeiro: "p1", posicao: 2, props: {} },
    ]);
    expect(qtd(g, "alvenaria")).toBeCloseTo(11.2 - 0.8 * 2.1, 6);
    expect(qtd(g, "chapisco")).toBeCloseTo(2 * (11.2 - 1.68), 6);
    expect(qtd(g, "porta")).toBe(1);
  });

  it("pintura em parte da altura de uma face", () => {
    const g = geo([
      parede("p1", [[0, 0], [4, 0]]),
      { id: "t1", item: "pintura", situacao: "executar", hospedeiro: "p1", face: "A", props: { de: 1.2, ate: 2.8 } },
    ]);
    expect(qtd(g, "tinta")).toBeCloseTo(4 * 1.6, 6);
  });

  it("parede repetida sobre o mesmo eixo não conta duas vezes", () => {
    const g = geo([parede("p1", [[0, 0], [4, 0]]), parede("p2", [[2, 0], [6, 0]])]);
    expect(qtd(g, "alvenaria")).toBeCloseTo(6 * 2.8, 6);
  });

  it("reforma: existente não gera serviço; remover gera demolição; troca de piso gera remoção e o novo", () => {
    const g = geo([
      { ...parede("p1", [[0, 0], [4, 0]]), situacao: "existente" },
      { ...parede("p2", [[0, 3], [4, 3]]), situacao: "remover" },
      { id: "f1", item: "piso", situacao: "substituir", pontos: [[0, 0], [4, 0], [4, 3], [0, 3]], fechado: true, props: { acabamento: "porcelanato", contrapiso: "nao", rodape: "nao" } },
    ]);
    const ls = quantitativos(g).lancamentos;
    expect(ls.some((l) => l.elementoId === "p1")).toBe(false);
    expect(ls.find((l) => l.regra === "demolicao" && l.elementoId === "p2")!.quantidade).toBeCloseTo(4 * 2.8 * 0.15, 6);
    expect(ls.find((l) => l.regra === "demolicao" && l.elementoId === "f1")!.quantidade).toBe(12);
    expect(ls.find((l) => l.regra === "piso")!.codigo).toBe("87263");
  });

  it("piso preenchido pelas paredes mede pela face interna", () => {
    const g = geo([{ id: "f1", item: "piso", situacao: "executar", pontos: [[0, 0], [4, 0], [4, 3], [0, 3]], fechado: true, recuo: 0.075, props: { contrapiso: "nao", rodape: "sim" } }]);
    expect(qtd(g, "piso")).toBeCloseTo(3.85 * 2.85, 6);
    expect(qtd(g, "rodape")).toBeCloseTo(2 * (3.85 + 2.85), 6);
  });

  it("calçada com canteiro curvo: m² descontando o canteiro, guia reta e curva, lastro em m³", () => {
    const fC = flechaPeloRaio([3, 1], [3, 3], 1, -1);
    const g = geo([
      { id: "c1", item: "calcada", situacao: "executar", pontos: [[0, 0], [10, 0], [10, 4], [0, 4]], fechado: true, props: { lastro: 0.05 } },
      { id: "k1", item: "canteiro", situacao: "executar", pontos: [[2, 1], [3, 1], [3, 3], [2, 3]], flechas: [0, fC, 0, 0], fechado: true, props: {} },
    ]);
    const aCant = 2 + Math.PI / 2;
    expect(qtd(g, "calcada")).toBeCloseTo(40 - aCant, 4);
    expect(qtd(g, "lastro")).toBeCloseTo((40 - aCant) * 0.05, 4);
    expect(qtd(g, "guiaReta")).toBeCloseTo(4, 4);
    expect(qtd(g, "guiaCurva")).toBeCloseTo(Math.PI, 4);
  });

  it("drenagem com mudança de direção, caixas e tubo", () => {
    const f = flechaPeloRaio([10, 0], [12, 2], 2, -1);
    const g = geo([
      { id: "t1", item: "tubo", situacao: "executar", pontos: [[0, 0], [10, 0], [12, 2], [12, 10]], flechas: [0, f, 0], props: { largura: 1, profundidade: 1.2, diametro: "400" } },
      { id: "x1", item: "caixa", situacao: "executar", pontos: [[0, 0]], props: {} },
      { id: "x2", item: "caixa", situacao: "executar", pontos: [[12, 10]], props: {} },
    ]);
    const L = 10 + Math.PI + 8;
    expect(qtd(g, "tubo")).toBeCloseTo(L, 3);
    expect(qtd(g, "vala")).toBeCloseTo(L * 1.2, 3);
    expect(qtd(g, "reaterro")).toBeCloseTo(L * 1.2 - Math.PI * 0.25 ** 2 * L, 3);
    expect(qtd(g, "caixa")).toBe(2);
  });

  it("sem preço fica para precificar e entra fora do total", () => {
    const g = geo([parede("p1", [[0, 0], [4, 0]])]);
    const ls = agrupar(quantitativos(g).lancamentos, {});
    expect(ls[0].unitario).toBeNull();
    expect(totalDe(ls)).toBe(0);
  });

  it("encaixe sem parede é avisado", () => {
    const g = geo([{ id: "d1", item: "porta", situacao: "executar", props: {} }]);
    expect(quantitativos(g).avisos[0].texto).toMatch(/sem parede/i);
  });

  it("o catálogo tem os códigos de todas as regras", () => {
    expect(codigosDoCatalogo()).toEqual(expect.arrayContaining(["103328", "87878", "104642", "91332", "94992", "92210", "99253"]));
  });
});
