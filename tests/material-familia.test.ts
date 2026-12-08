import { describe, expect, it } from "vitest";
import { compararTamanho, familiaDoMaterial, naoEMaterial, tamanhoDoMaterial } from "../src/lib/material-familia";

describe("família do material", () => {
  const casos: [string, string][] = [
    ["BLOCO CERAMICO / TIJOLO VAZADO PARA ALVENARIA DE VEDACAO, 6 FUROS NA HORIZONTAL DE 9 X 19 X 39 CM (L X A X C)", "Bloco cerâmico de vedação"],
    ["BLOCO ESTRUTURAL CERAMICO DE 14 X 19 X 29 CM (L X A X C) E 6,0 MPA", "Bloco cerâmico estrutural"],
    ["Bloco ceramico estrutural, medindo: (14x19x29)cm", "Bloco cerâmico estrutural"],
    ["BLOCO DE CONCRETO ESTRUTURAL 14 X 19 X 39 CM, FBK 4,5 MPA (NBR 6136)", "Bloco de concreto estrutural"],
    ["BLOCO DE VEDACAO DE CONCRETO 14 X 19 X 39 CM (CLASSE C - NBR 6136)", "Bloco de concreto de vedação"],
    ["Bloco de concreto prensado para alvenaria, medindo: (10x20x40)cm", "Bloco de concreto de vedação"],
    ["BLOCO DE VEDACAO DE CONCRETO CELULAR AUTOCLAVADO 10 X 30 X 60 CM (E X A X C)", "Bloco de concreto celular"],
    ["Bloco de concreto celular, medindo: (10x30x60)cm", "Bloco de concreto celular"],
    ["BLOCO DE GESSO VAZADO, BRANCO, E = *7* CM, DIMENSOES *67 X 50* CM", "Bloco de gesso"],
    ["MEIO BLOCO DE CONCRETO ESTRUTURAL 14 X 19 X 19 CM, FBK 14 MPA (NBR 6136)", "Meio bloco de concreto estrutural"],
    ["CANALETA ESTRUTURAL CERAMICA DE 14 X 19 X 29 CM (L X A X C) E 6,0 MPA", "Canaleta cerâmica estrutural"],
    ["TIJOLO CERAMICO MACICO COMUM DE *5 X 10 X 20* CM (L X A X C)", "Tijolo maciço"],
    ["Tijolo macico, de (5,5x9,5x19,5)cm", "Tijolo maciço"],
    ["Tijolo furado, de (10x20x20)cm", "Tijolo furado"],
    ["ACO CA-50, 12,5 MM OU 16,0 MM, VERGALHAO", "Aço CA-50"],
    ["Aco CA-60, de: 5mm", "Aço CA-60"],
    ["TELA DE ACO SOLDADA GALVANIZADA/ZINCADA PARA ALVENARIA, FIO D = *1,20 A 1,70* MM", "Tela de aço"],
    ["ELEMENTO VAZADO CERAMICO QUADRADO (TIPO RETO OU REDONDO) DE *7 A 9 X 20 X 20* CM", "Elemento vazado cerâmico"],
    ["Cobogo de concreto, 16 furos quadrados, de (51x51x7)cm", "Cobogó de concreto"],
    ["TUBO PVC, SOLDAVEL, DE 40 MM, AGUA FRIA (NBR-5648)", "Tubo de PVC"],
    ["TUBO CPVC, SOLDAVEL, 28 MM, AGUA QUENTE PREDIAL (NBR 15884)", "Tubo CPVC"],
    ["JOELHO PPR, 90 GRAUS, SOLDAVEL, F/F, DN 25 MM, PARA AGUA QUENTE PREDIAL", "Joelho PPR"],
    ["CURVA 90 GRAUS DE FERRO GALVANIZADO, COM ROSCA BSP MACHO, DE 2\"", "Curva de ferro galvanizado"],
    ["REGISTRO GAVETA BRUTO EM LATAO FORJADO, BITOLA 1 1/2\"", "Registro de gaveta"],
    ["Registro de gaveta bruto, em bronze, diametro nominal de 3\"", "Registro de gaveta"],
    ["Eletroduto de aco galvanizado, eletrolitico, em varas de 3m, diametro nominal de 1\"", "Eletroduto de aço galvanizado"],
  ];
  it.each(casos)("%s", (descricao, familia) => expect(familiaDoMaterial(descricao)).toBe(familia));
});

describe("tamanho do material", () => {
  it("dimensões do SINAPI e do SCO-Rio", () => {
    expect(tamanhoDoMaterial("BLOCO CERAMICO / TIJOLO VAZADO PARA ALVENARIA DE VEDACAO, 6 FUROS NA HORIZONTAL DE 11,5 X 19 X 39 CM (L X A X C)")).toBe("11,5 × 19 × 39 cm");
    expect(tamanhoDoMaterial("Bloco ceramico estrutural, medindo: (14x19x29)cm")).toBe("14 × 19 × 29 cm");
    expect(tamanhoDoMaterial("BLOCO / TIJOLO DE VIDRO INCOLOR, CANELADO / ONDULADO, *19 X 19 X 8* CM (A X L X E)")).toBe("19 × 19 × 8 cm");
  });
  it("bitola, espessura e diâmetro", () => {
    expect(tamanhoDoMaterial("ACO CA-50, 12,5 MM OU 16,0 MM, VERGALHAO")).toBe("12,5 mm");
    expect(tamanhoDoMaterial("VIDRO TEMPERADO INCOLOR E = 10 MM, SEM COLOCACAO")).toBe("espessura 10 mm");
    expect(tamanhoDoMaterial("TUBO PVC, SOLDAVEL, DN 25 MM, AGUA FRIA (NBR-5648)")).toBe("DN 25");
    expect(tamanhoDoMaterial("Arame recozido no 18")).toBeNull();
    expect(tamanhoDoMaterial("REGISTRO GAVETA BRUTO EM LATAO FORJADO, BITOLA 1 1/2\"")).toBe('1 1/2"');
    expect(tamanhoDoMaterial("TUBO ACO GALVANIZADO COM COSTURA, CLASSE MEDIA, DN 2.1/2\", E = *3,65* MM")).toBe('DN 2 1/2"');
    expect(tamanhoDoMaterial("Disjuntor monofasico, Quick-Lag, de 20A")).toBe("20 A");
    expect(tamanhoDoMaterial("Cabo de cobre rigido, 750V, PVC/70oC, de 95mm2")).toBe("95 mm²");
  });
  it("ordena pela medida", () => {
    const l = ["14 × 19 × 39 cm", "9 × 19 × 39 cm", null, "9 × 14 × 19 cm"].sort(compararTamanho);
    expect(l).toEqual(["9 × 14 × 19 cm", "9 × 19 × 39 cm", "14 × 19 × 39 cm", null]);
  });
});

describe("não é material", () => {
  it("mão de obra com encargos cadastrada como insumo", () => {
    expect(naoEMaterial("Ajudante (inclusive encargos sociais e encargos complementares)")).toBe(true);
    expect(naoEMaterial("Ajudante (inclusive encargos sociais e encargos complementares). (desonerado)")).toBe(true);
    expect(naoEMaterial("Tijolo furado, de (10x20x20)cm")).toBe(false);
  });
});
