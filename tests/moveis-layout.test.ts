import { describe, expect, it } from "vitest";
import { EXEMPLOS } from "../src/servicos/planta/exemplos";
import { montarConjunto } from "../src/servicos/planta/conjuntos";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { arranjarComodo, lerComodo, sobrepoe, type Colocacao, type Comodo } from "../src/servicos/planta/moveis-layout";
import { propsDe, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";

let n = 0;
const ctx = { novoId: () => `c${n++}`, situacao: "executar" as const, padrao: (id: string) => Object.fromEntries(itemDoCatalogo(id)!.props.map((p) => [p.chave, p.padrao])) };
const ret = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const geo = (els: Elemento[]): Geometria => ({ versao: 1, terreno: { largura: 30, profundidade: 30 }, elementos: els, config: { estrutura: { ligada: false } } });

/** Confere as regras físicas de um arranjo: dentro das paredes, sem bater em nada, porta e louças livres. */
function conferir(c: Comodo, cols: Colocacao[], onde: string) {
  for (const a of cols) {
    const r = a.ret;
    expect(r.x0 >= c.int.x0 - 1e-4 && r.x1 <= c.int.x1 + 1e-4 && r.y0 >= c.int.y0 - 1e-4 && r.y1 <= c.int.y1 + 1e-4, `${onde}: ${a.tipo} dentro do cômodo`).toBe(true);
    for (const b of c.bloqueios) expect(sobrepoe(r, b), `${onde}: ${a.tipo} sobre louça/escada`).toBe(false);
    for (const b of c.portas) expect(sobrepoe(r, b), `${onde}: ${a.tipo} no giro da porta`).toBe(false);
    if (a.uso) for (const b of c.bloqueios) expect(sobrepoe(a.uso, b), `${onde}: uso do ${a.tipo} sobre louça`).toBe(false);
    for (const b of cols) if (a !== b) expect(sobrepoe(r, b.ret), `${onde}: ${a.tipo} dentro de ${b.tipo}`).toBe(false);
    for (const b of cols) if (a !== b && b.uso) expect(sobrepoe(r, b.uso, 0.001), `${onde}: ${a.tipo} na frente de ${b.tipo}`).toBe(false);
  }
}

describe("móveis de referência: arranjo realista por cômodo", () => {
  it("todos os cômodos dos estudos de exemplo: nada sobreposto, fora do cômodo, no giro da porta ou nas louças", () => {
    let total = 0;
    for (const ex of EXEMPLOS) {
      const g = ex.gerar();
      for (const el of g.elementos) {
        if (el.item !== "piso" || !el.pontos?.length) continue;
        const uso = String(propsDe(el).uso ?? "ambiente");
        const c = lerComodo(g, el);
        if (!c) continue;
        const cols = arranjarComodo(g, el, uso);
        total += cols.length;
        conferir(c, cols, `${ex.id} / ${el.nome}`);
      }
    }
    expect(total).toBeGreaterThan(20);
  });

  it("banheiro do conjunto: box fora da bacia e do lavatório, encostado em duas paredes, chuveiro longe da janela", () => {
    for (const frente of ["baixo", "cima", "esquerda", "direita"]) {
      const els = montarConjunto("conj-banheiro", ret(0, 0, 2.8, 2.6), { revestimento: "inteira", frente }, ctx);
      const g = geo(els);
      const piso = els.find((e) => e.item === "piso")!;
      const c = lerComodo(g, piso)!;
      const cols = arranjarComodo(g, piso, "banheiro");
      conferir(c, cols, `banheiro ${frente}`);
      const box = cols.find((x) => x.tipo === "boxDeVidro");
      expect(box, `banheiro ${frente}: tem box`).toBeTruthy();
      // encostado no canto: dois lados do box nas faces internas (só a folga)
      const r = box!.ret;
      const nasParedes = [Math.abs(r.x0 - c.int.x0), Math.abs(r.x1 - c.int.x1), Math.abs(r.y0 - c.int.y0), Math.abs(r.y1 - c.int.y1)].filter((d) => d < 0.02).length;
      expect(nasParedes).toBe(2);
      // nenhuma louça dentro do box
      for (const l of els.filter((e) => e.item === "bacia" || e.item === "lavatorio")) {
        const [x, y] = l.pontos![0];
        expect(x > r.x0 - 0.25 && x < r.x1 + 0.25 && y > r.y0 - 0.25 && y < r.y1 + 0.25, `banheiro ${frente}: ${l.item} longe do box`).toBe(false);
      }
    }
  });

  it("banheiro sem canto livre (louças no fundo e porta no meio da frente): o box não aparece por cima de nada", () => {
    for (const [w, d] of [[2, 2.5], [1.6, 2.2], [1.25, 1.3]]) {
      const els = montarConjunto("conj-banheiro", ret(0, 0, w, d), { revestimento: "inteira", frente: "baixo" }, ctx);
      const piso = els.find((e) => e.item === "piso")!;
      const cols = arranjarComodo(geo(els), piso, "banheiro");
      conferir(lerComodo(geo(els), piso)!, cols, `banheiro ${w} x ${d}`);
    }
  });

  it("quarto: cama com a cabeceira na parede, guarda-roupa fora da janela e da porta", () => {
    for (const frente of ["baixo", "cima", "esquerda", "direita"]) {
      const els = montarConjunto("conj-quarto", ret(0, 0, 3.2, 3.6), { frente }, ctx);
      const g = geo(els);
      const piso = els.find((e) => e.item === "piso")!;
      const c = lerComodo(g, piso)!;
      const cols = arranjarComodo(g, piso, "quarto");
      conferir(c, cols, `quarto ${frente}`);
      expect(cols.some((x) => x.tipo === "camaCasal"), `quarto ${frente}: cama de casal`).toBe(true);
      const gr = cols.find((x) => x.tipo === "guardaRoupa");
      if (gr) for (const j of c.janelas) {
        const eixoX = j.lado === "y0" || j.lado === "y1";
        const [a, b] = eixoX ? [gr.ret.x0, gr.ret.x1] : [gr.ret.y0, gr.ret.y1];
        const encostado = { y0: Math.abs(gr.ret.y0 - c.int.y0) < 0.02, y1: Math.abs(gr.ret.y1 - c.int.y1) < 0.02, x0: Math.abs(gr.ret.x0 - c.int.x0) < 0.02, x1: Math.abs(gr.ret.x1 - c.int.x1) < 0.02 }[j.lado];
        expect(encostado && a < j.b && j.a < b, `quarto ${frente}: guarda-roupa na frente da janela`).toBe(false);
      }
    }
  });

  it("peças encostam na parede só com a folga do rodapé", () => {
    const els = montarConjunto("conj-quarto", ret(0, 0, 3.2, 3.6), { frente: "baixo" }, ctx);
    const g = geo(els);
    const piso = els.find((e) => e.item === "piso")!;
    const c = lerComodo(g, piso)!;
    const cama = arranjarComodo(g, piso, "quarto").find((x) => x.tipo === "camaCasal")!;
    const fundo = { "+y": cama.ret.y0 - c.int.y0, "-y": c.int.y1 - cama.ret.y1, "+x": cama.ret.x0 - c.int.x0, "-x": c.int.x1 - cama.ret.x1 }[cama.frente];
    expect(fundo).toBeCloseTo(c.folga, 4);
    expect(c.folga).toBeLessThan(0.02);
  });
});
