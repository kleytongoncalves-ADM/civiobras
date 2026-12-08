import { describe, expect, it } from "vitest";
import { lerDxf } from "../src/servicos/planta/leitura-dxf";
import { andarDoTexto, destinoDaCamada, identificarAndares } from "../src/servicos/planta/andares-dxf";

const formato = (entidades: string[]) => `0|SECTION|2|HEADER|9|$INSUNITS|70|6|0|ENDSEC|0|SECTION|2|ENTITIES|${entidades.join("|")}|0|ENDSEC|0|EOF\n`.replaceAll("|", "\r\n");
const caixa = (camada: string, x: number, y: number, l: number, p: number, z = 0) =>
  `0|LWPOLYLINE|8|${camada}|38|${z}|90|4|70|1|10|${x}|20|${y}|10|${x + l}|20|${y}|10|${x + l}|20|${y + p}|10|${x}|20|${y + p}`;
const parede = (camada: string, x1: number, y1: number, x2: number, y2: number, z = 0) => `0|LINE|8|${camada}|10|${x1}|20|${y1}|30|${z}|11|${x2}|21|${y2}|31|${z}`;
const texto = (t: string, x: number, y: number, h = 0.3) => `0|TEXT|8|TEXTOS|10|${x}|20|${y}|40|${h}|1|${t}`;
const casa = (x: number, z = 0, camada = "ARQ-PAREDE") => [caixa(camada, x, 0, 10, 8, z), parede(camada, x + 4, 0, x + 4, 8, z), parede(camada, x, 4, x + 4, 4, z), caixa("ARQ-PISO", x + 0.1, 0.1, 3.8, 3.8, z)];

describe("andares do desenho do AutoCAD", () => {
  it("lê o andar em títulos e nomes de camada", () => {
    expect(andarDoTexto("PLANTA BAIXA - TÉRREO")).toEqual({ nome: "Térreo", nivel: 0 });
    expect(andarDoTexto("PLANTA 1º PAVIMENTO")).toEqual({ nome: "1º pavimento", nivel: 1 });
    expect(andarDoTexto("ARQ_PAV2_PAREDE")).toEqual({ nome: "2º pavimento", nivel: 2 });
    expect(andarDoTexto("SEGUNDO ANDAR")).toEqual({ nome: "2º pavimento", nivel: 2 });
    expect(andarDoTexto("SUBSOLO")).toEqual({ nome: "Subsolo", nivel: -1 });
    expect(andarDoTexto("CORTE AA")).toEqual({ auxiliar: "CORTE" });
    expect(andarDoTexto("PLANTA DE COBERTURA")).toEqual({ auxiliar: "PLANTA DE COBERTURA" });
    expect(andarDoTexto("SALA DE ESTAR")).toBeNull();
  });

  it("sugere o destino pela camada", () => {
    expect(destinoDaCamada("ARQ-PAREDE")).toBe("parede");
    expect(destinoDaCamada("A-WALL")).toBe("parede");
    expect(destinoDaCamada("MURO DIVISA")).toBe("muro");
    expect(destinoDaCamada("ARQ_PISO")).toBe("piso");
    expect(destinoDaCamada("COTAS")).toBe("");
  });

  it("separa plantas lado a lado pelo título e deixa o corte de fora", () => {
    const l = lerDxf(formato([
      ...casa(0), texto("PLANTA BAIXA - TÉRREO", 2, -1.5, 0.4),
      ...casa(20), texto("PLANTA BAIXA - 1º PAVIMENTO", 22, -1.5, 0.4), texto("PROJEÇÃO DA COBERTURA", 22, 6, 0.2),
      caixa("ARQ-CORTE", 40, 0, 10, 6), parede("ARQ-CORTE", 40, 3, 50, 3), parede("ARQ-CORTE", 45, 0, 45, 6), texto("TÉRREO", 41, 0.5, 0.2), texto("CORTE AA", 42, -1.5, 0.4),
    ]));
    expect(l.textos).toHaveLength(5);
    const g = identificarAndares(l);
    expect(g.map((x) => [x.nome, x.tipo, x.criterio, x.tracos.length])).toEqual([
      ["Térreo", "andar", "titulo", 4], ["1º pavimento", "andar", "titulo", 4], ["Corte", "auxiliar", "titulo", 3],
    ]);
  });

  it("usa o nome da camada quando o desenho está sobreposto", () => {
    const l = lerDxf(formato([...casa(0, 0, "PAV-TERREO-PAREDE"), ...casa(0, 0, "PAV-1-PAREDE")]));
    const g = identificarAndares(l);
    expect(g.filter((x) => x.tipo === "andar").map((x) => [x.nome, x.criterio, x.tracos.length])).toEqual([["Térreo", "camada", 3], ["1º pavimento", "camada", 3]]);
    expect(g.at(-1)?.tipo).toBe("sem_titulo");
  });

  it("usa a cota Z quando as camadas não dizem o andar", () => {
    const l = lerDxf(formato([...casa(0, 0), ...casa(0, 3), ...casa(0, 6)]));
    const g = identificarAndares(l);
    expect(g.map((x) => [x.nome, x.criterio, x.cotaZ])).toEqual([["Térreo", "cota", 0], ["1º pavimento", "cota", 3], ["2º pavimento", "cota", 6]]);
  });

  it("um desenho só vira o térreo", () => {
    const g = identificarAndares(lerDxf(formato(casa(0))));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ nome: "Térreo", criterio: "unico", tipo: "andar" });
  });

  it("limpa a formatação de MTEXT", () => {
    const l = lerDxf(formato([...casa(0), "0|MTEXT|8|T|10|2|20|-1|40|0.4|1|{\\fArial;PLANTA BAIXA\\PTÉRREO}"]));
    expect(l.textos[0].texto).toBe("PLANTA BAIXA TÉRREO");
  });
});

describe("sobrado exportado do AutoCAD", () => {
  it("acha térreo e 1º pavimento e deixa corte e fachada de fora", async () => {
    const { readFileSync } = await import("node:fs");
    const l = lerDxf(readFileSync(new URL("./fixtures/dxf/sobrado-dois-andares.dxf", import.meta.url), "utf8"));
    expect(l.metrosPorUnidade).toBe(0.001);
    const g = identificarAndares(l);
    expect(g.map((x) => [x.nome, x.tipo])).toEqual([["Térreo", "andar"], ["1º pavimento", "andar"], ["Corte", "auxiliar"], ["Fachada", "auxiliar"]]);
    const pisos = (n: number) => g[n].tracos.filter((i) => l.tracos[i].camada === "ARQ-PISO").length;
    expect([pisos(0), pisos(1)]).toEqual([4, 5]);
  });
});

describe("nome do ambiente", () => {
  it("usa o texto escrito dentro do piso", async () => {
    const { readFileSync } = await import("node:fs");
    const { nomeDoAmbiente } = await import("../src/servicos/planta/andares-dxf");
    const l = lerDxf(readFileSync(new URL("./fixtures/dxf/sobrado-dois-andares.dxf", import.meta.url), "utf8"));
    const nomes = l.tracos.filter((t) => t.camada === "ARQ-PISO").map((t) => nomeDoAmbiente(l, t));
    expect(nomes).toEqual(["Sala", "Cozinha", "Garagem", "Serviço", "Quarto 1", "Quarto 2", "Suíte", "Banho", "Circulação"]);
  });
});
