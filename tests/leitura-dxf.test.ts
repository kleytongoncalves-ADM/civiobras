import { describe, expect, it } from "vitest";
import { lerDxf } from "../src/servicos/planta/leitura-dxf";

const formato = (entidades: string) => `0|SECTION|2|HEADER|9|$INSUNITS|70|4|0|ENDSEC|0|SECTION|2|ENTITIES|${entidades}|0|ENDSEC|0|EOF\n`.replaceAll("|", "\r\n");

describe("leitura de DXF", () => {
  it("mantém camada, cota, unidades e fechamento", () => {
    const texto = formato("0|LINE|8|Paredes|10|1000|20|2000|30|3000|11|4000|21|2000|31|3000|0|LWPOLYLINE|8|Pisos|90|3|70|1|10|0|20|0|10|4000|20|0|10|4000|20|3000");
    const l = lerDxf(texto);
    expect(l.metrosPorUnidade).toBe(0.001);
    expect(l.tracos).toEqual([
      { camada: "Paredes", cota: 3000, fechado: false, pontos: [[1000, 2000], [4000, 2000]] },
      { camada: "Pisos", cota: 0, fechado: true, pontos: [[0, 0], [4000, 0], [4000, 3000]] },
    ]);
  });

  it("importa arcos, círculos e segmentos curvos de polilinhas", () => {
    const { tracos } = lerDxf(formato("0|ARC|10|0|20|0|40|2|50|0|51|90|0|CIRCLE|10|0|20|0|40|3|0|LWPOLYLINE|10|0|20|0|42|1|10|2|20|0"));
    expect(tracos).toHaveLength(3);
    expect(tracos[0].pontos[0]).toEqual([2, 0]);
    expect(tracos[0].pontos.at(-1)?.[1]).toBeCloseTo(2);
    expect(tracos[1].fechado).toBe(true);
    expect(tracos[1].pontos).toHaveLength(72);
    expect(tracos[2].pontos[18][1]).toBeCloseTo(-1);
    expect(tracos[2].pontos.at(-1)).toEqual([2, 0]);
  });

  it("registra entidades que não pode converter e rejeita arquivo truncado", () => {
    const l = lerDxf(formato("0|INSERT|8|Eixos|0|LINE|67|1|0|LWPOLYLINE|70|0|10|1|20|1|42|abc|10|2|20|3"));
    expect(l.tracos).toEqual([]);
    expect(l.ignoradas).toMatchObject({ INSERT: 1, "Espaço do papel": 1, "Curvatura inválida": 1 });
    expect(() => lerDxf(formato("0|LINE").replace("EOF", "TRUNCADO"))).toThrow(/incompleto/);
  });
});
