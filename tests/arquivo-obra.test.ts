import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fecharPool } from "../src/lib/db";
import { buscaGeral } from "../src/servicos/busca-geral";
import { painelDiarios } from "../src/servicos/campo";
import { listarContratos } from "../src/servicos/contratos";
import { painelDocumentos } from "../src/servicos/documentos";
import { painelGerencial } from "../src/servicos/gerencial";
import { mapaObras } from "../src/servicos/mapa";
import { listarMedicoes, panoramaMedicoes } from "../src/servicos/medicoes";
import { arquivarObra, criarObra, eventosRecentes, listarObras, mudarSituacao, obrasArquivadas, obterObra, restaurarObra, vincular, type Ator } from "../src/servicos/obras";
import { listarOrcamentos } from "../src/servicos/orcamentos";
import { painelPagamentos } from "../src/servicos/pagamentos";
import { panoramaDasObras } from "../src/servicos/panorama-obras";
import { panoramaCronogramas } from "../src/servicos/cronogramas";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario, prepararExecucao } from "./apoio";

let direcao: Ator, fiscal: Ator, eng: Ator;
let fica: string, sai: string;

beforeAll(async () => {
  const orgao = await novoOrgao();
  direcao = await novoUsuario(orgao, "direcao");
  fiscal = await novoUsuario(orgao, "fiscal");
  eng = await novoUsuario(orgao, "engenheiro");
  for (const nome of ["Escola que fica", "Praça arquivada"]) {
    const id = await criarObra(direcao, dadosObra({ nome, ordemServicoNumero: "OS 1", ordemServicoData: "2026-03-02", artNumero: "ART 1" }));
    await vincular(direcao, id, fiscal.id, "fiscal");
    await vincular(direcao, id, eng.id, "responsavel_tecnico");
    await prepararExecucao(direcao, id, { fiscalId: fiscal.id, contratada: true });
    await mudarSituacao(direcao, id, "em_execucao", "OS 1");
    if (nome.startsWith("Escola")) fica = id; else sai = id;
  }
});
afterAll(fecharPool);

describe("obra arquivada", () => {
  it("some das listas, dos painéis, do mapa e da busca, e volta ao ser restaurada", async () => {
    await expect(arquivarObra(eng, sai)).rejects.toThrow(SemPermissao);
    await arquivarObra(direcao, sai);

    const ids = async (a: Ator) => ({
      obras: (await listarObras(a)).map((o) => o.id),
      panorama: (await panoramaDasObras(a)).obras.map((o) => o.id),
      orcamentos: (await listarOrcamentos(a)).map((o) => o.obraId),
      contratos: (await listarContratos(a)).map((k) => k.obraId),
      medicoes: (await listarMedicoes(a)).map((m) => m.obraId),
      panoramaMedicoes: JSON.stringify(await panoramaMedicoes(a)),
      cronogramas: JSON.stringify(await panoramaCronogramas(a)),
      pagamentos: (await painelPagamentos(a)).opcoes.obras.map((o) => o.id),
      documentos: (await painelDocumentos(a)).obras.map((o) => o.id),
      diarios: JSON.stringify(await painelDiarios(a)),
      gerencial: (await painelGerencial(a)).obras.map((o) => o.id),
      mapa: JSON.stringify(await mapaObras(a)),
      eventos: (await eventosRecentes(a, 50)).map((e) => e.obraId),
      busca: JSON.stringify(await buscaGeral(a, "arquivada")),
    });
    for (const a of [direcao, eng]) {
      const v = await ids(a);
      for (const [onde, lista] of Object.entries(v)) expect(JSON.stringify(lista).includes(sai), `${onde} ainda mostra a obra arquivada`).toBe(false);
      expect(v.obras).toContain(fica);
      expect(v.contratos).toContain(fica);
    }
    await expect(obterObra(direcao, sai)).rejects.toThrow();
    expect((await obrasArquivadas(direcao)).map((o) => o.id)).toEqual([sai]);
    expect(await obrasArquivadas(eng)).toEqual([]);

    await restaurarObra(direcao, sai);
    expect((await listarObras(direcao)).map((o) => o.id)).toContain(sai);
    expect(await obrasArquivadas(direcao)).toEqual([]);
  });
});
