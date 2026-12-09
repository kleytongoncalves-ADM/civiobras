"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { registrarObraEmAndamento, registrarSaldoInicial } from "@/servicos/saldo-inicial";

export type Estado = { erro?: string; ok?: string };
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function executar(fn: () => Promise<unknown>, ok: string, caminhos: string[]): Promise<Estado> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  for (const c of caminhos) revalidatePath(c);
  return { ok };
}

export async function acaoObraEmAndamento(obraId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(() => registrarObraEmAndamento(a, obraId, { dataCorte: t(f, "dataCorte"), executadoPct: t(f, "executadoPct"), documento: t(f, "documento") }),
    "Obra registrada em execução.", ["/comecar/em-andamento", `/obras/${obraId}`]);
}

export async function acaoSaldoInicial(contratoId: string, obraId: string | null, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  return executar(() => registrarSaldoInicial(a, contratoId, {
    dataCorte: t(f, "dataCorte"), executadoPct: t(f, "executadoPct"), medidoValor: t(f, "medidoValor"), pagoValor: t(f, "pagoValor"), observacao: t(f, "observacao"),
  }), "Saldo inicial registrado.", ["/comecar/em-andamento", `/contratos/${contratoId}`, ...(obraId ? [`/obras/${obraId}`] : [])]);
}
