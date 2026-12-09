import type { PoolClient } from "pg";
import { comContexto, type Contexto } from "../lib/db";
import { mesAno } from "../lib/formato";
import { obraNoAcesso } from "./campo";
import { destinoDoEvento, type Ator } from "./obras";
import { ehPadraoDoDiario, nomesDosPerfis, PADRAO_DO_DIARIO } from "./perfis-do-diario";
import { cabeAoPerfil, podeAbrir, type Acao } from "./permissoes";
import { PERFIS, ROTULO_PERFIL, type Perfil } from "./rotulos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const dois = (n: number) => String(n).padStart(2, "0");
const tres = (n: number) => String(n).padStart(3, "0");

/** Onde a tarefa acontece. Serve para filtrar a tarefa na ficha do registro e para agrupar. */
export type AreaTarefa = "obra" | "orcamento" | "cotacao" | "contratacao" | "contrato" | "cronograma" | "medicao" | "pagamento" | "aditivo" | "prazo" | "diario";

/**
 * Uma tarefa em aberto na obra: o que precisa ser feito, por quem e onde.
 * A mesma regra alimenta a ficha da obra, a página inicial e as fichas de cada registro,
 * para que nenhuma tela indique um próximo passo diferente da outra.
 */
export type Tarefa = {
  chave: string;
  area: AreaTarefa;
  registroId: string;
  /** Nome curto do registro: "Medição 03", "Orçamento 001 v1", "Contrato 045/2026". */
  registro: string;
  /** Verbo + registro: "Aprovar medição 03". */
  titulo: string;
  /** Situação do registro em palavras: "atestada pelo fiscal", "em elaboração". */
  situacao: string;
  href: string;
  /** Permissão para executar (não basta abrir a página). */
  acao: Acao;
  /** Perfis que executam nesta obra, quando a obra tem configuração própria (visto do diário). Sem isso, vale a matriz de permissões. */
  perfis?: Perfil[];
  /** Quando a tarefa é de uma pessoa designada (fiscal ou gestor do contrato). */
  responsavelId: string | null;
  /** Quem resolve, em palavras: "fiscal Rafael Pinto", "financeiro". */
  responsavel: string;
  /** Frase para quem só acompanha: "Aguardando ateste do fiscal Rafael Pinto". */
  aguardando: string;
  competencia: string | null;
  prazo: string | null;
  /** Menor = mais urgente. */
  ordem: number;
  /** Contrato a que a tarefa pertence, para a ficha do contrato. */
  contratoId?: string | null;
};

export type TarefaVista = Tarefa & {
  /** A pessoa logada pode executar agora. */
  minha: boolean;
  /** Atalho de consulta para quem não executa (só se abrir a página). */
  consultar: { rotulo: string; href: string } | null;
};

export type QuadroDeTarefas = {
  /** Tarefas que a pessoa logada executa, na ordem de urgência. */
  minhas: TarefaVista[];
  /** Tudo o que está em aberto na obra (inclusive as minhas), para "Em andamento nesta obra". */
  todas: TarefaVista[];
  /** A orientação quando nada é da pessoa: a tarefa mais urgente de outra pessoa. */
  orientacao: TarefaVista | null;
};

/** O fiscal e o gestor designados no contrato fazem seus passos; a direção também pode. */
const designado = (a: Ator, id: string | null) => !id || a.perfil === "direcao" || a.id === id;

/** Transforma as tarefas brutas no que a pessoa logada vê. */
export function verTarefas(a: Ator, tarefas: Tarefa[]): QuadroDeTarefas {
  const todas = [...tarefas].sort((x, y) => x.ordem - y.ordem).map((t): TarefaVista => {
    const minha = (t.perfis ? t.perfis.includes(a.perfil) : cabeAoPerfil(a, t.acao)) && designado(a, t.responsavelId);
    const consultar = !minha && podeAbrir(a, t.href) ? { rotulo: `Consultar ${minuscula(t.registro)}`, href: t.href } : null;
    return { ...t, minha, consultar };
  });
  const minhas = todas.filter((t) => t.minha);
  return { minhas, todas, orientacao: minhas.length ? null : todas[0] ?? null };
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * Recorte do quadro para a ficha de um registro: a próxima ação considera só o que pertence a ele;
 * o resto da obra continua visível em "Também em andamento nesta obra".
 */
export function recortarQuadro(quadro: QuadroDeTarefas, pertence: (t: TarefaVista) => boolean): QuadroDeTarefas & { outras: TarefaVista[] } {
  const todas = quadro.todas.filter(pertence);
  const minhas = todas.filter((t) => t.minha);
  return { minhas, todas, orientacao: minhas.length ? null : todas[0] ?? null, outras: quadro.todas.filter((t) => !pertence(t)) };
}

/** Tarefas em aberto da obra, já com a visão de quem está logado. */
export async function tarefasDaObra(a: Ator, obraId: string): Promise<QuadroDeTarefas> {
  return comContexto(ctx(a), async (c) => {
    await obraNoAcesso(c, a, obraId);
    return verTarefas(a, await levantarTarefas(c, obraId));
  });
}

/** Tarefas de várias obras de uma vez (página inicial). Obras fora do acesso ficam de fora. */
export async function tarefasDasObras(a: Ator, obraIds: string[]): Promise<Record<string, QuadroDeTarefas>> {
  if (!obraIds.length) return {};
  return comContexto(ctx(a), async (c) => {
    const r: Record<string, QuadroDeTarefas> = {};
    for (const id of obraIds) r[id] = verTarefas(a, await levantarTarefas(c, id));
    return r;
  });
}

/**
 * Levanta as tarefas abertas da obra. Cada etapa do caminho (orçamento, cotação, contratação, contrato,
 * cronograma, medição, pagamento, aditivo, prazo e diário) olha o próprio estado e diz quem age agora.
 * Tarefas de etapas diferentes correm em paralelo: o fiscal prepara a medição 04 enquanto o financeiro paga a 03.
 */
export async function levantarTarefas(c: PoolClient, obraId: string): Promise<Tarefa[]> {
  const t: Tarefa[] = [];
  const nomes = new Map<string, string>();
  const nome = async (id: string | null) => {
    if (!id) return null;
    if (!nomes.has(id)) nomes.set(id, ((await c.query("select nome from usuario where id = $1", [id])).rows[0]?.nome as string) ?? "");
    return nomes.get(id) || null;
  };
  const perfil = (p: Perfil) => ROTULO_PERFIL[p].toLowerCase();

  const obra = (await c.query(
    `select o.id, o.situacao, o.forma_execucao as forma, o.ordem_servico_numero as os, o.art_numero as art,
            exists (select 1 from vinculo_obra v where v.obra_id = o.id and v.papel = 'fiscal' and (v.fim is null or v.fim >= hoje_local())) as "temFiscal"
       from obra o where o.id = $1`, [obraId])).rows[0];
  if (!obra || obra.situacao === "cancelada") return t;

  // Orçamento ------------------------------------------------------------------------------------
  const orcs = (await c.query(
    `select o.id, o.numero, o.versao, o.situacao, o.nome, o.alterado_em, o.criado_em,
            (select count(*)::int from orcamento_item i where i.orcamento_id = o.id) as itens
       from orcamento o where o.obra_id = $1 and o.situacao in ('rascunho', 'aprovado')
      order by o.situacao = 'aprovado' desc, coalesce(o.alterado_em, o.criado_em) desc`, [obraId])).rows;
  const aprovado = orcs.find((o) => o.situacao === "aprovado") ?? null;
  const rascunhos = orcs.filter((o) => o.situacao === "rascunho");
  const rotOrc = (o: { numero: number; versao: number }) => `Orçamento ${tres(o.numero)} v${o.versao}`;
  if (!aprovado) {
    if (rascunhos.length > 1) {
      t.push({
        chave: "orcamento:escolher", area: "orcamento", registroId: obraId, registro: `${rascunhos.length} orçamentos em elaboração`,
        titulo: "Escolher orçamento para continuar", situacao: "dois ou mais rascunhos", href: `/obras/${obraId}/orcamento#versoes`,
        acao: "orcamento.editar", responsavelId: null, responsavel: "engenharia", aguardando: "Orçamento em elaboração pela engenharia",
        competencia: null, prazo: null, ordem: 10,
      });
    } else if (rascunhos.length === 1) {
      const r = rascunhos[0];
      t.push(r.itens
        ? { chave: `orcamento:${r.id}:aprovar`, area: "orcamento", registroId: r.id, registro: rotOrc(r), titulo: `Revisar e aprovar ${minuscula(rotOrc(r))}`,
            situacao: `em elaboração, ${r.itens} ${r.itens === 1 ? "serviço" : "serviços"}`, href: `/orcamentos/${r.id}`, acao: "orcamento.aprovar", responsavelId: null,
            responsavel: "engenharia", aguardando: `${rotOrc(r)} em elaboração pela engenharia`, competencia: null, prazo: null, ordem: 10 }
        : { chave: `orcamento:${r.id}:montar`, area: "orcamento", registroId: r.id, registro: rotOrc(r), titulo: `Incluir serviços no ${minuscula(rotOrc(r))}`,
            situacao: "criado, sem serviços", href: `/orcamentos/${r.id}/montar`, acao: "orcamento.editar", responsavelId: null,
            responsavel: "engenharia", aguardando: `${rotOrc(r)} aguardando serviços da engenharia`, competencia: null, prazo: null, ordem: 10 });
    } else if (["em_estudo", "orcada"].includes(obra.situacao)) {
      t.push({ chave: "orcamento:criar", area: "orcamento", registroId: obraId, registro: "Orçamento", titulo: "Criar orçamento da obra", situacao: "sem orçamento",
        href: `/orcamentos/novo?obra=${obraId}`, acao: "orcamento.editar", responsavelId: null, responsavel: "engenharia",
        aguardando: "Orçamento ainda não criado pela engenharia", competencia: null, prazo: null, ordem: 10 });
    }
  } else if (rascunhos.length > 1) {
    // Com a referência aprovada, revisões em elaboração ficam como tarefa da engenharia, depois das da execução.
    t.push({
      chave: "orcamento:escolher", area: "orcamento", registroId: obraId, registro: `${rascunhos.length} orçamentos em elaboração`,
      titulo: "Escolher orçamento para continuar", situacao: `em vigor: ${minuscula(rotOrc(aprovado))}`, href: `/obras/${obraId}/orcamento#versoes`,
      acao: "orcamento.editar", responsavelId: null, responsavel: "engenharia", aguardando: `${rascunhos.length} orçamentos em elaboração pela engenharia`,
      competencia: null, prazo: null, ordem: 60,
    });
  } else if (rascunhos.length === 1) {
    const r = rascunhos[0];
    t.push({
      chave: `orcamento:${r.id}:continuar`, area: "orcamento", registroId: r.id, registro: rotOrc(r), titulo: `Continuar ${minuscula(rotOrc(r))}`,
      situacao: `em elaboração; em vigor: ${minuscula(rotOrc(aprovado))}`, href: r.itens ? `/orcamentos/${r.id}` : `/orcamentos/${r.id}/montar`,
      acao: "orcamento.editar", responsavelId: null, responsavel: "engenharia", aguardando: `${rotOrc(r)} em elaboração pela engenharia`,
      competencia: null, prazo: null, ordem: 60,
    });
  }

  // Contratos da obra ---------------------------------------------------------------------------
  const contratos = (await c.query(
    `select k.id, k.numero, k.situacao, k.regime, k.gestor_id as "gestorId", k.fiscal_id as "fiscalId", k.orcamento_id as "orcamentoId",
            k.data_assinatura is not null as assinado,
            exists (select 1 from cronograma x where x.contrato_id = k.id and x.situacao = 'linha_base') as "linhaBase",
            (select x.id from cronograma x where x.contrato_id = k.id and x.situacao = 'rascunho' limit 1) as "cronogramaRascunho",
            k.situacao = 'vigente' and not exists (
              select 1 from item_servico i where i.contrato_id = k.id and item_vigente(i.id)
                 and quantidade_vigente(i.id) - coalesce((select sum(n.quantidade) from item_medido n join medicao m on m.id = n.medicao_id
                                                          where n.item_servico_id = i.id and m.situacao = 'aprovada'), 0) > 0.00005) as "tudoMedido"
       from contrato k where k.obra_id = $1 and k.situacao in ('rascunho', 'vigente') order by k.criado_em`, [obraId])).rows;
  const rotK = (k: { numero: string; regime: string }) => k.regime === "direta" ? `Execução direta ${k.numero}` : `Contrato ${k.numero}`;
  const todosMedidos: string[] = [];
  const doContrato = (id: string, desde: number) => { for (let i = desde; i < t.length; i++) t[i].contratoId = id; };

  // Cotação e escolha da contratada (só antes do contrato; contrato encerrado também conta) -------
  const encerrados = contratos.length ? 0 : (await c.query("select count(*)::int as n from contrato where obra_id = $1 and situacao = 'encerrado'", [obraId])).rows[0].n as number;
  if (!contratos.length && !encerrados) {
    const cots = (await c.query(
      `select s.id, s.numero, s.situacao, to_char(s.prazo, 'YYYY-MM-DD') as prazo, s.prazo < now() as vencida,
              (select count(*)::int from convite_cotacao v where v.solicitacao_id = s.id) as convidados,
              (select count(*)::int from convite_cotacao v where v.solicitacao_id = s.id and v.situacao = 'respondeu') as respostas
         from solicitacao_cotacao s where s.obra_id = $1 and s.situacao in ('rascunho', 'aberta', 'encerrada') order by s.criado_em`, [obraId])).rows;
    for (const s of cots) {
      const reg = `Cotação ${s.numero ? tres(s.numero) : "(rascunho)"}`;
      if (s.situacao === "rascunho") {
        t.push({ chave: `cotacao:${s.id}:enviar`, area: "cotacao", registroId: s.id, registro: reg, titulo: `Conferir itens e convidar fornecedores da ${minuscula(reg)}`,
          situacao: "em preparo", href: `/cotacoes/${s.id}`, acao: "cotacao.solicitar", responsavelId: null, responsavel: "compras",
          aguardando: `${reg} em preparo`, competencia: null, prazo: null, ordem: 20 });
      } else if (s.situacao === "encerrada" || s.vencida || (s.convidados && s.respostas === s.convidados)) {
        t.push({ chave: `cotacao:${s.id}:apurar`, area: "cotacao", registroId: s.id, registro: reg, titulo: s.situacao === "encerrada" && !s.respostas ? `Consultar o encerramento da ${minuscula(reg)}` : `Conferir e homologar o resultado da ${minuscula(reg)}`,
          situacao: `${s.respostas} de ${s.convidados} propostas recebidas`, href: `/cotacoes/${s.id}/apuracao`, acao: "cotacao.apurar", responsavelId: null,
          responsavel: "compras", aguardando: s.situacao === "encerrada" && !s.respostas ? `${reg} encerrada sem propostas` : `${reg} com resultado a homologar`, competencia: null, prazo: s.prazo, ordem: 20 });
      } else {
        t.push({ chave: `cotacao:${s.id}:respostas`, area: "cotacao", registroId: s.id, registro: reg, titulo: `Acompanhar as respostas da ${minuscula(reg)}`,
          situacao: `${s.respostas} de ${s.convidados} fornecedores responderam`, href: `/cotacoes/${s.id}`, acao: "cotacao.solicitar", responsavelId: null,
          responsavel: "fornecedores convidados", aguardando: `${reg} aguardando propostas dos fornecedores`, competencia: null, prazo: s.prazo, ordem: 40 });
      }
    }
    if (aprovado) {
      const ct = (await c.query(
        `select t.id, t.situacao, t.caminho from contratacao t where t.orcamento_id = $1 and t.situacao <> 'cancelada'`, [aprovado.id])).rows[0];
      if (ct?.situacao === "em_analise") {
        t.push({ chave: `contratacao:${ct.id}:concluir`, area: "contratacao", registroId: ct.id, registro: "Escolha da contratada", titulo: "Concluir escolha da contratada",
          situacao: "em análise", href: `/orcamentos/${aprovado.id}/contratacao`, acao: "cotacao.homologar", responsavelId: null, responsavel: "autoridade competente",
          aguardando: "Escolha da contratada em análise", competencia: null, prazo: null, ordem: 20 });
      } else if (ct?.situacao === "autorizada" || obra.forma === "direta") {
        t.push({ chave: `contrato:novo:${aprovado.id}`, area: "contrato", registroId: aprovado.id, registro: "Contrato",
          titulo: obra.forma === "direta" ? "Cadastrar execução direta" : "Cadastrar contrato", situacao: ct ? "contratada autorizada" : "orçamento aprovado",
          href: `/contratos/novo?orcamento=${aprovado.id}`, acao: "contrato.editar", responsavelId: null, responsavel: "gestão de contratos",
          aguardando: "Contrato aguardando cadastro pela gestão de contratos", competencia: null, prazo: null, ordem: 20 });
      } else if (!ct && obra.forma === "contratada") {
        t.push({ chave: `contratacao:iniciar:${aprovado.id}`, area: "contratacao", registroId: aprovado.id, registro: "Escolha da contratada",
          titulo: "Registrar escolha da contratada", situacao: `${rotOrc(aprovado)} aprovado`, href: `/orcamentos/${aprovado.id}/contratacao`,
          acao: "cotacao.solicitar", responsavelId: null, responsavel: "compras e contratos",
          aguardando: "Escolha da contratada ainda não registrada", competencia: null, prazo: null, ordem: 30 });
      }
    }
  }

  // Reunião marcada com o fornecedor selecionado: fica nas pendências até ser realizada ou cancelada.
  const reunioes = (await c.query(
    `select r.id, t.orcamento_id as "orcamentoId", e.razao_social as empresa, to_char(r.data, 'YYYY-MM-DD') as data, to_char(r.data, 'DD/MM') as dia, to_char(r.hora, 'HH24:MI') as hora
       from reuniao_selecao r join contratacao t on t.id = r.contratacao_id join empresa e on e.id = r.empresa_id
      where r.obra_id = $1 and r.situacao = 'marcada' order by r.data, r.hora`, [obraId])).rows;
  for (const r of reunioes) {
    t.push({ chave: `reuniao:${r.id}`, area: "contratacao", registroId: r.id, registro: "Reunião com o fornecedor selecionado",
      titulo: `Realizar reunião com ${r.empresa}`, situacao: `marcada para ${r.dia} às ${r.hora}`, href: `/orcamentos/${r.orcamentoId}/contratacao#reuniao`,
      acao: "cotacao.solicitar", responsavelId: null, responsavel: "compras e contratos",
      aguardando: `Reunião com ${r.empresa} em ${r.dia} às ${r.hora}`, competencia: null, prazo: r.data, ordem: 30 });
  }

  // Vistoria da obra concluída: quem age agora é o inspetor (em andamento) ou a contratada (resposta).
  const vistorias = (await c.query(
    `select v.id, v.numero, v.situacao, to_char(v.apresentacao_data, 'YYYY-MM-DD') as "apData", to_char(v.apresentacao_data, 'DD/MM') as "apDia", to_char(v.apresentacao_hora, 'HH24:MI') as "apHora",
            (select count(*)::int from vistoria_ponto p where p.vistoria_id = v.id and p.retirado_em is null) as pontos,
            (select count(*)::int from vistoria_ponto p where p.vistoria_id = v.id and p.retirado_em is null and p.respondido_em is not null) as respondidos
       from vistoria v where v.obra_id = $1 and (v.situacao <> 'respondida' or v.apresentacao_data >= hoje_local()) order by v.numero`, [obraId])).rows;
  for (const v of vistorias) {
    const reg = `Vistoria ${dois(v.numero)}`;
    const href = `/obras/${obraId}/qualidade/vistoria/${v.id}`;
    if (v.situacao === "em_andamento") {
      t.push({ chave: `vistoria:${v.id}:concluir`, area: "obra", registroId: v.id, registro: reg, titulo: `Concluir ${minuscula(reg)}`,
        situacao: v.pontos === 1 ? "1 ponto marcado" : `${v.pontos} pontos marcados`, href, acao: "qualidade.registrar", responsavelId: null, responsavel: "fiscalização",
        aguardando: `${reg} em andamento pela fiscalização`, competencia: null, prazo: null, ordem: 30 });
    } else if (v.situacao === "concluida") {
      t.push({ chave: `vistoria:${v.id}:responder`, area: "obra", registroId: v.id, registro: reg, titulo: `Responder os pontos da ${minuscula(reg)}`,
        situacao: `${v.respondidos} de ${v.pontos} pontos respondidos`, href, acao: "qualidade.corrigir", responsavelId: null, responsavel: "contratada",
        aguardando: `${reg} aguardando a resposta da contratada`, competencia: null, prazo: null, ordem: 30 });
    } else {
      t.push({ chave: `vistoria:${v.id}:apresentar`, area: "obra", registroId: v.id, registro: reg, titulo: `Apresentar o relatório comparativo da ${minuscula(reg)}`,
        situacao: `reunião em ${v.apDia} às ${v.apHora}`, href: `${href}#apresentacao`, acao: "qualidade.registrar", responsavelId: null, responsavel: "fiscalização",
        aguardando: `Apresentação do relatório da ${minuscula(reg)} em ${v.apDia} às ${v.apHora}`, competencia: null, prazo: v.apData, ordem: 40 });
    }
  }

  for (const k of contratos) {
    const desde = t.length;
    const reg = rotK(k);
    if (k.situacao === "rascunho") {
      t.push({ chave: `contrato:${k.id}:assinar`, area: "contrato", registroId: k.id, registro: reg, titulo: `Conferir e assinar ${minuscula(reg)}`,
        situacao: "em rascunho", href: `/contratos/${k.id}`, acao: "contrato.assinar", responsavelId: null, responsavel: "gestão de contratos",
        aguardando: `${reg} aguardando assinatura`, competencia: null, prazo: null, ordem: 20 });
      doContrato(k.id, desde);
      continue;
    }
    if (!k.linhaBase) {
      t.push({ chave: `cronograma:${k.id}:linha-base`, area: "cronograma", registroId: k.id, registro: `Cronograma do ${minuscula(reg)}`,
        titulo: k.cronogramaRascunho ? "Aprovar linha de base do cronograma" : "Montar cronograma do contrato", situacao: k.cronogramaRascunho ? "em elaboração" : "sem cronograma",
        href: `/obras/${obraId}/cronograma`, acao: k.cronogramaRascunho ? "cronograma.linha_base" : "cronograma.editar", responsavelId: null,
        responsavel: "engenharia", aguardando: "Cronograma do contrato em elaboração pela engenharia", competencia: null, prazo: null, ordem: 25 });
    }

    // Medições: cada uma no seu passo, em paralelo.
    const termo = (await c.query("select papel from orgao where id = ctx_orgao()")).rows[0]?.papel === "executora" ? "recebimento" : "pagamento";
    const meds = (await c.query(
      `select m.id, m.numero, m.ajuste, m.inicial, m.situacao, m.atestada_por as "atestadaPor",
              to_char(m.periodo_fim, 'YYYY-MM-DD') as fim, to_char(m.periodo_inicio, 'YYYY-MM-DD') as inicio,
              m.valor_liquido as liquido,
              coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0) as pago,
              exists (select 1 from nota_fiscal n where n.medicao_id = m.id) as "temNota",
              (select t.observacao from medicao_tramite t where t.medicao_id = m.id and t.acao = 'devolvida' order by t.em desc limit 1) as devolucao
         from medicao m where m.contrato_id = $1 and m.situacao <> 'cancelada' order by m.numero`, [k.id])).rows;
    const fiscal = await nome(k.fiscalId), gestor = await nome(k.gestorId);
    const doFiscal = fiscal ? `fiscal ${fiscal}` : "fiscal do contrato";
    const doGestor = gestor ? `gestor ${gestor}` : "gestor do contrato";
    for (const m of meds) {
      const reg = `Medição ${dois(m.numero)}${m.inicial ? " (saldo inicial)" : m.ajuste ? " (ajuste)" : ""}`;
      const comp = m.fim ? mesAno(m.fim.slice(0, 7) + "-01") : null;
      if (m.situacao === "rascunho") {
        t.push({ chave: `medicao:${m.id}:elaborar`, area: "medicao", registroId: m.id, registro: reg,
          titulo: m.devolucao ? `Corrigir ${minuscula(reg)} devolvida` : `Registrar serviços executados na ${minuscula(reg)}`,
          situacao: m.devolucao ? `devolvida: ${m.devolucao}` : "em elaboração", href: `/medicoes/${m.id}#boletim`, acao: "medicao.elaborar",
          responsavelId: k.fiscalId, responsavel: doFiscal,
          aguardando: m.devolucao ? `${reg} devolvida para correção pelo ${doFiscal}` : `${reg} em elaboração pelo ${doFiscal}`,
          competencia: comp, prazo: null, ordem: m.devolucao ? 12 : 30 });
      } else if (m.situacao === "atestada") {
        t.push({ chave: `medicao:${m.id}:aprovar`, area: "medicao", registroId: m.id, registro: reg, titulo: `Conferir e aprovar ${minuscula(reg)}`,
          situacao: "atestada pelo fiscal", href: `/medicoes/${m.id}#tramitacao`, acao: "medicao.aprovar", responsavelId: k.gestorId, responsavel: doGestor,
          aguardando: `${reg} atestada, aguardando aprovação do ${doGestor}`, competencia: comp, prazo: null, ordem: 15 });
      } else if (m.situacao === "aprovada" && k.regime !== "direta" && Number(m.liquido ?? 0) - Number(m.pago) > 0.004) {
        const parcial = Number(m.pago) > 0;
        t.push({ chave: `pagamento:${m.id}`, area: "pagamento", registroId: m.id, registro: reg,
          // A nota fiscal é opcional: o passo é o pagamento; a nota entra junto, se houver.
          titulo: parcial ? `Registrar restante do ${termo} da ${minuscula(reg)}` : `Registrar ${termo} da ${minuscula(reg)}`,
          situacao: parcial ? "paga em parte" : m.temNota ? "aprovada, a pagar" : "aprovada, a pagar, sem nota fiscal", href: `/medicoes/${m.id}#pagamento`,
          acao: "pagamento.registrar", responsavelId: null, responsavel: "financeiro",
          aguardando: `${reg} aprovada, aguardando pagamento pelo financeiro`, competencia: comp, prazo: null, ordem: 18 });
      }
    }
    // Retenções a recolher (após o pagamento do líquido).
    const ret = (await c.query(
      `select m.id, m.numero, m.ajuste, to_char(m.periodo_fim, 'YYYY-MM-DD') as fim, count(*)::int as n, sum(r.valor)::text as valor
         from retencao r join medicao m on m.id = r.medicao_id
        where m.contrato_id = $1 and m.situacao = 'aprovada' and r.tipo <> 'caucao' and not exists (select 1 from recolhimento x where x.retencao_id = r.id)
          and exists (select 1 from pagamento p where p.medicao_id = m.id)
        group by m.id`, [k.id])).rows;
    for (const r of ret) {
      const reg = `Medição ${dois(r.numero)}${r.ajuste ? " (ajuste)" : ""}`;
      t.push({ chave: `retencao:${r.id}`, area: "pagamento", registroId: r.id, registro: reg, titulo: `Registrar recolhimento das retenções da ${minuscula(reg)}`,
        situacao: `${r.n} ${r.n === 1 ? "retenção" : "retenções"} a recolher`, href: `/pagamentos?obra=${obraId}#retencoes`, acao: "pagamento.registrar", responsavelId: null,
        responsavel: "financeiro", aguardando: `Retenções da ${minuscula(reg)} aguardando recolhimento pelo financeiro`,
        competencia: r.fim ? mesAno(r.fim.slice(0, 7) + "-01") : null, prazo: null, ordem: 35 });
    }
    // Próxima medição: o período anterior já terminou e não há medição aberta.
    const aberta = meds.some((m) => m.situacao === "rascunho" || m.situacao === "atestada");
    if (k.situacao === "vigente" && k.linhaBase && !aberta && obra.situacao === "em_execucao" && !k.tudoMedido) {
      const ult = meds.filter((m) => !m.ajuste).at(-1);
      const hojeIso = (await c.query("select to_char(hoje_local(), 'YYYY-MM-DD') as d")).rows[0].d as string;
      if (!ult || ult.fim < hojeIso) {
        const n = (meds.filter((m) => !m.ajuste).at(-1)?.numero ?? 0) + 1;
        t.push({ chave: `medicao:${k.id}:abrir`, area: "medicao", registroId: k.id, registro: `Medição ${dois(n)}`, titulo: "Registrar serviços executados",
          situacao: ult ? `período seguinte a ${ult.fim.slice(8, 10)}/${ult.fim.slice(5, 7)}` : "primeira medição do contrato", href: `/contratos/${k.id}?aba=medicoes#nova-medicao`,
          acao: "medicao.elaborar", responsavelId: k.fiscalId, responsavel: doFiscal, aguardando: `Medição ${dois(n)} ainda não aberta pelo ${doFiscal}`,
          competencia: null, prazo: null, ordem: 45 });
      }
    }

    // Aditivos em elaboração.
    const ads = (await c.query("select id, numero from aditivo where contrato_id = $1 and situacao = 'rascunho' order by numero", [k.id])).rows;
    for (const ad of ads) {
      const r = `${ad.numero}º termo aditivo`;
      t.push({ chave: `aditivo:${ad.id}`, area: "aditivo", registroId: ad.id, registro: r.charAt(0).toUpperCase() + r.slice(1), titulo: `Concluir e assinar ${r}`,
        situacao: "em elaboração", href: `/aditivos/${ad.id}`, acao: "aditivo.assinar", responsavelId: null, responsavel: "gestão de contratos",
        aguardando: `${r.charAt(0).toUpperCase() + r.slice(1)} em elaboração pela gestão de contratos`, competencia: null, prazo: null, ordem: 40 });
    }
    // Pedidos de prazo em análise.
    const peds = (await c.query("select id, numero, dias_solicitados as dias from pedido_prazo where contrato_id = $1 and situacao = 'em_analise' order by numero", [k.id])).rows;
    for (const p of peds) {
      t.push({ chave: `prazo:${p.id}`, area: "prazo", registroId: p.id, registro: `Pedido de prazo ${dois(p.numero)}`, titulo: `Analisar pedido de prazo ${dois(p.numero)}`,
        situacao: `${p.dias} ${Number(p.dias) === 1 ? "dia solicitado" : "dias solicitados"}`, href: `/contratos/${k.id}/prazo`, acao: "aditivo.assinar", responsavelId: k.gestorId, responsavel: doGestor,
        aguardando: `Pedido de prazo ${dois(p.numero)} em análise pelo ${doGestor}`, competencia: null, prazo: null, ordem: 22 });
    }
    // Encerramento do contrato: recebida a obra em definitivo e sem nada a pagar ou recolher.
    const pendenteFinanceiro = t.slice(desde).some((x) => x.area === "pagamento" || x.area === "medicao");
    if (k.situacao === "vigente" && obra.situacao === "recebida_definitivamente" && !pendenteFinanceiro) {
      t.push({ chave: `contrato:${k.id}:encerrar`, area: "contrato", registroId: k.id, registro: reg, titulo: `Encerrar ${minuscula(reg)}`,
        situacao: "obra recebida em definitivo", href: `/contratos/${k.id}#encerramento`, acao: "contrato.assinar", responsavelId: k.gestorId, responsavel: doGestor,
        aguardando: `${reg} aguardando o termo de encerramento do ${doGestor}`, competencia: null, prazo: null, ordem: 28 });
    }
    if (k.tudoMedido && !aberta) todosMedidos.push(k.id);
    doContrato(k.id, desde);
  }

  // Conclusão e recebimentos da obra.
  const vigentes = contratos.filter((k) => k.situacao === "vigente");
  if (obra.situacao === "em_execucao" && vigentes.length && todosMedidos.length === vigentes.length) {
    t.push({ chave: "obra:concluir", area: "obra", registroId: obraId, registro: "Obra", titulo: "Registrar conclusão da obra",
      situacao: "todo o contratado foi medido e aprovado", href: `/obras/${obraId}#encerramento`, acao: "obra.mudar_situacao", responsavelId: null,
      responsavel: "direção, engenharia ou gestor do contrato", aguardando: "Serviços medidos, aguardando o registro da conclusão da obra",
      competencia: null, prazo: null, ordem: 26 });
  } else if (obra.situacao === "concluida") {
    t.push({ chave: "obra:recebimento-provisorio", area: "obra", registroId: obraId, registro: "Obra", titulo: "Registrar recebimento provisório",
      situacao: "obra concluída", href: `/obras/${obraId}#encerramento`, acao: "obra.mudar_situacao", responsavelId: null,
      responsavel: "fiscal (termo) e gestor do contrato", aguardando: "Obra concluída, aguardando o recebimento provisório",
      competencia: null, prazo: null, ordem: 26 });
  } else if (obra.situacao === "recebida_provisoriamente") {
    t.push({ chave: "obra:recebimento-definitivo", area: "obra", registroId: obraId, registro: "Obra", titulo: "Registrar recebimento definitivo",
      situacao: "recebida provisoriamente", href: `/obras/${obraId}#encerramento`, acao: "obra.mudar_situacao", responsavelId: null,
      responsavel: "servidor ou comissão designada", aguardando: "Obra recebida provisoriamente, aguardando o recebimento definitivo",
      competencia: null, prazo: null, ordem: 26 });
  }
  // Depois do recebimento definitivo: devolver a caução e liberar a garantia, inclusive de contrato já encerrado.
  if (obra.situacao === "recebida_definitivamente") {
    const fim = (await c.query(
      `select k.id, k.numero, k.regime, k.gestor_id as "gestorId",
              (select count(*)::int from retencao r join medicao m on m.id = r.medicao_id
                where m.contrato_id = k.id and m.situacao = 'aprovada' and r.tipo = 'caucao' and not exists (select 1 from recolhimento x where x.retencao_id = r.id)) as caucoes,
              (select count(*)::int from garantia g where g.contrato_id = k.id and g.liberada_em is null) as garantias
         from contrato k where k.obra_id = $1 and k.situacao in ('vigente', 'encerrado') and k.regime <> 'direta' order by k.criado_em`, [obraId])).rows;
    for (const k of fim) {
      const reg = rotK(k);
      if (k.caucoes) {
        t.push({ chave: `caucao:${k.id}`, area: "pagamento", registroId: k.id, registro: reg, titulo: `Registrar devolução da caução do ${minuscula(reg)}`,
          situacao: `${k.caucoes} ${k.caucoes === 1 ? "caução retida" : "cauções retidas"}`, href: `/pagamentos?contrato=${k.id}#retencoes`, acao: "pagamento.registrar",
          responsavelId: null, responsavel: "financeiro", aguardando: `Caução do ${minuscula(reg)} aguardando devolução pelo financeiro`,
          competencia: null, prazo: null, ordem: 36, contratoId: k.id });
      }
      if (k.garantias) {
        const doGestor = (await nome(k.gestorId)) ? `gestor ${await nome(k.gestorId)}` : "gestor do contrato";
        t.push({ chave: `garantia:${k.id}`, area: "contrato", registroId: k.id, registro: reg, titulo: `Registrar liberação da garantia do ${minuscula(reg)}`,
          situacao: `${k.garantias} ${k.garantias === 1 ? "garantia" : "garantias"} sem liberação`, href: `/contratos/${k.id}#garantias`, acao: "contrato.assinar",
          responsavelId: k.gestorId, responsavel: doGestor, aguardando: `Garantia do ${minuscula(reg)} aguardando liberação pelo ${doGestor}`,
          competencia: null, prazo: null, ordem: 37, contratoId: k.id });
      }
    }
  }

  // Início da execução: tudo pronto, falta registrar.
  const pronto = aprovado && obra.os && obra.art && obra.temFiscal && (obra.forma !== "contratada" || contratos.some((k) => k.situacao === "vigente" && k.linhaBase));
  if (pronto && ["orcada", "licitada", "contratada"].includes(obra.situacao)) {
    t.push({ chave: "obra:iniciar", area: "obra", registroId: obraId, registro: "Obra", titulo: "Registrar início da execução", situacao: "pronta para iniciar",
      href: `/obras/${obraId}#situacao`, acao: "obra.mudar_situacao", responsavelId: null, responsavel: "direção ou engenharia",
      aguardando: "Obra pronta, aguardando o registro do início da execução", competencia: null, prazo: null, ordem: 24 });
  }

  // Diário: vistos do fiscal.
  if (obra.situacao === "em_execucao" || obra.situacao === "paralisada") {
    const semVisto = (await c.query("select count(*)::int as n from diario where obra_id = $1 and situacao = 'assinado' and visto_em is null", [obraId])).rows[0].n as number;
    const fiscalObra = (await c.query(
      `select v.usuario_id as id, u.nome from vinculo_obra v join usuario u on u.id = v.usuario_id
        where v.obra_id = $1 and v.papel = 'fiscal' and (v.fim is null or v.fim >= hoje_local()) limit 1`, [obraId])).rows[0];
    // Obra com perfis próprios para o visto: a tarefa é de quem foi marcado nela.
    const cfg = (await c.query("select visto from obra_diario_perfis where obra_id = $1", [obraId])).rows[0] as { visto: Perfil[] | string } | undefined;
    const visto = cfg ? PERFIS.filter((p) => (Array.isArray(cfg.visto) ? cfg.visto : String(cfg.visto).replace(/[{}]/g, "").split(",")).includes(p)) : null;
    const proprio = visto != null && !ehPadraoDoDiario({ preenchem: PADRAO_DO_DIARIO.preenchem, visto });
    const doFiscal = fiscalObra && (!proprio || visto!.includes("fiscal")) ? fiscalObra : null;
    if (semVisto) {
      const quem = proprio && !doFiscal ? nomesDosPerfis(visto!).toLowerCase() : doFiscal ? `fiscal ${doFiscal.nome}` : perfil("fiscal");
      t.push({ chave: "diario:visto", area: "diario", registroId: obraId, registro: "Diário de obra", titulo: semVisto === 1 ? "Dar visto no diário assinado" : `Dar o visto em ${semVisto} diários assinados`,
        situacao: `${semVisto} ${semVisto === 1 ? "diário aguarda" : "diários aguardam"} visto`, href: `/obras/${obraId}/diario`, acao: "diario.visto",
        ...(proprio ? { perfis: visto! } : {}),
        responsavelId: doFiscal?.id ?? null, responsavel: quem,
        aguardando: proprio && !doFiscal ? `Diário aguardando o visto (${quem})` : `Diário aguardando o visto do ${doFiscal ? `fiscal ${doFiscal.nome}` : "fiscal"}`, competencia: null, prazo: null, ordem: 50 });
    }
  }
  return t;
}

export type Movimento = { id: string; quando: Date; resumo: string; autor: string | null; href: string | null };

/**
 * Últimas movimentações da obra ou de alguns registros dela (o histórico da ficha).
 * Cada uma diz o que aconteceu, quem fez e abre o registro exato.
 */
export async function ultimasMovimentacoes(a: Ator, obraId: string, registroIds: string[] = [], limite = 4): Promise<Movimento[]> {
  return comContexto(ctx(a), async (c) => {
    await obraNoAcesso(c, a, obraId);
    const filtro = registroIds.length ? "and e.registro_id = any($2::uuid[])" : "";
    const r = await c.query(
      `select e.id, e.quando, e.resumo, u.nome as autor, e.registro_tipo as "registroTipo", e.registro_id as "registroId"
         from obra_evento e left join usuario u on u.id = e.usuario_id
        where e.obra_id = $1 ${filtro} order by e.quando desc, e.id limit ${Number(limite)}`,
      registroIds.length ? [obraId, registroIds] : [obraId]);
    return r.rows.map((e) => {
      const href = destinoDoEvento(e, obraId);
      return { id: e.id, quando: e.quando, resumo: e.resumo, autor: e.autor, href: podeAbrir(a, href) ? href : null };
    });
  });
}
