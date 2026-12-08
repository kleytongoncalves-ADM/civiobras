import { createHash } from "node:crypto";
import { pool } from "../lib/db";

export type OrigemDoErro = "navegador" | "servidor";

export type ErroRegistrado = {
  id: number; origem: OrigemDoErro; mensagem: string; pilha: string | null; pagina: string | null; navegador: string | null;
  ocorrencias: number; primeira_em: Date; ultima_em: Date; resolvido_em: Date | null;
  usuario_nome: string | null; orgao_nome: string | null;
};

/** Limite de erros diferentes por dia: um defeito em laço não enche o banco. */
const MAX_NOVOS_POR_DIA = 500;

/**
 * Caminho da página sem consulta nem códigos: ids e links individuais (convite, cotação, nova senha)
 * viram marcadores, para nada sensível ficar guardado e erros da mesma página se juntarem.
 */
export function caminhoSeguro(pagina: string | null | undefined): string | null {
  if (!pagina) return null;
  let p = pagina.trim();
  try { p = new URL(p, "http://x").pathname; } catch { return null; }
  return p
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]")
    .replace(/\/[A-Za-z0-9_-]{20,}(?=\/|$)/g, "/[código]")
    .replace(/\/\d+(?=\/|$)/g, "/[n]")
    .slice(0, 300);
}

/** Tira consultas de endereços dentro da pilha (podem levar códigos) e limita o tamanho. */
function pilhaSegura(pilha: string | null | undefined): string | null {
  if (!pilha) return null;
  return pilha.replace(/\?[^\s):]*/g, "").split("\n").slice(0, 25).join("\n").slice(0, 4000);
}

/**
 * Anota um erro visto por um usuário. Erros iguais somam no contador da mesma linha.
 * Uma falha ao anotar nunca pode virar outro erro na tela.
 */
export async function registrarErro(d: {
  origem: OrigemDoErro; mensagem: string; pilha?: string | null; pagina?: string | null; navegador?: string | null;
  usuarioId?: string | null; orgaoId?: string | null;
}) {
  try {
    const mensagem = (d.mensagem || "Erro sem mensagem").replace(/\s+/g, " ").trim().slice(0, 500);
    const pagina = caminhoSeguro(d.pagina);
    const chave = createHash("sha256").update(`${d.origem}|${mensagem}|${pagina ?? ""}`).digest("hex").slice(0, 40);
    const atualizado = await pool().query(
      `update erro_registrado set ocorrencias = ocorrencias + 1, ultima_em = now(), resolvido_em = null,
              usuario_id = coalesce($2, usuario_id), orgao_id = coalesce($3, orgao_id)
        where chave = $1`, [chave, d.usuarioId ?? null, d.orgaoId ?? null]);
    if (atualizado.rowCount) return;
    const hoje = await pool().query("select count(*)::int as n from erro_registrado where primeira_em > now() - interval '1 day'");
    if (hoje.rows[0].n >= MAX_NOVOS_POR_DIA) return;
    await pool().query(
      `insert into erro_registrado (chave, origem, mensagem, pilha, pagina, navegador, usuario_id, orgao_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (chave) do update set ocorrencias = erro_registrado.ocorrencias + 1, ultima_em = now(), resolvido_em = null`,
      [chave, d.origem, mensagem, pilhaSegura(d.pilha), pagina, (d.navegador || "").slice(0, 200) || null, d.usuarioId ?? null, d.orgaoId ?? null]);
  } catch (e) {
    console.error("erro não registrado:", e instanceof Error ? e.message : e);
  }
}

export async function listarErros(incluirResolvidos = false): Promise<ErroRegistrado[]> {
  const r = await pool().query(
    `select e.id, e.origem, e.mensagem, e.pilha, e.pagina, e.navegador, e.ocorrencias, e.primeira_em, e.ultima_em, e.resolvido_em,
            u.nome as usuario_nome, o.nome as orgao_nome
       from erro_registrado e
       left join usuario u on u.id = e.usuario_id
       left join orgao o on o.id = e.orgao_id
      where $1 or e.resolvido_em is null
      order by e.resolvido_em is not null, e.ultima_em desc
      limit 300`, [incluirResolvidos]);
  return r.rows;
}

export async function marcarErroResolvido(id: number, resolvido: boolean) {
  await pool().query("update erro_registrado set resolvido_em = case when $2 then now() else null end where id = $1", [id, resolvido]);
}
