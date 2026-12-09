"use server";

import { revalidatePath } from "next/cache";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { lerValorBr, texto } from "@/lib/decimal";
import { moeda } from "@/lib/formato";
import { estornarPagamento, registrarNotaFiscalNoContrato, registrarPagamentoNoContrato } from "@/servicos/lancamentos";
import { registrarRecolhimento } from "@/servicos/pagamentos";
import { perfilDaEmpresa } from "@/servicos/empresa";
import { SemPermissao } from "@/servicos/permissoes";

export type Estado = { erro?: string; ok?: string };

export async function acaoRecolhimento(retencaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  try {
    await registrarRecolhimento(a, retencaoId, { data: String(f.get("data") ?? "").trim(), documento: String(f.get("documento") ?? "").trim() });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidatePath("/pagamentos");
  return { ok: "Registrado." };
}

const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function arquivos(f: FormData) {
  const lista = f.getAll("anexos").filter((x): x is File => x instanceof File && x.size > 0);
  return Promise.all(lista.map(async (x) => ({ nome: x.name, conteudo: Buffer.from(await x.arrayBuffer()) })));
}

function revalidar(contratoId: string) {
  revalidatePath("/pagamentos");
  revalidatePath(`/contratos/${contratoId}`);
  revalidatePath("/inicio");
}

/** Pagamento feito fora do CiviObras, registrado no contrato. Medição, nota, empenho e comprovantes são opcionais. */
export async function acaoRegistrarPagamento(contratoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  try {
    const nota = t(f, "notaFiscalId") === "nova" ? { numero: t(f, "notaNumero"), data: t(f, "notaData"), valor: t(f, "notaValor") } : null;
    const r = await registrarPagamentoNoContrato(a, {
      contratoId, data: t(f, "data"), valor: t(f, "valor"), referencia: t(f, "referencia") || null, medicaoId: t(f, "medicaoId") || null,
      notaFiscalId: nota ? null : t(f, "notaFiscalId") || null, nota,
      empenho: t(f, "empenho"), liquidacao: t(f, "liquidacao"), ordemBancaria: t(f, "ordemBancaria"), observacao: t(f, "observacao"),
      anexos: await arquivos(f),
    });
    revalidar(contratoId);
    const v = lerValorBr(t(f, "valor"));
    const ex = (await perfilDaEmpresa(a)).papel === "executora";
    return { ok: `${ex ? "Recebimento" : "Pagamento"}${v != null ? ` de ${moeda(texto(v))}` : ""} registrado. Total ${ex ? "recebido" : "pago"} no contrato: ${moeda(r.pagoNoContrato)} de ${moeda(r.valorAtual)}.` };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
}

/** Estorno de um pagamento registrado por engano. */
export async function acaoEstornarPagamento(pagamentoId: string, contratoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  try {
    await estornarPagamento(a, pagamentoId, { data: t(f, "data"), motivo: t(f, "motivo") });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidar(contratoId);
  return { ok: (await perfilDaEmpresa(a)).papel === "executora" ? "Recebimento estornado." : "Pagamento estornado." };
}

/** Nota fiscal registrada no contrato, com ou sem medição. */
export async function acaoNotaFiscalNoContrato(contratoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = comoAtor(await exigirUsuario());
  try {
    await registrarNotaFiscalNoContrato(a, { contratoId, medicaoId: t(f, "medicaoId") || null, numero: t(f, "numero"), data: t(f, "data"), valor: t(f, "valor"), observacao: t(f, "observacao") });
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return { erro: e.message };
    throw e;
  }
  revalidar(contratoId);
  return { ok: "Nota fiscal registrada." };
}
