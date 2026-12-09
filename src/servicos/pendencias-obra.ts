import type { PoolClient } from "pg";
import { comContexto } from "../lib/db";
import { ctxCampo, diasPendentes, hoje, obraNoAcesso } from "./campo";
import { somarDias } from "./cpm";
import { documentosNaTransacao, exigenciasDaObra } from "./documentos";
import type { Ator } from "./obras";
import { podeNoDiario } from "./perfis-do-diario";
import { pode } from "./permissoes";
import type { FormaExecucao } from "./rotulos";
import { estoqueDaObra } from "./suprimentos";

/** Abas da ficha da obra que podem ter algo a preencher. */
export type AbaObra = "resumo" | "orcamento" | "contrato" | "cronograma" | "medicoes" | "diario" | "qualidade" | "seguranca" | "suprimentos" | "equipes" | "documentos";

/** Uma pendência: o que falta, para onde ir e se já está atrasada (grave). */
export type Pendencia = { texto: string; href: string; acao: string; grave: boolean };
export type PendenciasDaObra = Partial<Record<AbaObra, Pendencia[]>>;

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * O que falta preencher em cada aba da obra, já filtrado pelo que o perfil enxerga.
 * Alimenta a faixa "Para preencher" e o número laranja ao lado do nome da aba.
 */
export async function pendenciasDaObra(a: Ator, obraId: string): Promise<PendenciasDaObra> {
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    const base = `/obras/${obraId}`;
    const r: PendenciasDaObra = {};
    const add = (aba: AbaObra, p: Pendencia) => { (r[aba] ??= []).push(p); };
    const hj = hoje();
    const o = (await c.query(
      `select o.endereco, o.latitude, o.art_numero as art, o.ordem_servico_numero as os, o.fonte_recurso as fonte,
              o.processo_administrativo as processo, o.forma_execucao as forma,
              exists (select 1 from vinculo_obra v where v.obra_id = o.id and v.papel = 'fiscal' and (v.fim is null or v.fim >= hoje_local())) as "temFiscal",
              setor_publico(o.orgao_id) as publico
         from obra o where o.id = $1`, [obraId])).rows[0];
    const ativa = obra.situacao === "em_execucao" || obra.situacao === "paralisada";
    const antesDaExecucao = !["em_execucao", "paralisada", "concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(obra.situacao);

    // Resumo: dados da obra que outras abas usam.
    if (obra.situacao !== "cancelada") {
      const faltam: string[] = [];
      if (!o.endereco) faltam.push("endereço");
      if (o.latitude == null) faltam.push("localização no mapa");
      // Processo administrativo, fonte de recurso, ordem de serviço e fiscal são rotina do setor público.
      if (!o.processo && o.publico) faltam.push("processo administrativo");
      if (!o.fonte && o.publico) faltam.push("fonte de recurso");
      if (!o.art) faltam.push("ART ou RRT");
      if (!o.os && o.publico && (ativa || antesDaExecucao)) faltam.push("ordem de serviço");
      if (faltam.length && pode(a, "obra.editar")) add("resumo", { texto: `Dados da obra sem ${faltam.join(", ")}`, href: `${base}/editar`, acao: "Completar", grave: ativa && o.publico && (!o.art || !o.os) });
      if (!o.temFiscal && o.publico) add("resumo", { texto: "Nenhum fiscal vinculado à obra", href: `${base}#equipe-da-obra`, acao: "Vincular", grave: ativa });
    }

    // Orçamento
    if (pode(a, "orcamento.ver")) {
      const orc = (await c.query(
        `select o.id, o.situacao, (select count(*)::int from orcamento_item i where i.orcamento_id = o.id) as itens
           from orcamento o where o.obra_id = $1 and o.situacao in ('rascunho', 'aprovado') order by (o.situacao = 'aprovado') desc, o.criado_em desc`, [obraId])).rows;
      const aprovado = orc.find((x) => x.situacao === "aprovado");
      const rascunho = orc.find((x) => x.situacao === "rascunho");
      if (!aprovado && !rascunho && antesDaExecucao && pode(a, "orcamento.editar")) add("orcamento", { texto: "A obra ainda não tem orçamento", href: `/orcamentos/novo?obra=${obraId}`, acao: "Criar orçamento", grave: false });
      else if (!aprovado && rascunho) {
        add("orcamento", rascunho.itens
          ? { texto: "Orçamento em elaboração, ainda não aprovado", href: `/orcamentos/${rascunho.id}`, acao: "Revisar e aprovar", grave: false }
          : { texto: "Orçamento criado sem nenhum serviço", href: `/orcamentos/${rascunho.id}/montar`, acao: "Incluir serviços", grave: false });
      }
    }

    // Contrato
    const contratos = pode(a, "contrato.ver") ? (await c.query(
      `select k.id, k.numero, k.situacao, k.regime, to_char(k.data_ordem_servico, 'YYYY-MM-DD') as os, to_char(k.vigencia_fim, 'YYYY-MM-DD') as vigencia,
              (k.fiscal_id is not null or k.fiscal_nome is not null) as fiscal, (k.gestor_id is not null or k.gestor_nome is not null) as gestor,
              k.origem = 'cadastro' as registrado,
              exists (select 1 from garantia g where g.contrato_id = k.id and g.vencimento >= hoje_local()) as garantia,
              exists (select 1 from cronograma x where x.contrato_id = k.id and x.situacao = 'linha_base') as "linhaBase",
              exists (select 1 from cronograma x where x.contrato_id = k.id) as "temCronograma"
         from contrato k where k.obra_id = $1 and k.situacao in ('rascunho', 'vigente') order by k.criado_em`, [obraId])).rows : [];
    for (const k of contratos) {
      const href = `/contratos/${k.id}`;
      if (k.situacao === "rascunho") { add("contrato", { texto: `Contrato ${k.numero} em rascunho, falta assinar`, href, acao: "Concluir", grave: false }); continue; }
      const falta: string[] = [];
      // Contrato já existente é registrado como foi assinado: ordem de serviço e garantia não são cobradas aqui.
      if (!k.os && !k.registrado && o.publico) falta.push("ordem de serviço");
      if (!k.fiscal && o.publico) falta.push("fiscal");
      if (!k.gestor) falta.push("gestor");
      if (!k.garantia && k.regime !== "direta" && !k.registrado) falta.push("garantia vigente");
      if (falta.length) add("contrato", { texto: `Contrato ${k.numero} sem ${falta.join(", ")}`, href, acao: "Completar", grave: !k.os && !k.registrado && o.publico });
      if (k.vigencia && k.vigencia <= somarDias(hj, 30)) {
        add("contrato", { texto: k.vigencia < hj ? `Vigência do contrato ${k.numero} terminou em ${dataBr(k.vigencia)}` : `Vigência do contrato ${k.numero} termina em ${dataBr(k.vigencia)}`, href, acao: "Ver aditivos", grave: k.vigencia <= somarDias(hj, 7) });
      }
    }

    if (pode(a, "contrato.ver")) {
      const abertas = (await c.query(
        `select k.id, k.numero, count(*)::int as n from reuniao_pendencia p join reuniao_formalizacao r on r.id = p.reuniao_id join contrato k on k.id = r.contrato_id
          where k.obra_id = $1 and k.situacao in ('rascunho', 'vigente') and p.resolvida_em is null group by k.id, k.numero`, [obraId])).rows;
      for (const x of abertas) {
        add("contrato", { texto: `${plural(x.n, "pendência", "pendências")} da reunião de formalização do contrato ${x.numero}`, href: `/contratos/${x.id}/formalizacao`, acao: "Resolver", grave: false });
      }
    }
    const encerrado = !contratos.length && !!(await c.query("select 1 from contrato where obra_id = $1 and situacao = 'encerrado' limit 1", [obraId])).rowCount;
    if (pode(a, "cotacao.ver") && !contratos.length && !encerrado) {
      const t = (await c.query(
        `select t.orcamento_id as "orcamentoId", t.situacao from contratacao t join orcamento r on r.id = t.orcamento_id and r.situacao = 'aprovado'
          where t.obra_id = $1 and t.situacao <> 'cancelada'`, [obraId])).rows[0];
      if (t?.situacao === "em_analise") add("contrato", { texto: "Escolha da contratada em análise", href: `/orcamentos/${t.orcamentoId}/contratacao`, acao: "Concluir", grave: false });
      else if (t && pode(a, "contrato.editar")) add("contrato", { texto: "Contratada definida, falta cadastrar o contrato", href: `/contratos/novo?orcamento=${t.orcamentoId}`, acao: "Cadastrar contrato", grave: false });
    }

    // Cronograma
    if (pode(a, "cronograma.ver")) {
      for (const k of contratos.filter((x) => x.situacao === "vigente")) {
        if (!k.temCronograma) add("cronograma", { texto: `Contrato ${k.numero} sem cronograma`, href: `${base}/cronograma#novo-cronograma`, acao: "Criar cronograma", grave: ativa });
        else if (!k.linhaBase) add("cronograma", { texto: `Cronograma do contrato ${k.numero} sem linha de base`, href: `${base}/cronograma`, acao: "Concluir", grave: false });
      }
      const versoes = (await c.query(
        `select x.id, x.situacao, (select count(*)::int from item_servico i
                                   where i.contrato_id = x.contrato_id and item_vigente(i.id)
                                     and not exists (select 1 from atividade t where t.cronograma_id = x.id and t.item_servico_id = i.id)) as "foraDoCronograma",
                (select to_char(max(v.data), 'YYYY-MM-DD') from avanco v join atividade t on t.id = v.atividade_id where t.cronograma_id = x.id) as "ultimoAvanco"
           from cronograma x where x.obra_id = $1 and x.situacao in ('rascunho', 'linha_base')`, [obraId])).rows;
      const lb = versoes.find((x) => x.situacao === "linha_base");
      const rasc = versoes.find((x) => x.situacao === "rascunho");
      if (rasc?.foraDoCronograma) add("cronograma", { texto: `${plural(rasc.foraDoCronograma, "item do contrato está fora", "itens do contrato estão fora")} da versão em elaboração`, href: `${base}/cronograma?versao=${rasc.id}#distribuicao`, acao: "Distribuir", grave: false });
      else if (!rasc && lb?.foraDoCronograma) add("cronograma", { texto: `${plural(lb.foraDoCronograma, "item do contrato está fora", "itens do contrato estão fora")} da linha de base. Crie uma nova versão para incluir`, href: `${base}/cronograma#nova-versao`, acao: "Nova versão", grave: false });
      if (lb && obra.situacao === "em_execucao" && (!lb.ultimoAvanco || lb.ultimoAvanco < somarDias(hj, -7))) {
        add("cronograma", { texto: lb.ultimoAvanco ? `Avanço físico sem atualização desde ${dataBr(lb.ultimoAvanco)}` : "Nenhum avanço físico registrado", href: `${base}/cronograma#registrar-avanco`, acao: "Registrar avanço", grave: false });
      }
    }

    // Medições
    if (pode(a, "medicao.ver")) {
      const med = (await c.query(
        `select m.id, m.numero, m.situacao, k.numero as contrato from medicao m join contrato k on k.id = m.contrato_id
          where k.obra_id = $1 and m.situacao in ('rascunho', 'atestada') order by m.numero`, [obraId])).rows;
      for (const m of med) {
        add("medicoes", m.situacao === "rascunho"
          ? { texto: `Medição ${String(m.numero).padStart(2, "0")} do contrato ${m.contrato} em elaboração`, href: `/medicoes/${m.id}`, acao: "Continuar", grave: false }
          : { texto: `Medição ${String(m.numero).padStart(2, "0")} atestada, aguardando aprovação`, href: `/medicoes/${m.id}`, acao: "Abrir", grave: false });
      }
      for (const k of contratos.filter((x) => x.situacao === "vigente" && x.os)) {
        if (med.some((m) => m.contrato === k.numero)) continue;
        const ult = (await c.query(`select to_char(max(periodo_fim), 'YYYY-MM-DD') as f from medicao where contrato_id = $1 and situacao <> 'cancelada' and not ajuste`, [k.id])).rows[0].f as string | null;
        const desde = ult ? somarDias(ult, 1) : k.os;
        if (desde <= somarDias(hj, -30)) add("medicoes", { texto: `Contrato ${k.numero} sem medição desde ${dataBr(desde)}`, href: `${base}/medicoes#nova-medicao`, acao: "Registrar serviços executados", grave: true });
      }
    }

    // Diário
    if (pode(a, "diario.ver") && obra.situacao === "em_execucao") {
      const pend = await diasPendentes(c, obra);
      if (pend.length) add("diario", { texto: `${plural(pend.length, "dia útil", "dias úteis")} sem diário${pend.length <= 4 ? `: ${pend.map(dataBr).join(", ")}` : `${obra.inicio ? ` desde o início da obra (${dataBr(obra.inicio)})` : ""}, o mais antigo em ${dataBr(pend[0])}`}`, href: `${base}/diario?mes=${pend[0].slice(0, 7)}#calendario`, acao: "Ver no calendário", grave: true });
      const semVisto = (await c.query("select count(*)::int as n from diario where obra_id = $1 and situacao = 'assinado' and visto_em is null", [obraId])).rows[0].n;
      if (semVisto && podeNoDiario(a, obra.diarioPerfis, "visto")) add("diario", { texto: `${plural(semVisto, "diário aguarda", "diários aguardam")} o visto${obra.diarioPerfis ? "" : " do fiscal"}`, href: `${base}/diario`, acao: "Ver", grave: false });
    }

    // Qualidade e segurança: não conformidades
    await naoConformidades(c, a, obraId, base, add);
    if (pode(a, "seguranca.ver")) {
      const n = (await c.query("select count(*)::int as n from ocorrencia_seguranca where obra_id = $1 and situacao = 'aberta' and prazo < hoje_local()", [obraId])).rows[0].n;
      if (n) add("seguranca", { texto: `${plural(n, "ação corretiva vencida", "ações corretivas vencidas")}`, href: `${base}/seguranca#ocorrencias`, acao: "Ver", grave: true });
      if (ativa && pode(a, "equipes.ver")) {
        const semEpi = (await c.query(
          `select count(*)::int as n from alocacao_pessoa x join pessoa p on p.id = x.pessoa_id
            where x.obra_id = $1 and x.inicio <= hoje_local() and coalesce(x.fim, 'infinity'::date) >= hoje_local()
              and not exists (select 1 from entrega_epi e where e.obra_id = x.obra_id and lower(e.trabalhador) = lower(p.nome))`, [obraId])).rows[0].n;
        if (semEpi) add("seguranca", { texto: `${plural(semEpi, "pessoa alocada sem", "pessoas alocadas sem")} entrega de EPI registrada`, href: `${base}/seguranca#entrega-epi`, acao: "Registrar", grave: false });
      }
    }

    // Suprimentos
    if (pode(a, "suprimentos.ver")) {
      const estoque = await estoqueDaObra(c, obraId);
      const abaixo = estoque.filter((l) => l.abaixoMinimo).length;
      if (abaixo) add("suprimentos", { texto: `${plural(abaixo, "material abaixo", "materiais abaixo")} do estoque mínimo`, href: `${base}/suprimentos?aba=estoque`, acao: "Requisitar", grave: false });
      const s = (await c.query(
        `select (select count(*)::int from requisicao r where r.obra_id = $1 and r.situacao = 'enviada') as aguardando,
                (select count(*)::int from requisicao r where r.obra_id = $1 and r.situacao = 'rascunho') as rascunho,
                (select count(*)::int from pedido p where p.obra_id = $1 and p.situacao in ('emitido', 'parcial') and p.prazo_entrega < hoje_local()) as atrasados`, [obraId])).rows[0];
      if (s.rascunho && pode(a, "suprimentos.requisitar")) add("suprimentos", { texto: `${plural(s.rascunho, "requisição em rascunho, não enviada", "requisições em rascunho, não enviadas")}`, href: `${base}/suprimentos?situacao=rascunho`, acao: "Ver", grave: false });
      if (s.aguardando) add("suprimentos", { texto: `${plural(s.aguardando, "requisição aguarda", "requisições aguardam")} aprovação`, href: `${base}/suprimentos?situacao=enviada`, acao: "Ver", grave: false });
      if (s.atrasados) add("suprimentos", { texto: `${plural(s.atrasados, "pedido de compra atrasado", "pedidos de compra atrasados")}`, href: `${base}/suprimentos?aba=pedidos`, acao: "Ver", grave: true });
    }

    // Equipes
    if (pode(a, "equipes.ver") && ativa) {
      const e = (await c.query(
        `select count(*) filter (where pendencia_habilitacao(p.id, hoje_local()) is not null)::int as vencidas,
                count(*)::int as ativas
           from alocacao_pessoa x join pessoa p on p.id = x.pessoa_id
          where x.obra_id = $1 and x.inicio <= hoje_local() and coalesce(x.fim, 'infinity'::date) >= hoje_local()`, [obraId])).rows[0];
      if (e.vencidas) add("equipes", { texto: `${plural(e.vencidas, "pessoa com ASO ou treinamento vencido", "pessoas com ASO ou treinamento vencido")}`, href: `${base}/equipes#equipe-alocada`, acao: "Ver", grave: true });
      if (e.ativas && obra.situacao === "em_execucao") {
        const ontem = await ultimoDiaUtil(c, hj);
        const apontados = (await c.query("select count(distinct pessoa_id)::int as n from apontamento where obra_id = $1 and data = $2", [obraId, ontem])).rows[0].n;
        if (apontados < e.ativas && pode(a, "equipes.apontar")) add("equipes", { texto: `Horas de ${dataBr(ontem)} sem apontamento (${apontados} de ${e.ativas} ${e.ativas === 1 ? "pessoa" : "pessoas"})`, href: `${base}/equipes?data=${ontem}#apontamento`, acao: "Apontar", grave: false });
      }
    }

    // Documentos
    if (pode(a, "documentos.ver")) {
      const docs = await documentosNaTransacao(c, obraId);
      if (ativa) {
        const pendentes = (await exigenciasDaObra(c, obraId, o.forma as FormaExecucao, docs)).filter((x) => !x.atendida);
        // Uma linha por exigência: "Anexar" abre o formulário já com a obra, o tipo e a exigência preenchidos.
        const envia = pode(a, "documentos.enviar");
        for (const x of pendentes.slice(0, 4)) {
          add("documentos", { texto: `${x.rotulo} pendente`, href: envia ? `${base}/documentos?exigencia=${x.chave}#enviar` : `${base}/documentos#exigencias`, acao: envia ? "Anexar" : "Ver", grave: true });
        }
        if (pendentes.length > 4) add("documentos", { texto: `Mais ${plural(pendentes.length - 4, "exigência pendente", "exigências pendentes")}`, href: `${base}/documentos#exigencias`, acao: "Ver", grave: true });
      }
      const vencidos = docs.filter((d) => d.situacao === "vencido").length, vencendo = docs.filter((d) => d.situacao === "vencendo").length;
      if (vencidos) add("documentos", { texto: `${plural(vencidos, "documento vencido", "documentos vencidos")}`, href: `${base}/documentos#enviados`, acao: "Ver", grave: true });
      if (vencendo) add("documentos", { texto: `${plural(vencendo, "documento vence", "documentos vencem")} nos próximos dias`, href: `${base}/documentos#enviados`, acao: "Ver", grave: false });
    }
    return r;
  });
}

async function naoConformidades(c: PoolClient, a: Ator, obraId: string, base: string, add: (aba: AbaObra, p: Pendencia) => void) {
  const linhas = (await c.query(
    `select n.area, count(*) filter (where n.situacao = 'aberta' and n.prazo < hoje_local())::int as vencidas,
            count(*) filter (where n.situacao = 'aberta' and n.prazo between hoje_local() and hoje_local() + 2)::int as vencendo,
            count(*) filter (where n.situacao = 'corrigida')::int as verificar,
            count(*) filter (where n.impeditiva)::int as impeditivas
       from nao_conformidade n where n.obra_id = $1 and n.situacao in ('aberta', 'corrigida') group by n.area`, [obraId])).rows;
  for (const l of linhas) {
    const aba: AbaObra = l.area === "seguranca" ? "seguranca" : "qualidade";
    if (!pode(a, aba === "seguranca" ? "seguranca.ver" : "qualidade.ver")) continue;
    const href = `${base}/${aba}#nao-conformidades`;
    if (l.vencidas) add(aba, { texto: `${plural(l.vencidas, "não conformidade com prazo vencido", "não conformidades com prazo vencido")}`, href, acao: "Ver", grave: true });
    if (l.vencendo) add(aba, { texto: `${plural(l.vencendo, "não conformidade vence", "não conformidades vencem")} em até 2 dias`, href, acao: "Ver", grave: false });
    if (l.verificar && pode(a, "qualidade.verificar")) add(aba, { texto: `${plural(l.verificar, "correção aguarda", "correções aguardam")} verificação`, href, acao: "Verificar", grave: false });
    if (l.impeditivas && aba === "qualidade") add(aba, { texto: `${plural(l.impeditivas, "não conformidade trava", "não conformidades travam")} a medição do item`, href, acao: "Ver", grave: true });
  }
}

/** Último dia útil antes de hoje (pula fim de semana e feriado). */
async function ultimoDiaUtil(c: PoolClient, hj: string): Promise<string> {
  const feriados = new Set((await c.query("select to_char(data, 'YYYY-MM-DD') as d from feriado where data between $1::date - 10 and $1::date", [hj])).rows.map((x) => x.d as string));
  let d = somarDias(hj, -1);
  for (let i = 0; i < 10; i++) {
    const dia = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (dia !== 0 && dia !== 6 && !feriados.has(d)) break;
    d = somarDias(d, -1);
  }
  return d;
}

/** Total de pendências por aba (o número laranja). */
export function contarPorAba(p: PendenciasDaObra): Partial<Record<AbaObra, { n: number; grave: boolean }>> {
  const r: Partial<Record<AbaObra, { n: number; grave: boolean }>> = {};
  for (const [aba, lista] of Object.entries(p) as [AbaObra, Pendencia[]][]) if (lista.length) r[aba] = { n: lista.length, grave: lista.some((x) => x.grave) };
  return r;
}
