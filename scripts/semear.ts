/**
 * Carrega a obra de demonstração numa base local: UNIDADE CREA-RJ RIO DAS OSTRAS (OB-2026-006),
 * com o orçamento da planilha de referência, e leva a obra até a execução com dados fictícios.
 *
 * É a única obra de demonstração. Pode rodar de novo: o que já existe é mantido.
 * Não rode em produção: lá a obra já está cadastrada e é preparada pela área da plataforma.
 *
 * A senha dos logins de demonstração vem de SENHA_DEMO no .env.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { comContexto, fecharPool, pool } from "../src/lib/db";
import { gerarHashSenha } from "../src/servicos/auth";
import { prepararDemonstracaoCrea } from "../src/servicos/demonstracao-crea";

try { process.loadEnvFile(".env"); } catch {}

type Linha = Record<string, unknown>;
type Base = {
  orgao: Linha; unidade: Linha[]; usuario: Linha[]; empresa: Linha[]; obra: Linha; tabela_preco: Linha[]; orcamento: Linha;
  orcamento_etapa: Linha[]; orcamento_item: Linha[]; orcamento_item_insumo: Linha[]; orcamento_cronograma: Linha[];
};

async function principal() {
  if (process.env.NODE_ENV === "production") throw new Error("A carga de demonstração não roda em produção.");
  const senha = process.env.SENHA_DEMO;
  if (!senha) throw new Error("Defina SENHA_DEMO no .env para criar os logins de demonstração.");
  const base = JSON.parse(readFileSync(join(process.cwd(), "db", "demonstracao", "crea-rio-das-ostras.json"), "utf8")) as Base;
  const orgaoId = base.orgao.id as string;

  if (!(await pool().query("select 1 from orgao where id = $1", [orgaoId])).rowCount) await pool().query(
    "insert into orgao select * from json_populate_recordset(null::orgao, $1::json)",
    // Colunas criadas depois do arquivo de demonstração recebem o mesmo padrão da migração.
    [JSON.stringify([{ setor: base.orgao.esfera === "empresa_privada" ? "privado" : "publico", papel: "contratante", ...base.orgao }])]);
  const temObra = await comContexto({ usuarioId: null, orgaoId }, async (c) => !!(await c.query("select 1 from obra where id = $1", [base.obra.id])).rowCount);
  if (!temObra) {
    // Cada tabela recebe as linhas como estão no arquivo, na ordem das dependências.
    const inserir = (c: { query: (sql: string, p: unknown[]) => Promise<unknown> }, tabela: string, linhas: Linha[], repetir = false) =>
      c.query(`insert into ${tabela} select * from json_populate_recordset(null::${tabela}, $1::json)${repetir ? " on conflict do nothing" : ""}`, [JSON.stringify(linhas)]);
    // A tabela de preços é global: só o cabeçalho entra aqui, porque o orçamento guarda os preços nos próprios itens.
    const carga = await pool().connect();
    try {
      await carga.query("begin");
      await carga.query("select set_config('app.carga_precos', 'sim', true)");
      await inserir(carga, "tabela_preco", base.tabela_preco, true);
      await carga.query("commit");
    } catch (e) { await carga.query("rollback").catch(() => {}); throw e; } finally { carga.release(); }
    const hash = gerarHashSenha(senha);
    await comContexto({ usuarioId: null, orgaoId }, async (c) => {
      await inserir(c, "unidade", base.unidade, true);
      await inserir(c, "usuario", base.usuario.map((u) => ({ ...u, orgao_id: orgaoId, senha_hash: hash, tentativas_falhas: 0, criado_em: base.orgao.criado_em })), true);
    });
    const direcao = (base.usuario.find((u) => u.perfil === "direcao") as Linha).id as string;
    await comContexto({ usuarioId: direcao, orgaoId }, async (c) => {
      await inserir(c, "empresa", base.empresa, true);
      await inserir(c, "obra", [base.obra]);
      await inserir(c, "orcamento", [base.orcamento]);
      await inserir(c, "orcamento_etapa", base.orcamento_etapa);
      await inserir(c, "orcamento_item", base.orcamento_item);
      await inserir(c, "orcamento_item_insumo", base.orcamento_item_insumo);
      await inserir(c, "orcamento_cronograma", base.orcamento_cronograma);
    });
    console.log("Obra do CREA e orçamento de referência carregados.");
  }

  for (const p of await prepararDemonstracaoCrea(orgaoId)) console.log(`${p.feito ? "feito agora" : "já estava "}  ${p.passo}`);
  console.log("\nLogins: direcao@, gestor@, engenheira@, fiscal@, financeiro@, administrativo@, campo@ e contratada@teste.civiobras.com.br.");
  console.log("Senha: a definida em SENHA_DEMO no .env.");
}

principal().catch((e) => { console.error(e); process.exitCode = 1; }).finally(fecharPool);
