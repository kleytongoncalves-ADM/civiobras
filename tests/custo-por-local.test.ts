import { describe, expect, it } from "vitest";
import { EXEMPLOS, exemploPorId } from "../src/servicos/planta/exemplos";
import { comAutomaticos } from "../src/servicos/planta/automaticos";
import { custosDoEstudo, FORA_DOS_COMODOS, repartirCentavos, SEM_PAVIMENTO } from "../src/servicos/planta/custo-por-local";
import { agrupar, chaveDaLinha, pavimentoDo, quantitativos, r2, totalDe, type Geometria, type Preco } from "../src/servicos/planta/quantitativos";

/** Preço de teste para todo código do estudo: valores quebrados, para os centavos não fecharem por acaso. */
function precosDe(geo: Geometria): Record<string, Preco> {
  const codigos = [...new Set(quantitativos(geo).lancamentos.map((l) => l.codigo).filter((c): c is string => !!c))];
  const unidadeDe = new Map(quantitativos(geo).lancamentos.map((l) => [l.codigo, l.unidade]));
  return Object.fromEntries(codigos.map((c, i) => [c, { codigo: c, descricao: `Serviço ${c}`, unidade: unidadeDe.get(c)!, unitario: 7.13 + i * 3.37, composicaoId: c }]));
}

describe("repartir centavos", () => {
  it("a soma das partes é sempre o valor repartido, pelo maior resto", () => {
    expect(repartirCentavos(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(repartirCentavos(1, [5, 5])).toEqual([1, 0]);
    expect(repartirCentavos(999, [2, 3, 5]).reduce((s, x) => s + x, 0)).toBe(999);
    expect(repartirCentavos(250, [0, 0])).toEqual([250, 0]);
    expect(repartirCentavos(250, [])).toEqual([]);
    for (const [v, pesos] of [[123457, [0.3333, 12.5, 7.01, 0.0001]], [5, [1, 1, 1, 1, 1, 1, 1]]] as [number, number[]][]) {
      expect(repartirCentavos(v, pesos).reduce((s, x) => s + x, 0)).toBe(v);
    }
  });
});

describe("custo por elemento, pavimento e cômodo (B5)", () => {
  for (const ex of EXEMPLOS) {
    it(`${ex.id}: a soma dos cartões de cada pavimento é o total do pavimento, e os pavimentos somam o orçamento do estudo`, () => {
      const geo = ex.gerar();
      const precos = precosDe(geo);
      const { lancamentos } = quantitativos(geo);
      const linhas = agrupar(lancamentos, precos);
      const c = custosDoEstudo(geo, lancamentos, precos);
      expect(c.total).toBe(totalDe(linhas));
      // Todo elemento com lançamento tem cartão, e cada cartão traz serviço, quantidade, unitário e total.
      expect(new Set(c.cartoes.keys())).toEqual(new Set(lancamentos.map((l) => l.elementoId)));
      for (const cartao of c.cartoes.values()) {
        expect(cartao.servicos.length).toBeGreaterThan(0);
        expect(r2(cartao.servicos.reduce((s, x) => s + (x.total ?? 0), 0))).toBe(cartao.total);
        for (const s of cartao.servicos) {
          expect(s.quantidade).toBeGreaterThan(0);
          expect(s.unitario).not.toBeNull();
          // A parte do elemento só difere de quantidade × unitário pelo arredondamento da linha do orçamento
          // (quantidade com duas casas e total em centavos).
          expect(Math.abs((s.total ?? 0) - s.quantidade * (s.unitario ?? 0))).toBeLessThan(0.005 * (s.unitario ?? 0) + 0.011);
        }
      }
      // Critério de pronto do B5.
      for (const p of c.pavimentos) {
        const cartoes = p.elementos.map((id) => c.cartoes.get(id)!);
        expect(r2(cartoes.reduce((s, x) => s + x.total, 0))).toBe(p.total);
        if (p.comodos.length) expect(r2(p.comodos.reduce((s, x) => s + x.total, 0))).toBe(p.total);
        expect(p.comodos.flatMap((x) => x.elementos).sort()).toEqual(p.comodos.length ? [...p.elementos].sort() : []);
      }
      expect(r2(c.pavimentos.reduce((s, p) => s + p.total, 0))).toBe(c.total);
      // O total do pavimento confere com as linhas do orçamento, repartidas pelos elementos do pavimento.
      const completo = comAutomaticos(geo);
      const pisoDe = new Map(completo.elementos.map((e) => [e.id, pavimentoDo(e)]));
      const linhaDe = new Map(linhas.map((l) => [l.chave, l]));
      for (const p of c.pavimentos.filter((x) => x.id)) {
        const esperado = lancamentos.filter((l) => pisoDe.get(l.elementoId) === p.id)
          .reduce((s, l) => { const linha = linhaDe.get(chaveDaLinha(l, precos))!; return s + (linha.total! * l.quantidade) / lancamentos.filter((x) => chaveDaLinha(x, precos) === linha.chave).reduce((t, x) => t + x.quantidade, 0); }, 0);
        expect(Math.abs(p.total - esperado)).toBeLessThan(0.01 * Math.max(1, linhas.length));
      }
    });
  }

  it("prédio: um total por pavimento, com os cômodos de cada andar e o que é comum separado", () => {
    const geo = exemploPorId("predio")!.gerar();
    const precos = precosDe(geo);
    const c = custosDoEstudo(geo, quantitativos(geo).lancamentos, precos);
    const pisos = c.pavimentos.filter((p) => p.id);
    expect(pisos.map((p) => p.id)).toEqual(geo.pavimentos!.map((p) => p.id));
    for (const p of pisos) {
      expect(p.total).toBeGreaterThan(0);
      expect(p.comodos.filter((x) => x.id).length).toBeGreaterThan(3);
      expect(p.comodos.at(-1)).toMatchObject({ id: null, nome: FORA_DOS_COMODOS });
      expect(new Set(p.comodos.map((x) => x.nome)).size).toBe(p.comodos.length);
    }
    // O piso do cômodo é o próprio cômodo; a parede fica fora dos cômodos.
    const piso = geo.elementos.find((e) => e.item === "piso")!;
    expect(c.cartoes.get(piso.id)).toMatchObject({ comodoId: piso.id, pavimentoId: pavimentoDo(piso) });
    const parede = geo.elementos.find((e) => e.item === "parede")!;
    expect(c.cartoes.get(parede.id)).toMatchObject({ comodoId: null, pavimentoId: pavimentoDo(parede) });
    // Louça dentro de um banheiro vai para o cômodo em que está.
    const bacia = geo.elementos.find((e) => e.item === "bacia");
    if (bacia) expect(c.cartoes.get(bacia.id)!.comodoId).not.toBeNull();
  });

  it("serviço sem preço aparece no cartão sem valor e não entra no total; item avulso fica fora dos pavimentos", () => {
    const geo = exemploPorId("predio")!.gerar();
    const comAvulso: Geometria = { ...geo, manuais: [{ id: "m1", nome: "Placa da obra", codigo: "74209", unidade: "M2", etapa: "Serviços preliminares", quantidade: 6 }] as Geometria["manuais"] };
    const { lancamentos } = quantitativos(comAvulso);
    const precos = precosDe(comAvulso);
    const semPreco = lancamentos.find((l) => l.codigo && l.item === "parede")!.codigo!;
    delete precos[semPreco];
    const c = custosDoEstudo(comAvulso, lancamentos, precos);
    const afetado = [...c.cartoes.values()].find((x) => x.servicos.some((s) => s.codigo === semPreco))!;
    expect(afetado.semPreco).toBeGreaterThan(0);
    expect(afetado.servicos.find((s) => s.codigo === semPreco)).toMatchObject({ unitario: null, total: null });
    expect(c.total).toBe(totalDe(agrupar(lancamentos, precos)));
    expect(c.pavimentos.at(-1)).toMatchObject({ id: null, nome: SEM_PAVIMENTO, total: r2(6 * precos["74209"].unitario!) });
    expect(r2(c.pavimentos.reduce((s, p) => s + p.total, 0))).toBe(c.total);
  });
});
