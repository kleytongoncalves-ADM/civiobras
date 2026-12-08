/** Referências por fonte, busca interpretada, camadas da pista, peças retiradas, itens ligados e conjuntos. */
import { describe, expect, it } from "vitest";
import { caracteristicas, interpretarBusca, lerRef, mesmaUnidade, montarRef, nomeCurto, refValida, rotuloRef } from "../src/servicos/planta/referencias";
import { filtroDoContexto, CONTEXTOS } from "../src/servicos/planta/contextos";
import { medir, quantitativos, type Elemento, type Geometria } from "../src/servicos/planta/quantitativos";
import { montarConjunto } from "../src/servicos/planta/conjuntos";
import { itemDoCatalogo } from "../src/servicos/planta/catalogo";

const geo = (elementos: Elemento[], extra: Partial<Geometria> = {}): Geometria => ({ versao: 1, terreno: { largura: 80, profundidade: 80 }, elementos, manuais: [], config: { estrutura: { ligada: false, soleira: 0 } }, ...extra });
const ret = (x: number, y: number): [number, number][] => [[0, 0], [x, 0], [x, y], [0, y]];

describe("referências", () => {
  it("código simples é da base principal; as outras fontes e os insumos levam prefixo", () => {
    expect(lerRef("103328")).toEqual({ tipo: "composicao", fonte: null, codigo: "103328" });
    expect(lerRef("sicro:4011209")).toEqual({ tipo: "composicao", fonte: "sicro", codigo: "4011209" });
    expect(lerRef("sco:DR 04.40.0050")).toEqual({ tipo: "composicao", fonte: "sco", codigo: "DR 04.40.0050" });
    expect(lerRef("i:sinapi:9836")).toEqual({ tipo: "insumo", fonte: "sinapi", codigo: "9836" });
    expect(montarRef({ tipo: "composicao", fonte: "sinapi", codigo: "92210" }, "sinapi")).toBe("92210");
    expect(montarRef({ tipo: "composicao", fonte: "sicro", codigo: "4011209" }, "sinapi")).toBe("sicro:4011209");
    expect(rotuloRef("i:sinapi:9836", "sinapi")).toBe("SINAPI 9836 (insumo)");
    expect(refValida("x:'; drop")).toBe(false);
  });

  it("unidades com sobrescrito e acento são a mesma", () => {
    expect(mesmaUnidade("M³", "M3")).toBe(true);
    expect(mesmaUnidade("m²", "M2")).toBe(true);
    expect(mesmaUnidade("MÊS", "mes")).toBe(true);
    expect(mesmaUnidade("M", "M2")).toBe(false);
  });

  it("nome curto na lista, descrição oficial guardada", () => {
    const d = "TUBO DE CONCRETO PARA REDES COLETORAS DE ÁGUAS PLUVIAIS, DIÂMETRO DE 400 MM, JUNTA RÍGIDA, INSTALADO EM LOCAL COM BAIXO NÍVEL DE INTERFERÊNCIAS - FORNECIMENTO E ASSENTAMENTO. AF_12/2015";
    expect(nomeCurto(d).length).toBeLessThanOrEqual(97);
    expect(nomeCurto(d)).not.toMatch(/AF_/);
  });

  it("características separam DN nominal de dimensão informada e o escopo", () => {
    expect(caracteristicas("TUBO PVC, SERIE NORMAL, ESGOTO PREDIAL, DN 100 MM, FORNECIDO E INSTALADO")).toMatchObject({ dn: 100, material: "PVC", aplicacao: "Esgoto" });
    const sicro = caracteristicas("Tubo de concreto armado D = 100 mm - classe PA1 - fornecimento e assentamento");
    expect(sicro.dn).toBeUndefined();
    expect(sicro.dimensao).toBe(100);
    expect(caracteristicas("ASSENTAMENTO DE TUBO DE CONCRETO, DIÂMETRO DE 400 MM").escopo).toBe("instalacao");
    expect(caracteristicas("Concreto asfáltico - faixa C - areia e brita comerciais").material).toBe("Concreto asfáltico");
  });

  it("busca interpretada: DN100, DN 100 e tubo 100 mm; sigla vira o nome", () => {
    expect(interpretarBusca("DN100").diametro).toEqual({ valor: 100, nominal: true });
    expect(interpretarBusca("DN 100").diametro).toEqual({ valor: 100, nominal: true });
    expect(interpretarBusca("tubo 100 mm").diametro).toMatchObject({ valor: 100 });
    expect(interpretarBusca("cbuq").grupos[0]).toContain("concreto asfaltico");
    expect(interpretarBusca("92210").codigo).toBe("92210");
  });

  it("todo contexto tem disciplinas com filtro, e administração aparece em todos", () => {
    expect(CONTEXTOS.map((c) => c.id)).toEqual(expect.arrayContaining(["edificacao", "reforma", "manutencao", "urbanizacao", "pavimentacao", "drenagem", "saneamento", "especial"]));
    for (const c of CONTEXTOS) {
      expect(c.disciplinas.some((d) => d.id === "apoio")).toBe(true);
      for (const d of c.disciplinas) expect(filtroDoContexto(c.id, d.id)).not.toBeNull();
    }
  });
});

describe("pista em camadas", () => {
  it("50 × 6 m com 5, 15 e 20 cm dá 15, 45 e 60 m³ numa pista só", () => {
    const g = geo([{ id: "p", item: "pista", situacao: "executar", pontos: ret(50, 6), fechado: true, props: { espRevestimento: 0.05, espBase: 0.15, espSubbase: 0.2 } }]);
    const q = quantitativos(g).lancamentos;
    const por = (regra: string) => q.find((l) => l.regra === regra)!;
    expect(por("revestimento").quantidade).toBeCloseTo(15, 6);
    expect(por("base").quantidade).toBeCloseTo(45, 6);
    expect(por("subbase").quantidade).toBeCloseTo(60, 6);
    expect(por("imprimacao").quantidade).toBeCloseTo(300, 6);
    // Códigos pela espessura: base de 15 cm em BGS, sub-base de 20 cm em macadame.
    expect(por("base").codigo).toBe("96396");
    expect(por("subbase").codigo).toBe("105752");
    expect(new Set(q.map((l) => l.elementoId))).toEqual(new Set(["p"]));
  });
});

describe("peças retiradas e itens ligados", () => {
  it("retirar a massa do muro tira só ela; o item ligado acompanha a medida do elemento", () => {
    const muro: Elemento = { id: "m", item: "muro", situacao: "executar", pontos: [[0, 0], [10, 0]], props: { altura: 2, "omitir:massa": 1 } };
    const g = geo([muro], { manuais: [{ id: "x", codigo: "i:sinapi:9836", nome: "Tubo", unidade: "M", quantidade: 0, etapa: "Drenagem", elementoId: "m", medida: "comprimento", fator: 2 }] });
    const q = quantitativos(g).lancamentos;
    expect(q.some((l) => l.regra === "massa")).toBe(false);
    expect(q.some((l) => l.regra === "chapisco")).toBe(true);
    expect(q.find((l) => l.regra === "manual:x")!.quantidade).toBeCloseTo(20, 6);
  });

  it("item ligado a elemento que saiu do desenho vira aviso, sem quantidade", () => {
    const g = geo([], { manuais: [{ id: "x", codigo: "92210", nome: "Tubo", unidade: "M", quantidade: 0, etapa: "Drenagem", elementoId: "sumiu", medida: "comprimento" }] });
    const r = quantitativos(g);
    expect(r.lancamentos).toHaveLength(0);
    expect(r.avisos.some((a) => /saiu do desenho/.test(a.texto))).toBe(true);
  });

  it("muro pré-moldado usa o SICRO e não leva chapisco nem massa", () => {
    const g = geo([{ id: "m", item: "muro", situacao: "executar", pontos: [[0, 0], [10, 0]], props: { altura: 2, material: "premoldado" } }]);
    const q = quantitativos(g).lancamentos;
    expect(q.find((l) => l.regra === "premoldado")!.codigo).toBe("sicro:1505930");
    expect(q.some((l) => l.regra === "chapisco" || l.regra === "massa")).toBe(false);
  });

  it("tubo de concreto tem todos os diâmetros com fornecimento e assentamento numa composição só", () => {
    for (const [d, cod] of [["300", "95565"], ["800", "92214"], ["1000", "92216"]]) {
      const g = geo([{ id: "t", item: "tubo", situacao: "executar", pontos: [[0, 0], [20, 0]], props: { diametro: d } }]);
      const q = quantitativos(g).lancamentos;
      expect(q.find((l) => l.regra === "tubo")!.codigo).toBe(cod);
      expect(q.filter((l) => /assent/i.test(l.nome))).toHaveLength(0);
    }
  });

  it("caixa de passagem usa a composição de drenagem", () => {
    const g = geo([{ id: "c", item: "caixa", situacao: "executar", pontos: [[0, 0]], props: {} }]);
    expect(quantitativos(g).lancamentos[0].codigo).toBe("99253");
  });
});

describe("piscina por perfil", () => {
  it("fundo em rampa muda escavação e paredes, não muda espelho d'água nem borda", () => {
    const base = (perfil: string): Elemento => ({ id: "p", item: "piscina", situacao: "executar", pontos: ret(8, 4), fechado: true, props: { perfil, profundidade: 1.6, rasa: 0.8 } });
    const plano = geo([base("plano")]), rampa = geo([base("rampa")]);
    const m = (g: Geometria, k: Parameters<typeof medir>[2]) => medir(g, g.elementos[0], k).q;
    expect(m(rampa, "piscinaEscavacao")).toBeLessThan(m(plano, "piscinaEscavacao"));
    expect(m(rampa, "piscinaForma")).toBeCloseTo(2 * 24 * 1.2, 6);
    expect(m(rampa, "area")).toBe(m(plano, "area"));
    expect(m(rampa, "perimetro")).toBe(m(plano, "perimetro"));
  });
});

describe("garagem", () => {
  const ctx = (extra = {}) => ({ novoId: (() => { let i = 0; return () => `g${i++}`; })(), situacao: "executar" as const, padrao: (id: string) => Object.fromEntries((itemDoCatalogo(id)?.props ?? []).map((p) => [p.chave, p.padrao])), ...extra });
  const props = (o: Record<string, string | number>) => ({ piso: "cimento", cobertura: "telhado", coberta: 3, fechamento: "muro", portao: "sim", pinturaMuro: "nao", frente: "baixo", ...o });

  it("aberta não ganha telhado; parcial cobre só a faixa do fundo", () => {
    expect(montarConjunto("conj-garagem", ret(6, 5), props({ cobertura: "nenhuma" }), ctx()).some((e) => e.item === "telhado")).toBe(false);
    const parcial = montarConjunto("conj-garagem", ret(6, 5), props({ cobertura: "parcial", coberta: 2 }), ctx()).find((e) => e.item === "telhado")!;
    const ys = parcial.pontos!.map((p) => p[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(2, 6);
  });

  it("usa o muro e o piso existentes em vez de criar outros", () => {
    const els = montarConjunto("conj-garagem", ret(6, 5), props({ piso: "existente" }), ctx({ muros: [{ id: "muroFrente", a: [-2, 5], b: [10, 5], inicio: 0 }] }));
    expect(els.some((e) => e.item === "calcada")).toBe(false);
    const portao = els.find((e) => e.item === "portao")!;
    expect(portao.hospedeiro).toBe("muroFrente");
    expect(portao.posicao).toBeCloseTo(5, 6);
    expect(els.filter((e) => e.item === "muro")).toHaveLength(3);
  });
});

describe("muro com acabamento por face", () => {
  const muro = (props: Record<string, string | number>, flechas?: number[]): Elemento => ({ id: "m", item: "muro", situacao: "executar", pontos: [[0, 0], [10, 0]], flechas, props: { altura: 2, ...props } });
  const soma = (g: Geometria, regra: string) => quantitativos(g).lancamentos.filter((l) => l.regra === regra).reduce((s, l) => s + l.quantidade, 0);

  it("látex numa face e bloco aparente na outra: massa, selador e látex só na face A", () => {
    const g = geo([muro({ acabamentoA: "latex", acabamentoB: "bruto" })]);
    const massa = soma(g, "massa");
    expect(massa).toBeGreaterThan(19);
    expect(massa).toBeLessThan(21);
    expect(soma(g, "latex")).toBeCloseTo(massa, 6);
    expect(soma(g, "selador")).toBeCloseTo(massa, 6);
    expect(soma(g, "textura")).toBe(0);
  });

  it("muro curvo: a face de fora é maior que a de dentro e cada uma leva o seu acabamento", () => {
    const g = geo([muro({ acabamentoA: "latex", acabamentoB: "textura" }, [2])]);
    const latex = soma(g, "latex"), textura = soma(g, "textura");
    expect(latex).toBeGreaterThan(20);
    expect(textura).toBeGreaterThan(20);
    expect(Math.abs(latex - textura)).toBeGreaterThan(0.1);
    expect(soma(g, "selador")).toBeCloseTo(latex + textura, 3);
    expect(soma(g, "massa")).toBeCloseTo(latex + textura, 3);
  });

  it("muro antigo com 'revestir' continua medido como antes", () => {
    const g = geo([muro({ revestir: "1" })]);
    expect(soma(g, "massa")).toBeGreaterThan(19);
    expect(soma(g, "massa")).toBeLessThan(21);
    expect(soma(g, "latex")).toBe(0);
  });

  it("pintura desenhada numa face que já tem pintura do muro gera aviso de dupla contagem", () => {
    const g = geo([muro({ acabamentoA: "latex", acabamentoB: "bruto" }), { id: "p", item: "pintura", situacao: "executar", hospedeiro: "m", face: "A", pontos: [[1, 0], [4, 0]], props: {} }]);
    expect(quantitativos(g).avisos.some((a) => a.elementoId === "p" && /pagar a mesma área duas vezes/.test(a.texto))).toBe(true);
    const ok = geo([muro({ acabamentoA: "latex", acabamentoB: "bruto" }), { id: "p", item: "pintura", situacao: "executar", hospedeiro: "m", face: "B", pontos: [[1, 0], [4, 0]], props: {} }]);
    expect(quantitativos(ok).avisos.some((a) => /pagar a mesma área duas vezes/.test(a.texto))).toBe(false);
  });
});

describe("drenagem sem profundidade", () => {
  it("tubo novo sem profundidade avisa o que falta e não lança vala nem reaterro", () => {
    expect(itemDoCatalogo("tubo")!.confirmarAoCriar).toContain("profundidade");
    const g = geo([{ id: "t", item: "tubo", situacao: "executar", pontos: [[0, 0], [20, 0]], props: { diametro: "400", aConfirmar: "profundidade" } }]);
    const r = quantitativos(g);
    expect(r.avisos.some((a) => a.elementoId === "t" && /confirme profundidade/i.test(a.texto) && /vala/i.test(a.texto))).toBe(true);
    expect(r.lancamentos.some((l) => /vala|reaterro/i.test(l.nome))).toBe(false);
    expect(r.lancamentos.some((l) => l.regra === "tubo")).toBe(true);
    const confirmado = quantitativos(geo([{ id: "t", item: "tubo", situacao: "executar", pontos: [[0, 0], [20, 0]], props: { diametro: "400", profundidade: 1.2 } }]));
    expect(confirmado.lancamentos.some((l) => /vala/i.test(l.nome))).toBe(true);
  });
});

describe("drenagem e mobiliário com preço oficial", () => {
  const lanc = (els: Elemento[]) => quantitativos(geo(els)).lancamentos;
  it("guia com sarjeta lança a seção escolhida, reta e curva separadas", () => {
    const l = lanc([{ id: "g", item: "guia", situacao: "executar", pontos: [[0, 0], [10, 0]], props: { sarjeta: "45x15" } }]);
    const s = l.find((x) => x.regra === "sarjetaReta");
    expect(s?.codigo).toBe("94283");
    expect(s?.quantidade).toBeCloseTo(10, 3);
    expect(l.some((x) => x.regra === "sarjetaCurva" && x.quantidade > 0)).toBe(false);
    expect(lanc([{ id: "g", item: "guia", situacao: "executar", pontos: [[0, 0], [10, 0]], props: {} }]).some((x) => /sarjeta/i.test(x.regra))).toBe(false);
  });
  it("boca de lobo dupla em bloco com grelha: caixa da SINAPI e duas grelhas", () => {
    const l = lanc([{ id: "b", item: "bocaDeLobo", situacao: "executar", pontos: [[5, 5]], props: { tipo: "dupla", material: "bloco", grelha: "sim" } }]);
    expect(l.filter((x) => x.elementoId === "b").map((x) => x.codigo).sort()).toEqual(["103003", "103003", "97957"]);
    const simples = lanc([{ id: "b", item: "bocaDeLobo", situacao: "executar", pontos: [[5, 5]], props: {} }]);
    expect(simples.map((x) => x.codigo)).toEqual(["97935"]);
  });
  it("poço de visita lança a base pelo diâmetro e o tampão como insumo", () => {
    const l = lanc([{ id: "p", item: "pocoVisita", situacao: "executar", pontos: [[5, 5]], props: { diametro: "1.5" } }]);
    expect(l.map((x) => x.codigo)).toEqual(["102142", "i:sinapi:6243"]);
  });
  it("placa de sinalização: suporte e placa da SICRO; a de indicação pela área da chapa (SCO-Rio)", () => {
    const r1 = lanc([{ id: "s", item: "placa", situacao: "executar", pontos: [[5, 5]], props: { modelo: "r1" } }]);
    expect(r1.map((x) => x.codigo)).toEqual(["sicro:5213855", "sicro:5213444"]);
    const l = lanc([{ id: "s", item: "placa", situacao: "executar", pontos: [[5, 5]], props: { modelo: "indicacao" } }]);
    expect(l.map((x) => x.codigo)).toEqual(["sicro:5213865", "sco:ST 69.05.0150"]);
    const chapa = l.find((x) => x.codigo === "sco:ST 69.05.0150")!;
    expect(chapa.unidade).toBe("M2");
    expect(chapa.quantidade).toBeCloseTo(0.5, 3);
  });
  it("lixeira, árvore e piso tátil entram com a composição que inclui a peça", () => {
    const l = lanc([
      { id: "l", item: "lixeira", situacao: "executar", pontos: [[1, 1]], props: {} },
      { id: "a", item: "arvore", situacao: "executar", pontos: [[3, 3]], props: {} },
      { id: "t", item: "pisoTatil", situacao: "executar", pontos: ret(4, 0.4), props: {} },
    ]);
    expect(l.find((x) => x.elementoId === "l")?.codigo).toBe("103310");
    expect(l.find((x) => x.elementoId === "a")?.codigo).toBe("98511");
    const t = l.find((x) => x.elementoId === "t");
    expect(t?.codigo).toBe("104658");
    expect(t?.quantidade).toBeCloseTo(1.6, 3);
  });
});
