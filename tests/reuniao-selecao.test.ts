import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { fecharPool, pool } from "../src/lib/db";
import { autorizarContratacao, iniciarContratacao, lancarProposta, obterContratacao } from "../src/servicos/contratacoes";
import { salvarEmpresa } from "../src/servicos/contratos";
import { cadastrarFornecedor, fornecedorDaSessao } from "../src/servicos/fornecedores";
import { criarObra, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { buscarComposicoes } from "../src/servicos/precos";
import {
  cancelarReuniao, concluirReuniao, diaDaSemana, marcarReuniao, mensagemDaReuniao, ReuniaoInvalida, reunioesDaContratacao, reunioesDoFornecedor, validarReuniao,
} from "../src/servicos/reuniao-selecao";
import { tarefasDaObra } from "../src/servicos/tarefas-obra";
import { cnpjDeTeste, dadosObra, novoOrgao, novoUsuario, CADASTRO_FORNECEDOR } from "./apoio";

// O cadastro de fornecedor vale para o sistema todo: cada rodada usa CNPJ próprio.
const CNPJ_ALFA = cnpjDeTeste((Date.now() % 4_000_000) * 2 + 1);
const CNPJ_BETA = cnpjDeTeste((Date.now() % 4_000_000) * 2 + 2);

let eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, outro: Ator;
let nd: string, alfa: string, beta: string;

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const { gravarCargaSinapi } = await import("../src/servicos/importador-sinapi");
    const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
    nd = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  const orgao = await novoOrgao("Prefeitura da Reunião");
  eng = await novoUsuario(orgao, "engenheiro");
  direcao = await novoUsuario(orgao, "direcao");
  gestor = await novoUsuario(orgao, "gestor_contrato");
  fiscal = await novoUsuario(orgao, "fiscal");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  alfa = await salvarEmpresa(direcao, { razaoSocial: "Alfa Construções Ltda", cnpj: CNPJ_ALFA, tipo: "contratada", email: "contato@construtora.exemplo", telefone: "(22) 99876-5432" });
  beta = await salvarEmpresa(direcao, { razaoSocial: "Beta Engenharia Ltda", cnpj: CNPJ_BETA, tipo: "contratada", email: "obras@construtora.exemplo" });
});
afterAll(fecharPool);

/** Seleção com duas propostas; a Beta (maior desconto) fica em primeiro. */
async function selecao() {
  const obraId = await criarObra(eng, dadosObra());
  await vincular(direcao, obraId, gestor.id, "gestor_contrato");
  await vincular(direcao, obraId, fiscal.id, "fiscal");
  const orc = await criarOrcamento(eng, { obraId, nome: "Muro", tabelaId: nd });
  const etapa = await adicionarEtapa(eng, orc, "Alvenaria");
  await adicionarComposicao(eng, orc, (await buscarComposicoes(eng, { tabelaId: nd, busca: "alvenaria" }))[0].id, { etapaId: etapa, quantidade: "20" });
  await salvarDadosGerais(eng, orc, { ...(await obterOrcamento(eng, orc)), responsavelTecnico: "Eng. Teste" });
  await salvarCronograma(eng, orc, { periodos: 1, unidadePeriodo: "mes", percentuais: { [etapa]: { 1: "100" } } });
  await aprovarOrcamento(eng, orc);
  const id = await iniciarContratacao(eng, orc, "selecao");
  const pAlfa = await lancarProposta(eng, id, { empresaId: alfa, desconto: "5", prazoDias: 90, recebidaEm: "2026-11-10" });
  const pBeta = await lancarProposta(eng, id, { empresaId: beta, desconto: "12,5", prazoDias: 120, recebidaEm: "2026-11-11" });
  return { obraId, orc, id, pAlfa, pBeta };
}

const AMANHA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 3 * 86400000));
const reuniao = (extra: Record<string, unknown> = {}) => ({ data: AMANHA, hora: "14:30", local: "Sala de reuniões da Secretaria de Obras", link: "", observacao: "Cronograma e mobilização", ...extra });

describe("dados e mensagem da reunião", () => {
  it("exige data que não passou, hora válida e local ou link", () => {
    expect(validarReuniao({ data: "2026-12-10", hora: "09:00", local: "Sala 2" }, "2026-12-07")).toEqual({});
    expect(validarReuniao({ data: "2026-12-10", hora: "09:00", link: "https://meet.exemplo/abc" }, "2026-12-07")).toEqual({});
    expect(validarReuniao({ data: "2026-12-06", hora: "09:00", local: "Sala 2" }, "2026-12-07").data).toMatch(/passado/);
    expect(validarReuniao({ data: "", hora: "25:00", local: "" }, "2026-12-07")).toMatchObject({ data: expect.any(String), hora: expect.any(String), local: expect.stringMatching(/local ou o link/) });
    expect(validarReuniao({ data: "2026-12-10", hora: "09:00", link: "http://sem-https.exemplo" }, "2026-12-07").link).toMatch(/https/);
  });

  it("monta a mensagem com quem convida, o objeto, a data por extenso e o local", () => {
    expect(diaDaSemana("2026-12-10")).toBe("quinta-feira");
    const m = mensagemDaReuniao({ orgao: "Prefeitura Teste", empresa: "Beta Engenharia Ltda", objeto: "Construção do muro", obra: "Escola Central", data: "2026-12-10", hora: "14:30", local: "Sala 2", link: "https://meet.exemplo/abc", observacao: "Cronograma" });
    expect(m.assunto).toBe("Reunião sobre Construção do muro: 10/12/2026 às 14:30");
    for (const trecho of ["Prefeitura Teste convida Beta Engenharia Ltda", "10/12/2026 (quinta-feira), às 14:30", "Local: Sala 2", "Link: https://meet.exemplo/abc", "Pauta: Cronograma"]) expect(m.texto).toContain(trecho);
    const c = mensagemDaReuniao({ orgao: "Prefeitura Teste", empresa: "Beta", objeto: "Construção do muro", obra: "Escola Central", data: "2026-12-10", hora: "14:30", local: "Sala 2", link: null, cancelada: true });
    expect(c.assunto).toMatch(/cancelada/);
  });
});

describe("reunião com o fornecedor selecionado", () => {
  it("só é marcada depois do resultado autorizado, com quem foi selecionado e por quem conduz a contratação", async () => {
    const { id, pAlfa, pBeta } = await selecao();
    await expect(marcarReuniao(eng, id, pBeta, reuniao())).rejects.toThrow(/depois que o resultado é autorizado/);
    await autorizarContratacao(gestor, id);
    expect((await obterContratacao(eng, id)).vencedora?.id).toBe(pBeta);
    await expect(marcarReuniao(eng, id, pAlfa, reuniao())).rejects.toThrow(/fornecedor selecionado/);
    await expect(marcarReuniao(fiscal, id, pBeta, reuniao())).rejects.toThrow();
    await expect(marcarReuniao(outro, id, pBeta, reuniao())).rejects.toThrow(/não encontrado/);
    await expect(marcarReuniao(eng, id, pBeta, reuniao({ local: "", link: "" }))).rejects.toBeInstanceOf(ReuniaoInvalida);
    expect(await reunioesDaContratacao(eng, id)).toEqual([]);
  });

  it("aparece para o órgão com a mensagem pronta, nas pendências da obra e na área do fornecedor", async () => {
    const { obraId, orc, id, pBeta } = await selecao();
    await autorizarContratacao(gestor, id);
    const r = await marcarReuniao(eng, id, pBeta, reuniao());
    // Sem envio automático ligado, quem envia é a equipe.
    expect(r).toMatchObject({ remarcada: false, email: "manual" });

    const [vista] = await reunioesDaContratacao(direcao, id);
    expect(vista).toMatchObject({ id: r.id, empresaId: beta, situacao: "marcada", data: AMANHA, hora: "14:30", local: "Sala de reuniões da Secretaria de Obras", avisoEmail: null, empresaEmail: "obras@construtora.exemplo" });
    expect(vista.mensagem.texto).toContain("Prefeitura da Reunião convida Beta Engenharia Ltda");
    expect(vista.mensagem.texto).toContain("às 14:30");
    expect(vista.mensagem.texto).toContain("Pauta: Cronograma e mobilização");
    expect(await reunioesDaContratacao(outro, id)).toEqual([]);

    const pendencia = (await tarefasDaObra(eng, obraId)).todas.find((t) => t.chave === `reuniao:${r.id}`)!;
    expect(pendencia).toMatchObject({ titulo: "Realizar reunião com Beta Engenharia Ltda", href: `/orcamentos/${orc}/contratacao#reuniao`, prazo: AMANHA, minha: true });
    expect((await tarefasDaObra(fiscal, obraId)).todas.find((t) => t.chave === `reuniao:${r.id}`)?.minha).toBe(false);

    // Área do fornecedor: a conta da Beta vê; a de outra empresa, não.
    const conta = async (cnpj: string, n: number, email: string) => {
      const s = await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, documento: cnpj, razaoSocial: `Construtora ${n}`, nome: "Rui Propostas", email, senha: "Forn@123", uf: "RJ" }, `10.8.0.${n}`);
      return (await fornecedorDaSessao(s.token))!;
    };
    const fBeta = await conta(CNPJ_BETA, 1, `rui.${Date.now()}@construtora.exemplo`);
    const fAlfa = await conta(CNPJ_ALFA, 2, `ana.${Date.now()}@construtora.exemplo`);
    const [naArea] = await reunioesDoFornecedor(fBeta);
    expect(naArea).toMatchObject({ id: r.id, orgao: "Prefeitura da Reunião", situacao: "marcada", data: AMANHA, hora: "14:30", local: "Sala de reuniões da Secretaria de Obras" });
    expect(Object.keys(naArea)).not.toContain("email");
    expect(await reunioesDoFornecedor(fAlfa)).toEqual([]);

    // Remarcar altera a mesma reunião; não abre uma segunda.
    const nova = await marcarReuniao(gestor, id, pBeta, reuniao({ hora: "16:00", local: "", link: "https://meet.exemplo/muro" }));
    expect(nova).toMatchObject({ id: r.id, remarcada: true });
    const depois = await reunioesDaContratacao(eng, id);
    expect(depois).toHaveLength(1);
    expect(depois[0]).toMatchObject({ hora: "16:00", local: null, link: "https://meet.exemplo/muro" });
    expect((await reunioesDoFornecedor(fBeta))[0]).toMatchObject({ hora: "16:00", link: "https://meet.exemplo/muro" });

    // Realizada: sai das pendências e fica no histórico; não reabre.
    await expect(concluirReuniao(fiscal, r.id)).rejects.toThrow();
    await concluirReuniao(eng, r.id);
    expect((await tarefasDaObra(eng, obraId)).todas.some((t) => t.chave.startsWith("reuniao:"))).toBe(false);
    await expect(concluirReuniao(eng, r.id)).rejects.toThrow(/já foi encerrada/);
    await expect(cancelarReuniao(eng, r.id, "Mudança de agenda")).rejects.toThrow(/já foi encerrada/);
    expect((await reunioesDoFornecedor(fBeta))[0].situacao).toBe("realizada");

    // Uma nova reunião pode ser marcada depois; cancelar exige motivo e aparece para o fornecedor.
    const outra = await marcarReuniao(eng, id, pBeta, reuniao());
    expect(outra.id).not.toBe(r.id);
    await expect(cancelarReuniao(eng, outra.id, "")).rejects.toThrow(/motivo/);
    await cancelarReuniao(eng, outra.id, "Mudança de agenda do órgão");
    const historico = await reunioesDaContratacao(eng, id);
    expect(historico.map((x) => x.situacao).sort()).toEqual(["cancelada", "realizada"]);
    expect((await reunioesDoFornecedor(fBeta)).find((x) => x.id === outra.id)).toMatchObject({ situacao: "cancelada", motivoCancelamento: "Mudança de agenda do órgão" });
    expect((await tarefasDaObra(eng, obraId)).todas.some((t) => t.chave.startsWith("reuniao:"))).toBe(false);
  });
});
