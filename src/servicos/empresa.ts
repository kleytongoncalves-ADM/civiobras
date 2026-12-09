import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import type { Ator } from "./obras";
import { SemPermissao } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

export type Setor = "publico" | "privado";
export type Papel = "contratante" | "executora";
export type PerfilEmpresa = { setor: Setor; papel: Papel };

export const ROTULO_SETOR: Record<Setor, string> = { publico: "Setor público", privado: "Setor privado" };
export const ROTULO_PAPEL: Record<Papel, string> = { contratante: "Contratante", executora: "Executora" };

/** Quem muda o perfil da empresa: direção e administradores. */
export const podeMudarPerfilDaEmpresa = (a: Ator) => a.perfil === "direcao" || !!a.administrador;

export async function perfilDaEmpresa(a: Ator): Promise<PerfilEmpresa> {
  const r = await comContexto(ctx(a), (c) => c.query("select setor, papel from orgao where id = $1", [a.orgaoId]));
  return { setor: r.rows[0]?.setor ?? "publico", papel: r.rows[0]?.papel ?? "contratante" };
}

export async function salvarPerfilDaEmpresa(a: Ator, d: { setor: string; papel: string }) {
  if (!podeMudarPerfilDaEmpresa(a)) throw new SemPermissao();
  if (d.setor !== "publico" && d.setor !== "privado") throw new ErroDeRegra("Escolha o setor da empresa.");
  if (d.papel !== "contratante" && d.papel !== "executora") throw new ErroDeRegra("Escolha o papel da empresa nos contratos.");
  await comContexto(ctx(a), (c) => c.query("update orgao set setor = $2, papel = $3 where id = $1", [a.orgaoId, d.setor, d.papel]));
}

/** Palavras que mudam com o papel: quem contrata paga; quem executa recebe. */
export function vocabulario(p: Pick<PerfilEmpresa, "papel">) {
  const exec = p.papel === "executora";
  return {
    pagamentos: exec ? "Recebimentos" : "Pagamentos",
    pagamento: exec ? "recebimento" : "pagamento",
    registrarPagamento: exec ? "Registrar recebimento" : "Registrar pagamento",
    pago: exec ? "Recebido" : "Pago",
    devido: exec ? "A receber" : "Devido e não pago",
    empresa: exec ? "Contratante" : "Contratada",
  };
}
