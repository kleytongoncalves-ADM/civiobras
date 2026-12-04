import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORIAS_OBRA, itensDoTipo, TIPOS_OBRA } from "../src/servicos/planta/tipos-obra";
import { fotoDaCategoria, FOTO_FERRAMENTA, FOTO_TIPO_OBRA } from "../src/servicos/planta/imagens-catalogo";
import { fotoDoServico } from "../src/lib/fotos-obra";

function verificarArquivo(url: string | undefined, rotulo: string) {
  expect(url, rotulo).toBeTruthy();
  expect(existsSync(`public${url}`), `${rotulo} (${url})`).toBe(true);
}

describe("imagens do modo construção", () => {
  it("cada categoria tem uma foto distinta e um arquivo próprio", () => {
    const fotos = CATEGORIAS_OBRA.map((c) => fotoDaCategoria(c.id));
    expect(new Set(fotos).size).toBe(CATEGORIAS_OBRA.length);
    for (const c of CATEGORIAS_OBRA) verificarArquivo(fotoDaCategoria(c.id), c.nome);
  });

  it("todos os tipos e ferramentas do catálogo apontam para imagens existentes", () => {
    for (const t of TIPOS_OBRA) {
      verificarArquivo(FOTO_TIPO_OBRA[t.id], t.nome);
      for (const id of itensDoTipo(t.id)) verificarArquivo(FOTO_FERRAMENTA[id], id);
    }
  });

  it("distingue pintura predial, pintura de ligação e drenagem de concreto", () => {
    expect(fotoDoServico("Pintura de parede")).toMatch(/\/pintura\.webp$/);
    expect(fotoDoServico("Pintura de ligação com emulsão asfáltica")).toMatch(/\/asfalto\.webp$/);
    expect(fotoDoServico("Tubo de concreto armado para galeria")).toMatch(/\/drenagem\.webp$/);
  });
});
