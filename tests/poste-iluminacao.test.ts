import { describe, expect, it } from "vitest";
import { CATALOGO, itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { codigoDaRegra, propsDe, regrasAplicaveis, type Elemento } from "../src/servicos/planta/quantitativos";

const codigos = (props: Record<string, string>) => {
  const el: Elemento = { id: "p", item: "poste", situacao: "executar", props, pontos: [[0, 0]] };
  return regrasAplicaveis(itemDoCatalogo("poste")!, el).map((r) => codigoDaRegra(r, propsDe(el)));
};

describe("poste de iluminação", () => {
  it("padrão: curvo simples flangeado de 7 m (SINAPI), luminária de 98 a 137 W e relé", () => {
    expect(codigos({})).toEqual(["105958", "101657", "101632"]);
  });
  it("curvo duplo de 9 m leva duas luminárias e dois relés", () => {
    expect(codigos({ tipo: "duplo", altura: "9", potencia: "180" })).toEqual(["100621", "101658", "101658", "101632", "101632"]);
  });
  it("reto leva braço de 1,50 m para poste metálico", () => {
    expect(codigos({ tipo: "reto", fixacao: "engastado", altura: "7" })).toEqual(["105953", "101637", "101657", "101632"]);
  });
  it("sem composição SINAPI publicada, monta o poste com a SCO-Rio", () => {
    expect(codigos({ tipo: "reto", fixacao: "flangeado", altura: "9" })).toEqual(["sco:IP 04.10.0700", "sco:IP 04.30.0250", "sco:IP 04.35.0150", "101637", "101657", "101632"]);
    expect(codigos({ tipo: "simples", fixacao: "engastado", altura: "7" })).toEqual(["sco:IP 04.10.0500", "sco:IP 04.25.0200", "sco:IP 04.50.0506", "sco:IP 04.55.0150", "101657", "101632"]);
    expect(codigos({ tipo: "duplo", fixacao: "flangeado", altura: "6" })).toEqual([
      "sco:IP 04.10.0450", "sco:IP 04.30.0200", "sco:IP 04.35.0100",
      "sco:IP 04.50.0506", "sco:IP 04.50.0506", "sco:IP 04.55.0150", "sco:IP 04.55.0150",
      "101657", "101657", "101632", "101632",
    ]);
  });
  it("toda combinação tem um único poste (composição completa ou fornecimento)", () => {
    const postes = new Set(["105953", "105955", "105958", "100620", "100622", "100621", "100623", "sco:IP 04.10.0450", "sco:IP 04.10.0500", "sco:IP 04.10.0700"]);
    for (const tipo of ["simples", "duplo", "reto"]) for (const altura of ["6", "7", "9"]) for (const fixacao of ["engastado", "flangeado"]) {
      const c = codigos({ tipo, altura, fixacao });
      expect(c.filter((x) => postes.has(x!)).length, `${tipo} ${altura} ${fixacao}`).toBe(1);
      expect(c.every(Boolean)).toBe(true);
    }
    expect(CATALOGO.find((i) => i.id === "poste")).toBeTruthy();
  });
});
