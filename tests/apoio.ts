import { randomUUID } from "node:crypto";
import { comContexto, pool } from "../src/lib/db";
import { gerarHashSenha } from "../src/servicos/auth";
import type { Ator, DadosObra } from "../src/servicos/obras";
import type { Perfil } from "../src/servicos/rotulos";

export const SENHA = "Teste@123";
// Hash calculado uma vez: a derivação de senha é lenta de propósito.
const HASH = gerarHashSenha(SENHA);

export async function novoOrgao(nome = "Órgão de teste"): Promise<string> {
  const r = await pool().query(
    "insert into orgao (nome, cnpj, esfera, uf, municipio, demonstracao) values ($1, $2, 'municipal', 'RJ', 'Vila Exemplo', true) returning id",
    [nome, randomUUID()],
  );
  return r.rows[0].id;
}

export async function novoUsuario(orgaoId: string, perfil: Perfil, extra: { administrador?: boolean; ativo?: boolean } = {}): Promise<Ator & { email: string }> {
  const email = `${perfil}.${randomUUID().slice(0, 8)}@teste.exemplo`;
  const id = await comContexto({ usuarioId: null, orgaoId }, async (c) => {
    const r = await c.query(
      "insert into usuario (orgao_id, nome, email, perfil, administrador, ativo, senha_hash) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [orgaoId, `Pessoa ${perfil}`, email, perfil, !!extra.administrador, extra.ativo ?? true, HASH],
    );
    return r.rows[0].id as string;
  });
  return { id, orgaoId, perfil, administrador: !!extra.administrador, email };
}

let n = 0;
export function dadosObra(extra: Partial<DadosObra> = {}): DadosObra {
  n += 1;
  return { codigo: `OB-${Date.now()}-${n}`, nome: `Obra de teste ${n}`, tipo: "edificacao", formaExecucao: "contratada", ...extra };
}

let tabelaDeTeste: string | null = null;
let seqBase = 0;
/** CNPJ válido a partir de um número de sequência (para criar empresas diferentes nos testes). */
export function cnpjDeTeste(n: number) {
  const base = String(10_000_000 + n).padStart(8, "0") + "0001";
  const dv = (d: string) => {
    const pesos = d.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = pesos.reduce((t, p, i) => t + p * Number(d[i]), 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(base);
  return `${base}${d1}${dv(base + d1)}`;
}

export type BaseDeExecucao = { orcamentoId: string; contratoId?: string };
/**
 * Dá à obra o que o início da execução exige: orçamento aprovado e, quando há contratada, contrato vigente com
 * cronograma em linha de base. `ate` para no meio do caminho; `base` continua de onde a chamada anterior parou.
 * Usa um ator da direção, que pode fazer tudo isso.
 */
export async function prepararExecucao(direcao: Ator, obraId: string, o: {
  fiscalId: string; contratada?: boolean; ate?: "orcamento" | "contrato"; base?: BaseDeExecucao;
}): Promise<BaseDeExecucao> {
  const { gravarCargaSinapi } = await import("../src/servicos/importador-sinapi");
  const { cargaDemonstracao } = await import("./dados/base-de-teste");
  const orc = await import("../src/servicos/orcamentos");
  const { buscarComposicoes } = await import("../src/servicos/precos");
  const k = await import("../src/servicos/contratos");
  const cr = await import("../src/servicos/cronogramas");
  if (!tabelaDeTeste) {
    const c = await pool().connect();
    try {
      await c.query("begin");
      const r = await gravarCargaSinapi(c, cargaDemonstracao(), "demonstracao");
      await c.query("commit");
      tabelaDeTeste = r.find((x) => x.regime === "nao_desonerado")!.tabelaId;
    } finally { c.release(); }
  }
  let id = o.base?.orcamentoId;
  if (!id) {
    id = await orc.criarOrcamento(direcao, { obraId, nome: "Base", tabelaId: tabelaDeTeste });
    const etapa = await orc.adicionarEtapa(direcao, id, "Alvenaria");
    await orc.adicionarComposicao(direcao, id, (await buscarComposicoes(direcao, { tabelaId: tabelaDeTeste, busca: "alvenaria" }))[0].id, { etapaId: etapa, quantidade: "10" });
    await orc.salvarDadosGerais(direcao, id, { ...(await orc.obterOrcamento(direcao, id)), responsavelTecnico: "Eng. Teste" });
    await orc.salvarCronograma(direcao, id, { periodos: 1, unidadePeriodo: "mes", percentuais: { [etapa]: { 1: "100" } } });
    await orc.aprovarOrcamento(direcao, id);
  }
  if (!o.contratada || o.ate === "orcamento") return { orcamentoId: id };
  let contratoId = o.base?.contratoId;
  if (!contratoId) {
    const n = ++seqBase;
    const empresaId = await k.salvarEmpresa(direcao, { razaoSocial: `Construtora Base ${n}`, cnpj: cnpjDeTeste(Date.now() % 9_000_000 + n), tipo: "contratada" });
    contratoId = await k.criarContrato(direcao, {
      orcamentoId: id, empresaId, numero: `CB-${Date.now()}-${n}`, objeto: "Base", regime: "preco_unitario", natureza: "obra_nova",
      dataAssinatura: "2026-03-01", dataOrdemServico: "2026-03-02", prazoExecucaoDias: 30, vigenciaFim: "2027-02-28", dataBase: "2026-02-01",
      gestorId: direcao.id, fiscalId: o.fiscalId,
    });
    await k.assinarContrato(direcao, contratoId);
  }
  if (o.ate === "contrato") return { orcamentoId: id, contratoId };
  const cronoId = await cr.criarCronograma(direcao, contratoId, { inicio: "2026-03-02" });
  await cr.gravarLinhaBase(direcao, cronoId);
  return { orcamentoId: id, contratoId };
}

/** Endereço e CPF do responsável para o cadastro do fornecedor nos testes (CPF de exemplo, válido). */
export const CADASTRO_FORNECEDOR = { cep: "28890000", logradouro: "Rua das Flores", numero: "10", bairro: "Centro", cidade: "Rio das Ostras", uf: "RJ", cpf: "52998224725", telefone: "(22) 99876-5432" };
