import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { obraNoAcesso } from "./campo";
import { hoje } from "./medicoes";
import type { Ator } from "./obras";
import { exigir, podeAbrir } from "./permissoes";
import type { Situacao } from "./rotulos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);
const dataValida = (v: string | null | undefined) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const limpo = (v: string | null | undefined) => (v ?? "").trim() || null;

/**
 * Do fim da execução ao encerramento: o que falta, quem resolve e onde.
 * O banco é quem bloqueia (termo de encerramento, liberação da garantia); aqui só se mostra o caminho.
 */
export type PassoEncerramento = {
  chave: string;
  texto: string;
  ok: boolean;
  /** O que falta ou o que foi registrado: "R$ 12.500,00 a pagar na medição 05", "Termo 12/2026 em 10/12/2026". */
  detalhe: string | null;
  href: string | null;
  /** Quem resolve, em palavras. */
  quem: string;
};

export type SituacaoEncerramentoContrato = {
  id: string; numero: string; regime: string; situacao: string; obraId: string | null; obraSituacao: Situacao | null; tipo: string; dataAssinatura: string | null;
  saldoItens: number; saldoValor: string;
  medicoesEmAndamento: { id: string; numero: number; situacao: string }[];
  aPagar: { medicoes: number; valor: string };
  tributos: { n: number; valor: string };
  caucao: { n: number; valor: string };
  garantias: { id: string; modalidade: string; valor: string; liberadaEm: string | null; documento: string | null }[];
  termo: { data: string; documento: string; observacao: string | null; por: string | null } | null;
  /** O que impede o termo agora (as mesmas regras do banco), com onde resolver. */
  impedimentos: { texto: string; href: string }[];
};

export async function encerramentoNaTransacao(c: PoolClient, contratoId: string): Promise<SituacaoEncerramentoContrato> {
  const k = (await c.query(
    `select k.id, k.numero, k.regime::text as regime, k.situacao::text as situacao, k.obra_id as "obraId", o.situacao::text as "obraSituacao", k.tipo,
            to_char(k.data_assinatura, 'YYYY-MM-DD') as "dataAssinatura",
            (select count(*)::int from item_servico i where i.contrato_id = k.id and item_vigente(i.id)
                and quantidade_vigente(i.id) - coalesce((select sum(n.quantidade) from item_medido n join medicao m on m.id = n.medicao_id
                                                          where n.item_servico_id = i.id and m.situacao = 'aprovada'), 0) > 0.00005) as "saldoItens",
            coalesce((select sum(round(greatest(quantidade_vigente(i.id) - coalesce((select sum(n.quantidade) from item_medido n join medicao m on m.id = n.medicao_id
                                                          where n.item_servico_id = i.id and m.situacao = 'aprovada'), 0), 0) * i.preco_unitario, 2))
                        from item_servico i where i.contrato_id = k.id and item_vigente(i.id)), 0)::text as "saldoValor"
       from contrato k left join obra o on o.id = k.obra_id where k.id = $1`, [contratoId])).rows[0];
  if (!k) throw new ErroDeRegra("Contrato não encontrado.");
  const direta = k.regime === "direta";
  const [meds, pagar, trib, cau, gar, termo] = await Promise.all([
    c.query(`select id, numero, situacao::text as situacao from medicao where contrato_id = $1 and situacao in ('rascunho', 'atestada') order by numero`, [contratoId]),
    direta ? Promise.resolve({ rows: [{ n: 0, valor: "0" }] }) : c.query(
      `select count(*)::int as n, coalesce(sum(m.valor_liquido - coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0)), 0)::text as valor
         from medicao m where m.contrato_id = $1 and m.situacao = 'aprovada'
          and m.valor_liquido > coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0) + 0.004`, [contratoId]),
    direta ? Promise.resolve({ rows: [{ n: 0, valor: "0" }] }) : c.query(
      `select count(*)::int as n, coalesce(sum(r.valor), 0)::text as valor from retencao r join medicao m on m.id = r.medicao_id
        where m.contrato_id = $1 and m.situacao = 'aprovada' and r.tipo <> 'caucao' and not exists (select 1 from recolhimento x where x.retencao_id = r.id)`, [contratoId]),
    direta ? Promise.resolve({ rows: [{ n: 0, valor: "0" }] }) : c.query(
      `select count(*)::int as n, coalesce(sum(r.valor), 0)::text as valor from retencao r join medicao m on m.id = r.medicao_id
        where m.contrato_id = $1 and m.situacao = 'aprovada' and r.tipo = 'caucao' and not exists (select 1 from recolhimento x where x.retencao_id = r.id)`, [contratoId]),
    c.query(`select id, modalidade::text as modalidade, valor::text as valor, to_char(liberada_em, 'YYYY-MM-DD') as "liberadaEm", liberacao_documento as documento
               from garantia where contrato_id = $1 order by vencimento`, [contratoId]),
    c.query(`select to_char(e.data, 'YYYY-MM-DD') as data, e.documento, e.observacao, u.nome as por
               from contrato_encerramento e left join usuario u on u.id = e.criado_por where e.contrato_id = $1`, [contratoId]),
  ]);
  const s: SituacaoEncerramentoContrato = {
    ...k, medicoesEmAndamento: meds.rows, aPagar: { medicoes: pagar.rows[0].n, valor: pagar.rows[0].valor },
    tributos: { n: trib.rows[0].n, valor: trib.rows[0].valor }, caucao: { n: cau.rows[0].n, valor: cau.rows[0].valor },
    garantias: gar.rows, termo: termo.rows[0] ?? null, impedimentos: [],
  };
  if (k.situacao === "vigente") {
    const i = s.impedimentos;
    if (k.obraId && k.tipo === "obra" && k.obraSituacao !== "recebida_definitivamente") i.push({ texto: "A obra ainda não tem recebimento definitivo.", href: `/obras/${k.obraId}#encerramento` });
    if (s.medicoesEmAndamento.length) i.push({ texto: `Há medição em andamento (${s.medicoesEmAndamento.map((m) => String(m.numero).padStart(2, "0")).join(", ")}).`, href: `/medicoes/${s.medicoesEmAndamento[0].id}` });
    if (s.aPagar.medicoes) i.push({ texto: "Há medição aprovada com saldo a pagar.", href: `/contratos/${k.id}?aba=pagamentos` });
    if (s.tributos.n) i.push({ texto: "Há tributo retido sem recolhimento registrado.", href: `/pagamentos?contrato=${k.id}#retencoes` });
  }
  return s;
}

export async function situacaoDoEncerramento(a: Ator, contratoId: string): Promise<SituacaoEncerramentoContrato> {
  if (!uuid(contratoId)) throw new ErroDeRegra("Contrato não encontrado.");
  return comContexto(ctx(a), async (c) => {
    const k = (await c.query("select obra_id from contrato where id = $1", [contratoId])).rows[0];
    if (!k) throw new ErroDeRegra("Contrato não encontrado.");
    await obraNoAcesso(c, a, k.obra_id);
    return encerramentoNaTransacao(c, contratoId);
  });
}

/** Grava o termo de encerramento e passa o contrato a "encerrado", na mesma transação. */
export async function encerrarContrato(a: Ator, contratoId: string, d: { data: string; documento: string; observacao?: string | null }) {
  exigir(a, "contrato.assinar");
  if (!uuid(contratoId)) throw new ErroDeRegra("Contrato não encontrado.");
  if (!dataValida(d.data)) throw new ErroDeRegra("Informe a data do encerramento.");
  if (d.data > hoje()) throw new ErroDeRegra("A data do encerramento não pode ser futura.");
  if (!limpo(d.documento)) throw new ErroDeRegra("Informe o número do termo de encerramento.");
  await comContexto(ctx(a), async (c) => {
    const k = (await c.query("select obra_id from contrato where id = $1 for update", [contratoId])).rows[0];
    if (!k) throw new ErroDeRegra("Contrato não encontrado.");
    await obraNoAcesso(c, a, k.obra_id);
    await c.query("insert into contrato_encerramento (contrato_id, orgao_id, data, documento, observacao) values ($1, $2, $3, $4, $5)",
      [contratoId, a.orgaoId, d.data, limpo(d.documento), limpo(d.observacao)]);
    // O evento "Contrato encerrado" na linha do tempo da obra vem do gatilho do contrato.
    await c.query("update contrato set situacao = 'encerrado' where id = $1", [contratoId]);
  });
}

/** Registra a devolução (ou a execução) da garantia: data e documento, uma única vez. */
export async function liberarGarantia(a: Ator, garantiaId: string, d: { data: string; documento: string }) {
  exigir(a, "contrato.assinar");
  if (!uuid(garantiaId)) throw new ErroDeRegra("Garantia não encontrada.");
  if (!dataValida(d.data)) throw new ErroDeRegra("Informe a data da liberação.");
  if (d.data > hoje()) throw new ErroDeRegra("A data da liberação não pode ser futura.");
  if (!limpo(d.documento)) throw new ErroDeRegra("Informe o documento da liberação.");
  await comContexto(ctx(a), async (c) => {
    const g = (await c.query("select g.id, g.liberada_em, k.obra_id from garantia g join contrato k on k.id = g.contrato_id where g.id = $1", [garantiaId])).rows[0];
    if (!g) throw new ErroDeRegra("Garantia não encontrada.");
    await obraNoAcesso(c, a, g.obra_id);
    if (g.liberada_em) throw new ErroDeRegra("A liberação desta garantia já foi registrada.");
    await c.query("update garantia set liberada_em = $2, liberacao_documento = $3 where id = $1", [garantiaId, d.data, limpo(d.documento)]);
  });
}

export type EncerramentoObra = {
  /** Aparece na ficha da obra perto do fim (90% medido) e depois da conclusão. */
  mostrar: boolean;
  passos: PassoEncerramento[];
  feitos: number;
};

const moedaTexto = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataTexto = (d: string) => d.split("-").reverse().join("/");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Lista do encerramento da obra: conclusão, recebimentos, pagamentos, tributos, caução, garantia, ART e contratos. */
export async function encerramentoDaObra(a: Ator, obraId: string): Promise<EncerramentoObra> {
  return comContexto(ctx(a), async (c) => {
    await obraNoAcesso(c, a, obraId);
    const obra = (await c.query("select situacao::text as situacao, forma_execucao::text as forma from obra where id = $1", [obraId])).rows[0];
    const ids = (await c.query("select id from contrato where obra_id = $1 and situacao in ('vigente', 'encerrado') order by criado_em", [obraId])).rows.map((r) => r.id as string);
    const ks = [];
    for (const id of ids) ks.push(await encerramentoNaTransacao(c, id));
    const mudancas = (await c.query(
      `select para::text as para, documento, to_char((criado_em at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as dia
         from obra_mudanca_situacao where obra_id = $1 and para in ('concluida', 'recebida_provisoriamente', 'recebida_definitivamente') order by criado_em desc`, [obraId])).rows;
    const mudanca = (para: string) => mudancas.find((m) => m.para === para) ?? null;
    const docs = (await c.query(
      `select id, categoria, tipo, baixada_em is not null as baixada from documento
        where obra_id = $1 and superado_por is null and (tipo in ('Termo de recebimento provisório', 'Termo de recebimento definitivo') or (categoria = 'art_rrt' and tipo ilike '% de execução'))
        order by criado_em desc`, [obraId])).rows;
    const termoDoc = (tipo: string) => docs.find((d) => d.tipo === tipo) ?? null;
    const art = docs.find((d) => d.categoria === "art_rrt") ?? null;

    const sit = obra.situacao as Situacao;
    const ordem: Situacao[] = ["em_execucao", "concluida", "recebida_provisoriamente", "recebida_definitivamente"];
    const passou = (s: Situacao) => ordem.indexOf(sit) >= ordem.indexOf(s) && ordem.includes(sit);
    const saldoItens = ks.reduce((s, k) => s + k.saldoItens, 0);
    const saldoValor = ks.reduce((s, k) => s + Number(k.saldoValor), 0);
    const andamento = ks.flatMap((k) => k.medicoesEmAndamento);
    const aPagar = ks.reduce((s, k) => s + Number(k.aPagar.valor), 0), nAPagar = ks.reduce((s, k) => s + k.aPagar.medicoes, 0);
    const tributos = ks.reduce((s, k) => s + Number(k.tributos.valor), 0), nTributos = ks.reduce((s, k) => s + k.tributos.n, 0);
    const caucaoTotal = ks.some((k) => k.regime !== "direta");
    const caucao = ks.reduce((s, k) => s + Number(k.caucao.valor), 0), nCaucao = ks.reduce((s, k) => s + k.caucao.n, 0);
    const garantias = ks.flatMap((k) => k.garantias.map((g) => ({ ...g, contratoId: k.id })));
    const garantiasAbertas = garantias.filter((g) => !g.liberadaEm);
    const contratados = ks.filter((k) => k.regime !== "direta");
    const umK = ks.length === 1 ? ks[0] : null;
    const pagamentosHref = umK ? `/pagamentos?contrato=${umK.id}` : `/pagamentos?obra=${obraId}`;
    const termoHref = (tipo: string) => `/obras/${obraId}/documentos?categoria=termo&tipo=${encodeURIComponent(tipo)}#enviar`;

    const passos: PassoEncerramento[] = [];
    if (ks.length) {
      passos.push({
        chave: "medido", texto: "Serviços medidos e aprovados", ok: saldoItens === 0,
        detalhe: saldoItens ? `${plural(saldoItens, "item", "itens")} com saldo, ${moedaTexto(saldoValor)} a medir` : "Todo o contratado em vigor foi medido",
        href: `/obras/${obraId}/medicoes`, quem: "fiscal",
      });
      passos.push({
        chave: "andamento", texto: "Nenhuma medição em andamento", ok: andamento.length === 0,
        detalhe: andamento.length ? andamento.map((m) => `medição ${String(m.numero).padStart(2, "0")} ${m.situacao === "atestada" ? "atestada" : "em elaboração"}`).join("; ") : null,
        href: andamento.length === 1 ? `/medicoes/${andamento[0].id}` : `/obras/${obraId}/medicoes`, quem: "fiscal e gestor do contrato",
      });
    }
    const conclusao = mudanca("concluida");
    passos.push({
      chave: "conclusao", texto: "Conclusão da obra registrada", ok: passou("concluida"),
      detalhe: conclusao ? `${conclusao.documento} em ${dataTexto(conclusao.dia)}` : null,
      href: `/obras/${obraId}#situacao`, quem: "direção, engenharia ou gestor do contrato",
    });
    for (const [chave, para, tipo, texto, quem] of [
      ["provisorio", "recebida_provisoriamente", "Termo de recebimento provisório", "Recebimento provisório", "fiscal, com termo detalhado"],
      ["definitivo", "recebida_definitivamente", "Termo de recebimento definitivo", "Recebimento definitivo", "servidor ou comissão designada"],
    ] as const) {
      const m = mudanca(para), d = termoDoc(tipo);
      const feito = passou(para);
      passos.push({
        chave, texto, ok: feito && !!d,
        detalhe: feito ? `${m ? `${m.documento} em ${dataTexto(m.dia)}` : "Registrado"}${d ? " · termo anexado" : " · falta anexar o termo"}` : d ? "Termo anexado, falta registrar a situação" : null,
        href: !feito ? `/obras/${obraId}#situacao` : d ? `/documentos/${d.id}` : termoHref(tipo), quem,
      });
    }
    if (contratados.length) {
      passos.push({
        chave: "pagamentos", texto: "Pagamentos quitados", ok: nAPagar === 0,
        detalhe: nAPagar ? `${moedaTexto(aPagar)} a pagar em ${plural(nAPagar, "medição", "medições")}` : null, href: `${pagamentosHref}#a-pagar`, quem: "financeiro",
      });
      passos.push({
        chave: "tributos", texto: "Tributos retidos recolhidos", ok: nTributos === 0,
        detalhe: nTributos ? `${moedaTexto(tributos)} a recolher em ${plural(nTributos, "retenção", "retenções")}` : null, href: `${pagamentosHref}#retencoes`, quem: "financeiro",
      });
      if (caucaoTotal && (nCaucao || (await c.query(
        "select 1 from retencao r join medicao m on m.id = r.medicao_id join contrato k on k.id = m.contrato_id where k.obra_id = $1 and r.tipo = 'caucao' limit 1", [obraId])).rowCount)) {
        passos.push({
          chave: "caucao", texto: "Caução devolvida", ok: nCaucao === 0,
          detalhe: nCaucao ? `${moedaTexto(caucao)} retidos em ${plural(nCaucao, "medição", "medições")}` : null, href: `${pagamentosHref}#retencoes`, quem: "financeiro",
        });
      }
    }
    if (garantias.length) {
      passos.push({
        chave: "garantia", texto: "Garantia liberada", ok: garantiasAbertas.length === 0,
        detalhe: garantiasAbertas.length ? `${plural(garantiasAbertas.length, "garantia", "garantias")} sem liberação, ${moedaTexto(garantiasAbertas.reduce((s, g) => s + Number(g.valor), 0))}` : null,
        href: `/contratos/${garantiasAbertas[0]?.contratoId ?? garantias[0].contratoId}#garantias`, quem: "gestor do contrato",
      });
    }
    passos.push({
      chave: "art", texto: "ART ou RRT de execução baixada", ok: !!art?.baixada,
      detalhe: !art ? "Nenhuma ART ou RRT de execução anexada" : art.baixada ? null : "Anexada, falta registrar a baixa",
      href: art ? `/documentos/${art.id}` : `/obras/${obraId}/documentos?exigencia=art_execucao#enviar`, quem: "responsável técnico",
    });
    if (ks.length) {
      const enc = ks.filter((k) => k.situacao === "encerrado");
      passos.push({
        chave: "contrato", texto: ks.length > 1 ? "Contratos encerrados" : umK!.regime === "direta" ? "Execução direta encerrada" : "Contrato encerrado",
        ok: enc.length === ks.length,
        detalhe: ks.length > 1 ? `${enc.length} de ${ks.length}` : umK!.termo ? `${umK!.termo.documento} em ${dataTexto(umK!.termo.data)}` : null,
        href: umK ? `/contratos/${umK.id}#encerramento` : `/obras/${obraId}/contrato`, quem: "gestão de contratos",
      });
    }
    for (const p of passos) if (p.href && !podeAbrir(a, p.href)) p.href = null;
    // Perto do fim: até 10% do contratado em vigor ainda a medir.
    const totalVigente = ks.length ? Number((await c.query(
      `select coalesce(sum(total_vigente(i.id)), 0)::text as v from item_servico i
        where i.contrato_id = any($1::uuid[]) and item_vigente(i.id)`, [ids])).rows[0].v) : 0;
    const perto = totalVigente > 0 && saldoValor <= 0.1 * totalVigente;
    const mostrar = ["concluida", "recebida_provisoriamente", "recebida_definitivamente"].includes(sit) || (sit === "em_execucao" && perto);
    return { mostrar, passos, feitos: passos.filter((p) => p.ok).length };
  });
}
