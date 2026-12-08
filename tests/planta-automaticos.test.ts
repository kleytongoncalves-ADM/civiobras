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
    expect(soma(g, "sco:ET 04.45.0100")).toBeCloseTo(2 * (10 + 6), 1);
    expect(soma(g, "94207")).toBeGreaterThan(0);
    expect(soma(g, "100327")).toBeGreaterThan(0);
  });
  it("laje impermeabilizada leva laje e manta", () => {
    const g = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])], { config: { cobertura: { estilo: "laje" } } });
    // Vão livre de 6 m: laje de 20 cm (101949).
    expect(soma(g, "101949")).toBeCloseTo(10.15 * 6.15, 1);
    expect(soma(g, "98546")).toBeCloseTo(10.15 * 6.15, 1);
  });
});

describe("andares", () => {
  const pav = [{ id: "terreo", nome: "Térreo", cota: 0 }, { id: "sup", nome: "Superior", cota: 2.92 }];
  const terreo = parede("p1", [[0, 0], [10, 0], [10, 8], [0, 8]]);
  const cima = parede("p2", [[0, 0], [6, 0], [6, 8], [0, 8]], { pavimentoId: "sup" });
  const escada: Elemento = { id: "e1", item: "escada", situacao: "executar", pontos: [[3, 4]], rotacao: 0, props: {} };
  const g = casa([terreo, cima, escada], { pavimentos: pav });
  const comTerraco = { ...g, config: { cobertura: { partesBaixas: "terraco" as const } } };
  it("gera a laje entre os pavimentos com o vão da escada e manta no terraço", () => {
    const laje = automaticosDo(comTerraco).elementos.find((e) => e.id.startsWith("auto:laje"))!;
    // Vão livre de 8 m (sala sem divisão): laje de 25 cm e aviso para dividir o ambiente.
    expect(laje.props.lt).toBe("25");
    expect(laje.props.nivel).toBeCloseTo(2.92 - 0.25, 3);
    expect(automaticosDo(comTerraco).avisos.some((a) => a.texto.includes("Acima de 6 m"))).toBe(true);
    expect(laje.furos?.length).toBe(1);
    expect(Number(laje.props.areaExposta)).toBeCloseTo(4 * 8.15, 0);
  });
  it("sem terraço, a parte descoberta do térreo ganha telhado de 1 água encostado no andar de cima", () => {
    const els = automaticosDo(g).elementos;
    const laje = els.find((e) => e.id.startsWith("auto:laje"))!;
    expect(laje.props.areaExposta).toBeUndefined();
    const baixo = els.filter((e) => e.id.startsWith("auto:telhado-baixo"));
    expect(baixo).toHaveLength(1);
    expect(baixo[0].props.forma).toBe("uma");
    expect(baixo[0].props.encostado).toBe("sim");
    // Encosta no lado x0 (o pavimento de cima fica à esquerda): lado alto no início, sem beiral desse lado.
    expect(baixo[0].props.alto).toBe("inicio");
    expect(Math.min(...baixo[0].pontos!.map((p) => p[0]))).toBeCloseTo(6.075, 2);
    // Sem janela nessa parede, a inclinação escolhida cabe e a telha continua cerâmica.
    expect(Number(baixo[0].props.inclinacao)).toBe(30);
    expect(baixo[0].props.telha).toBe("ceramica");
    expect(Number(baixo[0].props["q:rufoEncosto"])).toBeCloseTo(8.15, 1);
  });
  it("com janela na parede de cima, o telhado encostado passa abaixo do peitoril", () => {
    const janela: Elemento = { id: "j1", item: "janela", situacao: "executar", pavimentoId: "sup", hospedeiro: "p2", posicao: 10, props: { largura: 1.2, peitoril: 1 } };
    const baixo = automaticosDo(casa([terreo, cima, escada, janela], { pavimentos: pav })).elementos.find((e) => e.id.startsWith("auto:telhado-baixo"))!;
    const i = Number(baixo.props.inclinacao);
    expect(i).toBeLessThan(30);
    // Topo do telhado no máximo 10 cm abaixo do peitoril (2,92 + 1,00 − 0,10).
    const vao = Math.max(...baixo.pontos!.map((p) => p[0])) - Math.min(...baixo.pontos!.map((p) => p[0])) - 0.5;
    expect(Number(baixo.props.altura) + (vao * i) / 100).toBeLessThanOrEqual(3.82 + 1e-6);
    expect(["colonial", "termoacustica"]).toContain(baixo.props.telha);
    expect(String(baixo.props["m:rufoEncosto"])).toContain("peitoril");
  });
  it("cobre o último pavimento e a escada sobe até o andar de cima", () => {
    const telhados = automaticosDo(g).elementos.filter((e) => e.item === "telhado" && !e.id.startsWith("auto:telhado-baixo"));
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
    expect(soma(g, "sco:ES 04.30.0050")).toBeGreaterThan(5);
    const h = casa([{ id: "e", item: "escada", situacao: "executar", pontos: [[5, 5]], props: { forma: "helicoidal" } }]);
    // 2,92 m: tubo 16 kg/m e guarda-corpo 15 kg/m pela altura + 13,5 kg por degrau.
    expect(soma(h, "sco:ET 24.05.0180(B)")).toBeGreaterThan(31 * 2.92 + 13.5 * 15);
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
    expect(soma(g, "99858")).toBeCloseTo(2 * Math.hypot(3, 0.4), 2);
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

describe("rampa e soleira", () => {
  const paredes = [parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])];
  const rampa = (pontos: Ponto[], props: Record<string, number | string> = {}): Elemento => ({ id: "r1", item: "rampa", situacao: "executar", pontos, fechado: true, props });
  it("encosta a rampa solta na face da parede e sobe até a soleira", () => {
    // Rampa 1,2 m × 2,5 m, a 0,5 m da face externa da parede de baixo (y = 2 - 0,075).
    const g = comAutomaticos(casa([...paredes, rampa([[5, -1.075], [6.2, -1.075], [6.2, 1.425], [5, 1.425]])]));
    const r = g.elementos.find((e) => e.id === "r1")!;
    expect(r.props.sobeAuto).toBe("y1");
    expect(Math.max(...r.pontos!.map((q) => q[1]))).toBeCloseTo(1.925, 3);
    expect(r.props.desnivelAuto).toBe(0.15);
  });
  it("rampa longe da casa não é mexida", () => {
    const pts: Ponto[] = [[20, 20], [21.2, 20], [21.2, 23], [20, 23]];
    const r = comAutomaticos(casa([...paredes, rampa(pts)])).elementos.find((e) => e.id === "r1")!;
    expect(r.pontos).toEqual(pts);
    expect(r.props.sobeAuto).toBeUndefined();
  });
  it("aterro interno até a soleira entra no orçamento", () => {
    const g = casa(paredes);
    expect(soma(g, "93382")).toBeGreaterThan(10 * 6 * 0.15 * 0.9);
    expect(soma({ ...g, config: { estrutura: { soleira: 0 } } }, "93382")).toBe(0);
  });
});

describe("cômodo completo e conferências", () => {
  const paredes = [parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]])];
  const piso = (props: Record<string, number | string>, pontos: Ponto[] = [[2.075, 2.075], [11.925, 2.075], [11.925, 7.925], [2.075, 7.925]]): Elemento => ({ id: "c1", item: "piso", situacao: "executar", pontos, fechado: true, props });
  it("prevê tomadas pelo perímetro (NBR 5410), luz, interruptor e um quadro", () => {
    const g = casa([...paredes, piso({ uso: "sala" })]);
    // Perímetro 2 × (9,85 + 5,85) = 31,4 m → 7 tomadas (1 a cada 5 m).
    expect(soma(g, "91996")).toBe(7);
    expect(soma(g, "103782")).toBe(3);
    expect(soma(g, "91953")).toBe(1);
    expect(soma(g, "101876")).toBe(1);
    expect(soma(casa([...paredes, piso({ eletrica: "nao" })]), "91996")).toBe(0);
  });
  it("avisa quarto pequeno e janela abaixo de 1/6 da área", () => {
    const q = piso({ uso: "quarto" }, [[2.075, 2.075], [4, 2.075], [4, 4], [2.075, 4]]);
    const textos = quantitativos(casa([...paredes, q])).avisos.map((a) => a.texto).join("\n");
    expect(textos).toMatch(/Quarto com 3,71 m²/);
    expect(textos).toMatch(/0,00 m² de janela/);
  });
  it("avisa escada atravessando parede", () => {
    const g = casa([...paredes, parede("p2", [[7, 2], [7, 8]], { fechado: false }), { id: "e1", item: "escada", situacao: "executar", pontos: [[6, 4]], rotacao: 0, props: {} }]);
    expect(quantitativos(g).avisos.some((a) => /escada atravessa uma parede/.test(a.texto))).toBe(true);
  });
  it("terraço ganha guarda-corpo nas bordas livres", () => {
    const g = casa([
      parede("t", [[2, 2], [12, 2], [12, 8], [2, 8]], { pavimentoId: "terreo" }),
      parede("s", [[2, 2], [7, 2], [7, 8], [2, 8]], { pavimentoId: "sup" }),
    ], { pavimentos: [{ id: "terreo", nome: "Térreo", cota: 0 }, { id: "sup", nome: "Superior", cota: 3 }], config: { cobertura: { partesBaixas: "terraco" } } });
    const gc = automaticosDo(g).elementos.filter((e) => e.item === "guardacorpo");
    expect(gc.length).toBeGreaterThan(0);
    // Três lados livres do terraço de 5 × 6 m (o quarto encosta no andar de cima).
    expect(soma(g, "99842")).toBeGreaterThan(15.5);
    expect(soma(g, "99842")).toBeLessThan(17.5);
  });
});

describe("fachada automática", () => {
  it("textura nas faces externas e nada por dentro", () => {
    const g = casa([parede("p1", [[2, 2], [12, 2], [12, 8], [2, 8]]), parede("p2", [[7, 2], [7, 8]], { fechado: false })]);
    const fac = automaticosDo(g).elementos.filter((e) => e.id.startsWith("auto:externo:"));
    expect(fac.length).toBe(1);
    expect(fac[0].hospedeiro).toBe("p1");
    // Face externa: perímetro do eixo 32 m + 4 × espessura/2 nos cantos, × 2,80 m (sem descontar vãos).
    expect(soma(g, "95305")).toBeGreaterThan(32 * 2.8 * 0.98);
    expect(soma(g, "95305")).toBeLessThan(33 * 2.8 * 1.02);
    expect(soma({ ...g, config: { acabamento: { externo: "nenhum" } } }, "95305")).toBe(0);
  });
});
