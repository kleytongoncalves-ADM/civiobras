import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { armazenamento, caminhoDoArquivo } from "../lib/armazenamento";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { base, evento, justificar, lerPrazo } from "./cotacoes";
import { conferirArquivo, type Arquivo } from "./documentos";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";

/**
 * Anexos da cotação e rodada de negociação.
 * - A equipe anexa projeto, especificação ou memorial; todos os convidados veem.
 * - Cada fornecedor anexa catálogo ou ficha técnica junto da proposta; só a equipe e ele veem.
 * - Depois do encerramento, a equipe chama alguns fornecedores para melhorar a oferta até um novo prazo.
 */
export type AnexoCotacao = {
  id: string; conviteId: string | null; fornecedor: string | null; nome: string; descricao: string | null; tamanho: number; enviadoEm: Date; enviadoPor: string | null;
};
export type RodadaNegociacao = {
  id: string; numero: number; convites: string[]; fornecedores: string[]; prazo: Date; mensagem: string; abertaPor: string | null; abertaEm: Date; encerradaEm: Date | null;
};

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const tres = (n: number) => String(n).padStart(3, "0");
const dataHora = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);

export async function anexosDaSolicitacao(c: PoolClient, solicitacaoId: string, conviteId?: string): Promise<AnexoCotacao[]> {
  return (await c.query(
    `select x.id, x.convite_id as "conviteId", e.razao_social as fornecedor, x.nome_arquivo as nome, x.descricao, x.tamanho, x.enviado_em as "enviadoEm", u.nome as "enviadoPor"
       from anexo_cotacao x left join convite_cotacao cv on cv.id = x.convite_id left join empresa e on e.id = cv.empresa_id left join usuario u on u.id = x.enviado_por
      where x.solicitacao_id = $1 ${conviteId ? "and (x.convite_id is null or x.convite_id = $2)" : ""}
      order by x.convite_id nulls first, x.enviado_em`, conviteId ? [solicitacaoId, conviteId] : [solicitacaoId])).rows;
}

export async function rodadasDaSolicitacao(c: PoolClient, solicitacaoId: string): Promise<RodadaNegociacao[]> {
  return (await c.query(
    `select r.id, r.numero, r.convites, r.prazo, r.mensagem, u.nome as "abertaPor", r.aberta_em as "abertaEm", r.encerrada_em as "encerradaEm",
            array(select e.razao_social from convite_cotacao cv join empresa e on e.id = cv.empresa_id where cv.id = any(r.convites) order by e.razao_social) as fornecedores
       from rodada_negociacao r left join usuario u on u.id = r.aberta_por where r.solicitacao_id = $1 order by r.numero`, [solicitacaoId])).rows;
}

/** Rodada em andamento, se houver. Serve para barrar quem não foi chamado e avisar quem foi. */
export async function rodadaAberta(c: PoolClient, solicitacaoId: string) {
  return ((await c.query(
    "select id, numero, convites, prazo, mensagem from rodada_negociacao where solicitacao_id = $1 and encerrada_em is null", [solicitacaoId])).rows[0] ?? null) as
    { id: string; numero: number; convites: string[]; prazo: Date; mensagem: string } | null;
}

async function gravarAnexo(c: PoolClient, orgaoId: string, solicitacaoId: string, conviteId: string | null, usuarioId: string | null, f: Arquivo, descricao: string | null) {
  const ok = conferirArquivo(f);
  const id = randomUUID();
  const arm = armazenamento();
  let arquivo: string | null = null;
  if (arm) {
    arquivo = caminhoDoArquivo(orgaoId, "cotacoes", solicitacaoId, `${id}.${ok.ext}`);
    await arm.guardar(arquivo, f.conteudo, ok.mime);
  }
  try {
    await c.query(
      `insert into anexo_cotacao (id, orgao_id, solicitacao_id, convite_id, nome_arquivo, descricao, mime, tamanho, sha256, conteudo, arquivo, enviado_por)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, orgaoId, solicitacaoId, conviteId, ok.nome, descricao, ok.mime, f.conteudo.length, createHash("sha256").update(f.conteudo).digest("hex"),
        arm ? null : f.conteudo, arquivo, usuarioId]);
  } catch (e) {
    if (arm && arquivo) await arm.remover([arquivo]).catch(() => {});
    throw e;
  }
  return { id, nome: ok.nome };
}

const descricaoLimpa = (v: string | null | undefined) => { const t = (v ?? "").trim().slice(0, 200); return t || null; };

/** Anexo da equipe (projeto, especificação, memorial), visível a todos os convidados. */
export async function anexarNaCotacao(a: Ator, id: string, f: Arquivo, descricao?: string | null) {
  exigir(a, "cotacao.solicitar");
  return comContexto(ctx(a), async (c) => {
    const s = await base(c, a, id);
    if (s.situacao === "cancelada" || s.situacao === "apurada") throw new ErroDeRegra("Esta cotação não recebe mais anexos.");
    const r = await gravarAnexo(c, a.orgaoId, id, null, a.id, f, descricaoLimpa(descricao));
    await evento(c, a.orgaoId, id, "anexo", `Anexo incluído: ${r.nome}`, { usuarioId: a.id });
    return r;
  });
}

export async function removerAnexoDaCotacao(a: Ator, id: string, anexoId: string) {
  exigir(a, "cotacao.solicitar");
  if (!uuid(anexoId)) throw new ErroDeRegra("Anexo não encontrado.");
  const arquivo = await comContexto(ctx(a), async (c) => {
    await base(c, a, id);
    const r = (await c.query("delete from anexo_cotacao where id = $1 and solicitacao_id = $2 and convite_id is null returning arquivo, nome_arquivo", [anexoId, id])).rows[0];
    if (!r) throw new ErroDeRegra("Anexo não encontrado.");
    await evento(c, a.orgaoId, id, "anexo", `Anexo retirado: ${r.nome_arquivo}`, { usuarioId: a.id });
    return r.arquivo as string | null;
  });
  if (arquivo) await armazenamento()?.remover([arquivo]).catch(() => {});
}

/** Anexo do fornecedor, enviado junto da proposta enquanto ele pode responder. */
export async function anexarDoFornecedor(orgaoId: string, conviteId: string, f: Arquivo, descricao?: string | null) {
  return comContexto({ usuarioId: null, orgaoId }, async (c) => {
    const cv = (await c.query(
      `select cv.solicitacao_id, e.razao_social, s.situacao, s.prazo from convite_cotacao cv join solicitacao_cotacao s on s.id = cv.solicitacao_id
         join empresa e on e.id = cv.empresa_id where cv.id = $1`, [conviteId])).rows[0];
    if (!cv || cv.situacao !== "aberta" || new Date(cv.prazo).getTime() < Date.now()) throw new ErroDeRegra("O prazo desta cotação terminou.");
    const rodada = await rodadaAberta(c, cv.solicitacao_id);
    if (rodada && !rodada.convites.includes(conviteId)) throw new ErroDeRegra("Esta cotação está em rodada de negociação só com os fornecedores chamados.");
    const n = (await c.query("select count(*)::int as n from anexo_cotacao where convite_id = $1", [conviteId])).rows[0].n;
    if (n >= 10) throw new ErroDeRegra("Limite de 10 anexos por fornecedor nesta cotação.");
    const r = await gravarAnexo(c, orgaoId, cv.solicitacao_id, conviteId, null, f, descricaoLimpa(descricao));
    await evento(c, orgaoId, cv.solicitacao_id, "anexo", `${cv.razao_social} anexou ${r.nome}`, { conviteId });
    return r;
  });
}

/** Conteúdo de um anexo. Quem chama já conferiu o acesso; `conviteId` restringe ao que o fornecedor pode ver. */
export async function lerAnexo(orgaoId: string, usuarioId: string | null, solicitacaoId: string, anexoId: string, conviteId?: string) {
  if (!uuid(anexoId) || !uuid(solicitacaoId)) return null;
  const r = await comContexto({ usuarioId, orgaoId }, async (c) => (await c.query(
    `select nome_arquivo as nome, mime, conteudo, arquivo from anexo_cotacao where id = $1 and solicitacao_id = $2
        ${conviteId ? "and (convite_id is null or convite_id = $3)" : ""}`, conviteId ? [anexoId, solicitacaoId, conviteId] : [anexoId, solicitacaoId])).rows[0]);
  if (!r) return null;
  const bytes: Buffer | null = r.conteudo ?? (r.arquivo ? await armazenamento()?.ler(r.arquivo) ?? null : null);
  return bytes ? { nome: r.nome as string, mime: r.mime as string, bytes } : null;
}

/**
 * Abre uma rodada de negociação com fornecedores que já enviaram proposta. A solicitação volta a
 * receber propostas até o novo prazo, só dessas empresas, e cada uma recebe o aviso na área do fornecedor.
 */
export async function abrirRodada(a: Ator, id: string, d: { conviteIds: string[]; prazo: string; mensagem: string }) {
  exigir(a, "cotacao.solicitar");
  const mensagem = justificar(d.mensagem);
  const prazo = lerPrazo(d.prazo);
  const convites = [...new Set(d.conviteIds.filter(uuid))];
  if (!convites.length) throw new ErroDeRegra("Escolha ao menos um fornecedor para negociar.");
  return comContexto(ctx(a), async (c) => {
    const s = await base(c, a, id);
    if (s.situacao !== "encerrada") throw new ErroDeRegra(s.situacao === "apurada" ? "A cotação já foi homologada. Para negociar, reabra a cotação." : "A negociação abre depois do encerramento do prazo de respostas.");
    const numero = (await c.query("select coalesce(max(numero), 0) + 1 as n from rodada_negociacao where solicitacao_id = $1", [id])).rows[0].n as number;
    await c.query(
      "insert into rodada_negociacao (orgao_id, solicitacao_id, numero, convites, prazo, mensagem, aberta_por) values ($1,$2,$3,$4,$5,$6,$7)",
      [a.orgaoId, id, numero, convites, prazo, mensagem, a.id]);
    await c.query("update solicitacao_cotacao set situacao = 'aberta', prazo = $2, encerrada_em = null where id = $1", [id, prazo]);
    const nomes = (await c.query(
      "select e.razao_social from convite_cotacao cv join empresa e on e.id = cv.empresa_id where cv.id = any($1::uuid[]) order by 1", [convites])).rows.map((x) => x.razao_social as string);
    await evento(c, a.orgaoId, id, "negociacao", `Rodada de negociação ${numero} aberta com ${nomes.join(", ")}`, { usuarioId: a.id, detalhe: { prazo, mensagem, convites } });
    await c.query(
      `insert into mensagem_fornecedor (conta_id, orgao_id, convite_id, tipo, titulo, texto)
       select d.conta_id, d.orgao_id, d.convite_id, 'aviso', $2, $3 from convite_da_conta d where d.convite_id = any($1::uuid[])`,
      [convites, `Rodada de negociação: cotação nº ${tres(s.numero)}`, `${s.titulo} · envie a nova oferta até ${dataHora(prazo)}. ${mensagem}`]);
    return { numero, fornecedores: nomes, prazo };
  });
}

/** Anexo para a equipe: confere o acesso à solicitação antes de buscar o arquivo. */
export async function anexoParaEquipe(a: Ator, id: string, anexoId: string) {
  exigir(a, "cotacao.ver");
  await comContexto(ctx(a), (c) => base(c, a, id));
  return lerAnexo(a.orgaoId, a.id, id, anexoId);
}

/** Anexo para o fornecedor: os da equipe e os que ele mesmo enviou. */
export async function anexoParaFornecedor(orgaoId: string, conviteId: string, anexoId: string) {
  const sid = await comContexto({ usuarioId: null, orgaoId }, async (c) =>
    (await c.query("select solicitacao_id from convite_cotacao where id = $1", [conviteId])).rows[0]?.solicitacao_id as string | undefined);
  return sid ? lerAnexo(orgaoId, null, sid, anexoId, conviteId) : null;
}

/** Resposta HTTP de um anexo, sempre como download (o conteúdo vem de fora do sistema). */
export function respostaDoAnexo(f: { nome: string; mime: string; bytes: Buffer }) {
  const nome = f.nome.replace(/["\\\r\n]/g, "_");
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.bytes.length),
      "Content-Disposition": `attachment; filename="${nome.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "private, max-age=86400, immutable",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
