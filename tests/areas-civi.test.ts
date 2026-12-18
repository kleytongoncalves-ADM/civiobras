import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { abasCivi, enderecoDaArea, rotaDaAba } from "../src/lib/areas-civi";
import { semanaDe, quantidadeCabe, sugerirAvanco } from "../src/servicos/avanco-semanal";
import inventario from "./rotas-civi.json";

const id = "b0541f31-0b7c-4832-9ebb-71b58f400674";
const raiz = "src/app/(sistema)";

it("preserva o mapa das 136 entradas em 17 áreas", () => {
  expect(new Set(inventario.map(([path]) => path)).size).toBe(136);
  expect(new Set(inventario.map(([,area]) => area)).size).toBe(17);
});

it.each(inventario)("confere %s em %s (%s)", (path, _area, uso) => {
  expect(existsSync(raiz + path + "/page.tsx")).toBe(true);
  if (uso === "painel" || (uso === "janela" && path !== "/comecar")) {
    expect(existsSync(raiz + "/@painel/(.)" + path.slice(1) + "/page.tsx")).toBe(true);
  }
  if (uso === "aba" && path !== "/precos/composicoes/nova") {
    expect(abasCivi.some(a => a.destination.replace(":id", "[id]") === path)).toBe(true);
  }
});

it.each(abasCivi)("preserva o contexto de $destination", ({ destination, source, secao }) => {
  const caminho = destination.replace(":id", id);
  const url = new URL(enderecoDaArea(caminho + "?versao=2&busca=a%26b&semana=2026-12-14#andamento"), "https://exemplo.test");
  expect(url.pathname).toBe(source.replace(":id", id));
  expect(url.searchParams.get("secao")).toBe(secao);
  expect(rotaDaAba(url.pathname, secao)).toBe(caminho);
  expect(url.searchParams.get("versao")).toBe("2");
  expect(url.searchParams.get("busca")).toBe("a&b");
  expect(url.searchParams.get("semana")).toBe("2026-12-14");
  expect(url.hash).toBe("#andamento");
});

it("preserva endpoints de exportação, área externa e URLs desconhecidas", () => {
  for (const path of ["/fornecedor", "/plataforma", "/precos/cobertura/excel", "/api/obras", "/imoveis/novo", "https://exemplo.test/obras"]) {
    expect(enderecoDaArea(path)).toBe(path);
  }
  expect(rotaDaAba("/obras", "usuarios")).toBe("/obras");
});

it("mantém a semana, o avanço acumulado e os limites de quantidade", () => {
  expect(semanaDe("2026-12-15", "2026-12-18").inicio).toBe("2026-12-14");
  expect(sugerirAvanco({ anterior: 25, prevista: 200, quantidade: 50 })).toBe(50);
  expect(quantidadeCabe({ anterior: 80, prevista: 100, quantidade: 21 })).toBe(false);
});
