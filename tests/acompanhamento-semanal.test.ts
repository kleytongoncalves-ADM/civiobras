import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { acompanhamentoDaSemana, lerAnexoDoDiario, registrarAvancoSemanal } from "../src/servicos/acompanhamento-semanal";
import {
  analiseDaSemana, checagensDoRegistro, descricaoSuficiente, diaDoRegistro, emFoco, resumoDasLinhas, semanaDe, statusDaAtividade, statusGeral, sugerirAvanco,
  type LinhaSemana,
} from "../src/servicos/avanco-semanal";
import { assinarDiario, obterDiario } from "../src/servicos/campo";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { indicadoresPrazo, type AtividadeCurva, type Calendario } from "../src/servicos/cpm";
import { criarCronograma, gravarLinhaBase, obterCronograma } from "../src/servicos/cronogramas";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { SemPermissao } from "../src/servicos/permissoes";
import { buscarComposicoes } from "../src/servicos/precos";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

const cal: Calendario = { tipo: "uteis", feriados: new Set(["2026-11-20"]) };

describe("regras do acompanhamento semanal", () => {
  it("a semana vai de segunda a domingo e a referência é o domingo ou hoje", () => {
    const passada = semanaDe("2026-12-02", "2026-12-07");
    expect(passada).toMatchObject({ inicio: "2026-11-30", fim: "2026-12-06", referencia: "2026-12-06", anterior: "2026-11-23", proxima: "2026-12-07", atual: false });
    const atual = semanaDe(null, "2026-12-09");
    expect(atual).toMatchObject({ inicio: "2026-12-07", fim: "2026-12-13", referencia: "2026-12-09", proxima: null, atual: true });
    expect(semanaDe("2026-12-06", "2026-12-07").inicio).toBe("2026-11-30"); // domingo fecha a semana
    expect(semanaDe("2099-01-01", "2026-12-07").atual).toBe(true); // semana futura não existe
    expect(semanaDe("abc", "2026-12-07").atual).toBe(true);
  });

  it("o registro vai para o último dia de trabalho da semana sem diário assinado", () => {
    const s = semanaDe("2026-11-18", "2026-12-07"); // 16 a 22/11, com feriado na sexta 20
    expect(diaDoRegistro(s, new Set(), cal, "2026-11-02")).toBe("2026-11-19");
    expect(diaDoRegistro(s, new Set(["2026-11-19"]), cal, "2026-11-02")).toBe("2026-11-18");
    expect(diaDoRegistro(s, new Set(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"]), cal, "2026-11-02")).toBe("2026-11-22");
    expect(diaDoRegistro(s, new Set(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"]), cal, "2026-11-02")).toBeNull();
    // Semana em curso: o registro é do dia em que é feito.
    expect(diaDoRegistro(semanaDe(null, "2026-12-09"), new Set(), cal, "2026-11-02")).toBe("2026-12-09");
    // Antes do início do cronograma não há onde registrar.
    expect(diaDoRegistro(semanaDe("2026-10-20", "2026-12-07"), new Set(), cal, "2026-11-02")).toBeNull();
    // Atividade com registro em diário assinado na quarta: o novo registro só cabe depois dele.
    expect(diaDoRegistro(s, new Set(["2026-11-18"]), cal, "2026-11-02", "2026-11-18")).toBe("2026-11-19");
    expect(diaDoRegistro(s, new Set(["2026-11-19"]), cal, "2026-11-02", "2026-11-19")).toBe("2026-11-22");
    expect(diaDoRegistro(s, new Set(["2026-11-22"]), cal, "2026-11-02", "2026-11-22")).toBeNull();
  });

  it("o percentual sugerido é o acumulado executado dividido pela quantidade prevista", () => {
    expect(sugerirAvanco({ anterior: 0, quantidade: 42, prevista: 67.74 })).toBe(62);
    expect(sugerirAvanco({ anterior: 25, quantidade: 5, prevista: 20 })).toBe(50);
    expect(sugerirAvanco({ anterior: 90, quantidade: 5, prevista: 20 })).toBe(100); // não passa de 100
    expect(sugerirAvanco({ anterior: 10, quantidade: null, prevista: 20 })).toBeNull();
    expect(sugerirAvanco({ anterior: 10, quantidade: 3, prevista: null })).toBeNull(); // atividade sem item do contrato
  });

  it("as quatro checagens do registro", () => {
    const base = { descricao: "Execução da base e concretagem de 3 trechos.", evidencias: 1, quantidade: 5, prevista: 20, anterior: 25,
      semana: { inicio: "2026-11-09", fim: "2026-11-15" }, atividade: { inicio: "2026-11-02", fim: "2026-11-20", pendentes: [] } };
    expect(checagensDoRegistro(base).map((c) => c.ok)).toEqual([true, true, true, true]);
    expect(descricaoSuficiente("Concretagem")).toBe(false);
    expect(descricaoSuficiente("Concretagem do trecho dois")).toBe(true);
    const ruim = checagensDoRegistro({ ...base, descricao: "ok", evidencias: 0, quantidade: 18, atividade: { inicio: "2026-11-23", fim: "2026-11-27", pendentes: [] } });
    expect(ruim.map((c) => c.ok)).toEqual([false, false, false, false]);
    expect(ruim[2].detalhe).toMatch(/passa do previsto/);
    expect(checagensDoRegistro({ ...base, atividade: { ...base.atividade, pendentes: ["1.1"] } })[3]).toMatchObject({ ok: false, detalhe: "Predecessora sem concluir: 1.1." });
    expect(checagensDoRegistro({ ...base, prevista: null })[2].detalhe).toMatch(/sem item do contrato/);
  });

  it("status por atividade: até 2 pontos abaixo, de 2 a 10 e mais de 10 ou prazo vencido", () => {
    const st = (planejado: number, real: number, fim = "2026-12-31") => statusDaAtividade({ planejado, real, fim, referencia: "2026-12-06" });
    expect(st(65, 65)).toBe("no_prazo");
    expect(st(65, 63)).toBe("no_prazo");
    expect(st(65, 62)).toBe("atencao");
    expect(st(65, 55)).toBe("atencao");
    expect(st(65, 54.9)).toBe("atrasado");
    expect(st(100, 99, "2026-12-01")).toBe("atrasado"); // fim previsto vencido sem 100%
    expect(st(100, 100, "2026-12-01")).toBe("no_prazo");
    expect(st(30, 80)).toBe("no_prazo"); // adiantada
  });

  it("status geral pelo IDP, nos limites do painel gerencial", () => {
    expect(statusGeral(null)).toBeNull();
    expect(statusGeral(1.02)).toBe("no_prazo");
    expect(statusGeral(0.95)).toBe("no_prazo");
    expect(statusGeral(0.9)).toBe("atencao");
    expect(statusGeral(0.84)).toBe("atrasado");
  });

  it("o resumo da semana é a soma das atividades ponderada pelo peso, igual aos indicadores do cronograma", () => {
    const corridos: Calendario = { tipo: "corridos", feriados: new Set() };
    const ats: AtividadeCurva[] = [
      { id: "a", inicio: "2026-11-02", fim: "2026-11-11", duracao: 10, valor: 6000, avancos: [{ data: "2026-11-06", percentual: 40 }] },
      { id: "b", inicio: "2026-11-12", fim: "2026-11-21", duracao: 10, valor: 3000, avancos: [] },
      { id: "c", inicio: "2026-11-02", fim: "2026-11-21", duracao: 20, valor: 1000, avancos: [{ data: "2026-11-05", percentual: 10 }, { data: "2026-11-20", percentual: 90 }] },
    ];
    const ref = "2026-11-08";
    const ind = indicadoresPrazo(ats, corridos, ref);
    const linhas = ats.map((a) => {
      const um = indicadoresPrazo([{ ...a, valor: 100 }], corridos, ref);
      return { peso: (a.valor / ind.total) * 100, planejado: um.previstoPct, real: um.realizadoPct };
    });
    const r = resumoDasLinhas(linhas);
    expect(r.planejado).toBeCloseTo(ind.previstoPct, 8);
    expect(r.realizado).toBeCloseTo(ind.realizadoPct, 8);
    expect(r.desvio).toBeCloseTo(ind.realizadoPct - ind.previstoPct, 8);
    expect(r.realizado).toBeCloseTo(25, 8); // 6000 × 40% + 1000 × 10% sobre 10.000
  });

  it("a tabela foca o que interessa na semana", () => {
    const l = (x: Partial<LinhaSemana>): LinhaSemana => ({ id: "x", codigo: "1.1", nome: "A", inicio: "2026-11-02", fim: "2026-11-06", marco: false, critica: false, peso: 1, planejado: 100, real: 100, status: "no_prazo", ...x });
    const semana = { inicio: "2026-11-30", fim: "2026-12-06" };
    expect(emFoco(l({}), semana, new Set())).toBe(false); // concluída antes da semana
    expect(emFoco(l({ real: 60, status: "atrasado" }), semana, new Set())).toBe(true);
    expect(emFoco(l({ inicio: "2026-12-01", fim: "2026-12-20", planejado: 20, real: 0 }), semana, new Set())).toBe(true);
    expect(emFoco(l({ inicio: "2027-01-10", fim: "2027-01-20", planejado: 0, real: 0 }), semana, new Set())).toBe(false);
    expect(emFoco(l({ id: "r" }), semana, new Set(["r"]))).toBe(true); // registrada na semana
  });

  it("a análise aponta sugestão e atenção sem afirmar conformidade com norma", () => {
    const vazia = analiseDaSemana({ registros: [], itens: [], criticas: [] });
    expect(vazia.map((i) => i.nivel)).toEqual(["vazio", "vazio", "vazio", "vazio", "vazio", "ok"]);
    const a = analiseDaSemana({
      registros: [
        { codigo: "1.1", descricao: "Assentamento de blocos no trecho 2, fiada 5 a 9.", coerente: true, evidencias: 2, diarioNumero: 7, assinado: true },
        { codigo: "1.2", descricao: null, coerente: false, evidencias: 0, diarioNumero: 8, assinado: false },
      ],
      itens: [{ numero: "1.1", executado: 62, medido: 40 }, { numero: "1.2", executado: 30, medido: 25 }],
      criticas: [{ codigo: "1.2", desvio: -12.5 }],
    });
    const por = Object.fromEntries(a.map((i) => [i.chave, i]));
    expect(por.etapa).toMatchObject({ nivel: "atencao" });
    expect(por.descricao).toMatchObject({ nivel: "sugestao", detalhe: "Descrição curta em 1.2." });
    expect(por.medicao.nivel).toBe("atencao");
    expect(por.medicao.detalhe).toContain("item 1.1 (22 pontos)");
    expect(por.evidencias.nivel).toBe("sugestao");
    expect(por.complemento.detalhe).toMatch(/^Assine o diário nº 8/);
    expect(por.prazo.detalhe).toContain("1.2 (12,5 pontos)");
    expect(a.map((i) => `${i.rotulo} ${i.detalhe}`).join(" ")).not.toMatch(/NBR|ABNT|atende/i);
  });
});

// ---------------------------------------------------------------------------
// Com o banco: registro no diário de obra e leitura da semana
// ---------------------------------------------------------------------------
let orgao: string, eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, financeiro: Ator, campo: Ator;
let nd: string, empresaId: string;
let obraId: string, cronoId: string, alvenariaId: string, chapiscoId: string;

const consulta = (sql: string, p: unknown[]) => comContexto({ usuarioId: null, orgaoId: orgao }, async (c) => (await c.query(sql, p)).rows);
const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "latin1");

describe("registro semanal no diário de obra", () => {
  beforeAll(async () => {
    const c = await pool().connect();
    try {
      await c.query("begin");
      const { gravarCargaSinapi } = await import("../src/servicos/importador-sinapi");
      const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
      await c.query("commit");
      nd = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
    } finally { c.release(); }
    orgao = await novoOrgao();
    eng = await novoUsuario(orgao, "engenheiro");
    direcao = await novoUsuario(orgao, "direcao");
    gestor = await novoUsuario(orgao, "gestor_contrato");
    fiscal = await novoUsuario(orgao, "fiscal");
    financeiro = await novoUsuario(orgao, "financeiro");
    campo = await novoUsuario(orgao, "campo");
    empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Semanal Ltda", cnpj: "04.252.011/0001-10", tipo: "contratada" });

    obraId = await criarObra(eng, dadosObra({ ordemServicoNumero: "OS 001/2026", ordemServicoData: "2026-11-02", artNumero: "RJ2026000123" }));
    for (const [u, p] of [[gestor, "gestor_contrato"], [fiscal, "fiscal"], [financeiro, "financeiro"], [campo, "campo"]] as const) await vincular(direcao, obraId, u.id, p);
    const orc = await criarOrcamento(eng, { obraId, nome: "Muro", tabelaId: nd });
    const etapa = await adicionarEtapa(eng, orc, "Alvenaria");
    const comp = async (busca: string) => (await buscarComposicoes(eng, { tabelaId: nd, busca }))[0];
    await adicionarComposicao(eng, orc, (await comp("alvenaria")).id, { etapaId: etapa, quantidade: "20" });
    await adicionarComposicao(eng, orc, (await comp("chapisco")).id, { etapaId: etapa, quantidade: "40" });
    await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
    await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: { [etapa]: { 1: "100" } } });
    await aprovarOrcamento(eng, orc);
    const contratoId = await criarContrato(gestor, {
      orcamentoId: orc, empresaId, numero: `CS-${Date.now()}`, objeto: "Muro", regime: "preco_unitario", natureza: "obra_nova",
      dataAssinatura: "2026-11-02", dataOrdemServico: "2026-11-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", dataBase: "2026-10-01",
      gestorId: gestor.id, fiscalId: fiscal.id,
    });
    await assinarContrato(gestor, contratoId);
    cronoId = await criarCronograma(eng, contratoId, { inicio: "2026-11-02" });
    await gravarLinhaBase(eng, cronoId);
    await mudarSituacao(eng, obraId, "em_execucao", "OS 001/2026");
    const crono = await obterCronograma(eng, cronoId);
    const k = await obterContrato(gestor, contratoId);
    alvenariaId = crono.atividades.find((x) => x.itemServicoId === k.itens[0].id)!.id;
    chapiscoId = crono.atividades.find((x) => x.itemServicoId === k.itens[1].id)!.id;
  });
  afterAll(fecharPool);

  const avancoAtual = async (atividadeId: string) => (await obterCronograma(eng, cronoId)).atividades.find((x) => x.id === atividadeId)!.avancoAtual;

  it("registra a semana só com a quantidade: o percentual sai sugerido e vai para o diário", async () => {
    const r = await registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-09", quantidade: "5" });
    expect(r).toMatchObject({ data: "2026-11-13", percentual: 25, sugerido: 25, anterior: 0, substituiu: false });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.situacao).toBe("rascunho");
    expect(d.servicos).toHaveLength(1);
    expect(d.servicos[0]).toMatchObject({ atividadeId: alvenariaId, avancoPct: 25, quantidade: 5, unidade: "M2", justificativa: null });
    // É o mesmo cadastro do diário: nenhum avanço entra no cronograma antes da assinatura.
    expect(await avancoAtual(alvenariaId)).toBe(0);
    await assinarDiario(eng, r.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(25);
    const av = await consulta("select origem, percentual::float8 as p, to_char(data, 'YYYY-MM-DD') as data from avanco where atividade_id = $1", [alvenariaId]);
    expect(av).toEqual([{ origem: "diario", p: 25, data: "2026-11-13" }]);
    // Medição e pagamento não são tocados.
    expect(await consulta("select 1 from medicao m join contrato k on k.id = m.contrato_id where k.obra_id = $1", [obraId])).toHaveLength(0);
  });

  it("percentual diferente do sugerido pede justificativa", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-16", quantidade: "5" };
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, percentual: "40" })).rejects.toThrow(/difere do sugerido pela quantidade \(50%\)/);
    const r = await registrarAvancoSemanal(campo, obraId, { ...dados, percentual: "40", justificativa: "Parte do trecho ainda sem respaldo." });
    expect(r).toMatchObject({ percentual: 40, sugerido: 50, anterior: 25 });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.servicos[0]).toMatchObject({ avancoPct: 40, quantidade: 5, justificativa: "Parte do trecho ainda sem respaldo." });
  });

  it("semana já registrada só muda com justificativa, e o que foi substituído fica escrito", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-18", quantidade: "6" };
    await expect(registrarAvancoSemanal(campo, obraId, dados)).rejects.toThrow(/já tem registro nesta semana/);
    const r = await registrarAvancoSemanal(campo, obraId, { ...dados, justificativa: "Quantidade conferida em campo com o fiscal." });
    expect(r).toMatchObject({ percentual: 55, substituiu: true });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.servicos).toHaveLength(1);
    expect(d.servicos[0].quantidade).toBe(6);
    expect(d.servicos[0].justificativa).toBe("Substitui o registro anterior desta semana (40%, 5 m²). Quantidade conferida em campo com o fiscal.");
    await assinarDiario(eng, r.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(55);
    // Com o diário assinado, a mudança só cabe em dia posterior da mesma semana, e os dois registros ficam no histórico.
    const outro = await registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "1", justificativa: "Fiada de respaldo concluída depois da assinatura." });
    expect(outro.diarioId).not.toBe(r.diarioId);
    expect(outro).toMatchObject({ anterior: 55, percentual: 60, substituiu: false, data: "2026-11-22" });
    expect(outro.data > r.data).toBe(true);
  });

  it("valor menor que o anterior só entra com justificativa e vira recuo ao assinar", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-23", percentual: "45" };
    await expect(registrarAvancoSemanal(campo, obraId, dados)).rejects.toThrow(/informe a justificativa/i);
    const r = await registrarAvancoSemanal(campo, obraId, { ...dados, justificativa: "Demolição do trecho 2 por desaprumo." });
    await assinarDiario(eng, r.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(45);
    const recuo = await consulta("select recuo, justificativa from avanco where atividade_id = $1 and data = $2", [alvenariaId, r.data]);
    expect(recuo[0].recuo).toBe(true);
    expect(recuo[0].justificativa).toContain("Demolição do trecho 2");
  });

  it("recusa semana futura, perfil que não lança diário e atividade de outro cronograma", async () => {
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2099-01-05", quantidade: "1" })).rejects.toThrow(/futura/);
    await expect(registrarAvancoSemanal(financeiro, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-23", quantidade: "1" })).rejects.toThrow(SemPermissao);
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: cronoId, semana: "2026-11-23", quantidade: "1" })).rejects.toThrow(/Atividade não encontrada/);
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: chapiscoId, semana: "2026-11-23" })).rejects.toThrow(/Informe a quantidade executada/);
  });

  it("guarda a evidência com o registro e só mostra a quem consulta o diário", async () => {
    const r = await registrarAvancoSemanal(campo, obraId, {
      cronogramaId: cronoId, atividadeId: chapiscoId, semana: "2026-11-23", quantidade: "10", descricao: "Chapisco da face externa do trecho 1.",
      local: "Trecho 1", anexos: [{ nome: "boletim-semana.pdf", conteudo: pdf }],
    });
    expect(r.percentual).toBe(25);
    const d = await obterDiario(eng, r.diarioId);
    expect(d.anexos).toHaveLength(1);
    expect(d.anexos[0]).toMatchObject({ servicoId: r.servicoId, nome: "boletim-semana.pdf", mime: "application/pdf" });
    const lido = await lerAnexoDoDiario(fiscal, d.anexos[0].id);
    expect(lido?.bytes.equals(pdf)).toBe(true);
    expect(await lerAnexoDoDiario(financeiro, d.anexos[0].id)).toBeNull();
    await expect(registrarAvancoSemanal(campo, obraId, {
      cronogramaId: cronoId, atividadeId: chapiscoId, semana: "2026-11-23", quantidade: "10", justificativa: "Arquivo trocado pelo correto.",
      anexos: [{ nome: "planta.dwg", conteudo: Buffer.from("AC1027 planta") }],
    })).rejects.toThrow(/foto, PDF ou planilha/);
    // A recusa não deixou nada pela metade: o registro e o anexo anteriores continuam.
    expect((await obterDiario(eng, r.diarioId)).anexos).toHaveLength(1);
  });

  it("a leitura da semana usa os mesmos números da página do cronograma", async () => {
    const c = await obterCronograma(eng, cronoId);
    const s = semanaDe(null, c.hoje);
    const a = await acompanhamentoDaSemana(eng, c, s);
    // Previsto, executado e IDP são os da página atual.
    expect(a.resumo.planejado).toBe(c.indicadores.previstoPct);
    expect(a.resumo.realizado).toBe(c.indicadores.realizadoPct);
    expect(a.resumo.idp).toBe(c.indicadores.idp);
    for (const l of a.linhas.filter((x) => !x.marco)) {
      const at = c.atividades.find((x) => x.id === l.id)!;
      expect(l.planejado).toBe(at.previstoHoje);
      expect(l.real).toBe(at.avancoAtual);
    }
    // O resumo bate com a soma das atividades.
    const soma = resumoDasLinhas(a.linhas.filter((x) => !x.marco));
    expect(soma.planejado).toBeCloseTo(a.resumo.planejado, 3);
    expect(soma.realizado).toBeCloseTo(a.resumo.realizado, 3);
    expect(a.resumo.desvio).toBeCloseTo(soma.realizado - soma.planejado, 3);
    expect(a.resumo.prazoFinal).toBe(c.termino);
  });

  it("semana passada mostra a obra como estava e lista os registros dela", async () => {
    const s = semanaDe("2026-11-11", "2026-12-31");
    const c = await obterCronograma(eng, cronoId, s.referencia);
    expect(c.referencia).toBe("2026-11-15");
    const a = await acompanhamentoDaSemana(eng, c, s);
    const alvenaria = a.linhas.find((l) => l.id === alvenariaId)!;
    expect(alvenaria.real).toBe(25); // só o que estava assinado até 15/11
    expect(alvenaria.registrada).toBe(true);
    expect(a.registros).toHaveLength(1);
    expect(a.registros[0]).toMatchObject({ atividadeId: alvenariaId, quantidade: 5, avancoPct: 25, assinado: true, data: "2026-11-13" });
    const opcao = a.opcoes.find((o) => o.id === alvenariaId)!;
    expect(opcao).toMatchObject({ anterior: 25, unidade: "M2", prevista: 20, registrada: true, dia: "2026-11-15" }); // depois do diário assinado em 13/11
    expect(a.linhas.find((l) => l.marco && l.codigo === "M1")).toMatchObject({ planejado: 100, real: 100, status: "no_prazo" });
    // Perfil que não lança diário consulta, sem poder registrar.
    const visto = await acompanhamentoDaSemana(financeiro, c, s);
    expect(visto.podeRegistrar).toBe(false);
    expect(visto.registros).toHaveLength(0); // financeiro não consulta o diário
    expect(a.diaDoRegistro).toBe("2026-11-12"); // sexta 13 já assinada
  });
});
