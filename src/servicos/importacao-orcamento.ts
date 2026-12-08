import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { armazenamento, caminhoDoArquivo } from "../lib/armazenamento";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { dec, texto, type Regra } from "../lib/decimal";
import { conferir, origemTxt, type Conferencia } from "../lib/importar-orcamento/conferir";
import { ArquivoNaoLido, lerArquivo } from "../lib/importar-orcamento/ler";
import { reconhecer } from "../lib/importar-orcamento/reconhecer";
import type { Ajustes, Composicao, Folha, ItemSintetico, Leitura } from "../lib/importar-orcamento/tipos";
import { bdiPadrao, custoUnitario, encargosDaBase, TIPOS_OBRA_BDI, type TipoObraBdi, type TipoInsumo } from "./calculo";
import { obraVisivel } from "./imoveis";
import type { Ator } from "./obras";
import { exigir, pode, SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
export const LIMITE_ENVIO = 4.5 * 1024 * 1024;
export const MAXIMO_ARQUIVOS = 4;

export type ArquivoEnviado = { nome: string; conteudo: Buffer };
export type SituacaoImportacao = "conferencia" | "concluida" | "descartada";

export type Importacao = {
  id: string; situacao: SituacaoImportacao; nome: string | null;
  imovelId: string | null; imovelNome: string | null; obraId: string | null; obraCodigo: string | null; obraNome: string | null;
  orcamentoBaseId: string | null; orcamentoId: string | null;
  leitura: Leitura; ajustes: Ajustes; assinatura: string;
  criadoEm: Date; criadoPor: string | null; criadoPorId: string | null; concluidaEm: Date | null; concluidaPor: string | null;
  arquivos: { id: string; nome: string; tamanho: number; enviadoEm: Date }[];
};

/** Mesma importação enviada antes (mesmos arquivos). */
export class ImportacaoRepetida extends ErroDeRegra {
  constructor(public anterior: { id: string; situacao: SituacaoImportacao; orcamentoId: string | null; criadoEm: Date }) {
    super(anterior.situacao === "concluida"
      ? "Estes arquivos já foram importados e viraram orçamento."
      : "Estes arquivos já foram enviados e a conferência está em aberto.");
    this.name = "ImportacaoRepetida";
  }
}

const mimeDe = (nome: string) => (/\.csv$/i.test(nome) ? "text/csv"
  : /\.xlsm$/i.test(nome) ? "application/vnd.ms-excel.sheet.macroEnabled.12" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

async function lerTodos(arquivos: ArquivoEnviado[]): Promise<Folha[]> {
  const folhas: Folha[] = [];
  const erros: string[] = [];
  for (const f of arquivos) {
    try { folhas.push(...(await lerArquivo(f.nome, f.conteudo))); } catch (e) {
      if (e instanceof ArquivoNaoLido) erros.push(`${f.nome}: ${e.message}`); else throw e;
    }
  }
  if (erros.length) throw new ErroDeRegra(erros.join(" "));
  return folhas;
}

/** Quem vê a importação: quem enviou, e quem vê orçamentos da obra (ou todos, a direção). */
function visivel(a: Ator, n: number) {
  if (!pode(a, "orcamento.ver")) return { sql: "false", params: [] as unknown[] };
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  const ob = obraVisivel(a, "b", n);
  return { sql: `(m.criado_por = $${n} or (m.obra_id is not null and ${ob.sql}))`, params: [a.id] };
}

async function conferirDestino(c: PoolClient, a: Ator, d: { imovelId?: string | null; obraId?: string | null; orcamentoBaseId?: string | null }) {
  if (d.imovelId) {
    if (!uuid(d.imovelId)) throw new ErroDeRegra("Imóvel não encontrado.");
    const i = (await c.query("select situacao from imovel where id = $1", [d.imovelId])).rows[0];
    if (!i) throw new ErroDeRegra("Imóvel não encontrado.");
    if (i.situacao !== "ativo") throw new ErroDeRegra("Este imóvel está inativo.");
  }
  if (d.obraId) {
    if (!uuid(d.obraId)) throw new ErroDeRegra("Obra não encontrada.");
    const ob = obraVisivel(a, "b", 2);
    const o = (await c.query(`select b.situacao, b.imovel_id from obra b where b.id = $1 and ${ob.sql}`, [d.obraId, ...ob.params])).rows[0];
    if (!o) throw new ErroDeRegra("Obra não encontrada ou fora do seu acesso.");
    if (["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(o.situacao)) throw new ErroDeRegra("Escolha uma obra em andamento.");
    if (d.imovelId && o.imovel_id && o.imovel_id !== d.imovelId) throw new ErroDeRegra("A obra está em outro imóvel. Escolha a obra deste imóvel ou importe sem obra.");
  }
  if (d.orcamentoBaseId) {
    if (!uuid(d.orcamentoBaseId)) throw new ErroDeRegra("Orçamento não encontrado.");
    const o = (await c.query("select situacao, obra_id from orcamento where id = $1", [d.orcamentoBaseId])).rows[0];
    if (!o) throw new ErroDeRegra("Orçamento não encontrado.");
    if (o.situacao !== "aprovado" || !o.obra_id) throw new ErroDeRegra("Só orçamento aprovado de obra recebe revisão por planilha. Um rascunho se edita direto.");
  }
}

/**
 * Recebe as planilhas, lê e guarda para conferência. Nada vira orçamento aqui.
 * Os mesmos arquivos já enviados são avisados (com `repetir` a pessoa importa de novo mesmo assim).
 */
export async function enviarPlanilhas(
  a: Ator, d: { arquivos: ArquivoEnviado[]; imovelId?: string | null; obraId?: string | null; orcamentoBaseId?: string | null; repetir?: boolean },
): Promise<string> {
  exigir(a, "orcamento.editar");
  const arquivos = d.arquivos.filter((f) => f.conteudo.length > 0);
  if (!arquivos.length) throw new ErroDeRegra("Escolha a planilha sintética, a analítica ou um arquivo com as duas.");
  if (arquivos.length > MAXIMO_ARQUIVOS) throw new ErroDeRegra(`Envie até ${MAXIMO_ARQUIVOS} arquivos.`);
  if (arquivos.reduce((s, f) => s + f.conteudo.length, 0) > LIMITE_ENVIO) throw new ErroDeRegra("Os arquivos passam de 4,5 MB juntos. Apague abas que não são do orçamento e envie de novo.");
  const folhas = await lerTodos(arquivos);
  const leitura = reconhecer(folhas);
  const assinatura = sha(Buffer.from(arquivos.map((f) => sha(f.conteudo)).sort().join("|")));
  const arm = armazenamento();
  const enviados: string[] = [];
  try {
    return await comContexto(ctx(a), async (c) => {
      await conferirDestino(c, a, d);
      await c.query("select pg_advisory_xact_lock(hashtext($1))", [`importacao:${a.orgaoId}:${assinatura}`]);
      const anterior = (await c.query(
        `select id, situacao, orcamento_id as "orcamentoId", criado_em as "criadoEm" from orcamento_importacao
          where assinatura = $1 and situacao <> 'descartada' order by criado_em desc limit 1`, [assinatura])).rows[0];
      if (anterior && !d.repetir) throw new ImportacaoRepetida(anterior);
      const id = randomUUID();
      const nome = leitura.itens.length ? arquivos[0].nome.replace(/\.(xlsx|xlsm|csv)$/i, "") : null;
      await c.query(
        `insert into orcamento_importacao (id, orgao_id, imovel_id, obra_id, orcamento_base_id, nome, assinatura, leitura, criado_por)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, a.orgaoId, d.imovelId || null, d.obraId || null, d.orcamentoBaseId || null, nome, assinatura, JSON.stringify(leitura), a.id]);
      for (const f of arquivos) {
        const arqId = randomUUID();
        let caminho: string | null = null;
        if (arm) {
          caminho = caminhoDoArquivo(a.orgaoId, "importacoes", id, `${arqId}.${/\.csv$/i.test(f.nome) ? "csv" : "xlsx"}`);
          enviados.push(caminho);
          await arm.guardar(caminho, f.conteudo, mimeDe(f.nome));
        }
        await c.query(
          `insert into orcamento_importacao_arquivo (id, orgao_id, importacao_id, nome_arquivo, mime, tamanho, sha256, conteudo, arquivo, enviado_por)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [arqId, a.orgaoId, id, f.nome.slice(0, 200), mimeDe(f.nome), f.conteudo.length, sha(f.conteudo), arm ? null : f.conteudo, caminho, a.id]);
      }
      return id;
    });
  } catch (e) {
    // Falha no meio: o que foi para o armazenamento sai junto (o banco já desfez a transação).
    if (enviados.length) await arm?.remover(enviados).catch(() => {});
    throw e;
  }
}

const COLUNAS = `m.id, m.situacao, m.nome, m.imovel_id as "imovelId", i.nome as "imovelNome", m.obra_id as "obraId", b.codigo as "obraCodigo", b.nome as "obraNome",
  m.orcamento_base_id as "orcamentoBaseId", m.orcamento_id as "orcamentoId", m.leitura, m.ajustes, m.assinatura, m.criado_em as "criadoEm",
  u.nome as "criadoPor", m.criado_por as "criadoPorId", m.concluida_em as "concluidaEm", uc.nome as "concluidaPor"`;
const DE = `from orcamento_importacao m left join imovel i on i.id = m.imovel_id left join obra b on b.id = m.obra_id
  left join usuario u on u.id = m.criado_por left join usuario uc on uc.id = m.concluida_por`;

async function carregar(c: PoolClient, a: Ator, id: string, travar = false): Promise<Importacao> {
  if (!uuid(id)) throw new ErroDeRegra("Importação não encontrada.");
  const v = visivel(a, 2);
  if (travar) await c.query("select id from orcamento_importacao where id = $1 for update", [id]);
  const m = (await c.query(`select ${COLUNAS} ${DE} where m.id = $1 and ${v.sql}`, [id, ...v.params])).rows[0];
  if (!m) throw new ErroDeRegra("Importação não encontrada ou fora do seu acesso.");
  const arquivos = (await c.query(
    `select id, nome_arquivo as nome, tamanho, enviado_em as "enviadoEm" from orcamento_importacao_arquivo where importacao_id = $1 order by enviado_em, nome_arquivo`, [id])).rows;
  return { ...m, arquivos };
}

export async function obterImportacao(a: Ator, id: string): Promise<Importacao & { conferencia: Conferencia; padrao: Regra }> {
  if (!pode(a, "orcamento.ver")) throw new SemPermissao();
  return comContexto(ctx(a), async (c) => {
    const m = await carregar(c, a, id);
    const padrao = (await c.query("select arredondamento from orgao where id = $1", [a.orgaoId])).rows[0]?.arredondamento ?? "arredondar";
    return { ...m, padrao, conferencia: conferir(m.leitura, m.ajustes, padrao) };
  });
}

export async function listarImportacoes(a: Ator, f: { imovelId?: string; obraId?: string } = {}) {
  if (!pode(a, "orcamento.ver")) return [];
  return comContexto(ctx(a), async (c) => {
    const v = visivel(a, 1);
    const p: unknown[] = [...v.params]; const cond = [v.sql, "m.situacao = 'conferencia'"];
    if (uuid(f.imovelId)) { p.push(f.imovelId); cond.push(`m.imovel_id = $${p.length}`); }
    if (uuid(f.obraId)) { p.push(f.obraId); cond.push(`m.obra_id = $${p.length}`); }
    return (await c.query(
      `select m.id, m.nome, m.criado_em as "criadoEm", u.nome as "criadoPor", jsonb_array_length(m.leitura->'itens') as itens
         from orcamento_importacao m left join obra b on b.id = m.obra_id left join usuario u on u.id = m.criado_por
        where ${cond.join(" and ")} order by m.criado_em desc limit 20`, p)).rows as { id: string; nome: string | null; criadoEm: Date; criadoPor: string | null; itens: number }[];
  });
}

/** Arquivo enviado, para baixar de novo. */
export async function arquivoDaImportacao(a: Ator, importacaoId: string, arquivoId: string) {
  return comContexto(ctx(a), async (c) => {
    await carregar(c, a, importacaoId);
    if (!uuid(arquivoId)) throw new ErroDeRegra("Arquivo não encontrado.");
    const r = (await c.query("select nome_arquivo as nome, mime, conteudo, arquivo from orcamento_importacao_arquivo where id = $1 and importacao_id = $2", [arquivoId, importacaoId])).rows[0];
    if (!r) throw new ErroDeRegra("Arquivo não encontrado.");
    const bytes: Buffer | null = r.conteudo ?? (r.arquivo ? await armazenamento()?.ler(r.arquivo) ?? null : null);
    if (!bytes) throw new ErroDeRegra("Arquivo indisponível no armazenamento.");
    return { nome: r.nome as string, mime: r.mime as string, bytes };
  });
}

async function bytesDosArquivos(c: PoolClient, id: string): Promise<ArquivoEnviado[]> {
  const rows = (await c.query("select nome_arquivo as nome, conteudo, arquivo from orcamento_importacao_arquivo where importacao_id = $1 order by enviado_em, nome_arquivo", [id])).rows;
  const out: ArquivoEnviado[] = [];
  for (const r of rows) {
    const b: Buffer | null = r.conteudo ?? (r.arquivo ? await armazenamento()?.ler(r.arquivo) ?? null : null);
    if (!b) throw new ErroDeRegra(`O arquivo ${r.nome} não está mais disponível. Envie as planilhas de novo.`);
    out.push({ nome: r.nome, conteudo: b });
  }
  return out;
}

/** Guarda as correções da conferência. Classificação e colunas mudam a leitura: os arquivos são lidos de novo. */
export async function salvarAjustes(a: Ator, id: string, novos: Ajustes) {
  exigir(a, "orcamento.editar");
  await comContexto(ctx(a), async (c) => {
    const m = await carregar(c, a, id, true);
    if (m.situacao !== "conferencia") throw new ErroDeRegra("Esta importação já foi encerrada.");
    const ajustes: Ajustes = { ...m.ajustes, ...novos };
    for (const k of Object.keys(ajustes) as (keyof Ajustes)[]) if (ajustes[k] === undefined) delete ajustes[k];
    const releitura = JSON.stringify([m.ajustes.tipos, m.ajustes.colunas, m.ajustes.unitarioComBdi, m.ajustes.bdi]) !==
      JSON.stringify([ajustes.tipos, ajustes.colunas, ajustes.unitarioComBdi, ajustes.bdi]);
    const leitura = releitura ? reconhecer(await lerTodos(await bytesDosArquivos(c, id)), ajustes) : m.leitura;
    // Itens mudam de posição quando a leitura muda: escolhas e exclusões antigas deixam de valer.
    if (releitura && leitura.itens.length !== m.leitura.itens.length) { delete ajustes.escolhas; delete ajustes.excluidos; }
    await c.query("update orcamento_importacao set ajustes = $2, leitura = $3 where id = $1", [id, JSON.stringify(ajustes), JSON.stringify(leitura)]);
  });
}

/** Junta mais planilhas à mesma conferência (ex.: a analítica que chegou depois). */
export async function anexarPlanilhas(a: Ator, id: string, novos: ArquivoEnviado[]) {
  exigir(a, "orcamento.editar");
  const arquivos = novos.filter((f) => f.conteudo.length > 0);
  if (!arquivos.length) throw new ErroDeRegra("Escolha o arquivo.");
  await lerTodos(arquivos);
  const arm = armazenamento();
  const enviados: string[] = [];
  try {
    await comContexto(ctx(a), async (c) => {
      const m = await carregar(c, a, id, true);
      if (m.situacao !== "conferencia") throw new ErroDeRegra("Esta importação já foi encerrada.");
      if (m.arquivos.length + arquivos.length > MAXIMO_ARQUIVOS) throw new ErroDeRegra(`Cada importação aceita até ${MAXIMO_ARQUIVOS} arquivos.`);
      for (const f of arquivos) {
        const arqId = randomUUID();
        let caminho: string | null = null;
        if (arm) {
          caminho = caminhoDoArquivo(a.orgaoId, "importacoes", id, `${arqId}.${/\.csv$/i.test(f.nome) ? "csv" : "xlsx"}`);
          enviados.push(caminho);
          await arm.guardar(caminho, f.conteudo, mimeDe(f.nome));
        }
        await c.query(
          `insert into orcamento_importacao_arquivo (id, orgao_id, importacao_id, nome_arquivo, mime, tamanho, sha256, conteudo, arquivo, enviado_por)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [arqId, a.orgaoId, id, f.nome.slice(0, 200), mimeDe(f.nome), f.conteudo.length, sha(f.conteudo), arm ? null : f.conteudo, caminho, a.id]);
      }
      const todos = await bytesDosArquivos(c, id);
      const leitura = reconhecer(await lerTodos(todos), m.ajustes);
      const assinatura = sha(Buffer.from(todos.map((f) => sha(f.conteudo)).sort().join("|")));
      await c.query("update orcamento_importacao set leitura = $2, assinatura = $3 where id = $1", [id, JSON.stringify(leitura), assinatura]);
    });
  } catch (e) {
    if (enviados.length) await arm?.remover(enviados).catch(() => {});
    throw e;
  }
}

export async function descartarImportacao(a: Ator, id: string) {
  exigir(a, "orcamento.editar");
  await comContexto(ctx(a), async (c) => {
    const m = await carregar(c, a, id, true);
    if (m.situacao !== "conferencia") throw new ErroDeRegra("Esta importação já foi encerrada.");
    await c.query("update orcamento_importacao set situacao = 'descartada' where id = $1", [id]);
  });
}

// ---------------------------------------------------------------------------
// Diferenças em relação a um orçamento existente (revisão por planilha)
// ---------------------------------------------------------------------------
export type Diferenca = { tipo: "novo" | "saiu" | "quantidade" | "preco"; codigo: string | null; descricao: string; antes?: string; depois?: string };

export async function diferencasComBase(a: Ator, id: string): Promise<Diferenca[] | null> {
  return comContexto(ctx(a), async (c) => {
    const m = await carregar(c, a, id);
    if (!m.orcamentoBaseId) return null;
    const conf = conferir(m.leitura, m.ajustes);
    const base = (await c.query("select codigo, descricao, quantidade::text, custo_unitario::text from orcamento_item where orcamento_id = $1", [m.orcamentoBaseId])).rows as
      { codigo: string | null; descricao: string; quantidade: string; custo_unitario: string | null }[];
    const chave = (codigo: string | null, descricao: string) => `${(codigo ?? "").toUpperCase()}|${descricao.trim().toUpperCase().slice(0, 80)}`;
    const antes = new Map(base.map((b) => [chave(b.codigo, b.descricao), b]));
    const out: Diferenca[] = [];
    const vistos = new Set<string>();
    for (const i of conf.itens) {
      if (i.situacao === "excluido") continue;
      const k = chave(i.item.codigo, i.item.descricao);
      vistos.add(k);
      const b = antes.get(k);
      if (!b) { out.push({ tipo: "novo", codigo: i.item.codigo, descricao: i.item.descricao }); continue; }
      const q = i.item.quantidade == null ? null : i.item.quantidade.toFixed(4);
      if (q != null && dec(q) !== dec(b.quantidade)) out.push({ tipo: "quantidade", codigo: i.item.codigo, descricao: i.item.descricao, antes: b.quantidade, depois: q });
      if (i.custoAdotado && b.custo_unitario && dec(i.custoAdotado) !== dec(b.custo_unitario)) out.push({ tipo: "preco", codigo: i.item.codigo, descricao: i.item.descricao, antes: b.custo_unitario, depois: i.custoAdotado });
    }
    for (const [k, b] of antes) if (!vistos.has(k)) out.push({ tipo: "saiu", codigo: b.codigo, descricao: b.descricao });
    return out;
  });
}

// ---------------------------------------------------------------------------
// Conclusão: vira orçamento em rascunho
// ---------------------------------------------------------------------------
type LinhaGravada = { codigo: string; descricao: string; unidade: string; tipo: TipoInsumo; coeficiente: string; preco: string | null; fonte: string | null; ordem: number };

const fonteEnum = (t: string | null): string | null => {
  const n = (t ?? "").toLowerCase();
  if (/sinapi/.test(n)) return "sinapi";
  if (/sicro/.test(n)) return "sicro";
  if (/^sco/.test(n)) return "sco";
  if (n) return "propria";
  return null;
};

const custoDasLinhas = (linhas: LinhaGravada[], regra: Regra) =>
  custoUnitario(linhas.map((l) => ({ coeficiente: dec(l.coeficiente), preco: l.preco == null ? null : dec(l.preco), tipo: l.tipo })), regra);

/**
 * Linhas do item. Com a analítica, as linhas dela; se a soma ficar abaixo do custo da sintética por arredondamento
 * feito linha a linha na planilha, entra uma linha de ajuste visível, para o item valer exatamente o que a planilha diz.
 * Se ficar acima, vale a sintética em linha única (a analítica continua registrada na origem do item).
 */
function linhasDoItem(i: ItemSintetico, k: Composicao | null, custoSintetico: string, regra: Regra): LinhaGravada[] {
  if (k) {
    const linhas: LinhaGravada[] = k.linhas.map((l, n) => ({
      codigo: (l.codigo || "-").slice(0, 60), descricao: l.descricao.slice(0, 500), unidade: (l.unidade || "UN").slice(0, 20), tipo: l.tipo,
      coeficiente: texto(dec(l.coeficiente), 7), preco: l.preco == null ? null : texto(dec(l.preco), 2), fonte: fonteEnum(l.fonteTexto) ?? k.fonte, ordem: n,
    }));
    const cu = custoDasLinhas(linhas, regra);
    const diferenca = cu.semPreco ? 0n : dec(custoSintetico) - cu.total;
    if (diferenca === 0n) return linhas;
    if (diferenca > 0n) {
      return [...linhas, {
        codigo: "AJUSTE", descricao: "Diferença de arredondamento da planilha", unidade: "UN", tipo: "servico",
        coeficiente: "1.0000000", preco: texto(diferenca, 2), fonte: k.fonte, ordem: linhas.length,
      }];
    }
  }
  return [{ codigo: (i.codigo ?? "IMP").slice(0, 60), descricao: i.descricao.slice(0, 500), unidade: i.unidade || "UN", tipo: "servico", coeficiente: "1.0000000", preco: custoSintetico, fonte: i.fonte, ordem: 0 }];
}

export type DadosConclusao = { nome: string; tabelaId: string; tipoObraBdi?: string | null };

export async function concluirImportacao(a: Ator, id: string, d: DadosConclusao): Promise<string> {
  exigir(a, "orcamento.editar");
  if (!d.nome?.trim()) throw new ErroDeRegra("Informe o nome do orçamento.");
  if (!uuid(d.tabelaId)) throw new ErroDeRegra("Escolha a base de preços de referência.");
  const tipoBdi: TipoObraBdi = d.tipoObraBdi && (TIPOS_OBRA_BDI as readonly string[]).includes(d.tipoObraBdi) ? d.tipoObraBdi as TipoObraBdi : "edificacoes";
  return comContexto(ctx(a), async (c) => {
    // A trava na linha impede dois cliques gerarem dois orçamentos.
    const m = await carregar(c, a, id, true);
    if (m.situacao === "concluida") throw new ErroDeRegra("Esta importação já virou orçamento.");
    if (m.situacao !== "conferencia") throw new ErroDeRegra("Esta importação foi descartada.");
    await conferirDestino(c, a, { imovelId: m.obraId ? null : m.imovelId, obraId: m.obraId, orcamentoBaseId: m.orcamentoBaseId });
    const padrao: Regra = (await c.query("select arredondamento from orgao where id = $1", [a.orgaoId])).rows[0]?.arredondamento ?? "arredondar";
    const conf = conferir(m.leitura, m.ajustes, padrao);
    if (!conf.podeConcluir) throw new ErroDeRegra(conf.criticos[0]?.texto ?? "Resolva as pendências da conferência antes de concluir.");
    const t = (await c.query("select id, fonte, uf, to_char(mes, 'YYYY-MM') as mes, regime, situacao, extract(year from mes)::int as ano from tabela_preco where id = $1", [d.tabelaId])).rows[0];
    if (!t || t.situacao !== "liberada") throw new ErroDeRegra("Escolha uma base de preços liberada.");
    const base = m.leitura.base;
    const mes = `${(base?.mes ?? t.mes)}-01`;
    const regime = base?.regime ?? t.regime;
    const desonerado = regime === "desonerado";
    const enc = encargosDaBase(t.fonte, t.uf, Number(mes.slice(0, 4)), regime);
    const bdiImportado = conf.bdi ? {
      obra: conf.bdi.valor, fornecimento: conf.bdiFornecimento?.valor ?? null,
      origem: `${conf.bdi.origem}${conf.bdiFornecimento ? `; fornecimento: ${conf.bdiFornecimento.origem}` : ""}`,
    } : null;

    // Revisão de orçamento aprovado: nova versão na mesma obra e no mesmo número.
    let obraId = m.obraId, numero: number, versao = 1, anterior: string | null = null;
    if (m.orcamentoBaseId) {
      const b = (await c.query("select obra_id, numero from orcamento where id = $1", [m.orcamentoBaseId])).rows[0];
      if ((await c.query("select 1 from orcamento where obra_id = $1 and numero = $2 and situacao = 'rascunho'", [b.obra_id, b.numero])).rowCount) {
        throw new ErroDeRegra("Já existe uma versão em elaboração deste orçamento.");
      }
      obraId = b.obra_id; numero = b.numero; anterior = m.orcamentoBaseId;
      versao = (await c.query("select max(versao) + 1 as v from orcamento where obra_id = $1 and numero = $2", [b.obra_id, b.numero])).rows[0].v;
    } else {
      await c.query("select pg_advisory_xact_lock(hashtext($1))", [`orcamento:${obraId ?? a.orgaoId}`]);
      numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from orcamento where orgao_id = $1 and obra_id is not distinct from $2::uuid", [a.orgaoId, obraId])).rows[0].n;
    }
    const orcId = (await c.query(
      `insert into orcamento (orgao_id, obra_id, numero, versao, versao_anterior_id, nome, tabela_id, fonte, uf, mes, regime, arredondamento, tipo_obra_bdi,
                              bdi_obra, bdi_fornecimento, bdi_importado, encargos_horista, encargos_mensalista, criado_por, modo_montagem, imovel_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'livre',$20) returning id`,
      [a.orgaoId, obraId, numero, versao, anterior, d.nome.trim(), t.id, t.fonte, t.uf, mes, regime, conf.regra, tipoBdi,
        JSON.stringify(bdiPadrao(tipoBdi, desonerado, t.ano)), JSON.stringify(bdiPadrao("fornecimento", desonerado, t.ano)),
        bdiImportado ? JSON.stringify(bdiImportado) : null, enc?.horista ?? null, enc?.mensalista ?? null, a.id, obraId ? null : m.imovelId])).rows[0].id as string;

    const etapas = new Map<string, string>();
    const ordemNaEtapa = new Map<string, number>();
    for (const ic of conf.itens) {
      if (ic.situacao === "excluido") continue;
      const i = ic.item;
      let etapaId = etapas.get(i.etapa);
      if (!etapaId) {
        etapaId = (await c.query("insert into orcamento_etapa (orgao_id, orcamento_id, ordem, nome) values ($1,$2,$3,$4) returning id",
          [a.orgaoId, orcId, etapas.size + 1, i.etapa.slice(0, 200)])).rows[0].id as string;
        etapas.set(i.etapa, etapaId);
      }
      const ordem = (ordemNaEtapa.get(etapaId) ?? 0) + 1;
      ordemNaEtapa.set(etapaId, ordem);
      const k = ic.composicao != null ? m.leitura.composicoes[ic.composicao] : null;
      const usarAnalitica = k != null && (ic.situacao === "ok" || ic.situacao === "arredondamento" || ic.usa === "analitica");
      const linhas = linhasDoItem(i, usarAnalitica ? k : null, ic.custoAdotado ?? "0", conf.regra);
      const cu = custoDasLinhas(linhas, conf.regra);
      const origem = {
        arquivo: i.origem.arquivo, aba: i.origem.aba, linha: i.origem.linha, item: i.item, base: i.fonteTexto,
        custoUnitario: i.custoUnitario, precoUnitario: i.precoUnitario, total: i.totalArquivo,
        ...(k ? { analitica: { arquivo: k.origem.arquivo, aba: k.origem.aba, linha: k.origem.linha, custo: k.custoInformado, usada: usarAnalitica } } : {}),
      };
      const memoria = `Item ${i.item ?? ordem} da planilha importada (${origemTxt(i.origem)}).`;
      const itemId = (await c.query(
        `insert into orcamento_item (orgao_id, orcamento_id, etapa_id, ordem, modo, fonte, codigo, descricao, unidade, quantidade,
            custo_unitario, custo_material, custo_mao_obra, custo_equipamento, tipo_bdi, memoria, tabela_id, origem_planilha, criado_por)
         values ($1,$2,$3,$4,'servico',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,null,$16,$17) returning id`,
        [a.orgaoId, orcId, etapaId, ordem, i.fonte, i.codigo, i.descricao.slice(0, 1000), (i.unidade || "UN").slice(0, 20), dec(i.quantidade!.toFixed(4)) > 0n ? i.quantidade!.toFixed(4) : "1",
          cu.semPreco ? null : texto(cu.total), cu.semPreco ? null : texto(cu.material), cu.semPreco ? null : texto(cu.maoDeObra), cu.semPreco ? null : texto(cu.equipamento),
          i.tipoBdi, memoria, JSON.stringify(origem), a.id])).rows[0].id as string;
      await c.query(
        `insert into orcamento_item_insumo (orgao_id, item_id, codigo, descricao, unidade, tipo, coeficiente, preco, fonte, ordem)
         select $1, $2, * from unnest($3::text[], $4::text[], $5::text[], $6::tipo_insumo[], $7::numeric[], $8::numeric[], $9::fonte_preco[], $10::int[])`,
        [a.orgaoId, itemId, linhas.map((l) => l.codigo), linhas.map((l) => l.descricao), linhas.map((l) => l.unidade), linhas.map((l) => l.tipo),
          linhas.map((l) => l.coeficiente), linhas.map((l) => l.preco), linhas.map((l) => l.fonte), linhas.map((l) => l.ordem)]);
    }
    await c.query(
      `update orcamento_importacao set situacao = 'concluida', orcamento_id = $2, concluida_por = $3, concluida_em = now(), nome = $4 where id = $1`,
      [id, orcId, a.id, d.nome.trim()]);
    return orcId;
  });
}

/** Importação que gerou o orçamento (para mostrar a origem na tela do orçamento). */
export async function importacaoDoOrcamento(a: Ator, orcamentoId: string) {
  if (!uuid(orcamentoId)) return null;
  return comContexto(ctx(a), async (c) => (await c.query(
    `select m.id, m.concluida_em as "concluidaEm", u.nome as "concluidaPor",
            (select string_agg(nome_arquivo, ', ' order by enviado_em) from orcamento_importacao_arquivo f where f.importacao_id = m.id) as arquivos
       from orcamento_importacao m left join usuario u on u.id = m.concluida_por where m.orcamento_id = $1`, [orcamentoId])).rows[0] ?? null) as
    Promise<{ id: string; concluidaEm: Date; concluidaPor: string | null; arquivos: string } | null>;
}
