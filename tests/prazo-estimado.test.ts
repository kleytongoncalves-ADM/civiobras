import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool } from "../src/lib/db";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { conflitoNoCronograma, equipeSugerida, escreverDependencias, estimarDias, janelaDaEtapa, lerDependencias, prazoEstimado, salvarDependenciasDasEtapas, salvarPremissasDePrazo } from "../src/servicos/prazo-estimado";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

describe("conta do prazo", () => {
  it("pintura do CREA: 562,82 m² a 0,1631 h/m² com 2 pintores dá 6 dias", () => {
    const horas = 562.82 * 0.1631;
    expect(equipeSugerida(horas)).toBe(2);
    expect(estimarDias({ horas, equipe: 2 })).toBe(6);
    expect(estimarDias({ horas, equipe: 1 })).toBe(12);
    expect(estimarDias({ horas, equipe: 2, esperaDias: 3 })).toBe(9);
  });
  it("o período da etapa vem do cronograma do orçamento e as durações não se somam", () => {
    expect(janelaDaEtapa({ 3: "40", 4: "60" }, 12, "mes")).toEqual({ de: 3, ate: 4, dias: 44, definida: true });
    expect(janelaDaEtapa({ 2: "0" }, 12, "mes")).toEqual({ de: 1, ate: 12, dias: 264, definida: false });
    expect(janelaDaEtapa({ 5: "100" }, 8, "semana")).toMatchObject({ de: 5, ate: 5, dias: 5 });
  });
  it("duração informada vale no lugar da conta; sem horas não há duração", () => {
    expect(estimarDias({ horas: 500, equipe: 1, informada: 4 })).toBe(4);
    expect(estimarDias({ horas: 0, equipe: 3 })).toBeNull();
    expect(estimarDias({ horas: 16, equipe: 2 })).toBe(1);
    expect(equipeSugerida(5000)).toBe(8);
  });
});

describe("dependências entre etapas", () => {
  it("lê o que o engenheiro digita e escreve de volta do mesmo jeito", () => {
    expect(lerDependencias("2; 3II+5, 1tt-2")).toEqual([
      { ordem: 1, tipo: "TT", defasagem: -2 }, { ordem: 2, tipo: "TI", defasagem: 0 }, { ordem: 3, tipo: "II", defasagem: 5 },
    ]);
    expect(escreverDependencias(lerDependencias("2; 3II+5, 1tt-2"))).toBe("1TT-2; 2; 3II+5");
    expect(lerDependencias("  ")).toEqual([]);
    expect(() => lerDependencias("depois da 2")).toThrow(/não entendida/);
  });
  it("avisa quando o cronograma não respeita a dependência", () => {
    const j = (de: number, ate: number) => ({ de, ate, dias: (ate - de + 1) * 22, definida: true });
    const fundacao = { ordem: 2, nome: "Fundação", janela: j(2, 4) };
    expect(conflitoNoCronograma({ ordem: 3, janela: j(3, 6) }, fundacao, "TI", "mes")).toMatch(/Começa no mês 3, antes do término de 2\. Fundação \(mês 4\)/);
    expect(conflitoNoCronograma({ ordem: 3, janela: j(4, 6) }, fundacao, "TI", "mes")).toBeNull();
    expect(conflitoNoCronograma({ ordem: 3, janela: j(3, 6) }, fundacao, "II", "mes")).toBeNull();
    expect(conflitoNoCronograma({ ordem: 3, janela: j(1, 6) }, fundacao, "II", "semana")).toMatch(/antes do início/);
    expect(conflitoNoCronograma({ ordem: 3, janela: j(1, 3) }, fundacao, "TT", "mes")).toMatch(/Termina no mês 3/);
  });
});

describe("prazo estimado do orçamento", () => {
  let direcao: Ator, fiscal: Ator, orcamentoId: string;
  beforeAll(async () => {
    const orgao = await novoOrgao();
    direcao = await novoUsuario(orgao, "direcao");
    fiscal = await novoUsuario(orgao, "fiscal");
    const obraId = await criarObra(direcao, dadosObra());
    await vincular(direcao, obraId, fiscal.id, "fiscal");
    orcamentoId = (await prepararExecucao(direcao, obraId, { fiscalId: fiscal.id, ate: "orcamento" })).orcamentoId;
  });
  afterAll(fecharPool);

  it("calcula pelas horas do ofício principal e guarda as premissas", async () => {
    let p = await prazoEstimado(direcao, orcamentoId);
    const l = p.etapas[0].linhas[0];
    expect(l.origem).toBe("calculada");
    expect(l.horas).toBeGreaterThan(0);
    expect(l.dias).toBe(estimarDias({ horas: l.coeficiente! * Number(l.quantidade), equipe: l.equipe }));
    expect(p.diasDoPrazo).toBe(p.periodos * (p.unidade === "mes" ? 22 : 5));
    expect(l.cabe).toBe(l.dias! <= p.etapas[0].janela.dias);

    await salvarPremissasDePrazo(direcao, orcamentoId, [{ itemId: l.itemId, equipe: "1", esperaDias: "2", duracaoInformada: "" }]);
    p = await prazoEstimado(direcao, orcamentoId);
    const com = p.etapas[0].linhas[0];
    expect([com.equipe, com.equipeSalva, com.esperaDias]).toEqual([1, true, 2]);
    expect(com.dias).toBe(estimarDias({ horas: l.coeficiente! * Number(l.quantidade), equipe: 1, esperaDias: 2 }));

    await salvarPremissasDePrazo(direcao, orcamentoId, [{ itemId: l.itemId, equipe: "", esperaDias: "", duracaoInformada: "15" }]);
    expect((await prazoEstimado(direcao, orcamentoId)).etapas[0].linhas[0]).toMatchObject({ dias: 15, origem: "informada" });
    await salvarPremissasDePrazo(direcao, orcamentoId, [{ itemId: l.itemId, equipe: "", esperaDias: "", duracaoInformada: "3000" }]);
    const fora = await prazoEstimado(direcao, orcamentoId);
    expect(fora.etapas[0].linhas[0]).toMatchObject({ cabe: false, equipeParaCaber: null });
    expect(fora.fora).toBeGreaterThanOrEqual(1);
    await expect(salvarPremissasDePrazo(direcao, orcamentoId, [{ itemId: l.itemId, equipe: "0", esperaDias: "", duracaoInformada: "" }])).rejects.toThrow(/Pessoas/);
    await expect(salvarPremissasDePrazo(fiscal, orcamentoId, [])).rejects.toThrow(SemPermissao);
  });

  it("guarda a sequência das etapas e recusa etapa inexistente ou a própria etapa", async () => {
    const p = await prazoEstimado(direcao, orcamentoId);
    const e = p.etapas[0];
    expect([p.temDependencias, e.dependeDe, e.inicioDia]).toEqual([false, "", 1]);
    expect(e.terminoDia).toBe(e.duracao);
    expect(p.diasDaSequencia).toBe(e.duracao);
    await expect(salvarDependenciasDasEtapas(direcao, orcamentoId, { [e.id]: "9" })).rejects.toThrow(/não existe a etapa 9/);
    await expect(salvarDependenciasDasEtapas(direcao, orcamentoId, { [e.id]: String(e.ordem) })).rejects.toThrow(/dela mesma/);
    await expect(salvarDependenciasDasEtapas(fiscal, orcamentoId, {})).rejects.toThrow(SemPermissao);
    await salvarDependenciasDasEtapas(direcao, orcamentoId, { [e.id]: "" });
  });
});
