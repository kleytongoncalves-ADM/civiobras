/**
 * Obra concluída com saldo financeiro em aberto.
 *
 * A conclusão é física: a obra terminou no canteiro. O que ainda falta pagar continua em aberto e precisa aparecer.
 * Regra (uma só, usada na ficha da obra, na lista de obras e no imóvel):
 * - entram as medições aprovadas de todos os contratos da obra com contratada;
 * - saldo da medição = líquido aprovado − pagamentos ligados a ela (o estorno é um lançamento negativo e já desconta);
 * - somam-se só os saldos positivos (pagamento a maior em uma medição não abate outra);
 * - ficam de fora: execução direta, medições em rascunho ou só atestadas e pagamentos sem medição ligada.
 * Nada aqui muda a situação da obra nem as regras do termo de encerramento do contrato.
 */
import { comContexto, type Contexto } from "../lib/db";
import { dec, texto } from "../lib/decimal";
import { obraVisivel } from "./imoveis";
import type { Ator } from "./obras";
import { pode } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);

export const SITUACOES_DE_OBRA_CONCLUIDA = ["concluida", "recebida_provisoriamente", "recebida_definitivamente"] as const;
export const ROTULO_SALDO_ABERTO = "Obra concluída • saldo financeiro em aberto";

export type MedicaoComSaldo = {
  id: string; numero: number; ajuste: boolean; contratoId: string; contratoNumero: string;
  liquido: string; pago: string; saldo: string;
};
export type SaldoAbertoDaObra = {
  obraId: string; total: string; medicoes: MedicaoComSaldo[];
  /** O que fazer agora, conforme o perfil de quem consulta. */
  proximo: { texto: string; rotulo: string; href: string };
};

/** Soma dos saldos positivos (líquido − pago) das medições. Centavos exatos. */
export function somarSaldosAbertos(medicoes: { liquido: string | number; pago: string | number }[]): string {
  let total = dec(0);
  for (const m of medicoes) {
    const s = dec(String(m.liquido)) - dec(String(m.pago));
    if (s > dec(0)) total += s;
  }
  return texto(total);
}

/** Quem enxerga o aviso: quem consulta medições e pagamentos (a contratada e o campo não). */
export const veSaldoAberto = (a: Ator) => pode(a, "medicao.ver");

const CONSULTA = `
  select k.obra_id as "obraId", m.id, m.numero, m.ajuste, k.id as "contratoId", k.numero as "contratoNumero",
         m.valor_liquido::text as liquido, coalesce(p.pago, 0)::text as pago, (m.valor_liquido - coalesce(p.pago, 0))::text as saldo
    from medicao m
    join contrato k on k.id = m.contrato_id
    join obra b on b.id = k.obra_id
    left join lateral (select sum(g.valor) as pago from pagamento g where g.medicao_id = m.id) p on true
   where b.id = any($1::uuid[])
     and b.situacao in ('concluida', 'recebida_provisoriamente', 'recebida_definitivamente')
     and k.regime <> 'direta'
     and m.situacao = 'aprovada'
     and m.valor_liquido - coalesce(p.pago, 0) > 0.004`;

function montar(a: Ator, obraId: string, medicoes: MedicaoComSaldo[]): SaldoAbertoDaObra {
  const contratos = [...new Set(medicoes.map((m) => m.contratoId))];
  const registra = pode(a, "pagamento.registrar");
  const href = contratos.length === 1 ? `/contratos/${contratos[0]}?aba=pagamentos#a-pagar` : `/obras/${obraId}/pagamentos`;
  return {
    obraId, medicoes, total: somarSaldosAbertos(medicoes),
    proximo: registra
      ? { texto: "Registre o pagamento quando ele for feito.", rotulo: "Registrar pagamento", href }
      : { texto: "O financeiro registra o pagamento quando ele for feito.", rotulo: "Ver pagamentos", href },
  };
}

/**
 * Saldos em aberto das obras concluídas entre as informadas, em uma consulta só.
 * Devolve só as obras que a pessoa alcança e que têm saldo; as demais não aparecem no mapa.
 */
export async function saldosAbertosDasObras(a: Ator, obraIds: string[]): Promise<Map<string, SaldoAbertoDaObra>> {
  const ids = [...new Set(obraIds.filter(uuid))];
  const mapa = new Map<string, SaldoAbertoDaObra>();
  if (!ids.length || !veSaldoAberto(a)) return mapa;
  const linhas = await comContexto(ctx(a), async (c) => {
    const vis = obraVisivel(a, "b", 2);
    return (await c.query(`${CONSULTA} and ${vis.sql} order by k.numero, m.numero`, [ids, ...vis.params])).rows as (MedicaoComSaldo & { obraId: string })[];
  });
  const porObra = new Map<string, MedicaoComSaldo[]>();
  for (const { obraId, ...m } of linhas) porObra.set(obraId, [...(porObra.get(obraId) ?? []), m]);
  for (const [obraId, medicoes] of porObra) mapa.set(obraId, montar(a, obraId, medicoes));
  return mapa;
}

/** Saldo em aberto de uma obra concluída, ou null quando não há (obra em andamento, tudo pago ou sem acesso). */
export async function saldoAbertoDaObra(a: Ator, obraId: string): Promise<SaldoAbertoDaObra | null> {
  return (await saldosAbertosDasObras(a, [obraId])).get(obraId) ?? null;
}
