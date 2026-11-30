import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { comContexto, ErroDeRegra, pool } from "../lib/db";
import { conferirSenha, criarSessao, encerrarSessoesDoUsuario, gerarHashSenha, hashToken, validarSenhaNova } from "./auth";

/**
 * Verificação em duas etapas com aplicativo autenticador (códigos de 6 dígitos que mudam a cada 30 segundos, padrão TOTP).
 * É opcional e cada usuário liga a sua. Quem perde o aparelho pede à administração da plataforma para redefinir a senha,
 * o que também desliga a segunda etapa.
 */
const PASSO = 30;
const MINUTOS_PENDENTE = 5;
const MAX_TENTATIVAS_CODIGO = 5;
const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(dados: Buffer): string {
  let bits = "";
  for (const b of dados) bits += b.toString(2).padStart(8, "0");
  let saida = "";
  for (let i = 0; i < bits.length; i += 5) saida += ALFABETO[parseInt(bits.slice(i, i + 5).padEnd(5, "0"), 2)];
  return saida;
}

function deBase32(texto: string): Buffer {
  let bits = "";
  for (const ch of texto.toUpperCase().replace(/[^A-Z2-7]/g, "")) bits += ALFABETO.indexOf(ch).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

/** Código de 6 dígitos de um contador (RFC 4226). */
export function codigoDoContador(segredo: string, contador: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(contador));
  const h = createHmac("sha1", deBase32(segredo)).update(msg).digest();
  const pos = h[h.length - 1] & 0x0f;
  const n = ((h[pos] & 0x7f) << 24) | (h[pos + 1] << 16) | (h[pos + 2] << 8) | h[pos + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

export const contadorDe = (quando: Date = new Date()) => Math.floor(quando.getTime() / 1000 / PASSO);

/**
 * Confere o código aceitando o intervalo atual e os dois vizinhos (relógio do celular adiantado ou atrasado).
 * Devolve o contador usado, ou null. Um contador já usado não vale de novo.
 */
export function contadorDoCodigo(segredo: string, codigo: string, ultimo: number | null, agora: Date = new Date()): number | null {
  const limpo = codigo.replace(/\D/g, "");
  if (limpo.length !== 6) return null;
  const atual = contadorDe(agora);
  for (const c of [atual, atual - 1, atual + 1]) {
    if (ultimo != null && c <= ultimo) continue;
    if (timingSafeEqual(Buffer.from(codigoDoContador(segredo, c)), Buffer.from(limpo))) return c;
  }
  return null;
}

export type SituacaoSegundoFator = { ativo: boolean; desde: Date | null };

export async function situacaoSegundoFator(usuarioId: string): Promise<SituacaoSegundoFator> {
  const r = (await pool().query("select ativado_em from segundo_fator where usuario_id = $1", [usuarioId])).rows[0];
  return { ativo: !!r?.ativado_em, desde: r?.ativado_em ?? null };
}

/** Começa a ativação: gera (ou reaproveita) o segredo ainda não confirmado e devolve a chave e o endereço para o aplicativo. */
export async function prepararSegundoFator(usuarioId: string, email: string): Promise<{ chave: string; endereco: string }> {
  const atual = (await pool().query("select segredo, ativado_em from segundo_fator where usuario_id = $1", [usuarioId])).rows[0];
  if (atual?.ativado_em) throw new ErroDeRegra("A verificação em duas etapas já está ligada.");
  let chave: string = atual?.segredo;
  if (!chave) {
    chave = base32(randomBytes(20));
    await pool().query("insert into segundo_fator (usuario_id, segredo) values ($1, $2) on conflict (usuario_id) do nothing", [usuarioId, chave]);
    chave = (await pool().query("select segredo from segundo_fator where usuario_id = $1", [usuarioId])).rows[0].segredo;
  }
  const endereco = `otpauth://totp/${encodeURIComponent(`CiviObras:${email}`)}?secret=${chave}&issuer=CiviObras&algorithm=SHA1&digits=6&period=${PASSO}`;
  return { chave, endereco };
}

/** Liga a segunda etapa depois de conferir um código do aplicativo. */
export async function ativarSegundoFator(usuarioId: string, codigo: string) {
  const r = (await pool().query("select segredo, ativado_em from segundo_fator where usuario_id = $1", [usuarioId])).rows[0];
  if (!r) throw new ErroDeRegra("Comece pela leitura do código no aplicativo.");
  if (r.ativado_em) throw new ErroDeRegra("A verificação em duas etapas já está ligada.");
  const contador = contadorDoCodigo(r.segredo, codigo, null);
  if (contador == null) throw new ErroDeRegra("Código incorreto. Confira o código que aparece agora no aplicativo.");
  await pool().query("update segundo_fator set ativado_em = now(), ultimo_contador = $2 where usuario_id = $1", [usuarioId, contador]);
}

/** Desliga a segunda etapa, pedindo a senha e um código válido. */
export async function desativarSegundoFator(usuarioId: string, senha: string, codigo: string) {
  const u = (await pool().query("select senha_hash from usuario where id = $1", [usuarioId])).rows[0];
  if (!u || !conferirSenha(senha, u.senha_hash)) throw new ErroDeRegra("Senha incorreta.");
  const r = (await pool().query("select segredo, ultimo_contador, ativado_em from segundo_fator where usuario_id = $1", [usuarioId])).rows[0];
  if (!r?.ativado_em) throw new ErroDeRegra("A verificação em duas etapas não está ligada.");
  if (contadorDoCodigo(r.segredo, codigo, r.ultimo_contador == null ? null : Number(r.ultimo_contador)) == null) throw new ErroDeRegra("Código incorreto.");
  await pool().query("delete from segundo_fator where usuario_id = $1", [usuarioId]);
}

/** Usado quando a administração redefine a senha de alguém que perdeu o aparelho. */
export async function removerSegundoFator(usuarioId: string) {
  await pool().query("delete from segundo_fator where usuario_id = $1", [usuarioId]);
  await pool().query("delete from entrada_pendente where usuario_id = $1", [usuarioId]);
}

/** A senha conferiu e a conta tem segunda etapa: guarda a entrada à espera do código. */
export async function abrirEntradaPendente(usuarioId: string): Promise<{ token: string; expiraEm: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiraEm = new Date(Date.now() + MINUTOS_PENDENTE * 60_000);
  await pool().query("delete from entrada_pendente where usuario_id = $1 or expira_em < now()", [usuarioId]);
  await pool().query("insert into entrada_pendente (token_hash, usuario_id, expira_em) values ($1, $2, $3)", [hashToken(token), usuarioId, expiraEm]);
  return { token, expiraEm };
}

export type ResultadoCodigo =
  | { ok: true; token: string; expiraEm: Date; email: string }
  | { ok: false; motivo: "expirada" | "codigo"; email?: string };

/** Segunda etapa da entrada: confere o código e abre a sessão. Cinco erros encerram a tentativa. */
export async function concluirEntradaComCodigo(tokenPendente: string | undefined, codigo: string): Promise<ResultadoCodigo> {
  if (!tokenPendente) return { ok: false, motivo: "expirada" };
  const db = pool();
  const p = (await db.query(
    `select e.usuario_id, e.tentativas, u.email, f.segredo, f.ultimo_contador
       from entrada_pendente e join usuario u on u.id = e.usuario_id join orgao o on o.id = u.orgao_id
       join segundo_fator f on f.usuario_id = u.id and f.ativado_em is not null
      where e.token_hash = $1 and e.expira_em > now() and u.ativo and o.ativo`, [hashToken(tokenPendente)])).rows[0];
  if (!p) return { ok: false, motivo: "expirada" };
  const contador = contadorDoCodigo(p.segredo, codigo, p.ultimo_contador == null ? null : Number(p.ultimo_contador));
  if (contador == null) {
    if (p.tentativas + 1 >= MAX_TENTATIVAS_CODIGO) {
      await db.query("delete from entrada_pendente where token_hash = $1", [hashToken(tokenPendente)]);
      return { ok: false, motivo: "expirada", email: p.email };
    }
    await db.query("update entrada_pendente set tentativas = tentativas + 1 where token_hash = $1", [hashToken(tokenPendente)]);
    return { ok: false, motivo: "codigo", email: p.email };
  }
  await db.query("update segundo_fator set ultimo_contador = $2 where usuario_id = $1", [p.usuario_id, contador]);
  await db.query("delete from entrada_pendente where token_hash = $1", [hashToken(tokenPendente)]);
  const s = await criarSessao(p.usuario_id);
  return { ok: true, ...s, email: p.email };
}

/** O próprio usuário troca a senha, informando a atual. As outras sessões dele são encerradas. */
export async function trocarMinhaSenha(quem: { id: string; orgaoId: string }, atual: string, nova: string, tokenDaSessao: string | undefined) {
  const u = (await pool().query("select senha_hash from usuario where id = $1 and orgao_id = $2 and ativo", [quem.id, quem.orgaoId])).rows[0];
  if (!u || !conferirSenha(atual, u.senha_hash)) throw new ErroDeRegra("A senha atual não confere.");
  const erro = validarSenhaNova(nova);
  if (erro) throw new ErroDeRegra(erro);
  if (conferirSenha(nova, u.senha_hash)) throw new ErroDeRegra("A nova senha precisa ser diferente da atual.");
  await comContexto({ usuarioId: quem.id, orgaoId: quem.orgaoId }, (c) => c.query("update usuario set senha_hash = $2 where id = $1", [quem.id, gerarHashSenha(nova)]));
  if (tokenDaSessao) await pool().query("delete from sessao where usuario_id = $1 and token_hash <> $2", [quem.id, hashToken(tokenDaSessao)]);
  else await encerrarSessoesDoUsuario(quem.id);
}
