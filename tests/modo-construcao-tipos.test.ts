import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buscarNoTipo, CATEGORIAS_OBRA, classificacaoDe, IMAGEM_ITEM, itensDoTipo, liberado, TIPOS_OBRA, tipoObra } from "../src/servicos/planta/tipos-obra";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { copiarElementosDoPavimento, quantitativos, type Geometria } from "../src/servicos/planta/quantitativos";
import { comprimentoLinha, contornoRetangular, faixasDaVia, juntarTrechos, montarReferencia, pistaDaVia, posicaoNaLinha, recortarLinha, simplificarLinha, trechoDaLinha } from "../src/servicos/planta/rua-mapa";
import { lerOverpass } from "../src/servicos/mapa-ruas";
import { validarGeometria } from "../src/servicos/estudos-planta";
import { numeroDigitado } from "../src/lib/decimal";

describe("tipos de obra", () => {
  it("todo tipo pertence a uma categoria e todo item do tipo existe no catálogo", () => {
    for (const t of TIPOS_OBRA) {
      expect(CATEGORIAS_OBRA.some((c) => c.id === t.categoria)).toBe(true);
      for (const i of itensDoTipo(t.id)) expect(itemDoCatalogo(i), `${t.id}: ${i}`).toBeTruthy();
    }
  });
  it("busca respeita o tipo: telhado não aparece em Manutenção viária, piso tátil aparece em Calçadas", () => {
    const via = TIPOS_OBRA.find((t) => t.nome === "Manutenção viária")!;
    const calcadas = TIPOS_OBRA.find((t) => t.nome === "Calçadas e acessibilidade")!;
    expect(buscarNoTipo(via.id, "telhado")).toEqual([]);
    expect(buscarNoTipo(via.id, "asfalto").map((i) => i.id)).toContain("recapeamento");
    expect(buscarNoTipo(calcadas.id, "piso tátil").map((i) => i.id)).toContain("pisoTatil");
  });
  it("itens novos da manutenção viária têm imagem", () => {
    for (const i of ["recapeamento", "tapaBuraco"]) expect(IMAGEM_ITEM[i]).toBeTruthy();
  });
  it("estudo antigo recebe tipo sugerido sem perder elementos", () => {
    const geo: Geometria = { versao: 1, terreno: { largura: 12, profundidade: 25 }, elementos: [{ id: "p1", item: "parede", situacao: "executar", props: {}, pontos: [[0, 0], [5, 0]] }], manuais: [] };
    const c = classificacaoDe("edificacao", geo);
    expect(tipoObra(c.tipo) && liberado(tipoObra(c.tipo)!)).toBe(true);
    expect(c.confirmada).toBeFalsy();
    expect(geo.elementos).toHaveLength(1);
  });
});

describe("terreno e pavimentos", () => {
  it("aceita largura com vírgula ou ponto", () => {
    expect(numeroDigitado("12,5")).toBe(12.5);
    expect(numeroDigitado("12.5")).toBe(12.5);
  });
  it("guarda o contorno do lote e recusa contorno quebrado", () => {
    const base = { versao: 1, terreno: { largura: 14.5, profundidade: 25, contorno: [[0, 0], [14.5, 0], [12.5, 25], [0, 25]] }, elementos: [], manuais: [] };
    expect(validarGeometria(base).terreno.contorno).toHaveLength(4);
    expect(() => validarGeometria({ ...base, terreno: { ...base.terreno, contorno: [[0, 0], [1, "x"]] } })).toThrow();
  });
  it("cópia de andar escolhida é independente e não deixa porta sem parede", () => {
    const geo: Geometria = { versao: 1, terreno: { largura: 20, profundidade: 20 }, manuais: [], elementos: [
      { id: "p1", item: "parede", situacao: "executar", pontos: [[0, 0], [5, 0]], props: { altura: 2.8 } },
      { id: "d1", item: "porta", situacao: "executar", props: {}, hospedeiro: "p1", posicao: 1 },
      { id: "j1", item: "janela", situacao: "executar", props: {}, hospedeiro: "p2", posicao: 1 },
      { id: "f1", item: "piso", situacao: "executar", props: {}, pontos: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    ] };
    let n = 0;
    const so = copiarElementosDoPavimento(geo, "terreo", "sup", () => `n${++n}`, (e) => e.item !== "piso");
    expect(so.map((e) => e.item)).toEqual(["parede", "porta"]);
    expect(so[1].hospedeiro).toBe(so[0].id);
    expect(so.every((e) => e.pavimentoId === "sup" && !["p1", "d1"].includes(e.id))).toBe(true);
    so[0].pontos![1][0] = 9;
    expect(geo.elementos[0].pontos![1][0]).toBe(5);
  });
});

describe("rua pelo mapa e intervenção parcial", () => {
  const osm = lerOverpass(JSON.parse(readFileSync("tests/fixtures/osm-copacabana.json", "utf8")));
  it("lê as vias do OpenStreetMap com a data da base", () => {
    expect(osm.vias.length).toBeGreaterThan(20);
    expect(osm.vias.some((v) => v.nome === "Rua Barata Ribeiro")).toBe(true);
    expect(osm.dataOrigem).not.toBe("");
  });
  it("dois cantos opostos formam o mesmo retângulo nos dois sentidos", () => {
    const a: [number, number] = [-22.92, -43.19];
    const b: [number, number] = [-22.91, -43.18];
    const esperado = [a, [-22.92, -43.18], b, [-22.91, -43.19]];
    expect(contornoRetangular(a, b)).toEqual(esperado);
    expect(contornoRetangular(b, a)).toEqual(esperado);
    expect(contornoRetangular(a, [-22.92, -43.18])).toEqual([]);
  });
  it("recorta a via no contorno escolhido", () => {
    const partes = recortarLinha([[-10, 5], [30, 5]], [[0, 0], [20, 0], [20, 10], [0, 10]]);
    expect(partes).toHaveLength(1);
    expect(comprimentoLinha(partes[0])).toBeCloseTo(20, 6);
  });
  it("área com várias quadras vira base de trabalho sem orçamento", () => {
    const br = osm.vias.filter((v) => v.nome === "Rua Barata Ribeiro").flatMap((v) => v.geometria);
    const lat = br.map((p) => p[0]), lon = br.map((p) => p[1]);
    const [s, n, w, e] = [Math.min(...lat), Math.max(...lat), Math.min(...lon), Math.max(...lon)];
    const ref = montarReferencia({ modo: "area", contorno: [[s, w], [s, e], [n, e], [n, w]] }, osm.vias, { dataOrigem: osm.dataOrigem, agora: "2026-12-04T12:00:00Z" });
    expect(ref.ruas.length).toBeGreaterThan(0);
    const geo: Geometria = { versao: 1, terreno: { largura: 400, profundidade: 400 }, elementos: [], manuais: [], referencia: ref };
    expect(quantitativos(geo).lancamentos).toEqual([]);
  });
  it("recapeamento de 40 m × 3,20 m dá 128 m² de fresagem e capa", () => {
    const geo: Geometria = { versao: 1, terreno: { largura: 60, profundidade: 20 }, manuais: [], elementos: [
      { id: "r1", item: "recapeamento", situacao: "executar", pontos: [[5, 10], [45, 10]], props: { largura: 3.2, fresar: "sim", via: "ate6", interferencia: "baixa", espRevestimento: 0.04, dmt: 15 } },
    ] };
    const l = quantitativos(geo).lancamentos;
    const fres = l.find((x) => x.codigo === "106134");
    expect(fres?.quantidade).toBeCloseTo(128, 2);
    expect(l.filter((x) => x.unidade === "M2").every((x) => Math.abs(x.quantidade - 128) < 0.01)).toBe(true);
  });
  it("eixo quase reto vira reta e a pista sai com bordos paralelos", () => {
    const torto: [number, number][] = [[0, 0], [10, 0.2], [20, -0.15], [30, 0.1], [40, 0]];
    expect(simplificarLinha(torto)).toEqual([[0, 0], [40, 0]]);
    const pista = pistaDaVia({ eixo: torto, largura: 7 });
    expect(pista).toHaveLength(4);
    expect(Math.abs(pista[0][1] - pista[1][1])).toBeLessThan(1e-9);
  });
  it("pedaços da mesma rua se juntam numa linha", () => {
    const l = juntarTrechos([[[10, 0], [20, 0]], [[0, 0], [10, 0]], [[30, 0], [20, 0]]]);
    expect(l).toHaveLength(1);
    expect(comprimentoLinha(l[0])).toBeCloseTo(30, 6);
  });
  it("faixas da via e trecho que segue a curva", () => {
    const f = faixasDaVia({ eixo: [[0, 0], [100, 0]], largura: 12.8, faixas: 4 });
    expect(f.n).toBe(4);
    expect(f.largura).toBeCloseTo(3.2, 6);
    const curva: [number, number][] = [[0, 0], [50, 0], [80, 30]];
    const a = posicaoNaLinha(curva, [10, 0.5]), b = posicaoNaLinha(curva, [70, 20]);
    const t = trechoDaLinha(curva, a.s, b.s);
    expect(t.length).toBe(3);
    expect(t[1]).toEqual([50, 0]);
    expect(trechoDaLinha(curva, b.s, a.s)[0]).toEqual(t[t.length - 1]);
  });
});
