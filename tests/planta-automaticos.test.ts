import { describe, expect, it } from "vitest";
import { automaticosDo, comAutomaticos } from "../src/servicos/planta/automaticos";
import { geometriaDaEscada } from "../src/servicos/planta/escada";
import { corte, cortesAutomaticos } from "../src/servicos/planta/elevacoes";
import { quantitativos, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";
import type { Ponto } from "../src/servicos/planta/geometria";

const parede = (id: string, pontos: Ponto[], extra: Partial<Elemento> = {}): Elemento => ({ id, item: "parede", situacao: "executar", pontos, fechado: true, props: {}, ...extra });
const casa = (elementos: Elemento[], extra: Partial<Geometria> = {}): Geometria => ({ versao: 1, terreno: { largura: 30, profundidade: 30 }, elementos, ...extra });
const soma = (g: Geometria, codigo: string) => quantitativos(g).lancamentos.filter((l) => l.codigo === codigo).reduce((s, l) => s + l.quantidade, 0);

describe("estrutura automática", () => {
  const g = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])]);
  it("põe pilares nos cantos e a cada 4 m no máximo", () => {
    const pil = automaticosDo(g).elementos.find((e) => e.item === "pilar")!;
    // 10 m: 2 intermediários em cada lado longo; 6 m: 1 intermediário em cada lado curto → 4 + 4 + 2.
    expect(pil.pontos!.length).toBe(10);
  });
  it("orça concreto, fôrma, aço, baldrame e estacas com memória", () => {
    expect(soma(g, "103669")).toBeGreaterThan(0);
    expect(soma(g, "92762")).toBeGreaterThan(0);
    expect(soma(g, "96555")).toBeCloseTo(32 * 0.15 * 0.3, 2);
    expect(soma(g, "101174")).toBeCloseTo(10 * 3, 4);
    const l = quantitativos(g).lancamentos.find((x) => x.codigo === "101174")!;
    expect(l.memoria).toContain("10 estacas");
  });
  it("desliga e troca para sapata corrida", () => {
    expect(soma({ ...g, config: { estrutura: { ligada: false } } }, "103669")).toBe(0);
    const s = { ...g, config: { estrutura: { fundacao: "sapata" as const } } };
    expect(soma(s, "101174")).toBe(0);
    expect(soma(s, "104923")).toBeCloseTo(32 * 0.4 * 0.2, 2);
  });
  it("drywall e paredes existentes não geram estrutura", () => {
    expect(automaticosDo(casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]], { props: { material: "drywall" } })])).elementos.some((e) => e.item === "pilar")).toBe(false);
    expect(automaticosDo(casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]], { situacao: "existente" })])).elementos.length).toBe(0);
  });
});

describe("cobertura automática", () => {
  it("cobre uma casa retangular com um telhado de duas águas com beiral", () => {
    const g = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])]);
    const t = automaticosDo(g).elementos.filter((e) => e.item === "telhado");
    expect(t).toHaveLength(1);
    // Face externa (10,15 × 6,15) + beiral de 0,50 m.
    expect(Number(t[0].props.areaProjetada)).toBeCloseTo(11.15 * 7.15, 0);
    expect(soma(g, "94195")).toBeCloseTo(11.15 * 7.15 * Math.sqrt(1 + 0.09), 0);
  });
  it("faz um L com dois telhados que se encontram, sem contar a área duas vezes", () => {
    const g = casa([parede("p1", [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]])]);
    const t = automaticosDo(g).elementos.filter((e) => e.item === "telhado");
    expect(t).toHaveLength(2);
    const area = t.reduce((s, e) => s + Number(e.props.areaProjetada), 0);
    // Projeção do L com 0,075 de parede e 0,50 de beiral em volta.
    const externo = 10.15 * 4.15 + 4.15 * 6;
    expect(area).toBeGreaterThan(externo);
    expect(area).toBeLessThan(externo + 0.5 * (2 * 10.15 + 2 * 10.15) + 1.5);
    expect(t.some((e) => Number(e.props.rincao) > 0)).toBe(true);
  });
  it("respeita um telhado desenhado à mão e o modo manual", () => {
    const manual = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]]), { id: "t", item: "telhado", situacao: "executar", pontos: [[1, 1], [13, 1], [13, 9], [1, 9]], fechado: true, props: {} }]);
    expect(automaticosDo(manual).elementos.some((e) => e.id.startsWith("auto:telhado"))).toBe(false);
    const off = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])], { config: { cobertura: { modo: "manual" } } });
    expect(automaticosDo(off).elementos.some((e) => e.item === "telhado")).toBe(false);
  });
  it("platibanda leva alvenaria, chapim, rufo e telhado de fibrocimento escondido", () => {
    const g = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])], { config: { cobertura: { estilo: "platibanda" } } });
    expect(soma(g, "101970")).toBeCloseTo(2 * (10 + 6), 1);
    expect(soma(g, "94207")).toBeGreaterThan(0);
    expect(soma(g, "100327")).toBeGreaterThan(0);
  });
  it("laje impermeabilizada leva laje e manta", () => {
    const g = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])], { config: { cobertura: { estilo: "laje" } } });
    expect(soma(g, "101947")).toBeCloseTo(10.15 * 6.15, 1);
    expect(soma(g, "98546")).toBeCloseTo(10.15 * 6.15, 1);
  });
});

describe("andares", () => {
  const pav = [{ id: "terreo", nome: "Térreo", cota: 0 }, { id: "sup", nome: "Superior", cota: 2.92 }];
  const terreo = parede("p1", [[0, 0], [10, 0], [10, 8], [0, 8]]);
  const cima = parede("p2", [[0, 0], [6, 0], [6, 8], [0, 8]], { pavimentoId: "sup" });
  const escada: Elemento = { id: "e1", item: "escada", situacao: "executar", pontos: [[3, 4]], rotacao: 0, props: {} };
  const g = casa([terreo, cima, escada], { pavimentos: pav });
  it("gera a laje entre os pavimentos com o vão da escada e manta no terraço", () => {
    const laje = automaticosDo(g).elementos.find((e) => e.id.startsWith("auto:laje"))!;
    expect(laje.props.nivel).toBeCloseTo(2.8, 3);
    expect(laje.furos?.length).toBe(1);
    expect(Number(laje.props.areaExposta)).toBeCloseTo(4 * 8.15, 0);
    const area = soma(g, "101947");
    expect(area).toBeLessThan(10.15 * 8.15);
  });
  it("cobre só o último pavimento e a escada sobe até o andar de cima", () => {
    const telhados = automaticosDo(g).elementos.filter((e) => e.item === "telhado");
    expect(telhados.every((t) => t.pavimentoId === "sup")).toBe(true);
    const e = comAutomaticos(g).elementos.find((x) => x.id === "e1")!;
    expect(e.props.alturaAuto).toBeCloseTo(2.92, 3);
  });
  it("avisa quando falta escada para o andar de cima", () => {
    const sem = casa([terreo, cima], { pavimentos: pav });
    expect(automaticosDo(sem).avisos.some((a) => a.texto.includes("não há escada"))).toBe(true);
  });
});

describe("escada", () => {
  it("segue Blondel: 2 espelhos + piso entre 63 e 65 cm", () => {
    const g = geometriaDaEscada([0, 0], 0, { forma: "reta", largura: 0.9, altura: 2.92 });
    expect(g.espelhos).toBe(17);
    expect(g.blondel).toBeGreaterThanOrEqual(0.63);
    expect(g.blondel).toBeLessThanOrEqual(0.65);
    expect(g.degraus).toHaveLength(16);
    expect(g.avisos).toHaveLength(0);
  });
  it("em L e em U tem patamar e ocupa menos comprimento", () => {
    const reta = geometriaDaEscada([0, 0], 0, { forma: "reta", altura: 2.92 });
    const u = geometriaDaEscada([0, 0], 0, { forma: "U", altura: 2.92 });
    expect(u.degraus.some((d) => d.patamar)).toBe(true);
    expect(u.dimensoes[0]).toBeLessThan(reta.dimensoes[0]);
    expect(geometriaDaEscada([0, 0], 0, { forma: "L", altura: 2.92 }).degraus.filter((d) => d.patamar)).toHaveLength(1);
  });
  it("orça concreto, granito e corrimão pela forma", () => {
    const g = casa([{ id: "e", item: "escada", situacao: "executar", pontos: [[5, 5]], props: { forma: "U", lados: "2" } }]);
    expect(soma(g, "102074")).toBeGreaterThan(0.5);
    expect(soma(g, "106791")).toBeGreaterThan(3);
    expect(soma(g, "106210")).toBeGreaterThan(5);
    const h = casa([{ id: "e", item: "escada", situacao: "executar", pontos: [[5, 5]], props: { forma: "helicoidal" } }]);
    expect(soma(h, "102084")).toBeCloseTo(2.92, 2);
    expect(soma(h, "106791")).toBe(0);
  });
  it("um dos cortes passa pela escada e mostra os degraus cortados", () => {
    const g = casa([parede("p1", [[0, 0], [8, 0], [8, 6], [0, 6]]), { id: "e", item: "escada", situacao: "executar", pontos: [[4, 1.5]], rotacao: 0, props: {} }]);
    const linhas = cortesAutomaticos(g);
    const aa = linhas.find((l) => l.eixo === "x")!;
    expect(aa.pos).toBeCloseTo(1.5, 2);
    const v = corte(g, aa);
    expect(v.pecas.filter((p) => p.tipo === "corte" && p.elementoId === "e").length).toBeGreaterThan(10);
  });
  it("avisa largura pequena", () => {
    expect(geometriaDaEscada([0, 0], 0, { largura: 0.6 }).avisos.join()).toContain("80 cm");
  });
});

describe("rampa, forro e peitoril", () => {
  it("rampa avisa acima de 8,33% e orça corrimão nos dois lados", () => {
    const g = casa([{ id: "r", item: "rampa", situacao: "executar", pontos: [[0, 0], [3, 0], [3, 1.2], [0, 1.2]], fechado: true, props: { desnivel: 0.4 } }]);
    const q = quantitativos(g);
    expect(q.avisos.some((a) => a.texto.includes("8,33%"))).toBe(true);
    expect(soma(g, "106211")).toBeCloseTo(2 * Math.hypot(3, 0.4), 2);
  });
  it("forro de PVC com roda-forro", () => {
    const g = casa([{ id: "f", item: "forro", situacao: "executar", pontos: [[0, 0], [4, 0], [4, 3], [0, 3]], fechado: true, props: { material: "pvc" } }]);
    expect(soma(g, "96485")).toBeCloseTo(12, 4);
    expect(soma(g, "96121")).toBeCloseTo(14, 4);
  });
  it("janela leva peitoril de granito com 2,5 cm de cada lado", () => {
    const g = casa([parede("p", [[0, 0], [5, 0]], { fechado: false, props: { material: "drywall" } }), { id: "j", item: "janela", situacao: "executar", hospedeiro: "p", posicao: 2.5, props: {} }]);
    expect(soma(g, "101965")).toBeCloseTo(1.25, 4);
  });
});
