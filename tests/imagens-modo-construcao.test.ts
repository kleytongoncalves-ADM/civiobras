import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORIAS_OBRA, itensDoTipo, TIPOS_OBRA } from "../src/servicos/planta/tipos-obra";
import { fotoDaCategoria, fotoDoItem, FOTO_FERRAMENTA, FOTO_TIPO_OBRA, FOTO_VARIANTE } from "../src/servicos/planta/imagens-catalogo";
import { CREDITOS, fotoDoServico } from "../src/lib/fotos-obra";
import { CATALOGO } from "../src/servicos/planta/catalogo";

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

describe("imagens do catálogo (08/12)", () => {
  it("nenhuma ferramenta usa miniatura 3D no lugar da foto", () => {
    for (const [id, url] of Object.entries(FOTO_FERRAMENTA)) expect(url, id).not.toMatch(/biblioteca-3d/);
    for (const [id, url] of Object.entries(FOTO_TIPO_OBRA)) expect(url, id).not.toMatch(/biblioteca-3d/);
  });

  it("toda ferramenta do catálogo tem foto, e toda foto de variante existe", () => {
    for (const i of CATALOGO) verificarArquivo(FOTO_FERRAMENTA[i.id], i.id);
    for (const [chave, url] of Object.entries(FOTO_VARIANTE)) verificarArquivo(url, chave);
  });

  it("cada foto usada no catálogo tem o original, a versão leve e o crédito", () => {
    const usadas = new Set([...Object.values(FOTO_FERRAMENTA), ...Object.values(FOTO_VARIANTE)]
      .map((u) => /\/fotos\/obra\/p\/(.+)\.webp$/.exec(u)?.[1]).filter(Boolean) as string[]);
    for (const chave of usadas) {
      expect(existsSync(`public/fotos/obra/${chave}.jpg`), `${chave}.jpg`).toBe(true);
      expect(CREDITOS[chave], `crédito de ${chave}`).toBeTruthy();
    }
  });

  it("a base de brita mostra a própria camada de brita, não asfalto nem modelo 3D", () => {
    expect(FOTO_FERRAMENTA.base).toBe("/fotos/obra/p/base-brita.webp");
    expect(fotoDoServico("Execução e compactação de base e ou sub base com brita graduada simples")).toMatch(/\/base-brita\.webp$/);
  });

  it("a variante escolhida troca a foto quando muda o material", () => {
    expect(fotoDoItem("muro", { material: "premoldado" })).toMatch(/muro-premoldado/);
    expect(fotoDoItem("muro", { material: "tijolo" })).toMatch(/tijolo-macico/);
    expect(fotoDoItem("calcada", { material: "intertravado" })).toMatch(/bloquete/);
    expect(fotoDoItem("lavatorio", { material: "inox" })).toMatch(/lavatorio-inox/);
    expect(fotoDoItem("muro", {})).toBe(FOTO_FERRAMENTA.muro);
  });

  it("itens antes trocados agora têm foto própria", () => {
    expect(FOTO_FERRAMENTA.caixa).toMatch(/caixa-passagem/);
    expect(FOTO_FERRAMENTA.tubo).toMatch(/\/drenagem\.webp$/);
    expect(new Set(["baldrame", "estaca", "sapata", "pilarPonte"].map((i) => FOTO_FERRAMENTA[i])).size).toBe(4);
    expect(fotoDoServico("Piso podotátil de alerta em concreto")).toMatch(/piso-tatil/);
    expect(fotoDoServico("Boca de lobo simples em alvenaria")).toMatch(/boca-de-lobo/);
  });
});
