import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { dec, texto, ZERO } from "../src/lib/decimal";
import { calcularBdi, calcularItem } from "../src/servicos/calculo";
import {
  codigoComSalario, custoMensalInformado, FUNCOES, FUNCOES_MENSAIS, funcaoDoItem, linhasDoSalario, memoriaDaEquipe, pessoasEMeses, salarioDasLinhas,
} from "../src/servicos/equipe-tecnica";
import { equipeNoOrcamento, lancarEquipe, salvarEquipeMensal } from "../src/servicos/equipe-tecnica-orcamento";
import { gravarCargaSinapi, type CargaSinapi } from "../src/servicos/importador-sinapi";
import { criarObra, type Ator } from "../src/servicos/obras";
import { aprovarOrcamento, compararRegimes, criarOrcamento, insumosDoItem, novaVersao, obterOrcamento, salvarCronograma, salvarDadosGerais, trocarBase } from "../src/servicos/orcamentos";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

const pleno = FUNCOES.find((f) => f.chave === "eng-pleno")!;
const semBeneficios = { alimentacao: ZERO, transporte: ZERO, epi: ZERO };

describe("equipe técnica mensal: regra do custo", () => {
  it("custo mensal = salário × (1 + encargos de mensalista) + benefícios", () => {
    const c = custoMensalInformado({ funcao: pleno, salario: dec("12000"), encargosPct: "69.66", beneficios: semBeneficios }, "arredondar");
    expect(texto(c.encargos)).toBe("8359.20");
    expect(texto(c.total)).toBe("20359.20");
    const b = custoMensalInformado({ funcao: pleno, salario: dec("12000"), encargosPct: "57.20", beneficios: { alimentacao: dec("600"), transporte: dec("300"), epi: dec("100") } }, "arredondar");
    expect(texto(b.beneficios)).toBe("1000.00");
    expect(texto(b.total)).toBe("19864.00"); // 12.000 × 1,5720 + 1.000: benefícios sem encargos
  });

  it("13º e férias são só demonstração e não entram de novo no custo", () => {
    const c = custoMensalInformado({ funcao: pleno, salario: dec("12000"), encargosPct: "69.66", beneficios: semBeneficios }, "arredondar");
    expect(texto(c.decimoTerceiro)).toBe("1000.00"); // salário ÷ 12
    expect(texto(c.ferias)).toBe("1333.33"); // salário ÷ 12 × 4/3
    expect(c.total).toBe(c.salario + c.encargos + c.beneficios);
  });

  it("segue as casas decimais do orçamento: arredondar ou truncar", () => {
    const d = { funcao: pleno, salario: dec("1500.10"), encargosPct: "69.66", beneficios: semBeneficios };
    expect(texto(custoMensalInformado(d, "arredondar").total)).toBe("2545.07");
    expect(texto(custoMensalInformado(d, "truncar").total)).toBe("2545.06");
  });

  it("a analítica do item guarda salário, encargos e benefícios, e devolve o que foi digitado", () => {
    const linhas = linhasDoSalario({ funcao: pleno, salario: dec("12000"), encargosPct: "69.66", beneficios: { alimentacao: dec("550.5"), transporte: ZERO, epi: dec("80") } });
    expect(linhas.map((l) => `${l.codigo} ${l.preco}`)).toEqual(["SAL 12000.0000", "ENC 8359.2000", "ALI 550.5000", "EPI 80.0000"]);
    expect(linhas[1].descricao).toBe("ENCARGOS SOCIAIS DE MENSALISTA (69,66%)");
    expect(linhas.every((l) => l.tipo === "mao_de_obra" && l.unidade === "MES")).toBe(true);
    const lido = salarioDasLinhas(linhas)!;
    expect([texto(lido.salario), texto(lido.beneficios.alimentacao), texto(lido.beneficios.transporte), texto(lido.beneficios.epi)]).toEqual(["12000.00", "550.50", "0.00", "80.00"]);
  });

  it("pessoas e meses voltam da memória de cálculo; a função continua ligada ao SINAPI", () => {
    expect(memoriaDaEquipe(0.5, 6)).toBe("dedicação 0,5 × 6 meses");
    expect(pessoasEMeses("dedicação 0,5 × 6 meses", 3)).toEqual({ pessoas: 0.5, meses: 6 });
    expect(pessoasEMeses("2 pessoas × 1 mês", 2)).toEqual({ pessoas: 2, meses: 1 });
    expect(pessoasEMeses("1 pessoa × 12 meses", 12)).toEqual({ pessoas: 1, meses: 12 });
    // Memória reescrita à mão ou quantidade alterada na planilha: vale a quantidade.
    expect(pessoasEMeses("conforme projeto", 4)).toEqual({ pessoas: 1, meses: 4 });
    expect(pessoasEMeses("1 pessoa × 12 meses", 10)).toEqual({ pessoas: 1, meses: 10 });
    expect(codigoComSalario(pleno)).toBe("EQ-93567");
    expect(funcaoDoItem({ fonte: "sinapi", codigo: "93567" })).toMatchObject({ funcao: { chave: "eng-pleno" }, salarioInformado: false });
    expect(funcaoDoItem({ fonte: "propria", codigo: "EQ-93567", composicaoId: null })).toMatchObject({ funcao: { chave: "eng-pleno" }, salarioInformado: true });
    expect(funcaoDoItem({ fonte: "propria", codigo: "EQ-100309", composicaoId: null })).toBeNull(); // horista não entra no bloco mensal
    expect(funcaoDoItem({ fonte: "sicro", codigo: "93567" })).toBeNull();
    expect(FUNCOES_MENSAIS.every((f) => f.unidade === "MES")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// No orçamento
// ---------------------------------------------------------------------------
let eng: Ator, campo: Ator, nd: string, des: string;

beforeAll(async () => {
  // SINAPI RJ de 2026: é a tabela que traz os encargos de mensalista (69,66% e 57,20%).
  const carga: CargaSinapi = {
    uf: "RJ", mes: "2026-02-01", arquivos: ["Teste da equipe técnica"], insumos: new Map(), composicoes: new Map(),
    precos: { desonerado: new Map(), nao_desonerado: new Map() }, custos: { desonerado: new Map(), nao_desonerado: new Map() }, analitico: [], avisos: [],
  };
  const funcao = (codigo: string, descricao: string, unidade: string, ndPreco: string, desPreco: string) => {
    carga.insumos.set(`T${codigo}`, { descricao, unidade, tipo: "mao_de_obra", grupo: null });
    carga.precos.nao_desonerado.set(`T${codigo}`, { preco: ndPreco, origem: "Teste" });
    carga.precos.desonerado.set(`T${codigo}`, { preco: desPreco, origem: "Teste" });
    carga.composicoes.set(codigo, { descricao: `${descricao} COM ENCARGOS COMPLEMENTARES`, unidade, grupo: "Administração local" });
    carga.analitico.push({ composicao: codigo, tipo: "insumo", item: `T${codigo}`, coeficiente: "1" });
  };
  funcao("93567", "ENGENHEIRO CIVIL DE OBRA PLENO", "MES", "24000.00", "21500.00");
  funcao("94295", "MESTRE DE OBRAS", "MES", "9000.00", "8100.00");
  funcao("100309", "TÉCNICO EM SEGURANÇA DO TRABALHO", "H", "60.00", "54.00");
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await gravarCargaSinapi(c, carga, "sinapi");
    nd = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
    des = r.find((x) => x.regime === "desonerado")!.tabelaId;
    await c.query("select set_config('app.carga_precos', 'sim', true)");
    await c.query("update tabela_preco set situacao = 'liberada' where id = any($1)", [[nd, des]]);
    await c.query("commit");
  } finally { c.release(); }
  const orgao = await novoOrgao("Órgão da equipe mensal");
  eng = await novoUsuario(orgao, "engenheiro");
  campo = await novoUsuario(orgao, "campo");
});
afterAll(fecharPool);

async function novo() {
  const obraId = await criarObra(eng, dadosObra());
  const id = await criarOrcamento(eng, { obraId, nome: "Equipe mensal", tabelaId: nd });
  return { id, obraId };
}
const itensDaEquipe = async (id: string) => (await obterOrcamento(eng, id)).etapas.flatMap((e) => e.itens.map((i) => ({ ...i, etapa: e.nome }))).filter((i) => funcaoDoItem(i));
const justificativa = "Piso da convenção coletiva de 2026 para a função.";

describe("equipe técnica mensal no orçamento", () => {
  it("sem salário, entra a composição do SINAPI na etapa Administração local, em meses, com BDI da obra", async () => {
    const { id } = await novo();
    const o0 = await obterOrcamento(eng, id);
    expect(o0.encargosMensalista).toBe("69.66");
    expect(await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 0.5, meses: 6 }, { chave: "mestre", pessoas: 1, meses: 6 }])).toEqual({ gravadas: 2, retiradas: 0 });
    const itens = await itensDaEquipe(id);
    expect(itens.map((i) => `${i.etapa} | ${i.fonte} ${i.codigo} | ${i.unidade} | ${i.quantidade} | ${i.custoUnitario} | ${i.tipoBdi} | ${i.memoria}`)).toEqual([
      "Administração local | sinapi 93567 | MES | 3.0000 | 24000.00 | obra | dedicação 0,5 × 6 meses",
      "Administração local | sinapi 94295 | MES | 6.0000 | 9000.00 | obra | 1 pessoa × 6 meses",
    ]);
    // Salvar de novo sem mudar nada não grava nem duplica.
    expect(await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 0.5, meses: 6 }, { chave: "mestre", pessoas: 1, meses: 6 }])).toEqual({ gravadas: 0, retiradas: 0 });
    expect(await itensDaEquipe(id)).toHaveLength(2);
    // O BDI do orçamento é o mesmo de antes.
    const o1 = await obterOrcamento(eng, id);
    expect(o1.bdiObra).toEqual(o0.bdiObra);
    expect(o1.bdiObraPct).toBe(o0.bdiObraPct);
  });

  it("com salário, o mesmo item passa a ter analítica própria, exige justificativa e segue a conta aprovada", async () => {
    const { id } = await novo();
    await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6 }]);
    const antes = (await itensDaEquipe(id))[0];
    await expect(salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, salario: "12.000,00" }])).rejects.toThrow(/justificativa do salário/);
    await expect(salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, alimentacao: "500" }])).rejects.toThrow(/benefícios valem com o salário/);
    expect(await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, salario: "12.000,00", justificativa }])).toEqual({ gravadas: 1, retiradas: 0 });

    const itens = await itensDaEquipe(id);
    expect(itens).toHaveLength(1); // um cadastro só: o item foi atualizado, não duplicado
    const i = itens[0];
    expect(i.id).toBe(antes.id);
    expect(i).toMatchObject({
      fonte: "propria", codigo: "EQ-93567", unidade: "MES", quantidade: "6.0000", composicaoId: null, tipoBdi: "obra", etapa: "Administração local",
      descricao: "ENGENHEIRO CIVIL PLENO, MENSALISTA, COM SALÁRIO INFORMADO", justificativa, memoria: "1 pessoa × 6 meses",
      custoUnitario: "20359.20", // 12.000,00 × 1,6966
      custoTotal: "122155.20", // × 6 meses
      maoDeObraTotal: "122155.20",
    });
    // Preço com BDI pela conta de sempre do orçamento (preço unitário com BDI × quantidade).
    const o = await obterOrcamento(eng, id);
    const esperado = calcularItem({ quantidade: dec("6"), custoUnitario: dec("20359.20"), material: ZERO, maoDeObra: dec("20359.20"), equipamento: ZERO, tipoBdi: "obra" },
      { obra: calcularBdi(o.bdiObra), fornecimento: calcularBdi(o.bdiFornecimento) }, o.arredondamento);
    expect(i.total).toBe(texto(esperado.total));
    expect(o.semPreco).toBe(0);
    const linhas = await insumosDoItem(eng, id, i.id);
    expect(linhas.map((l) => `${l.codigo} ${l.preco} ${l.fonte}`)).toEqual(["SAL 12000.0000 propria", "ENC 8359.2000 propria"]);

    // A tela lê de volta o que foi digitado.
    const lido = (await equipeNoOrcamento(eng, o))["eng-pleno"]!;
    expect(lido).toMatchObject({ salarioInformado: true, pessoas: 1, meses: 6, salario: "12000.00", alimentacao: null, justificativa, custoUnitario: "20359.20" });

    // Benefícios entram sem encargos.
    await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, salario: "12000", alimentacao: "600", transporte: "300", epi: "100", justificativa }]);
    expect((await itensDaEquipe(id))[0]).toMatchObject({ id: antes.id, custoUnitario: "21359.20" });

    // Apagar o salário volta ao preço do SINAPI, no mesmo item.
    await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6 }]);
    expect((await itensDaEquipe(id))[0]).toMatchObject({ id: antes.id, fonte: "sinapi", codigo: "93567", custoUnitario: "24000.00", justificativa: null });
  });

  it("a tela Equipe técnica grava nos mesmos itens e mantém o salário informado", async () => {
    const { id } = await novo();
    await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, salario: "12000", justificativa }]);
    const antes = (await itensDaEquipe(id))[0];
    await lancarEquipe(eng, id, { nomeEtapa: "Administração local", horasMes: 176, regra: "arredondar", linhas: [
      { chave: "eng-pleno", pessoas: 0.5, meses: 8 }, { chave: "mestre", pessoas: 1, meses: 8 }, { chave: "tec-seg", pessoas: 1, meses: 2 },
    ] });
    const itens = await itensDaEquipe(id);
    expect(itens.map((i) => `${i.fonte} ${i.codigo} ${i.quantidade} ${i.custoUnitario}`)).toEqual([
      "propria EQ-93567 4.0000 20359.20", "sinapi 94295 8.0000 9000.00", "sinapi 100309 352.0000 60.00",
    ]);
    expect(itens[0].id).toBe(antes.id);
    // Lançar de novo atualiza as quantidades, sem repetir as funções.
    await lancarEquipe(eng, id, { nomeEtapa: "Administração local", horasMes: 176, regra: "arredondar", linhas: [{ chave: "mestre", pessoas: 2, meses: 8 }] });
    expect((await itensDaEquipe(id)).map((i) => `${i.codigo} ${i.quantidade}`)).toEqual(["EQ-93567 4.0000", "94295 16.0000", "100309 352.0000"]);
    // No bloco mensal, a linha em branco retira a função; o horista não é tocado.
    expect(await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 0.5, meses: 8, salario: "12000", justificativa }])).toEqual({ gravadas: 0, retiradas: 1 });
    expect((await itensDaEquipe(id)).map((i) => i.codigo)).toEqual(["EQ-93567", "100309"]);
  });

  it("na troca de regime, os encargos do salário informado passam a ser os da nova base", async () => {
    const { id } = await novo();
    await salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, salario: "12000", justificativa }, { chave: "mestre", pessoas: 1, meses: 6 }]);
    const r = (await compararRegimes(eng, id))!;
    expect(r.outro.regime).toBe("desonerado");
    await trocarBase(eng, id, des);
    const o = await obterOrcamento(eng, id);
    expect(o.encargosMensalista).toBe("57.20");
    const itens = await itensDaEquipe(id);
    expect(itens.map((i) => `${i.codigo} ${i.custoUnitario}`)).toEqual(["EQ-93567 18864.00", "94295 8100.00"]); // 12.000,00 × 1,5720
    expect((await insumosDoItem(eng, id, itens[0].id)).find((l) => l.codigo === "ENC")).toMatchObject({ preco: "6864.0000", descricao: "ENCARGOS SOCIAIS DE MENSALISTA (57,20%)" });
    expect(o.totais.total).toBe(r.outro.total); // a comparação já mostrava o mesmo valor
  });

  it("recusa dados incompletos, quem não edita orçamento e orçamento aprovado", async () => {
    const { id } = await novo();
    await expect(salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 0 }])).rejects.toThrow(/número de meses/);
    await expect(salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 0, meses: 6, salario: "12000" }])).rejects.toThrow(/quantas pessoas/);
    await expect(salvarEquipeMensal(eng, id, [{ chave: "eng-pleno", pessoas: 1, meses: 6, salario: "abc", justificativa }])).rejects.toThrow(/valor em reais/);
    // Função sem composição na base escolhida: só com salário.
    await expect(salvarEquipeMensal(eng, id, [{ chave: "vigia", pessoas: 1, meses: 6 }])).rejects.toThrow(/não tem Vigia diurno/);
    await expect(salvarEquipeMensal(campo, id, [{ chave: "mestre", pessoas: 1, meses: 6 }])).rejects.toThrow(SemPermissao);
    expect(await itensDaEquipe(id)).toHaveLength(0);

    await salvarEquipeMensal(eng, id, [{ chave: "vigia", pessoas: 1, meses: 6, salario: "2.100,00", justificativa }]);
    const o = await obterOrcamento(eng, id);
    await salvarDadosGerais(eng, id, { ...o, responsavelTecnico: "Eng. Teste", registroProfissional: "CREA-RJ 1" });
    await salvarCronograma(eng, id, { periodos: 1, unidadePeriodo: "mes", percentuais: { [o.etapas[0].id]: { 1: "100" } } });
    await aprovarOrcamento(eng, id);
    // Orçamento aprovado: a equipe só muda em nova versão, que leva o item com o salário informado.
    await expect(salvarEquipeMensal(eng, id, [{ chave: "vigia", pessoas: 2, meses: 6, salario: "2.100,00", justificativa }])).rejects.toThrow(/aprovado não pode ser alterado/);
    const v2 = await novaVersao(eng, id);
    expect((await itensDaEquipe(v2)).map((i) => `${i.codigo} ${i.custoUnitario} ${i.justificativa}`)).toEqual([`EQ-101460 3562.86 ${justificativa}`]); // 2.100,00 × 1,6966
    expect((await equipeNoOrcamento(eng, await obterOrcamento(eng, v2))).vigia).toMatchObject({ salarioInformado: true, salario: "2100.00", pessoas: 1, meses: 6 });
  });
});
