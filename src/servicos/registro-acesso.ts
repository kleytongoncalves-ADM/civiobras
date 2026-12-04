import { createHash } from "node:crypto";
import { pool } from "../lib/db";

export type AreaDeAcesso = "sistema" | "fornecedor" | "plataforma";
export type EventoDeAcesso = "entrada" | "entrada_recusada" | "saida" | "senha_trocada" | "senha_pedida" | "senha_redefinida" | "cadastro" | "segunda_etapa_ativada" | "segunda_etapa_desativada";

/** Janela e limites das tentativas. Folgados para não travar um órgão inteiro que sai pela mesma rede. */
export const MINUTOS_JANELA = 15;
export const MAX_RECUSAS_POR_REDE = 30;
export const MAX_RECUSAS_POR_EMAIL = 5;
export const MAX_PEDIDOS_POR_REDE = 10;

/** O endereço de rede não é guardado: só um resumo que permite contar tentativas da mesma origem. */
export function resumoDaRede(rede: string | null | undefined): string | null {
  const r = (rede ?? "").trim();
  return r ? createHash("sha256").update(`civiobras-rede:${r}`).digest("hex").slice(0, 32) : null;
}

/**
 * Anota um evento de acesso. Nunca recebe senha, token ou cookie.
 * Uma falha ao anotar não pode impedir ninguém de entrar ou sair.
 */
export async function registrarAcesso(area: AreaDeAcesso, evento: EventoDeAcesso, d: { email?: string | null; rede?: string | null } = {}) {
  try {
    await pool().query("insert into registro_acesso (area, evento, email, rede_hash) values ($1, $2, $3, $4)",
      [area, evento, d.email?.trim().toLowerCase().slice(0, 200) || null, resumoDaRede(d.rede ?? "sem-endereco")]);
  } catch (e) {
    console.error("registro de acesso não gravado:", e instanceof Error ? e.message : e);
  }
}

async function contar(area: AreaDeAcesso, eventos: EventoDeAcesso[], coluna: "rede_hash" | "lower(email)", valor: string): Promise<number> {
  try {
    const r = await pool().query(
      `select count(*)::int as n from registro_acesso
        where area = $1 and evento = any($2) and ${coluna} = $3 and quando > now() - ($4 || ' minutes')::interval`,
      [area, eventos, valor, String(MINUTOS_JANELA)]);
    return r.rows[0].n;
  } catch {
    return 0;
  }
}

/** Muitas entradas recusadas vindas da mesma rede: segura novas tentativas por alguns minutos. */
export async function redeTravada(area: AreaDeAcesso, rede: string | null): Promise<boolean> {
  // Sem endereço informado, as tentativas contam juntas: o limite vale do mesmo jeito.
  const h = resumoDaRede(rede ?? "sem-endereco");
  return h ? (await contar(area, ["entrada_recusada"], "rede_hash", h)) >= MAX_RECUSAS_POR_REDE : false;
}

/**
 * Várias recusas seguidas para o mesmo e-mail, exista ele ou não.
 * Usado para mostrar o mesmo aviso de bloqueio nos dois casos, sem revelar quem tem cadastro.
 */
export async function emailComMuitasRecusas(area: AreaDeAcesso, email: string): Promise<boolean> {
  const e = email.trim().toLowerCase();
  return e ? (await contar(area, ["entrada_recusada"], "lower(email)", e)) >= MAX_RECUSAS_POR_EMAIL : false;
}

/** Cadastros e pedidos de nova senha em série vindos da mesma rede. */
export async function pedidosDemais(area: AreaDeAcesso, rede: string | null): Promise<boolean> {
  const h = resumoDaRede(rede ?? "sem-endereco");
  return h ? (await contar(area, ["cadastro", "senha_pedida"], "rede_hash", h)) >= MAX_PEDIDOS_POR_REDE : false;
}
