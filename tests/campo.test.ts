import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import {
  hoje,
  abrirDiario, adicionarLinha, assinarDiario, complementarDiario, enviarFoto, excluirFoto, lerFoto, obterDiario, pendentesPorMes, periodoSemDiario, relatorioDiario, removerLinha,
  repetirAnterior, resumoDiarios, salvarDiario, vistarDiario,
} from "../src/servicos/campo";
import { assinarContrato, criarContrato, obterContrato, salvarEmpresa } from "../src/servicos/contratos";
import { criarCronograma, gravarLinhaBase, novaVersaoCronograma, obterCronograma, registrarAvanco } from "../src/servicos/cronogramas";
import { criarMedicao, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { adicionarComposicao, adicionarEtapa, aprovarOrcamento, criarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "../src/servicos/orcamentos";
import { SemPermissao } from "../src/servicos/permissoes";
import { buscarComposicoes } from "../src/servicos/precos";
import { abrirNc, cancelarNc, corrigirNc, obterNc, painelQualidade, registrarEnsaio, registrarInspecao, verificarNc, MODELOS } from "../src/servicos/qualidade";
import { encerrarOcorrencia, painelSeguranca, registrarEpi, registrarOcorrencia } from "../src/servicos/seguranca";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

let orgao: string, eng: Ator, direcao: Ator, gestor: Ator, fiscal: Ator, financeiro: Ator, campo: Ator, outro: Ator;
let nd: string, empresaId: string;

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
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  empresaId = await salvarEmpresa(direcao, { razaoSocial: "Construtora Campo Ltda", cnpj: "11.444.777/0001-61", tipo: "contratada" });
});
afterAll(fecharPool);

const consulta = (sql: string, p: unknown[]) => comContexto({ usuarioId: null, orgaoId: orgao }, async (c) => (await c.query(sql, p)).rows);

let seq = 0;
/** Obra em execução com contrato vigente e cronograma em linha de base. */
async function obraEmExecucao() {
  const obraId = await criarObra(eng, dadosObra({ ordemServicoNumero: "OS 001/2026", ordemServicoData: "2026-11-02", artNumero: "RJ2026000123" }));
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
    orcamentoId: orc, empresaId, numero: `CP-${Date.now()}-${++seq}`, objeto: "Muro", regime: "preco_unitario", natureza: "obra_nova",
    dataAssinatura: "2026-11-02", dataOrdemServico: "2026-11-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", dataBase: "2026-10-01",
    gestorId: gestor.id, fiscalId: fiscal.id,
  });
  await assinarContrato(gestor, contratoId);
  const cronoId = await criarCronograma(eng, contratoId, { inicio: "2026-11-02" });
  await gravarLinhaBase(eng, cronoId);
  await mudarSituacao(eng, obraId, "em_execucao", "OS 001/2026");
  const crono = await obterCronograma(eng, cronoId);
  const k = await obterContrato(gestor, contratoId);
  return { obraId, contratoId, cronoId, k, atividade: crono.atividades.find((x) => x.itemServicoId === k.itens[0].id)!, alvenaria: k.itens[0] };
}

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
const foto = (obraId: string, alvo: Record<string, string>, momento?: "antes" | "depois") => ({
  obraId, alvo, momento, legenda: "Frente de serviço", tiradaEm: "2026-11-10T10:00:00-03:00", latitude: -22.9, longitude: -43.2,
  mime: "image/jpeg", largura: 1600, altura: 1200, conteudo: jpeg, miniatura: jpeg,
});

describe("diário de obra", () => {
  it("avanço informado antes é o ponto de partida: as quantidades novas somam sobre ele", async () => {
    const { obraId, atividade, cronoId } = await obraEmExecucao();
    const ler = async (c = cronoId) => (await obterCronograma(eng, c)).atividades.find((x) => x.codigo === atividade.codigo)!;
    // Percentual lançado à mão no cronograma, como era antes: a atividade aparece como Informado.
    await registrarAvanco(eng, cronoId, atividade.id, { data: "2026-11-05", percentual: "30", justificativa: "Levantamento em campo antes do diário." });
    expect(await ler()).toMatchObject({ avancoAtual: 30, modo: "informado" });
    const id = await abrirDiario(campo, obraId, "2026-11-10");
    const no = (await obterDiario(campo, id)).atividades.find((x) => x.id === atividade.id)!;
    expect(no).toMatchObject({ avanco: 30, base: 30, acumulada: 0, prevista: 20, modo: "informado" });
    // Sobre 30% informados cabem 70% de 20 m²: 14 m².
    await expect(adicionarLinha(campo, id, { tipo: "servico", descricao: "", atividadeId: atividade.id, quantidade: 14.5 })).rejects.toThrow(/Ainda cabem 14,00 m² de 20,00 m²/);
    await adicionarLinha(campo, id, { tipo: "servico", descricao: "", atividadeId: atividade.id, quantidade: 5 });
    await assinarDiario(eng, id);
    const depois = await ler();
    expect(depois).toMatchObject({ avancoAtual: 55, modo: "calculado" });
    expect(depois.avancos.map((v) => [v.percentual, v.calculado])).toEqual([[30, false], [55, true]]);
    expect(depois.avancos.at(-1)).toMatchObject({ quantidadeAcumulada: 5, quantidadePrevista: 20 });

    // Nova linha de base: o avanço acompanha a atividade e vale como ponto de partida das próximas quantidades.
    const v2 = await novaVersaoCronograma(eng, cronoId, "Replanejamento do trecho 2.");
    await gravarLinhaBase(eng, v2);
    const nova = await ler(v2);
    expect(nova.id).not.toBe(atividade.id);
    expect(nova).toMatchObject({ avancoAtual: 55, modo: "calculado" });
    const id2 = await abrirDiario(campo, obraId, "2026-11-12");
    expect((await obterDiario(campo, id2)).atividades.find((x) => x.id === nova.id)).toMatchObject({ avanco: 55, base: 55, acumulada: 0 });
    await expect(adicionarLinha(campo, id2, { tipo: "servico", descricao: "", atividadeId: nova.id, quantidade: 9.5 })).rejects.toThrow(/Ainda cabem 9,00 m²/);
    await adicionarLinha(campo, id2, { tipo: "servico", descricao: "", atividadeId: nova.id, quantidade: 4 });
    await assinarDiario(eng, id2);
    expect(await ler(v2)).toMatchObject({ avancoAtual: 75, modo: "calculado" });
    // Nada do diário chega à medição.
    expect(await consulta("select 1 from medicao m join contrato k on k.id = m.contrato_id where k.obra_id = $1", [obraId])).toHaveLength(0);
  });

  it("lança o dia, assina, lança o avanço e congela", async () => {
    const { obraId, atividade, cronoId: cronogramaDaObra } = await obraEmExecucao();
    await expect(abrirDiario(campo, obraId, "2099-01-01")).rejects.toThrow(/futura/);
    const id = await abrirDiario(campo, obraId, "2026-11-10");
    expect(await abrirDiario(campo, obraId, "2026-11-10")).toBe(id);
    await salvarDiario(campo, id, { climaManha: "bom", climaTarde: "chuva_forte", condicao: "parcial", relato: "Elevação da alvenaria no trecho 1." });
    await adicionarLinha(campo, id, { tipo: "efetivo", funcao: "Pedreiro", empresa: "Construtora Campo", quantidade: 3 });
    await adicionarLinha(campo, id, { tipo: "efetivo", funcao: "pedreiro", empresa: "Construtora Campo", quantidade: 1 });
    await adicionarLinha(campo, id, { tipo: "efetivo", funcao: "Servente", empresa: "Construtora Campo", quantidade: 4 });
    await adicionarLinha(campo, id, { tipo: "equipamento", descricao: "Betoneira 400 L", quantidade: 1, horas: 6 });
    // Atividade com item do contrato (20 m²): entra a quantidade executada; o percentual não é digitado.
    await expect(adicionarLinha(campo, id, { tipo: "servico", descricao: "", atividadeId: atividade.id, avancoPct: 40 })).rejects.toThrow(/informe a quantidade executada/);
    await expect(adicionarLinha(campo, id, { tipo: "servico", descricao: "", atividadeId: atividade.id, quantidade: 20.5 })).rejects.toThrow(/passa do previsto.*Ainda cabem 20,00 m² de 20,00 m²/);
    await adicionarLinha(campo, id, { tipo: "servico", descricao: "", atividadeId: atividade.id, quantidade: 8 });
    await adicionarLinha(campo, id, { tipo: "ocorrencia", subtipo: "paralisacao", motivo: "chuva", horas: 3, descricao: "Chuva forte à tarde." });
    await expect(adicionarLinha(campo, id, { tipo: "ocorrencia", subtipo: "paralisacao", descricao: "x" })).rejects.toThrow(/motivo/);
    const fotoId = await enviarFoto(campo, foto(obraId, { diarioId: id }));

    let d = await obterDiario(campo, id);
    expect(d.totalEfetivo).toBe(8);
    expect(d.efetivo.find((e) => e.funcao === "Pedreiro")!.quantidade).toBe(4);
    expect(d.horasParadas).toBe(3);
    expect(d.servicos[0].descricao).toContain(atividade.nome);
    expect(d.servicos[0]).toMatchObject({ quantidade: 8, unidade: "M2", avancoPct: null, ajuste: false });
    expect(d.atividades.find((x) => x.id === atividade.id)).toMatchObject({ avanco: 0, prevista: 20, base: 0, acumulada: 0, modo: "calculado" });
    expect(d.fotos).toHaveLength(1);
    expect(d.podeAssinar).toBe(false);

    await expect(assinarDiario(campo, id)).rejects.toThrow(SemPermissao);
    await assinarDiario(eng, id);
    d = await obterDiario(eng, id);
    expect(d.situacao).toBe("assinado");
    expect(d.podeVisto).toBe(false);
    const crono = await consulta("select percentual::float8 as p, origem, calculado, quantidade_acumulada::float8 as acumulada, quantidade_prevista::float8 as prevista from avanco where atividade_id = $1", [atividade.id]);
    expect(crono).toEqual([{ p: 40, origem: "diario", calculado: true, acumulada: 8, prevista: 20 }]);

    await expect(salvarDiario(eng, id, { climaManha: "bom", climaTarde: "bom", condicao: "praticavel", relato: "Mudou" })).rejects.toThrow(/complemento/);
    await expect(adicionarLinha(campo, id, { tipo: "efetivo", funcao: "Pintor", quantidade: 1 })).rejects.toThrow(/complemento/);
    await expect(removerLinha(campo, id, "efetivo", d.efetivo[0].id)).rejects.toThrow(/complemento/);
    await expect(enviarFoto(campo, foto(obraId, { diarioId: id }))).rejects.toThrow(/assinado/);
    await expect(excluirFoto(campo, fotoId)).rejects.toThrow();

    await expect(vistarDiario(eng, id, null)).rejects.toThrow(SemPermissao);
    await vistarDiario(fiscal, id, "Conferido em campo.");
    await expect(vistarDiario(fiscal, id, null)).rejects.toThrow(/já foi dado/);
    await complementarDiario(fiscal, id, "Faltou registrar a visita da concessionária às 15 h.");
    d = await obterDiario(fiscal, id);
    expect(d.vistoPor).toBeTruthy();
    expect(d.complementos).toHaveLength(1);

    // Dia seguinte repete o efetivo. Valor menor que o calculado só entra como ajuste da direção ou do fiscal, com justificativa.
    const id2 = await abrirDiario(campo, obraId, "2026-11-11");
    expect(await repetirAnterior(campo, id2)).toBe(3);
    const ajuste = { tipo: "servico" as const, descricao: "", atividadeId: atividade.id, avancoPct: 30, ajuste: true };
    await expect(adicionarLinha(campo, id2, { ...ajuste, justificativa: "Retrabalho na concretagem do trecho 2." })).rejects.toThrow(SemPermissao);
    await expect(adicionarLinha(fiscal, id2, ajuste)).rejects.toThrow(/justificativa do ajuste/);
    await expect(adicionarLinha(fiscal, id2, { ...ajuste, justificativa: "curta" })).rejects.toThrow(/pelo menos 10 caracteres/);
    // Com justificativa, o ajuste entra no diário; só passa a valer no cronograma quando o diário é assinado.
    await adicionarLinha(fiscal, id2, { ...ajuste, justificativa: "Retrabalho na concretagem do trecho 2." });
    const comRecuo = await obterDiario(campo, id2);
    expect(comRecuo.servicos[0]).toMatchObject({ avancoPct: 30, quantidade: null, ajuste: true, justificativa: "Retrabalho na concretagem do trecho 2." });
    expect(comRecuo.atividades.find((x) => x.id === atividade.id)!.avanco).toBe(40);
    const antesDoRecuo = (await obterCronograma(eng, cronogramaDaObra)).atividades.find((x) => x.id === atividade.id)!;
    expect(antesDoRecuo.avancoAtual).toBe(40);
    expect(antesDoRecuo.modo).toBe("calculado");
    await assinarDiario(eng, id2);
    const depoisDoRecuo = await obterCronograma(eng, cronogramaDaObra);
    const recuada = depoisDoRecuo.atividades.find((x) => x.id === atividade.id)!;
    expect(recuada.avancoAtual).toBe(30);
    expect(recuada.modo).toBe("informado");
    expect(recuada.avancos.at(-1)).toMatchObject({ percentual: 30, recuo: true, origem: "diario", calculado: false });
    expect(recuada.avancos.at(-1)!.justificativa).toContain("Retrabalho na concretagem do trecho 2.");
    expect(recuada.avancos.map((v) => v.percentual)).toEqual([40, 30]); // o histórico guarda os dois registros
    // O banco continua recusando valor menor sem a marca de recuo justificado.
    await expect(comContexto({ usuarioId: eng.id, orgaoId: orgao }, (c) => c.query(
      "insert into avanco (orgao_id, atividade_id, data, percentual, origem, justificativa) values ($1,$2,$3,10,'manual','Teste sem marca de recuo')", [orgao, atividade.id, "2026-11-11"])))
      .rejects.toThrow(/não pode ser menor/);
    // Dali em diante o anterior é o valor recuado.
    expect((await obterDiario(campo, id2)).atividades.find((x) => x.id === atividade.id)!.avanco).toBe(30);

    const rel = await relatorioDiario(eng, obraId, "2026-11-01", "2026-11-15");
    expect(rel.diasComDiario).toBe(2);
    expect(rel.paradas).toEqual([{ motivo: "chuva", horas: 3, dias: 1 }]);
    expect(rel.homensDia).toBe(16);
    expect(rel.avancos[0]).toMatchObject({ de: 0, ate: 30 });
    expect(rel.diasUteisSemDiario).toContain("2026-11-03");

    const resumo = await resumoDiarios(eng, obraId, "2026-11");
    expect(resumo.dias).toHaveLength(2);
    expect(resumo.totalPendentes).toBeGreaterThan(5);
    // De onde vem o número: do início da obra até ontem, só dias úteis sem diário, e a soma dos meses bate com o total.
    expect(resumo.contadoDe).toBe(resumo.obra.inicio);
    expect(resumo.contadoAte < hoje()).toBe(true);
    expect(resumo.pendentesPorMes.reduce((t, m) => t + m.dias, 0)).toBe(resumo.totalPendentes);
    expect(resumo.pendentesPorMes.find((m) => m.mes === "2026-11")!.dias).toBe(resumo.pendentes.length);
    const comDiario = new Set(resumo.dias.map((d) => d.data));
    for (const d of resumo.pendentes) {
      const semana = new Date(`${d}T12:00:00Z`).getUTCDay();
      expect(semana !== 0 && semana !== 6, `${d} é dia de semana`).toBe(true);
      expect(d >= resumo.contadoDe! && d <= resumo.contadoAte, `${d} dentro do período`).toBe(true);
      expect(comDiario.has(d)).toBe(false);
    }
    // Todo dia de semana do mês, dentro do período, sem diário e sem feriado, está na lista.
    const feriados = new Set((await pool().query("select to_char(data, 'YYYY-MM-DD') as d from feriado")).rows.map((r) => r.d as string));
    const esperados: string[] = [];
    for (let dia = 1; dia <= 30; dia++) {
      const d = `2026-11-${String(dia).padStart(2, "0")}`;
      const semana = new Date(`${d}T12:00:00Z`).getUTCDay();
      if (semana !== 0 && semana !== 6 && !feriados.has(d) && !comDiario.has(d) && d >= resumo.contadoDe! && d <= resumo.contadoAte) esperados.push(d);
    }
    expect(resumo.pendentes).toEqual(esperados);
    expect(periodoSemDiario("2026-10-01", "2026-12-06")).toBe("Contados do início da obra (01/10/2026) até ontem (06/12/2026), sem fins de semana e feriados.");
    expect(pendentesPorMes(["2026-10-01", "2026-10-02", "2026-12-01"])).toEqual([{ mes: "2026-10", dias: 2 }, { mes: "2026-12", dias: 1 }]);
  });

  it("respeita perfil e órgão", async () => {
    const { obraId } = await obraEmExecucao();
    await expect(resumoDiarios(financeiro, obraId)).rejects.toThrow(SemPermissao);
    await expect(resumoDiarios(outro, obraId)).rejects.toThrow(/não encontrada/);
    const id = await abrirDiario(campo, obraId, "2026-11-12");
    const fotoId = await enviarFoto(campo, foto(obraId, { diarioId: id }));
    expect(await lerFoto(eng, fotoId, true)).toMatchObject({ mime: "image/jpeg" });
    expect(await lerFoto(outro, fotoId, false)).toBeNull();
    await excluirFoto(campo, fotoId);
    await expect(assinarDiario(eng, id)).rejects.toThrow(/relato/);
  });
});

describe("qualidade", () => {
  it("não conformidade impeditiva trava a medição até ser encerrada pelo fiscal", async () => {
    const { obraId, contratoId, alvenaria } = await obraEmExecucao();
    await expect(abrirNc(campo, obraId, { titulo: "x", descricao: "y", gravidade: "leve", responsavel: "z" })).rejects.toThrow(SemPermissao);
    await expect(abrirNc(fiscal, obraId, { titulo: "Prumo", descricao: "Fora de prumo", gravidade: "grave", responsavel: "Contratada", impeditiva: true }))
      .rejects.toThrow(/item da planilha/);
    const ncId = await abrirNc(fiscal, obraId, {
      titulo: "Alvenaria fora de prumo", descricao: "Desvio de 2 cm no trecho 1", gravidade: "grave", responsavel: "Construtora Campo", impeditiva: true, itemServicoId: alvenaria.id,
    });
    await enviarFoto(fiscal, foto(obraId, { naoConformidadeId: ncId }, "antes"));
    const periodo = { periodoInicio: "2026-11-02", periodoFim: "2026-11-15" };
    const med = await criarMedicao(eng, contratoId, periodo);
    await expect(salvarBoletim(eng, med, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "5", memoria: "Trecho 1" }] })).rejects.toThrow(/impeditiva/);

    await expect(verificarNc(fiscal, ncId, true, "ok")).rejects.toThrow(/depois da correção/);
    await corrigirNc(campo, ncId, "Trecho demolido e refeito.");
    await expect(verificarNc(fiscal, ncId, true, "Conferido")).rejects.toThrow(/foto da correção/);
    await verificarNc(fiscal, ncId, false, "Ainda fora de prumo");
    let nc = await obterNc(fiscal, ncId);
    expect(nc.situacao).toBe("aberta");
    await corrigirNc(campo, ncId, "Refeito com gabarito.");
    await enviarFoto(campo, foto(obraId, { naoConformidadeId: ncId }, "depois"));
    await verificarNc(fiscal, ncId, true, "Prumo conferido com nível laser.");
    nc = await obterNc(fiscal, ncId);
    expect(nc.situacao).toBe("encerrada");
    expect(nc.fotosAntes).toHaveLength(1);
    expect(nc.fotosDepois).toHaveLength(1);
    await expect(cancelarNc(fiscal, ncId, "x")).rejects.toThrow(/aberta/);
    await salvarBoletim(eng, med, { ...periodo, linhas: [{ itemServicoId: alvenaria.id, quantidade: "5", memoria: "Trecho 1" }] });
  });

  it("ensaio reprovado e inspeção não conforme abrem não conformidade", async () => {
    const { obraId, alvenaria } = await obraEmExecucao();
    const ok = await registrarEnsaio(fiscal, obraId, {
      tipo: "Resistência à compressão do concreto", dataColeta: "2026-11-03", dataResultado: "2026-11-24", unidade: "MPa", criterio: "minimo",
      especificado: "25", resultado: "27,4", laboratorio: "Lab. Teste",
    });
    expect(ok).toMatchObject({ aprovado: true, ncId: null });
    const ruim = await registrarEnsaio(fiscal, obraId, {
      tipo: "Resistência à compressão do concreto", itemServicoId: alvenaria.id, dataColeta: "2026-11-03", dataResultado: "2026-11-24", unidade: "MPa",
      criterio: "minimo", especificado: "25", resultado: "21,8", laudo: "L-123",
    });
    expect(ruim.aprovado).toBe(false);
    const nc = await obterNc(eng, ruim.ncId!);
    expect(nc).toMatchObject({ origem: "ensaio", gravidade: "grave", impeditiva: true });
    expect(nc.descricao).toContain("21,8 MPa");

    const m = MODELOS.find((x) => x.chave === "alvenaria")!;
    const respostas = m.itens.map((_, i) => ({ resposta: i === 1 ? "nao_conforme" : i === 5 ? "nao_aplica" : "conforme", observacao: i === 1 ? "Desvio no eixo B" : null }));
    await expect(registrarInspecao(fiscal, obraId, { modelo: "alvenaria", data: "2026-11-20", respostas: respostas.slice(1) })).rejects.toThrow(/todos os itens/);
    const ins = await registrarInspecao(fiscal, obraId, { modelo: "alvenaria", data: "2026-11-20", local: "Eixo B", respostas, abrirNcs: true, responsavel: "Construtora Campo" });
    expect(ins.ncs).toBe(1);
    const p = await painelQualidade(eng, obraId);
    expect(p.inspecoes[0]).toMatchObject({ conformes: 4, naoConformes: 1 });
    expect(p.abertas).toBe(2);
    expect(p.impeditivas).toBe(1);
    expect(p.ensaiosReprovados).toBe(1);
    expect(Math.round(p.conformidade!)).toBe(80);
  });
});

describe("segurança", () => {
  it("ocorrência vai para o diário, conta dias sem acidente e encerra com a ação", async () => {
    const { obraId } = await obraEmExecucao();
    await expect(registrarOcorrencia(campo, obraId, {
      tipo: "risco_grave", data: "2026-11-18", descricao: "Vala sem escoramento", acaoCorretiva: "Escorar", responsavel: "Contratada", prazo: "2026-11-19",
      paralisacao: true, horasParalisadas: 4,
    })).rejects.toThrow(/fiscal/);
    const r1 = await registrarOcorrencia(fiscal, obraId, {
      tipo: "risco_grave", data: "2026-11-18", local: "Vala da rede pluvial", descricao: "Vala de 1,8 m sem escoramento", acaoCorretiva: "Escoramento metálico",
      responsavel: "Construtora Campo", prazo: "2026-11-19", paralisacao: true, horasParalisadas: 4,
    });
    const diario = (await consulta("select id from diario where obra_id = $1 and data = '2026-11-18'", [obraId]))[0].id;
    let d = await obterDiario(eng, diario);
    expect(d.ocorrencias[0]).toMatchObject({ tipo: "paralisacao", motivo: "seguranca", horas: 4, ocorrenciaSegurancaId: r1 });
    await expect(removerLinha(campo, diario, "ocorrencia", d.ocorrencias[0].id)).rejects.toThrow(/segurança/);

    await salvarDiario(campo, diario, { climaManha: "bom", climaTarde: "bom", condicao: "parcial", relato: "Frente da vala parada." });
    await assinarDiario(eng, diario);
    await registrarOcorrencia(campo, obraId, {
      tipo: "acidente_sem_afastamento", data: "2026-11-18", descricao: "Corte superficial na mão", envolvido: "J. Silva", acaoCorretiva: "Troca de luva",
      responsavel: "Técnico de segurança", prazo: "2026-11-20",
    });
    d = await obterDiario(eng, diario);
    expect(d.complementos[0].texto).toContain("Acidente sem afastamento");

    await expect(registrarEpi(campo, obraId, { data: "2026-11-18", trabalhador: "J. Silva", epis: [] })).rejects.toThrow(/EPI/);
    expect(await registrarEpi(campo, obraId, { data: "2026-11-18", trabalhador: "J. Silva", funcao: "Servente", epis: ["Luva de raspa", "Capacete"] })).toBe(2);

    await expect(encerrarOcorrencia(campo, r1, "x")).rejects.toThrow(SemPermissao);
    await encerrarOcorrencia(fiscal, r1, "Escoramento instalado e conferido.");
    const p = await painelSeguranca(eng, obraId);
    expect(p).toMatchObject({ acidentes: 1, riscos: 1, abertas: 1, horasParalisadas: 4, ultimoAcidente: "2026-11-18" });
    expect(p.diasSemAcidente).toBe(Math.round((Date.parse(`${hoje()}T00:00:00Z`) - Date.parse("2026-11-18T00:00:00Z")) / 86_400_000));
    expect(p.epis).toHaveLength(2);
  });
});
