import { describe, expect, it } from "vitest";
import { nomeDoMes, projetarContrato, type EntradaRisco } from "../src/servicos/painel-contratos";

const base: EntradaRisco = {
  situacao: "vigente", valor: 120000, pago: 0, pagoJanela: 0, inicio: "2026-01-01", termino: "2027-06-30", hoje: "2026-12-07",
  fisico: null, acrescimos: 0, valorInicial: 120000, reforma: false,
};

describe("painel de contratos: projeção e risco", () => {
  it("sem pagamentos nem cronograma, não projeta e fica sem risco", () => {
    const r = projetarContrato(base);
    expect(r.saldoHoje).toBe(120000);
    expect(r.previsto).toBeNull();
    expect(r.risco).toBe("baixo");
  });

  it("projeta pelo ritmo dos últimos 180 dias e acusa quando o dinheiro acaba antes do término", () => {
    // 90 mil pagos em 180 dias = 500 por dia; faltam 205 dias até 30/06/2027.
    const r = projetarContrato({ ...base, pago: 100000, pagoJanela: 90000 });
    expect(r.origemPrevisto).toBe("ritmo");
    expect(r.ritmoDia).toBe(500);
    expect(r.saldoHoje).toBe(20000);
    expect(r.previsto).toBe(20000 - 500 * 205);
    expect(r.acabaEm).toBe("2027-01-16");
    expect(r.alertas.map((a) => a.texto)).toContain("Dinheiro pode acabar em janeiro de 2027");
    expect(r.risco).toBe("alto");
  });

  it("ritmo usa o início do contrato quando ele tem menos de 180 dias", () => {
    const r = projetarContrato({ ...base, inicio: "2026-11-07", pago: 3000, pagoJanela: 3000 });
    expect(r.ritmoDia).toBe(100);
    const curto = projetarContrato({ ...base, inicio: "2026-11-20", pago: 3000, pagoJanela: 3000 });
    expect(curto.origemPrevisto).toBeNull();
  });

  it("sem histórico de pagamento usa o que falta executar pelo cronograma", () => {
    const r = projetarContrato({ ...base, fisico: { previsto: 40, realizado: 35 } });
    expect(r.origemPrevisto).toBe("cronograma");
    expect(r.previsto).toBe(48000);
    expect(r.risco).toBe("baixo");
  });

  it("vencimento, atraso físico e limite de aditivos (25%, ou 50% em reforma)", () => {
    const perto = projetarContrato({ ...base, termino: "2027-01-20" });
    expect(perto.diasTermino).toBe(44);
    expect(perto.risco).toBe("medio");
    expect(projetarContrato({ ...base, termino: "2026-12-01" }).alertas[0]).toEqual({ texto: "Vigência vencida", nivel: "alto" });
    expect(projetarContrato({ ...base, fisico: { previsto: 60, realizado: 45 } }).alertas[0]).toEqual({ texto: "Obra atrasada: 45% feito de 60%", nivel: "medio" });
    expect(projetarContrato({ ...base, fisico: { previsto: 60, realizado: 35 } }).risco).toBe("alto");
    expect(projetarContrato({ ...base, acrescimos: 25000 }).alertas[0].nivel).toBe("medio");
    expect(projetarContrato({ ...base, acrescimos: 31000 }).risco).toBe("alto");
    expect(projetarContrato({ ...base, acrescimos: 31000, reforma: true }).risco).toBe("baixo");
  });

  it("contrato fora da vigência não recebe classificação de risco", () => {
    expect(projetarContrato({ ...base, situacao: "rascunho" }).risco).toBe("fora");
    const enc = projetarContrato({ ...base, situacao: "encerrado", pago: 118000 });
    expect(enc.risco).toBe("fora");
    expect(enc.previsto).toBe(2000);
  });

  it("nome do mês mostra o ano só quando é outro ano", () => {
    expect(nomeDoMes("2026-08-10", "2026-12-07")).toBe("agosto");
    expect(nomeDoMes("2027-03-01", "2026-12-07")).toBe("março de 2027");
  });
});
