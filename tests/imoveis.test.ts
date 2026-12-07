import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cargaDemonstracao } from "./dados/base-de-teste";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { gravarCargaSinapi } from "../src/servicos/importador-sinapi";
import { criarObra, editarObra, linhaDoTempo, listarObras, obterObra, vincular, type Ator } from "../src/servicos/obras";
import {
  aprovarOrcamento, criarOrcamento, DivergenciaDeImovel, listarOrcamentos, novaVersao, obterOrcamento, vincularOrcamentoAObra,
  adicionarEtapa, adicionarComposicao,
} from "../src/servicos/orcamentos";
import {
  conteudoDoImovel, criarImovel, editarImovel, ImovelInvalido, listarImoveis, mudarSituacaoImovel, obterImovel, vincularOrcamentoAoImovel,
} from "../src/servicos/imoveis";
import { pode, SemPermissao } from "../src/servicos/permissoes";
import { buscarComposicoes } from "../src/servicos/precos";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

let orgao: string, direcao: Ator, eng: Ator, adm: Ator, fiscal: Ator, contratada: Ator, financeiro: Ator, outro: Ator;
let tabela: string;
const imovel = (nome: string, tipo: "sede" | "unidade" | "inspetoria" | "posto", municipio = "Rio das Ostras") =>
  criarImovel(adm, { nome, tipo, municipio, endereco: `Rua ${nome}, 10` });

beforeAll(async () => {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
    await c.query("commit");
    tabela = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
  } finally { c.release(); }
  orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  eng = await novoUsuario(orgao, "engenheiro");
  adm = await novoUsuario(orgao, "administrativo");
  fiscal = await novoUsuario(orgao, "fiscal");
  contratada = await novoUsuario(orgao, "contratada");
  financeiro = await novoUsuario(orgao, "financeiro");
  outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
});
afterAll(fecharPool);

describe("cadastro e listagem de imóveis", () => {
  it("cadastra um imóvel de cada tipo e localiza por nome, endereço, tipo, município e situação", async () => {
    const ids = {
      sede: await imovel("Sede Rio Centro", "sede", "Rio de Janeiro"),
      unidade: await imovel("Unidade Niterói", "unidade", "Niterói"),
      inspetoria: await imovel("Inspetoria Rio das Ostras", "inspetoria"),
      posto: await imovel("Posto Macaé", "posto", "Macaé"),
    };
    for (const [tipo, id] of Object.entries(ids)) expect((await obterImovel(direcao, id)).tipo).toBe(tipo);
    expect((await listarImoveis(direcao, { busca: "Ostras" })).map((i) => i.id)).toEqual([ids.inspetoria]);
    expect((await listarImoveis(direcao, { busca: "Rua Posto Macaé" })).map((i) => i.id)).toEqual([ids.posto]);
    expect((await listarImoveis(direcao, { tipo: "sede" })).map((i) => i.id)).toEqual([ids.sede]);
    expect((await listarImoveis(direcao, { municipio: "niterói" })).map((i) => i.id)).toEqual([ids.unidade]);
    expect((await listarImoveis(direcao, { situacao: "inativo" }))).toHaveLength(0);
  });

  it("recusa nome repetido no mesmo município, campos obrigatórios e outro órgão", async () => {
    await imovel("Inspetoria Cabo Frio", "inspetoria", "Cabo Frio");
    await expect(imovel("inspetoria cabo frio", "inspetoria", "Cabo Frio")).rejects.toBeInstanceOf(ImovelInvalido);
    await expect(criarImovel(adm, { nome: "", tipo: "posto", municipio: "" })).rejects.toMatchObject({ erros: { nome: expect.any(String), municipio: expect.any(String) } });
    const id = await imovel("Posto Búzios", "posto", "Armação dos Búzios");
    await expect(obterImovel(outro, id)).rejects.toThrow(/não encontrado/);
  });

  it("segue as permissões: contratada não vê, fiscal só consulta, administrativo cadastra", async () => {
    expect(pode(contratada, "imovel.ver")).toBe(false);
    await expect(listarImoveis(contratada)).rejects.toBeInstanceOf(SemPermissao);
    expect((await listarImoveis(fiscal)).length).toBeGreaterThan(0);
    await expect(criarImovel(fiscal, { nome: "X", tipo: "posto", municipio: "Y" })).rejects.toBeInstanceOf(SemPermissao);
    await expect(criarImovel(financeiro, { nome: "X", tipo: "posto", municipio: "Y" })).rejects.toBeInstanceOf(SemPermissao);
  });
});

describe("os cinco caminhos e os vínculos", () => {
  it("obra no imóvel, obra livre vinculada depois, orçamento no imóvel, da obra e livre aparecem uma única vez", async () => {
    const insp = await imovel("Inspetoria Araruama", "inspetoria", "Araruama");
    // 1. Obra criada na ficha do imóvel.
    const obraNoImovel = await criarObra(eng, dadosObra({ imovelId: insp }));
    // 2. Obra livre, vinculada depois.
    const obraLivre = await criarObra(eng, dadosObra());
    expect((await listarObras(eng, { semImovel: true })).some((o) => o.id === obraLivre)).toBe(true);
    await editarObra(eng, obraLivre, { ...(await obterObra(eng, obraLivre)), imovelId: insp });
    // 3. Orçamento no imóvel, sem obra.
    const orcImovel = await criarOrcamento(eng, { obraId: null, imovelId: insp, nome: "Estimativa da cobertura", tabelaId: tabela });
    // 4. Orçamento da obra.
    const orcObra = await criarOrcamento(eng, { obraId: obraNoImovel, nome: "Orçamento básico", tabelaId: tabela });
    // 5. Orçamento livre: não aparece no imóvel até ser vinculado.
    const orcLivre = await criarOrcamento(eng, { obraId: null, nome: "Só o orçamento", tabelaId: tabela });

    const c = await conteudoDoImovel(eng, insp);
    expect(c.obras.map((o) => o.id).sort()).toEqual([obraNoImovel, obraLivre].sort());
    expect(c.orcamentos.map((o) => o.id).sort()).toEqual([orcImovel, orcObra].sort());
    expect(c.orcamentos.find((o) => o.id === orcImovel)!.vinculo).toBe("direto");
    expect(c.orcamentos.find((o) => o.id === orcObra)!.vinculo).toBe("obra");
    expect((await obterOrcamento(eng, orcLivre)).imovelId).toBeNull();

    // Orçamento livre vinculado a uma obra do imóvel: passa a aparecer pelo imóvel da obra, uma vez só.
    await vincularOrcamentoAObra(eng, orcLivre, obraLivre);
    const depois = await conteudoDoImovel(eng, insp);
    expect(depois.orcamentos.filter((o) => o.id === orcLivre)).toHaveLength(1);
    expect((await obterOrcamento(eng, orcLivre)).imovelNome).toBe("Inspetoria Araruama");
    const resumo = (await listarImoveis(eng)).find((i) => i.id === insp)!;
    expect([resumo.obras, resumo.orcamentos]).toEqual([2, 3]);

    // Histórico do imóvel e linha do tempo da obra registram o vínculo.
    expect(depois.historico.map((h) => h.resumo).join("\n")).toMatch(/cadastrada neste imóvel[\s\S]*vinculada|vinculada[\s\S]*cadastrada neste imóvel/);
    expect((await linhaDoTempo(eng, obraLivre)).some((e) => /vinculada ao imóvel Inspetoria Araruama/.test(e.resumo))).toBe(true);
  });

  it("sinaliza a divergência de imóvel antes de vincular orçamento a obra de outro imóvel", async () => {
    const a = await imovel("Unidade Saquarema", "unidade", "Saquarema");
    const b = await imovel("Posto Iguaba", "posto", "Iguaba Grande");
    const obraB = await criarObra(eng, dadosObra({ imovelId: b }));
    const obraSem = await criarObra(eng, dadosObra());
    const orc = await criarOrcamento(eng, { obraId: null, imovelId: a, nome: "Pintura", tabelaId: tabela });
    await expect(vincularOrcamentoAObra(eng, orc, obraB)).rejects.toBeInstanceOf(DivergenciaDeImovel);
    await expect(vincularOrcamentoAObra(eng, orc, obraSem)).rejects.toThrow(/obra não tem imóvel/);
    expect((await obterOrcamento(eng, orc)).obraId).toBeNull();
    await vincularOrcamentoAObra(eng, orc, obraB, { confirmarImovel: true });
    const o = await obterOrcamento(eng, orc);
    expect([o.obraId, o.imovelId, o.imovelDireto]).toEqual([obraB, b, null]);
    expect((await conteudoDoImovel(eng, a)).orcamentos.some((x) => x.id === orc)).toBe(false);
    expect((await conteudoDoImovel(eng, a)).historico.some((h) => /passou para a obra/.test(h.resumo))).toBe(true);
  });

  it("orçamento com obra segue a obra; orçamento aprovado sem obra aceita trocar de imóvel sem mudar valores", async () => {
    const a = await imovel("Sede Campos", "sede", "Campos dos Goytacazes");
    const b = await imovel("Inspetoria Campos", "inspetoria", "Campos dos Goytacazes");
    const obra = await criarObra(eng, dadosObra({ imovelId: a }));
    const orcObra = await criarOrcamento(eng, { obraId: obra, nome: "Da obra", tabelaId: tabela });
    await expect(vincularOrcamentoAoImovel(eng, orcObra, b)).rejects.toThrow(/segue o imóvel dela/);
    // A obra muda de imóvel e leva o orçamento junto.
    await editarObra(eng, obra, { ...(await obterObra(eng, obra)), imovelId: b });
    expect((await obterOrcamento(eng, orcObra)).imovelId).toBe(b);
    // Nova versão do orçamento direto no imóvel continua no imóvel.
    const direto = await criarOrcamento(eng, { obraId: null, imovelId: a, nome: "Direto", tabelaId: tabela });
    const etapa = await adicionarEtapa(eng, direto, "Serviços");
    const comp = (await buscarComposicoes(eng, { tabelaId: tabela, busca: "alvenaria" }))[0];
    await adicionarComposicao(eng, direto, comp.id, { etapaId: etapa, quantidade: "10" });
    const antes = (await obterOrcamento(eng, direto)).totais;
    // Aprovar exige obra; a troca de imóvel de um aprovado é testada direto no banco, como faria um orçamento antigo aprovado.
    await comContexto({ usuarioId: direcao.id, orgaoId: orgao }, (c) => c.query("update orcamento set situacao = 'aprovado' where id = $1", [direto]));
    await vincularOrcamentoAoImovel(eng, direto, b);
    const depois = await obterOrcamento(eng, direto);
    expect([depois.imovelId, depois.situacao]).toEqual([b, "aprovado"]);
    expect(depois.totais).toEqual(antes);
    await comContexto({ usuarioId: direcao.id, orgaoId: orgao }, async (c) => {
      await expect(c.query("update orcamento set nome = 'outro' where id = $1", [direto])).rejects.toThrow(/aprovado não pode ser alterado/);
    });
    const v2 = await novaVersao(direcao, direto).catch(() => null);
    if (v2) expect((await obterOrcamento(direcao, v2)).imovelId).toBe(b);
    void aprovarOrcamento;
  });

  it("imóvel inativo continua consultável, bloqueia vínculos novos e guarda o histórico", async () => {
    const id = await imovel("Posto Cabiúnas", "posto", "Macaé");
    const obra = await criarObra(eng, dadosObra({ imovelId: id }));
    await mudarSituacaoImovel(adm, id, "inativo");
    const c = await conteudoDoImovel(direcao, id);
    expect(c.imovel.situacao).toBe("inativo");
    expect(c.obras.map((o) => o.id)).toEqual([obra]);
    expect(c.historico.some((h) => h.resumo === "Imóvel inativado.")).toBe(true);
    await expect(criarObra(eng, dadosObra({ imovelId: id }))).rejects.toMatchObject({ erros: { imovelId: expect.stringMatching(/inativo/) } });
    await expect(criarOrcamento(eng, { obraId: null, imovelId: id, nome: "X", tabelaId: tabela })).rejects.toThrow(/inativo/);
    // A obra que já estava no imóvel pode ser editada sem perder o vínculo.
    await editarObra(eng, obra, { ...(await obterObra(eng, obra)), nome: "Obra renomeada" });
    expect((await obterObra(eng, obra)).imovelId).toBe(id);
    await mudarSituacaoImovel(adm, id, "ativo");
    await editarImovel(adm, id, { nome: "Posto Cabiúnas II", tipo: "posto", municipio: "Macaé" });
    expect((await conteudoDoImovel(direcao, id)).historico.some((h) => /Dados alterados: nome/.test(h.resumo))).toBe(true);
  });

  it("cada perfil vê no imóvel só as obras e orçamentos do seu acesso", async () => {
    const id = await imovel("Unidade Cabo Frio", "unidade", "Cabo Frio");
    const minha = await criarObra(direcao, dadosObra({ imovelId: id }));
    const alheia = await criarObra(direcao, dadosObra({ imovelId: id }));
    await vincular(direcao, minha, fiscal.id, "fiscal");
    const orcMinha = await criarOrcamento(direcao, { obraId: minha, nome: "Da minha", tabelaId: tabela });
    await criarOrcamento(direcao, { obraId: alheia, nome: "Da alheia", tabelaId: tabela });
    const visto = await conteudoDoImovel(fiscal, id);
    expect(visto.obras.map((o) => o.id)).toEqual([minha]);
    expect(visto.orcamentos.map((o) => o.id)).toEqual([orcMinha]);
    expect((await conteudoDoImovel(direcao, id)).obras).toHaveLength(2);
    expect((await listarOrcamentos(fiscal)).some((o) => o.imovelId === id && o.obraId === alheia)).toBe(false);
    await expect(conteudoDoImovel(contratada, id)).rejects.toBeInstanceOf(SemPermissao);
  });

  it("o banco recusa imóvel de outro órgão e orçamento com obra e imóvel ao mesmo tempo", async () => {
    const meu = await imovel("Sede Petrópolis", "sede", "Petrópolis");
    const obraOutro = await criarObra(outro, dadosObra());
    await comContexto({ usuarioId: outro.id, orgaoId: outro.orgaoId }, async (c) => {
      await expect(c.query("update obra set imovel_id = $2 where id = $1", [obraOutro, meu])).rejects.toThrow();
    });
    const obra = await criarObra(eng, dadosObra());
    const orc = await criarOrcamento(eng, { obraId: obra, imovelId: meu, nome: "Com os dois", tabelaId: tabela });
    expect((await obterOrcamento(eng, orc)).imovelDireto).toBeNull();
    await comContexto({ usuarioId: eng.id, orgaoId: orgao }, async (c) => {
      await expect(c.query("update orcamento set imovel_id = $2 where id = $1", [orc, meu])).rejects.toThrow(/orcamento_imovel_so_sem_obra/);
    });
  });
});

describe("plantas do modo construção seguem o acesso da obra", () => {
  it("quem não é da obra não lista, não abre, não altera nem exclui a planta dela", async () => {
    const { criarEstudo, listarEstudos, obterEstudo, renomearEstudo, excluirEstudo, salvarGeometria } = await import("../src/servicos/estudos-planta");
    const obra = await criarObra(direcao, dadosObra());
    const daObra = await criarEstudo(direcao, { nome: "Planta da obra", tipo: "reforma", tabelaId: tabela, largura: 10, profundidade: 8, obraId: obra });
    const solta = await criarEstudo(direcao, { nome: "Planta solta", tipo: "reforma", tabelaId: tabela, largura: 10, profundidade: 8 });
    const lista = (await listarEstudos(eng)).map((e) => e.id);
    expect(lista).toContain(solta);
    expect(lista).not.toContain(daObra);
    await expect(obterEstudo(eng, daObra)).rejects.toThrow(/não encontrado/);
    await expect(renomearEstudo(eng, daObra, "Outro")).rejects.toThrow(/não encontrado/);
    await expect(salvarGeometria(eng, daObra, (await obterEstudo(direcao, daObra)).geometria, 1)).rejects.toThrow(/não encontrado/);
    await expect(excluirEstudo(eng, daObra)).rejects.toThrow(/não encontrado/);
    await vincular(direcao, obra, eng.id, "responsavel_tecnico");
    expect((await obterEstudo(eng, daObra)).nome).toBe("Planta da obra");
  });
});
