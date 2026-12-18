import { expect, it } from "vitest";
import { entradasPermitidas } from "./entradas";

const nova = "/obras/nova";
const andamento = "/comecar/em-andamento";
const orcamento = "/orcamentos/novo";
const contrato = "/contratos/novo?forma=existente";

it.each([
  ["direcao", [nova, andamento, orcamento, contrato]],
  ["gestor_contrato", [andamento, contrato]],
  ["engenheiro", [nova, andamento, orcamento]],
  ["administrativo", [nova, andamento, contrato]],
  ["fiscal", []],
  ["financeiro", []],
  ["campo", []],
  ["contratada", []],
] as const)("mostra apenas as entradas permitidas para %s", (perfil, destinos) => {
  expect(entradasPermitidas({ perfil, administrador: false }).map(e => e.href)).toEqual(destinos);
});

it("oferece as quatro entradas ao administrador", () => {
  expect(entradasPermitidas({ perfil: "campo", administrador: true }).map(e => e.href))
    .toEqual([nova, andamento, orcamento, contrato]);
});
