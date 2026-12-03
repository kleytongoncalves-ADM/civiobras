import { describe, expect, it } from "vitest";
import { CATALOGO, itemDoCatalogo } from "../src/servicos/planta/catalogo";
import { codigoDaRegra, propsDe, regrasAplicaveis, type Elemento, type Geometria, type Linha, type Preco } from "../src/servicos/planta/quantitativos";
import { corte, cortesAutomaticos, fachada } from "../src/servicos/planta/elevacoes";
import { cronogramaDoEstudo, cronogramaPorAndar } from "../src/servicos/planta/cronograma";

const parede = (id: string, pontos: [number, number][], fechado = false): Elemento =>
  ({ id, item: "parede", situacao: "executar", props: { altura: 2.8, espessura: 0.15 }, pontos, fechado } as Elemento);
const casa = (extra: Elemento[] = []): Geometria => ({
  versao: 1, terreno: { largura: 20, profundidade: 20 },
  elementos: [
    parede("p", [[2, 2], [12, 2], [12, 10], [2, 10]], true),
    { id: "j", item: "janela", situacao: "executar", hospedeiro: "p", posicao: 13, props: { largura: 1.2, altura: 1.2, peitoril: 1 } } as Elemento,
    { id: "d", item: "porta", situacao: "executar", hospedeiro: "p", posicao: 5, props: { largura: 0.8, altura: 2.1 } } as Elemento,
    ...extra,
  ],
} as Geometria);

describe("catálogo ligado ao SINAPI", () => {
  it("regras têm referência de execução, com vínculo por projeto nos equipamentos e serviços específicos de lazer", () => {
    for (const item of CATALOGO) for (const r of item.regras) {
      if ((item.id === "piscina" || item.id === "deck") && !r.codigo) {
        const el: Elemento = { id:"teste", item:item.id, situacao:"executar", props:{} };
        expect(codigoDaRegra(r, propsDe(el))).toBeNull();
        expect(r.unidade).toMatch(/^(M|M2|M3|UN)$/);
        continue;
      }
      if (r.porOpcao) {
        const op = item.props.find((p) => p.chave === r.porOpcao!.prop)!;
        // Opções que a condição da regra exclui não precisam de código.
        const conds = r.se ? (Array.isArray(r.se) ? r.se : [r.se]) : [];
        for (const o of op.opcoes ?? []) {
          if (conds.some((c) => c.prop === op.chave && !c.valores.includes(o.valor))) continue;
          expect(r.porOpcao.codigos[o.valor], `${item.id}.${r.chave}.${o.valor}`).toBeTruthy();
        }
      } else if (r.porFaixa) {
        for (const f of r.porFaixa.faixas) expect(f.codigo, `${item.id}.${r.chave}.${f.ate}`).toBeTruthy();
      } else expect(r.codigo, `${item.id}.${r.chave}`).toBeTruthy();
    }
  });
  it("laje, revestimento e impermeabilização escolhem o código pela opção", () => {
    const laje = { id: "l", item: "laje", situacao: "executar", props: { lt: "16", enchimento: "eps" }, pontos: [[0, 0], [4, 0], [4, 4], [0, 4]], fechado: true } as Elemento;
    const [r] = regrasAplicaveis(itemDoCatalogo("laje")!, laje);
    expect(codigoDaRegra(r, propsDe(laje))).toBe("101952");
    const rev = { id: "r", item: "revestimento", situacao: "executar", props: { placa: "20x20", aplicacao: "inteira" } } as Elemento;
    const [rr] = regrasAplicaveis(itemDoCatalogo("revestimento")!, rev);
    expect(codigoDaRegra(rr, propsDe(rev))).toBe("87265");
    const imp = { id: "i", item: "impermeabilizacao", situacao: "executar", props: {} } as Elemento;
    expect(codigoDaRegra(regrasAplicaveis(itemDoCatalogo("impermeabilizacao")!, imp)[0], propsDe(imp))).toBe("98555");
  });
  it("muro de bloco de concreto escolhe o código pela espessura", () => {
    const muro = (espessura: number) => ({ id: "m", item: "muro", situacao: "executar", props: { material: "concreto", espessura } } as Elemento);
    const cod = (e: number) => codigoDaRegra(regrasAplicaveis(itemDoCatalogo("muro")!, muro(e))[0], propsDe(muro(e)));
    expect(cod(0.09)).toBe("103316");
    expect(cod(0.15)).toBe("103318");
    expect(cod(0.2)).toBe("103320");
  });
});

describe("cortes e fachadas", () => {
  it("fachadas: largura da casa e esquadrias de cada lado", () => {
    const v = fachada(casa(), "frente");
    expect(v.h1 - v.h0).toBeCloseTo(10.15, 1);
    expect(fachada(casa(), "fundos").pecas.filter((p) => p.tipo === "porta")).toHaveLength(1);
    expect(fachada(casa(), "direita").pecas.filter((p) => p.tipo === "janela")).toHaveLength(1);
  });
  it("corte passa pela janela da parede lateral e abre o vão na seção", () => {
    const [aa] = cortesAutomaticos(casa());
    expect(aa.eixo).toBe("x");
    expect(aa.pos).toBeCloseTo(5, 1); // centro da janela (posição 13 = 10 m + 3 m na parede direita)
    const v = corte(casa(), aa);
    const cheias = v.pecas.filter((p) => p.tipo === "corte");
    // parede esquerda inteira + direita em dois pedaços (abaixo e acima da janela)
    expect(cheias).toHaveLength(3);
    expect(v.pecas.some((p) => p.tipo === "vaoCortado")).toBe(true);
    expect(v.niveis.map((n) => n.rotulo)).toEqual(["+0,00", "+2,80"]);
  });
  it("telhado de 2 águas aparece com o oitão na fachada lateral e cortado no corte transversal", () => {
    const tel = { id: "t", item: "telhado", situacao: "executar", props: { forma: "duas", inclinacao: 30, beiral: 0.5 }, pontos: [[1.425, 1.425], [12.575, 1.425], [12.575, 10.575], [1.425, 10.575]], fechado: true } as Elemento;
    const lateral = fachada(casa([tel]), "direita");
    expect(lateral.pecas.some((p) => p.tipo === "oitao")).toBe(true);
    expect(lateral.zMax).toBeGreaterThan(4);
    const bb = cortesAutomaticos(casa([tel]))[1];
    const v = corte(casa([tel]), bb);
    expect(v.pecas.filter((p) => p.tipo === "corte" && p.elementoId === "t")).toHaveLength(2);
  });
});

describe("prazo estimado do estudo", () => {
  const linha = (etapa: string, codigo: string, q: number): Linha => ({ chave: `${etapa}|${codigo}`, codigo, nome: codigo, descricao: null, unidade: "M2", etapa, quantidade: q, unitario: 10, total: 10 * q, elementos: [], memorias: [], unidadeDiferente: false });
  const preco = (codigo: string, horas: number | null): Preco => ({ codigo, descricao: codigo, unidade: "M2", unitario: 10, composicaoId: codigo, horas, oficio: "PEDREIRO COM ENCARGOS COMPLEMENTARES" });
  it("etapas em sequência, sem somar serviços paralelos", () => {
    const linhas = [linha("Paredes e vedações", "a", 100), linha("Revestimentos", "b", 100), linha("Revestimentos", "c", 10), linha("Pintura", "d", 50)];
    const precos = { a: preco("a", 0.8), b: preco("b", 0.4), c: preco("c", 1), d: preco("d", null) };
    const cr = cronogramaDoEstudo(linhas, precos);
    const p = cr.etapas.find((e) => e.etapa === "Paredes e vedações")!;
    expect(p.dias).toBe(10); // 80 h ÷ (1 pessoa × 8 h)
    const r = cr.etapas.find((e) => e.etapa === "Revestimentos")!;
    expect(r.inicio).toBe(11);
    expect(r.dias).toBe(5); // 40 h ÷ 8 h; o serviço menor corre junto
    expect(cr.etapas.find((e) => e.etapa === "Pintura")!.semMaoDeObra).toBe(1);
    expect(cr.prazo).toBe(15);
  });
  it("com dois andares, as paredes de cima esperam a estrutura de baixo", () => {
    const lan = (el: string, etapa: string, codigo: string, q: number) => ({ elementoId: el, item: "x", regra: codigo, nome: codigo, codigo, unidade: "M2", etapa, situacao: "executar" as const, quantidade: q, memoria: "" });
    const precos = { a: preco("a", 0.8), e: preco("e", 0.8), c: preco("c", 0.4) };
    const lancs = [lan("p0", "Paredes e vedações", "a", 100), lan("v0", "Estrutura", "e", 50), lan("p1", "Paredes e vedações", "a", 100), lan("v1", "Estrutura", "e", 50), lan("t", "Cobertura", "c", 100)];
    const andar = (id: string) => (id.endsWith("1") ? 1 : 0);
    const cr = cronogramaPorAndar(lancs, precos, andar, ["Térreo", "Superior"]);
    const de = (n: string) => cr.etapas.find((e) => e.etapa === n)!;
    expect(de("Paredes e vedações · Superior").inicio).toBe(de("Estrutura · Térreo").termino + 1);
    expect(de("Cobertura").inicio).toBe(de("Estrutura · Superior").termino + 1);
    expect(de("Paredes e vedações · Superior").elementos).toEqual(["p1"]);
  });
});
