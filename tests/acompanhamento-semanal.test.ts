import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { acompanhamentoDaSemana, lerAnexoDoDiario, registrarAvancoSemanal } from "../src/servicos/acompanhamento-semanal";
import {
  analiseDaSemana, avancoCalculado, cabeNoSaldo, checagensDoRegistro, descricaoSuficiente, diaDoRegistro, emFoco, modoDoAvanco, resumoDasLinhas, saldoDaAtividade,
  semanaDe, statusDaAtividade, statusGeral, sugerirAvanco,
  type LinhaSemana,
} from "../src/servicos/avanco-semanal";
import { abrirDiario, adicionarLinha, assinarDiario, obterDiario } from "../src/servicos/campo";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { indicadoresPrazo, type AtividadeCurva, type Calendario } from "../src/servicos/cpm";
import { adicionarAtividade, criarCronograma, gravarLinhaBase, obterCronograma } from "../src/servicos/cronogramas";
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

  it("avanço calculado: ponto de partida mais quantidade executada dividida pela prevista, com duas casas e teto de 100%", () => {
    // Exemplo da regra aprovada: 40,00 + 35,50 m² de 174,87 m².
    expect(avancoCalculado({ base: 0, acumulada: 40, prevista: 174.87, quantidade: 35.5 })).toBe(43.17);
    expect(avancoCalculado({ base: 0, acumulada: 0, prevista: 174.87, quantidade: 40 })).toBe(22.87);
    expect(avancoCalculado({ base: 0, acumulada: 170, prevista: 174.87, quantidade: 4.87 })).toBe(100);
    expect(avancoCalculado({ base: 0, acumulada: 174.87, prevista: 174.87, quantidade: 50 })).toBe(100); // teto
    // Avanço antigo digitado é o ponto de partida: as quantidades novas somam sobre ele.
    expect(avancoCalculado({ base: 30, acumulada: 0, prevista: 200, quantidade: 50 })).toBe(55);
    expect(avancoCalculado({ base: 30, acumulada: 50, prevista: 200 })).toBe(55);
  });

  it("saldo da atividade e recusa da quantidade que passa do previsto", () => {
    expect(saldoDaAtividade({ base: 0, acumulada: 75.5, prevista: 174.87 })).toBe(99.37);
    expect(saldoDaAtividade({ base: 30, acumulada: 50, prevista: 200 })).toBe(90); // 70% de 200 menos o que já entrou
    expect(saldoDaAtividade({ base: 100, acumulada: 0, prevista: 200 })).toBe(0);
    expect(cabeNoSaldo({ base: 0, acumulada: 75.5, prevista: 174.87 }, 99.37)).toBe(true);
    expect(cabeNoSaldo({ base: 0, acumulada: 75.5, prevista: 174.87 }, 99.5)).toBe(false);
    expect(cabeNoSaldo({ base: 30, acumulada: 50, prevista: 200 }, 90)).toBe(true);
    expect(cabeNoSaldo({ base: 30, acumulada: 50, prevista: 200 }, 90.1)).toBe(false);
  });

  it("a etiqueta da atividade segue o último avanço que vale", () => {
    expect(modoDoAvanco(null, true)).toBe("calculado"); // com item, vai receber quantidade
    expect(modoDoAvanco(null, false)).toBe("informado");
    expect(modoDoAvanco({ calculado: true, origem: "diario" }, true)).toBe("calculado");
    expect(modoDoAvanco({ calculado: false, origem: "diario" }, true)).toBe("informado"); // percentual antigo ou ajuste
    expect(modoDoAvanco({ calculado: false, origem: "manual" }, true)).toBe("informado");
    expect(modoDoAvanco({ calculado: false, origem: "medicao" }, true)).toBe("medicao");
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
let obraId: string, cronoId: string, alvenariaId: string, chapiscoId: string, canteiroId: string, diarioDoDomingo: string;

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
    // Atividade sem item do contrato: continua com o percentual informado à mão.
    await adicionarAtividade(eng, cronoId, { codigo: "9", nome: "Limpeza final do canteiro", duracao: 5 });
    await gravarLinhaBase(eng, cronoId);
    await mudarSituacao(eng, obraId, "em_execucao", "OS 001/2026");
    const crono = await obterCronograma(eng, cronoId);
    const k = await obterContrato(gestor, contratoId);
    alvenariaId = crono.atividades.find((x) => x.itemServicoId === k.itens[0].id)!.id;
    chapiscoId = crono.atividades.find((x) => x.itemServicoId === k.itens[1].id)!.id;
    canteiroId = crono.atividades.find((x) => x.codigo === "9")!.id;
  });
  afterAll(fecharPool);

  const atividadeDe = async (atividadeId: string) => (await obterCronograma(eng, cronoId)).atividades.find((x) => x.id === atividadeId)!;
  const avancoAtual = async (atividadeId: string) => (await atividadeDe(atividadeId)).avancoAtual;
  const avancos = (atividadeId: string) => consulta(
    `select to_char(data, 'YYYY-MM-DD') as data, percentual::float8 as p, calculado, recuo, quantidade_acumulada::float8 as acumulada, quantidade_prevista::float8 as prevista
       from avanco where atividade_id = $1 order by data, criado_em`, [atividadeId]);

  it("registra a semana só com a quantidade: o avanço é calculado ao assinar o diário", async () => {
    expect((await atividadeDe(alvenariaId)).modo).toBe("calculado"); // com item, sem avanço ainda
    const r = await registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-09", quantidade: "5" });
    expect(r).toMatchObject({ data: "2026-11-13", percentual: 25, calculado: true, anterior: 0, substituiu: false });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.situacao).toBe("rascunho");
    expect(d.servicos).toHaveLength(1);
    // O diário guarda a quantidade; o percentual não é digitado.
    expect(d.servicos[0]).toMatchObject({ atividadeId: alvenariaId, avancoPct: null, quantidade: 5, unidade: "M2", justificativa: null, ajuste: false });
    // É o mesmo cadastro do diário: nenhum avanço entra no cronograma antes da assinatura.
    expect(await avancoAtual(alvenariaId)).toBe(0);
    await assinarDiario(eng, r.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(25);
    expect(await avancos(alvenariaId)).toEqual([{ data: "2026-11-13", p: 25, calculado: true, recuo: false, acumulada: 5, prevista: 20 }]);
    const at = await atividadeDe(alvenariaId);
    expect(at.modo).toBe("calculado");
    expect(at.avancos.at(-1)).toMatchObject({ calculado: true, quantidadeAcumulada: 5, quantidadePrevista: 20 });
    // Medição e pagamento não são tocados.
    expect(await consulta("select 1 from medicao m join contrato k on k.id = m.contrato_id where k.obra_id = $1", [obraId])).toHaveLength(0);
  });

  it("atividade com item não aceita percentual digitado nem quantidade acima do saldo", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-16" };
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "5", percentual: "40" })).rejects.toThrow(/informe a quantidade executada/);
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, percentual: "40", justificativa: "Percentual estimado em campo." })).rejects.toThrow(/informe a quantidade executada/);
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "15,5" })).rejects.toThrow(/passa do previsto.*Ainda cabem 15,00 m² de 20,00 m²/);
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "0" })).rejects.toThrow(/maior que zero/);
    // A recusa não deixou serviço no diário.
    expect(await consulta("select 1 from diario_servico s join diario x on x.id = s.diario_id where x.obra_id = $1 and x.data > '2026-11-13'", [obraId])).toHaveLength(0);
    // Duas abas enviam o mesmo lançamento para um diário já aberto.
    const aberto = await abrirDiario(campo, obraId, "2026-11-19");
    const concorrentes = await comContexto({ usuarioId: campo.id, orgaoId: orgao }, async (c) => {
      await c.query("select id from diario where id = $1 for update", [aberto]);
      const respostas = Promise.allSettled([1, 2].map(() => registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "5" })));
      // Simula um diário ocupado enquanto as duas requisições chegam.
      await new Promise(resolve => setTimeout(resolve, 500));
      return { respostas };
    });
    const envios = await concorrentes.respostas;
    const aceitos = envios.filter(e => e.status === "fulfilled");
    expect(aceitos).toHaveLength(1);
    expect(envios.find(e => e.status === "rejected")?.reason.message).toMatch(/já tem registro nesta semana/);
    const r = aceitos[0].value;
    expect((await obterDiario(eng, r.diarioId)).servicos).toHaveLength(1);
    // A resposta se perdeu e o cliente repetiu o envio após a gravação.
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "5" })).rejects.toThrow(/já tem registro nesta semana/);
    expect(r).toMatchObject({ percentual: 50, calculado: true, anterior: 25 });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.servicos[0]).toMatchObject({ avancoPct: null, quantidade: 5 });
    // O saldo conta o que já está lançado no mesmo diário.
    await expect(adicionarLinha(campo, r.diarioId, { tipo: "servico", descricao: "", atividadeId: alvenariaId, quantidade: 10.5 })).rejects.toThrow(/Ainda cabem 10,00 m²/);
    await expect(adicionarLinha(campo, r.diarioId, { tipo: "servico", descricao: "", atividadeId: alvenariaId, avancoPct: 60 })).rejects.toThrow(/informe a quantidade executada/);
  });

  it("semana já registrada só muda com justificativa, e o que foi substituído fica escrito", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-18", quantidade: "6" };
    await expect(registrarAvancoSemanal(campo, obraId, dados)).rejects.toThrow(/já tem registro nesta semana/);
    const r = await registrarAvancoSemanal(campo, obraId, { ...dados, justificativa: "Quantidade conferida em campo com o fiscal." });
    expect(r).toMatchObject({ percentual: 55, calculado: true, substituiu: true });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.servicos).toHaveLength(1);
    expect(d.servicos[0].quantidade).toBe(6);
    expect(d.servicos[0].justificativa).toBe("Substitui o registro anterior desta semana (5 m²). Quantidade conferida em campo com o fiscal.");
    await assinarDiario(eng, r.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(55);
    expect((await avancos(alvenariaId)).at(-1)).toMatchObject({ p: 55, calculado: true, acumulada: 11, prevista: 20 });
    // Com o diário assinado, a mudança só cabe em dia posterior da mesma semana, e os dois registros ficam no histórico.
    const outro = await registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "1", justificativa: "Fiada de respaldo concluída depois da assinatura." });
    expect(outro.diarioId).not.toBe(r.diarioId);
    expect(outro).toMatchObject({ anterior: 55, percentual: 60, substituiu: false, data: "2026-11-22" });
    expect(outro.data > r.data).toBe(true);
    diarioDoDomingo = outro.diarioId;
  });

  it("ajuste do avanço: só direção ou fiscal, com justificativa, e a atividade volta a Informado", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-23", percentual: "45", ajuste: true };
    const motivo = "Demolição do trecho 2 por desaprumo.";
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, justificativa: motivo })).rejects.toThrow(/direção ou pelo fiscal/);
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, justificativa: motivo })).rejects.toThrow(SemPermissao);
    await expect(registrarAvancoSemanal(eng, obraId, { ...dados, justificativa: motivo })).rejects.toThrow(SemPermissao);
    await expect(registrarAvancoSemanal(fiscal, obraId, dados)).rejects.toThrow(/justificativa do ajuste/);
    await expect(registrarAvancoSemanal(fiscal, obraId, { ...dados, percentual: "55", justificativa: motivo })).rejects.toThrow(/já é 55%/);
    await expect(registrarAvancoSemanal(fiscal, obraId, { ...dados, quantidade: "2", justificativa: motivo })).rejects.toThrow(/só o percentual/);
    const r = await registrarAvancoSemanal(fiscal, obraId, { ...dados, justificativa: motivo });
    expect(r).toMatchObject({ percentual: 45, calculado: false, anterior: 55 });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.servicos[0]).toMatchObject({ avancoPct: 45, quantidade: null, ajuste: true, justificativa: motivo });
    // No diário do ajuste a atividade não recebe quantidade.
    await expect(adicionarLinha(campo, r.diarioId, { tipo: "servico", descricao: "", atividadeId: alvenariaId, quantidade: 1 })).rejects.toThrow(/ajuste do avanço neste diário/);
    await assinarDiario(eng, r.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(45);
    const ultimo = (await avancos(alvenariaId)).at(-1)!;
    expect(ultimo).toMatchObject({ data: r.data, p: 45, calculado: false, recuo: true });
    const hist = await consulta("select justificativa from avanco where atividade_id = $1 and data = $2", [alvenariaId, r.data]);
    expect(hist[0].justificativa).toContain("Demolição do trecho 2");
    expect((await atividadeDe(alvenariaId)).modo).toBe("informado");
    // Diário mais antigo assinado depois do ajuste: a quantidade dele não passa por cima do valor ajustado.
    await assinarDiario(eng, diarioDoDomingo);
    expect(await avancoAtual(alvenariaId)).toBe(45);
    // A próxima quantidade soma sobre o ajuste e a atividade volta a Calculado.
    const depois = await registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-30", quantidade: "2" });
    expect(depois).toMatchObject({ anterior: 45, percentual: 55, calculado: true });
    // Sobre 45% informados cabem 55% de 20 m²: 11 m², menos os 2 deste diário.
    await expect(adicionarLinha(campo, depois.diarioId, { tipo: "servico", descricao: "", atividadeId: alvenariaId, quantidade: 9.5 })).rejects.toThrow(/Ainda cabem 9,00 m²/);
    await assinarDiario(eng, depois.diarioId);
    expect(await avancoAtual(alvenariaId)).toBe(55);
    expect((await avancos(alvenariaId)).at(-1)).toMatchObject({ p: 55, calculado: true, recuo: false, acumulada: 2, prevista: 20 });
    expect((await atividadeDe(alvenariaId)).modo).toBe("calculado");
  });

  it("atividade sem item do contrato continua com o percentual informado, sempre com justificativa", async () => {
    const dados = { cronogramaId: cronoId, atividadeId: canteiroId, semana: "2026-11-09" };
    expect((await atividadeDe(canteiroId)).modo).toBe("informado");
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, quantidade: "3" })).rejects.toThrow(/não tem item do contrato/);
    await expect(registrarAvancoSemanal(campo, obraId, { ...dados, percentual: "30" })).rejects.toThrow(/informe a justificativa do avanço/);
    await expect(registrarAvancoSemanal(fiscal, obraId, { ...dados, percentual: "30", ajuste: true, justificativa: "Ajuste em atividade sem item." })).rejects.toThrow(/atividade com item do contrato/);
    const r = await registrarAvancoSemanal(campo, obraId, { ...dados, percentual: "30", justificativa: "Entulho do trecho 1 retirado." });
    expect(r).toMatchObject({ percentual: 30, calculado: false, anterior: 0 });
    const d = await obterDiario(eng, r.diarioId);
    expect(d.servicos.find((x) => x.atividadeId === canteiroId)).toMatchObject({ avancoPct: 30, quantidade: null, unidade: null, ajuste: false });
    await assinarDiario(eng, r.diarioId);
    const at = await atividadeDe(canteiroId);
    expect(at.avancoAtual).toBe(30);
    expect(at.modo).toBe("informado");
    expect((await avancos(canteiroId)).at(-1)).toMatchObject({ p: 30, calculado: false, acumulada: null, prevista: null });
  });

  it("diários assinados fora de ordem chegam ao mesmo avanço", async () => {
    // Chapisco: 40 m². Lança 8 m² em 18/11 e 4 m² em 17/11, e assina primeiro o mais novo.
    const novo = await abrirDiario(campo, obraId, "2026-11-18");
    const antigo = await abrirDiario(campo, obraId, "2026-11-17");
    await adicionarLinha(campo, novo, { tipo: "servico", descricao: "", atividadeId: chapiscoId, quantidade: 8 });
    await adicionarLinha(campo, antigo, { tipo: "servico", descricao: "", atividadeId: chapiscoId, quantidade: 4 });
    await assinarDiario(eng, novo);
    expect(await avancoAtual(chapiscoId)).toBe(20);
    await assinarDiario(eng, antigo);
    expect(await avancoAtual(chapiscoId)).toBe(30);
    const linhas = await avancos(chapiscoId);
    expect(linhas.find((x) => x.data === "2026-11-17")).toMatchObject({ p: 10, acumulada: 4 });
    // O dia 18 foi recalculado com a quantidade do dia 17.
    expect(linhas.filter((x) => x.data === "2026-11-18").at(-1)).toMatchObject({ p: 30, acumulada: 12, calculado: true });
    expect(linhas.every((x) => !x.recuo)).toBe(true);
  });

  it("recusa semana futura, perfil que não lança diário e atividade de outro cronograma", async () => {
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2099-01-05", quantidade: "1" })).rejects.toThrow(/futura/);
    await expect(registrarAvancoSemanal(financeiro, obraId, { cronogramaId: cronoId, atividadeId: alvenariaId, semana: "2026-11-23", quantidade: "1" })).rejects.toThrow(SemPermissao);
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: cronoId, semana: "2026-11-23", quantidade: "1" })).rejects.toThrow(/Atividade não encontrada/);
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: chapiscoId, semana: "2026-11-23" })).rejects.toThrow(/Informe a quantidade executada/);
    await expect(registrarAvancoSemanal(campo, obraId, { cronogramaId: cronoId, atividadeId: canteiroId, semana: "2026-11-23" })).rejects.toThrow(/Informe o executado acumulado/);
  });

  it("guarda a evidência com o registro e só mostra a quem consulta o diário", async () => {
    const r = await registrarAvancoSemanal(campo, obraId, {
      cronogramaId: cronoId, atividadeId: chapiscoId, semana: "2026-11-23", quantidade: "10", descricao: "Chapisco da face externa do trecho 1.",
      local: "Trecho 1", anexos: [{ nome: "boletim-semana.pdf", conteudo: pdf }],
    });
    expect(r).toMatchObject({ percentual: 55, calculado: true, anterior: 30 }); // 12 m² assinados + 10 m² de 40 m²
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
    expect(alvenaria.modo).toBe("calculado");
    const meus = a.registros.filter((x) => x.atividadeId === alvenariaId);
    expect(meus).toHaveLength(1);
    expect(meus[0]).toMatchObject({ quantidade: 5, avancoPct: null, ajuste: false, assinado: true, data: "2026-11-13" });
    expect(a.linhas.find((l) => l.id === canteiroId)!.modo).toBe("informado");
    expect(a.modos.calculado + a.modos.informado + a.modos.medicao).toBe(a.linhas.filter((l) => !l.marco).length);
    expect(a.modos.informado).toBeGreaterThanOrEqual(1);
    expect(a.podeAjustar).toBe(false); // engenheiro não ajusta
    const opcao = a.opcoes.find((o) => o.id === alvenariaId)!;
    expect(opcao).toMatchObject({ anterior: 25, unidade: "M2", prevista: 20, registrada: true, dia: "2026-11-15" }); // depois do diário assinado em 13/11
    expect(a.linhas.find((l) => l.marco && l.codigo === "M1")).toMatchObject({ planejado: 100, real: 100, status: "no_prazo" });
    // Perfil que não lança diário consulta, sem poder registrar.
    const visto = await acompanhamentoDaSemana(financeiro, c, s);
    expect(visto.podeRegistrar).toBe(false);
    expect(visto.registros).toHaveLength(0); // financeiro não consulta o diário
    expect(a.diaDoRegistro).toBe("2026-11-11"); // sexta 13 e quinta 12 já assinadas
  });
});
