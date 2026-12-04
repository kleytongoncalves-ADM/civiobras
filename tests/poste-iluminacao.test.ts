import { describe, expect, it } from "vitest";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { codigoDaRegra, propsDe, regrasAplicaveis, type Elemento } from "../src/servicos/planta/quantitativos";

const codigos = (props: Record<string, string>) => {
  const el: Elemento = { id: "p", item: "poste", situacao: "executar", props, pontos: [[0, 0]] };
  return regrasAplicaveis(itemDoCatalogo("poste")!, el).map((r) => codigoDaRegra(r, propsDe(el)));
};

describe("poste de iluminação", () => {
  it("padrão: curvo simples engastado de 7 m, luminária de 98 a 137 W e relé", () => {
    expect(codigos({})).toEqual(["105962", "101657", "101632"]);
  });
  it("curvo duplo flangeado leva duas luminárias e dois relés", () => {
    expect(codigos({ tipo: "duplo", fixacao: "flangeado", altura: "8", potencia: "180" })).toEqual(["105966", "101658", "101658", "101632", "101632"]);
  });
  it("reto leva braço de 1,20 m para poste metálico", () => {
    expect(codigos({ tipo: "reto", altura: "5" })).toEqual(["105951", "101635", "101657", "101632"]);
  });
  it("curvo duplo de 5 m sai com o de 6 m, o menor da SINAPI", () => {
    expect(codigos({ tipo: "duplo", altura: "5" })[0]).toBe("105967");
  });
});
