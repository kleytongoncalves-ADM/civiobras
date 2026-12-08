import { describe, expect, it } from "vitest";
import { lerPrecosAnp } from "../src/servicos/precos-anp";

describe("coletas de gasolina da ANP", () => {
  it("usa a coleta recente de gasolina comum e mantém o endereço e a fonte", () => {
    const data = (dias: number) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(Date.now() - dias * 86400000));
    const csv = [
      "CNPJ da Revenda;Data da Coleta;Estado - Sigla;Município;Revenda;Nome da Rua;Numero Rua;Bairro;Valor de Venda;Produto",
      `12.345.678/0001-99;${data(3)};RJ;NITERÓI;"POSTO A; E B";RUA A;10;CENTRO;6,085;GASOLINA`,
      `12.345.678/0001-99;${data(14)};RJ;NITERÓI;POSTO A;RUA A;10;CENTRO;5,75;GASOLINA`,
      `12.345.678/0001-99;${data(1)};RJ;NITERÓI;POSTO A;RUA A;10;CENTRO;7,95;GASOLINA ADITIVADA`,
      `22.345.678/0001-99;${data(155)};RJ;NITERÓI;POSTO ANTIGO;RUA A;4;CENTRO;5,20;GASOLINA`,
    ].join("\n");
    expect(lerPrecosAnp(csv, "https://www.gov.br/coleta.csv")).toMatchObject([
      { cnpj: "12345678000199", municipioBusca: "NITEROI", posto: "POSTO A; E B", endereco: "RUA A, 10, CENTRO", preco: 6.085, fonte: "https://www.gov.br/coleta.csv" },
    ]);
  });
});
