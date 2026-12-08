import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comContexto, fecharPool } from "../src/lib/db";
import { obterContrato } from "../src/servicos/contratos";
import { criarEstudo, salvarGeometria } from "../src/servicos/estudos-planta";
import { aprovarMedicao, atestarMedicao, criarMedicao, salvarBoletim } from "../src/servicos/medicoes";
import { criarObra, mudarSituacao, vincular, type Ator } from "../src/servicos/obras";
import { exemploPorId } from "../src/servicos/planta/exemplos";
import { pavimentosDe } from "../src/servicos/planta/quantitativos";
import { obterNc, painelQualidade } from "../src/servicos/qualidade";
import { tarefasDaObra } from "../src/servicos/tarefas-obra";
import {
  caixaDaPlanta, concluirResposta, concluirVistoria, gradeSugerida, iniciarVistoria, lerAnexoDaResposta, lerPlantaDaVistoria, marcarApresentacao, marcarPonto,
  obterVistoria, painelDeVistorias, responderPonto, retirarPonto, rotuloDoQuadro, vistoriaLiberada,
} from "../src/servicos/vistoria";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, fiscal: Ator, eng: Ator, contratada: Ator, financeiro: Ator, outro: Ator;
let orgao: string, obraId: string, tabelaId: string;

// PNG e PDF mínimos, só com a assinatura que a conferência de conteúdo lê.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 2)]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "latin1");
const AMANHA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 2 * 86400000));

/** Obra com contrato, toda medida, parada em execução (a conclusão é de cada teste). */
async function obraEmExecucao() {
  const id = await criarObra(direcao, dadosObra({ ordemServicoNumero: "OS 9", ordemServicoData: "2026-03-02", artNumero: "ART 9" }));
  for (const [u, p] of [[fiscal, "fiscal"], [eng, "responsavel_tecnico"], [contratada, "contratada"]] as const) await vincular(direcao, id, u.id, p);
  const base = await prepararExecucao(direcao, id, { fiscalId: fiscal.id, contratada: true });
  await mudarSituacao(direcao, id, "em_execucao", "OS 9");
  const periodo = { periodoInicio: "2026-10-01", periodoFim: "2026-10-31" };
  const item = (await obterContrato(direcao, base.contratoId!)).itens[0];
  const medicaoId = await criarMedicao(eng, base.contratoId!, periodo);
  await salvarBoletim(eng, medicaoId, { ...periodo, linhas: [{ itemServicoId: item.id, quantidade: item.quantidade, memoria: "Tudo" }] });
  await atestarMedicao(fiscal, medicaoId);
  await aprovarMedicao(direcao, medicaoId);
  return id;
}

beforeAll(async () => {
  orgao = await novoOrgao("Prefeitura da Vistoria");
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  eng = await novoUsuario(orgao, "engenheiro");
  contratada = await novoUsuario(orgao, "contratada");
  financeiro = await novoUsuario(orgao, "financeiro");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
  obraId = await obraEmExecucao();
  tabelaId = await comContexto({ usuarioId: direcao.id, orgaoId: orgao }, async (c) => (await c.query("select tabela_id from orcamento where obra_id = $1 limit 1", [obraId])).rows[0].tabela_id as string);
  // Planta do prédio (3 pavimentos) ligada à obra.
  const estudo = await criarEstudo(direcao, { nome: "Planta da obra", tipo: "edificacao", tabelaId, largura: 30, profundidade: 40, obraId });
  await salvarGeometria(direcao, estudo, exemploPorId("predio")!.gerar(), 1);
});
afterAll(fecharPool);

describe("grade da planta", () => {
  it("nomeia o quadro pela coluna e pela linha e sugere quadros quase quadrados", () => {
    expect(rotuloDoQuadro(1, 1)).toBe("A1");
    expect(rotuloDoQuadro(3, 12)).toBe("C12");
    expect(rotuloDoQuadro(26, 40)).toBe("Z40");
    expect(gradeSugerida(20, 10)).toEqual({ colunas: 10, linhas: 5 });
    expect(gradeSugerida(10, 30, 12)).toEqual({ colunas: 4, linhas: 12 });
    expect(gradeSugerida(100, 1)).toEqual({ colunas: 10, linhas: 2 });
    expect(gradeSugerida(0, 0)).toEqual({ colunas: 10, linhas: 10 });
  });

  it("a caixa da planta envolve o desenho do pavimento", () => {
    const geo = exemploPorId("casa-popular")!.gerar();
    const c = caixaDaPlanta(geo);
    expect(c.largura).toBeGreaterThan(3);
    expect(c.altura).toBeGreaterThan(3);
    expect(caixaDaPlanta({ versao: 1, terreno: { largura: 12, profundidade: 20 }, elementos: [] })).toEqual({ x: 0, y: 0, largura: 12, altura: 20 });
  });

  it("libera a vistoria só com a obra concluída ou recebida provisoriamente", () => {
    expect(["em_execucao", "paralisada", "concluida", "recebida_provisoriamente", "recebida_definitivamente"].map(vistoriaLiberada)).toEqual([false, false, true, true, false]);
  });
});

describe("vistoria da obra concluída (B9) e resposta da contratada (B10)", () => {
  let vistoriaId: string;
  const pendencia = async (a: Ator) => (await tarefasDaObra(a, obraId)).todas.find((t) => t.chave.startsWith("vistoria:"));
  const ponto = (extra: Record<string, unknown> = {}) => ({ coluna: 2, linha: 3, descricao: "Fissura na alvenaria junto à esquadria", gravidade: "moderada", ...extra });

  it("fica travada enquanto a obra está em execução", async () => {
    const p = await painelDeVistorias(fiscal, obraId);
    expect(p).toMatchObject({ liberada: false, vistorias: [], podeRegistrar: true });
    expect(p.plantas.estudos[0].nome).toBe("Planta da obra");
    expect(p.plantas.estudos[0].pavimentos.length).toBe(pavimentosDe(exemploPorId("predio")!.gerar()).length);
    const planta = { origem: "estudo" as const, estudoId: p.plantas.estudos[0].id, pavimentoId: p.plantas.estudos[0].pavimentos[0].id };
    await expect(iniciarVistoria(fiscal, obraId, { colunas: 8, linhas: 6, planta })).rejects.toThrow(/obra concluída ou em recebimento provisório/);
  });

  it("abre sobre a planta do estudo ligado, com a grade escolhida, e só o inspetor abre", async () => {
    await mudarSituacao(direcao, obraId, "concluida", "Termo de conclusão 09/2026");
    const p = await painelDeVistorias(fiscal, obraId);
    expect(p.liberada).toBe(true);
    const e = p.plantas.estudos[0];
    const planta = { origem: "estudo" as const, estudoId: e.id, pavimentoId: e.pavimentos[1].id };
    await expect(iniciarVistoria(contratada, obraId, { colunas: 8, linhas: 6, planta })).rejects.toThrow();
    await expect(iniciarVistoria(outro, obraId, { colunas: 8, linhas: 6, planta })).rejects.toThrow(/Obra não encontrada/);
    await expect(iniciarVistoria(fiscal, obraId, { colunas: 1, linhas: 6, planta })).rejects.toThrow(/colunas/);
    await expect(iniciarVistoria(fiscal, obraId, { colunas: 8, linhas: 6, planta: { ...planta, pavimentoId: "nao-existe" } })).rejects.toThrow(/Pavimento não encontrado/);
    vistoriaId = await iniciarVistoria(fiscal, obraId, { colunas: 8, linhas: 6, planta, observacao: "Vistoria para o recebimento provisório" });
    await expect(iniciarVistoria(fiscal, obraId, { colunas: 8, linhas: 6, planta })).rejects.toThrow(/Já existe uma vistoria em andamento/);

    const v = await obterVistoria(contratada, vistoriaId);
    expect(v).toMatchObject({ numero: 1, situacao: "em_andamento", colunas: 8, linhas: 6, pontos: [], podeRegistrar: false, podeResponder: true });
    expect(v.planta.origem).toBe("estudo");
    expect(v.planta.nome).toBe(`Planta da obra · ${e.pavimentos[1].nome}`);
    // Só o pavimento escolhido fica guardado na vistoria.
    if (v.planta.origem === "estudo") expect(new Set(v.planta.geometria.elementos.map((x) => x.pavimentoId ?? "terreo"))).toEqual(new Set([e.pavimentos[1].id]));
    await expect(obterVistoria(outro, vistoriaId)).rejects.toThrow();
    await expect(obterVistoria(financeiro, vistoriaId)).rejects.toThrow();
    // Pendência da obra: quem age agora é o inspetor.
    expect(await pendencia(fiscal)).toMatchObject({ chave: `vistoria:${vistoriaId}:concluir`, titulo: "Concluir vistoria 01", minha: true });
    expect((await pendencia(contratada))?.minha).toBe(false);
  });

  it("cada quadro marcado vira um ponto e uma não conformidade", async () => {
    await expect(marcarPonto(contratada, vistoriaId, ponto())).rejects.toThrow();
    await expect(marcarPonto(fiscal, vistoriaId, ponto({ descricao: " " }))).rejects.toThrow(/Descreva/);
    await expect(marcarPonto(fiscal, vistoriaId, ponto({ coluna: 9 }))).rejects.toThrow(/fora da grade/);
    const p1 = await marcarPonto(fiscal, vistoriaId, ponto());
    await expect(marcarPonto(eng, vistoriaId, ponto({ descricao: "Outro problema no mesmo quadro" }))).rejects.toThrow(/quadro B3 já tem um ponto/);
    const p2 = await marcarPonto(eng, vistoriaId, ponto({ coluna: 5, linha: 1, descricao: "Infiltração no forro do banheiro", gravidade: "grave" }));
    const p3 = await marcarPonto(fiscal, vistoriaId, ponto({ coluna: 8, linha: 6, descricao: "Ponto marcado por engano", gravidade: "leve" }));
    expect([p1.numero, p2.numero, p3.numero]).toEqual([1, 2, 3]);

    const v = await obterVistoria(fiscal, vistoriaId);
    expect(v.pontos.map((p) => [p.numero, p.quadro, p.gravidade, p.ncSituacao])).toEqual([[1, "B3", "moderada", "aberta"], [2, "E1", "grave", "aberta"], [3, "H6", "leve", "aberta"]]);
    // Lista de pontos = lista de não conformidades da vistoria, uma para cada ponto.
    const ncs = (await painelQualidade(fiscal, obraId)).ncs.filter((n) => n.origem === "vistoria");
    expect(ncs.map((n) => n.id).sort()).toEqual(v.pontos.map((p) => p.ncId).sort());
    const nc = await obterNc(fiscal, p2.ncId);
    expect(nc).toMatchObject({ titulo: "Vistoria 01 · ponto 2 (E1)", descricao: "Infiltração no forro do banheiro", gravidade: "grave", origem: "vistoria", situacao: "aberta" });
    expect(nc.local).toMatch(/quadro E1$/);
    expect(nc.responsavel).toMatch(/Construtora Base/);

    // Retirar ponto: mesma permissão de cancelar a não conformidade, com motivo; o quadro fica livre.
    await expect(retirarPonto(eng, p3.id, "Marcado por engano")).rejects.toThrow();
    await expect(retirarPonto(fiscal, p3.id, "")).rejects.toThrow(/motivo/);
    await retirarPonto(fiscal, p3.id, "Marcado no quadro errado");
    const depois = await obterVistoria(fiscal, vistoriaId);
    expect(depois.pontos).toHaveLength(2);
    expect(depois.retirados.map((p) => p.quadro)).toEqual(["H6"]);
    expect((await obterNc(fiscal, p3.ncId)).situacao).toBe("cancelada");
    await expect(retirarPonto(fiscal, p3.id, "De novo")).rejects.toThrow(/já foi retirado/);
  });

  it("a resposta da contratada não abre antes de a vistoria estar concluída", async () => {
    const v = await obterVistoria(contratada, vistoriaId);
    await expect(responderPonto(contratada, v.pontos[0].id, { causa: "Retração da argamassa", solucao: "Tratar a fissura com tela e refazer o revestimento" })).rejects.toThrow(/depois que a vistoria é concluída/);
    await expect(concluirResposta(contratada, vistoriaId)).rejects.toThrow(/depois que a vistoria é concluída/);
    await expect(marcarApresentacao(fiscal, vistoriaId, { data: AMANHA, hora: "10:00", local: "Sala 1" })).rejects.toThrow(/relatório comparativo pronto/);
    // Nem direto no banco: a regra também está na tabela.
    await expect(comContexto({ usuarioId: contratada.id, orgaoId: orgao }, (c) => c.query("update vistoria_ponto set causa = 'x', solucao = 'y' where id = $1", [v.pontos[0].id]))).rejects.toThrow(/depois que a vistoria é concluída/);
  });

  it("concluída a vistoria (A), os pontos travam e a resposta (B) abre ponto a ponto", async () => {
    await expect(concluirVistoria(contratada, vistoriaId)).rejects.toThrow();
    expect(await concluirVistoria(fiscal, vistoriaId, "Dois pontos a corrigir antes do recebimento.")).toEqual({ pontos: 2 });
    await expect(concluirVistoria(fiscal, vistoriaId)).rejects.toThrow(/já foi concluída/);
    await expect(marcarPonto(fiscal, vistoriaId, ponto({ coluna: 1, linha: 1 }))).rejects.toThrow(/já foi concluída/);
    let v = await obterVistoria(contratada, vistoriaId);
    expect(v).toMatchObject({ situacao: "concluida", parecer: "Dois pontos a corrigir antes do recebimento." });
    await expect(retirarPonto(fiscal, v.pontos[0].id, "Tarde demais")).rejects.toThrow(/não pode mais ser retirado/);
    await expect(comContexto({ usuarioId: fiscal.id, orgaoId: orgao }, (c) => c.query("update vistoria set situacao = 'em_andamento' where id = $1", [vistoriaId]))).rejects.toThrow(/não volta/);
    await expect(comContexto({ usuarioId: fiscal.id, orgaoId: orgao }, (c) => c.query("update vistoria set colunas = 4 where id = $1", [vistoriaId]))).rejects.toThrow(/não mudam/);

    expect(await pendencia(contratada)).toMatchObject({ chave: `vistoria:${vistoriaId}:responder`, titulo: "Responder os pontos da vistoria 01", situacao: "0 de 2 pontos respondidos", minha: true });
    expect((await pendencia(fiscal))?.aguardando).toBe("Vistoria 01 aguardando a resposta da contratada");

    const [a, b] = v.pontos;
    await expect(responderPonto(fiscal, a.id, { causa: "Retração da argamassa", solucao: "Tratar com tela" })).rejects.toThrow();
    await expect(responderPonto(contratada, a.id, { causa: "", solucao: "Tratar com tela" })).rejects.toThrow(/causa/);
    await expect(responderPonto(contratada, a.id, { causa: "Retração da argamassa", solucao: " " })).rejects.toThrow(/solução/);
    await expect(responderPonto(contratada, a.id, { causa: "Retração da argamassa", solucao: "Tratar com tela" }, { nome: "planta.exe", conteudo: PDF })).rejects.toThrow(/Tipo de arquivo/);
    await responderPonto(contratada, a.id, { causa: "Retração da argamassa de assentamento", solucao: "Tratar a fissura com tela e refazer o revestimento" }, { nome: "detalhe-fissura.pdf", conteudo: PDF, previa: JPEG });
    await expect(concluirResposta(contratada, vistoriaId)).rejects.toThrow(/Falta responder 1 ponto/);
    await responderPonto(contratada, b.id, { causa: "Falha na impermeabilização da laje", solucao: "Refazer a manta e o forro" }, { nome: "planta-forro.png", conteudo: PNG });
    // Enquanto a resposta está aberta, o ponto pode ser corrigido e o anexo, trocado.
    await responderPonto(contratada, b.id, { causa: "Falha na impermeabilização da laje de cobertura", solucao: "Refazer a manta asfáltica e o forro de gesso" });

    v = await obterVistoria(fiscal, vistoriaId);
    expect(v.pontos.map((p) => [p.causa, p.anexo?.nome, p.anexo?.temPrevia, !!p.respondidoEm])).toEqual([
      ["Retração da argamassa de assentamento", "detalhe-fissura.pdf", true, true],
      ["Falha na impermeabilização da laje de cobertura", "planta-forro.png", true, true],
    ]);
    expect(await lerAnexoDaResposta(fiscal, v.pontos[0].anexo!.id, false)).toMatchObject({ mime: "application/pdf", nome: "detalhe-fissura.pdf" });
    expect(await lerAnexoDaResposta(fiscal, v.pontos[0].anexo!.id, true)).toMatchObject({ mime: "image/jpeg" });
    expect(await lerAnexoDaResposta(fiscal, v.pontos[1].anexo!.id, true)).toMatchObject({ mime: "image/png" });
    expect(await lerAnexoDaResposta(outro, v.pontos[0].anexo!.id, false)).toBeNull();
    // A não conformidade segue o seu próprio fluxo: a resposta não a encerra.
    expect((await obterNc(fiscal, a.ncId)).situacao).toBe("aberta");
  });

  it("com A e B prontos o comparativo fica completo, e a resposta não reabre", async () => {
    await expect(concluirResposta(fiscal, vistoriaId)).rejects.toThrow();
    await concluirResposta(contratada, vistoriaId);
    const v = await obterVistoria(direcao, vistoriaId);
    expect(v.situacao).toBe("respondida");
    expect(v.respondidaPor).toBeTruthy();
    // Tudo o que o relatório C mostra lado a lado vem dos registros: nada a montar à mão.
    for (const p of v.pontos) {
      expect(p.descricao && p.quadro && p.ncNumero).toBeTruthy();
      expect(p.causa && p.solucao && p.respondidoPor).toBeTruthy();
    }
    await expect(responderPonto(contratada, v.pontos[0].id, { causa: "Outra causa qualquer", solucao: "Outra solução qualquer" })).rejects.toThrow(/já foi concluída/);
    await expect(concluirResposta(contratada, vistoriaId)).rejects.toThrow(/já foi concluída/);
    await expect(comContexto({ usuarioId: contratada.id, orgaoId: orgao }, (c) => c.query("delete from vistoria_anexo where ponto_id = $1", [v.pontos[0].id]))).rejects.toThrow(/já foi concluída/);

    // Reunião de apresentação: opcional, só com o comparativo pronto.
    expect(await pendencia(fiscal)).toBeUndefined();
    await expect(marcarApresentacao(contratada, vistoriaId, { data: AMANHA, hora: "10:00", local: "Sala 1" })).rejects.toThrow();
    await expect(marcarApresentacao(fiscal, vistoriaId, { data: AMANHA, hora: "10:00" })).rejects.toThrow(/local ou o link/);
    await marcarApresentacao(fiscal, vistoriaId, { data: AMANHA, hora: "10:00", local: "Sala de reuniões", link: "https://meet.exemplo/vistoria" });
    expect((await obterVistoria(contratada, vistoriaId)).apresentacao).toMatchObject({ data: AMANHA, hora: "10:00", local: "Sala de reuniões", link: "https://meet.exemplo/vistoria" });

    expect(await pendencia(fiscal)).toMatchObject({ chave: `vistoria:${vistoriaId}:apresentar`, prazo: AMANHA, minha: true });

    const p = await painelDeVistorias(fiscal, obraId);
    expect(p.vistorias[0]).toMatchObject({ numero: 1, situacao: "respondida", pontos: 2, respondidos: 2 });
    expect(p.emAndamento).toBeNull();
  });

  it("aceita a planta de um PDF anexado (imagem da folha) e a vistoria sem pontos", async () => {
    await mudarSituacao(direcao, obraId, "recebida_provisoriamente", "Termo de recebimento provisório 09/2026");
    await expect(iniciarVistoria(fiscal, obraId, { colunas: 6, linhas: 4, planta: { origem: "arquivo", nome: "Planta.pdf", imagem: PDF, largura: 1200, altura: 800 } })).rejects.toThrow(/Não foi possível ler a planta/);
    const id = await iniciarVistoria(fiscal, obraId, { colunas: 6, linhas: 4, planta: { origem: "arquivo", nome: "Planta de arquitetura.pdf · folha 1", imagem: JPEG, largura: 1200, altura: 800 } });
    const v = await obterVistoria(fiscal, id);
    expect(v).toMatchObject({ numero: 2, planta: { origem: "arquivo", nome: "Planta de arquitetura.pdf · folha 1", largura: 1200, altura: 800 } });
    expect(await lerPlantaDaVistoria(fiscal, id)).toMatchObject({ mime: "image/jpeg" });
    expect(await lerPlantaDaVistoria(outro, id)).toBeNull();
    await expect(concluirVistoria(fiscal, id)).rejects.toThrow(/Sem pontos marcados/);
    expect(await concluirVistoria(fiscal, id, "Nenhum problema encontrado.")).toEqual({ pontos: 0 });
    expect((await obterVistoria(fiscal, id)).situacao).toBe("respondida");
  });
});
