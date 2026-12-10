/**
 * Pranchas reais exportadas do Revit, anexadas como chegaram (sem preparo): uma A1 de reforma com várias vistas
 * (planta, demolir e construir, elétrica, cortes) e um caderno A3 de oito folhas (capa, índice, planta, cortes,
 * perspectivas). O leitor é o mesmo das outras pranchas; nada aqui é regra por arquivo.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { extrairFolha, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "../src/servicos/planta/leitura-pdf/reconhecer";
import { elementosDaLeitura } from "../src/servicos/planta/leitura-pdf/converter";

const HASH = "beef0001".padEnd(64, "0");
const ler = async (arq: string) => {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`tests/fixtures/reais/${arq}`)), verbosity: 0 }).promise;
  const r: Leitura[] = [];
  for (let n = 1; n <= doc.numPages; n++) r.push(reconhecer(await extrairFolha((await doc.getPage(n)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>)));
  return r;
};
let arar: Leitura, spa: Leitura[];
beforeAll(async () => {
  [arar] = await ler("inspetoria-araruama.pdf");
  spa = await ler("caderno-sao-pedro-da-aldeia.pdf");
}, 120000);

describe("prancha A1 de reforma (Araruama)", () => {
  it("calibra 1:50 pelas cotas da planta principal", () => {
    expect(arar.escala.metodo).toBe("cotas");
    expect(arar.escala.ptPorMetro!).toBeCloseTo(72 / 0.0254 / 50, 0);
    expect(arar.escala.cotasUsadas).toBeGreaterThanOrEqual(20);
  });
  it("fecha os 9 ambientes com os nomes da planta e áreas perto das declaradas", () => {
    expect(arar.ambientes.length).toBe(9);
    const nomes = arar.ambientes.map((a) => a.nome).join("|");
    for (const n of ["Copa", "Fiscalização", "Atendimento", "Apoio Atendimento", "Área de Convivência Coworking", "Wc"]) expect(nomes).toContain(n);
    const comp = arar.areasDeclaradas.filter((d) => d.calculado != null);
    expect(comp.length).toBe(9);
    // Áreas pelas faces internas; a do Revit pode passar por divisórias que a planta não desenha.
    expect(comp.filter((d) => Math.abs(d.diferenca!) / d.valor <= 0.07).length).toBeGreaterThanOrEqual(8);
  });
  it("separa as vistas da prancha: cortes, elétrica e iluminação não viram paredes nem símbolos", () => {
    expect(arar.notas.join(" ")).not.toMatch(/Folha só com/);
    expect(arar.levantamento?.simbolos.length ?? 0).toBeLessThan(40);
    expect(arar.pecas.filter((p) => p.tipo === "pia").length).toBeLessThanOrEqual(2);
  });
  it("lê a situação de cada parede pela planta de demolir e construir", () => {
    const n = (s: string) => arar.paredes.filter((p) => p.situacao === s);
    expect(n("executar").length).toBeGreaterThanOrEqual(3);
    expect(n("remover").length).toBeGreaterThanOrEqual(3);
    expect(n("existente").length).toBeGreaterThanOrEqual(8);
    const novo = n("executar").reduce((t, p) => t + Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]), 0);
    expect(novo).toBeGreaterThan(17); // a prancha diz 20,67 m lineares de drywall
    expect(novo).toBeLessThan(24);
  });
  it("tira altura e material das paredes novas da nota da prancha", () => {
    expect(arar.legenda?.alturaParedes?.valor).toBe(2.39);
    expect(arar.legenda?.materialParedes?.valor).toBe("drywall");
    expect(arar.paredes.filter((p) => p.situacao === "executar").every((p) => p.material === "drywall" && p.altura === 2.39)).toBe(true);
  });
  it("acha portas pelas folhas em arco e vira elementos do modo construção", () => {
    expect(arar.aberturas.filter((a) => a.tipo === "porta").length).toBeGreaterThanOrEqual(5);
    const { elementos } = elementosDaLeitura(arar, HASH, {});
    expect(elementos.filter((e) => e.item === "parede").length).toBe(arar.paredes.length);
  });
});

describe("caderno A3 (São Pedro da Aldeia)", () => {
  it("só a folha da planta baixa tem desenho a orçar", () => {
    expect(spa.length).toBe(8);
    spa.forEach((l, i) => { if (i !== 2) expect(l.semPlanta, `folha ${i + 1}`).toBe(true); });
    expect(spa[2].semPlanta).toBeFalsy();
  });
  it("planta baixa: escala 1:50, paredes finas e os ambientes fechados pela janela da vista", () => {
    const l = spa[2];
    expect(l.escala.metodo).toBe("cotas");
    expect(l.escala.ptPorMetro!).toBeGreaterThan(55.5);
    expect(l.escala.ptPorMetro!).toBeLessThan(58);
    expect(l.paredes.length).toBeGreaterThanOrEqual(3);
    const atend = l.ambientes.find((a) => /Atendimento/.test(a.nome));
    expect(atend).toBeTruthy();
    expect(Math.abs(atend!.area - 10.71) / 10.71).toBeLessThan(0.1);
    expect(l.notas.join(" ")).toMatch(/janela da vista/);
  });
  it("cortes são reconhecidos pelo título e ficam fora do orçamento", () => {
    expect(spa[3].notas.join(" ")).toMatch(/CORTE/i);
  });
});
