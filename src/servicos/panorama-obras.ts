import { comContexto, type Contexto } from "../lib/db";
import { type Ator } from "./obras";
import { listarOrcamentos, rotuloOrcamento } from "./orcamentos";
import { pode, podeAbrir } from "./permissoes";
import { tarefasDasObras } from "./tarefas-obra";
import { FORMAS_EXECUCAO, SITUACOES, TIPOS_OBRA, lerIntervencao, type FormaExecucao, type Intervencao, type Situacao, type TipoObra } from "./rotulos";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

/**
 * Fase da obra no caminho que o engenheiro segue: orçar, cotar, aprovar, contratar, executar e entregar.
 * A cotação é opcional, então uma obra pode passar direto do orçamento para a aprovação.
 */
export const FASES = [
  "sem_orcamento", "elaboracao", "cotacao", "cotado", "aprovado", "contratacao", "contratada", "execucao", "paralisada", "concluida", "cancelada",
] as const;
export type Fase = (typeof FASES)[number];

export const ROTULO_FASE: Record<Fase, string> = {
  sem_orcamento: "Sem orçamento",
  elaboracao: "Orçamento em elaboração",
  cotacao: "Em cotação",
  cotado: "Cotado",
  aprovado: "Orçamento aprovado",
  contratacao: "Contrato em preparo",
  contratada: "Contratada",
  execucao: "Em execução",
  paralisada: "Paralisada",
  concluida: "Concluída",
  cancelada: "Cancelada",
};

/** Rótulo curto para os filtros. */
export const ROTULO_FASE_CURTO: Record<Fase, string> = {
  ...ROTULO_FASE, elaboracao: "Em orçamento", aprovado: "Aprovado", contratacao: "Contratando",
};

/** Os seis marcos que aparecem na trilha de cada obra. */
export const MARCOS = ["Orçamento", "Cotação", "Aprovação", "Contrato", "Execução", "Entrega"] as const;
export type EstadoMarco = "feito" | "atual" | "pendente" | "pulado";

export type CotacaoResumo = {
  id: string; numero: number | null; titulo: string; situacao: "rascunho" | "aberta" | "encerrada" | "apurada";
  prazo: string; convidados: number; respostas: number; economia: string | null; resultado: string | null; orcamentoId: string;
};

export type DadosFase = {
  situacaoObra: Situacao;
  orcamentos: { id: string; numero: number; versao: number; situacao: string; itens: number; total: string }[];
  cotacoes: CotacaoResumo[];
  contrato: { id: string; numero: string; situacao: string; valor: string; empresa: string | null; assinado: boolean } | null;
  medido: string;
  medicoes: number;
  pago: string;
  /** Só a execução usa: sem estes dados o próximo passo fica no genérico. */
  linhaBase?: boolean;
  medicaoAberta?: { id: string; numero: number; situacao: "rascunho" | "atestada" } | null;
  aPagar?: number;
  /** Escolha da contratada do orçamento aprovado, quando registrada. */
  contratacao?: { situacao: "em_analise" | "autorizada"; empresa: string | null } | null;
};

export type PanoramaFase = {
  fase: Fase;
  marcos: EstadoMarco[];
  /** O orçamento que vale para a obra: o aprovado ou, se não houver, o rascunho com mais serviços. */
  orcamento: (DadosFase["orcamentos"][number] & { rotulo: string }) | null;
  cotacao: { abertas: number; apuradas: number; respostas: number; convidados: number; prazo: string | null; economia: string | null; principal: CotacaoResumo | null };
  detalhe: string;
  proximo: { rotulo: string; href: string } | null;
  /** Quando a próxima tarefa é de outra pessoa: "Medição 02 em elaboração pelo fiscal Rafael Pinto". */
  aguardando?: string | null;
  percentualMedido: number | null;
};

const ENTREGUE: Situacao[] = ["concluida", "recebida_provisoriamente", "recebida_definitivamente"];

/** Regra única da fase, sem banco, para poder ser testada. */
export function faseDaObra(obraId: string, d: DadosFase, hojeIso = new Date().toISOString()): PanoramaFase {
  const aprovado = d.orcamentos.find((o) => o.situacao === "aprovado") ?? null;
  const rascunho = [...d.orcamentos].filter((o) => o.situacao === "rascunho").sort((x, y) => y.itens - x.itens)[0] ?? null;
  const principal = aprovado ?? rascunho;
  const orcamento = principal ? { ...principal, rotulo: rotuloOrcamento(principal) } : null;
  const ativas = d.cotacoes.filter((c) => c.situacao === "aberta" || c.situacao === "encerrada");
  const apuradas = d.cotacoes.filter((c) => c.situacao === "apurada");
  const principalCot = ativas[0] ?? apuradas[0] ?? d.cotacoes[0] ?? null;
  const economia = apuradas.reduce((s, c) => s + Number(c.economia ?? 0), 0);
  const cotacao = {
    abertas: ativas.length, apuradas: apuradas.length,
    respostas: ativas.reduce((s, c) => s + c.respostas, 0), convidados: ativas.reduce((s, c) => s + c.convidados, 0),
    prazo: ativas.map((c) => c.prazo).sort()[0] ?? null,
    economia: apuradas.length ? economia.toFixed(2) : null,
    principal: principalCot,
  };
  const k = d.contrato;
  const vigente = k?.situacao === "vigente" || k?.situacao === "encerrado";
  const pct = k && Number(k.valor) > 0 ? Math.min(100, (Number(d.medido) / Number(k.valor)) * 100) : null;

  let fase: Fase;
  if (d.situacaoObra === "cancelada") fase = "cancelada";
  else if (ENTREGUE.includes(d.situacaoObra) || k?.situacao === "encerrado") fase = "concluida";
  else if (d.situacaoObra === "paralisada") fase = "paralisada";
  else if (!k && d.situacaoObra === "em_execucao") fase = "execucao";
  else if (k && vigente) fase = d.medicoes > 0 || d.situacaoObra === "em_execucao" ? "execucao" : "contratada";
  else if (k) fase = "contratacao";
  else if (ativas.length) fase = "cotacao";
  else if (aprovado) fase = "aprovado";
  else if (apuradas.length) fase = "cotado";
  else if (rascunho) fase = "elaboracao";
  else fase = "sem_orcamento";

  // Marcos: Orçamento, Cotação, Aprovação, Contrato, Execução, Entrega.
  const passouContrato = !!k;
  const m: EstadoMarco[] = [
    aprovado || passouContrato ? "feito" : rascunho ? "atual" : "pendente",
    // Depois do contrato a cotação já cumpriu o papel no orçamento: conta como feita se houve alguma.
    passouContrato || d.situacaoObra === "em_execucao" ? (d.cotacoes.length ? "feito" : "pulado")
      : ativas.length ? "atual" : apuradas.length ? "feito" : aprovado ? "pulado" : "pendente",
    aprovado || passouContrato ? "feito" : "pendente",
    vigente ? "feito" : k ? "atual" : d.situacaoObra === "em_execucao" ? "pulado" : "pendente",
    fase === "concluida" ? "feito" : fase === "execucao" || fase === "paralisada" ? "atual" : "pendente",
    // Entrega só se completa com o recebimento definitivo (e, havendo contrato, com ele encerrado).
    fase !== "concluida" ? "pendente" : k?.situacao === "encerrado" || (!k && d.situacaoObra === "recebida_definitivamente") ? "feito" : "atual",
  ];
  if (fase === "sem_orcamento") m[0] = "atual";
  if (fase === "aprovado" || fase === "cotado") m[fase === "cotado" ? 2 : 3] = "atual";
  if (fase === "contratada") m[4] = "atual";

  const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;
  const orc = orcamento ? `Orçamento ${orcamento.rotulo} · ${n(orcamento.itens, "serviço", "serviços")}` : "";
  const prazoVencido = cotacao.prazo != null && cotacao.prazo < hojeIso;
  let detalhe = "";
  let proximo: PanoramaFase["proximo"] = null;
  switch (fase) {
    case "sem_orcamento":
      detalhe = "Nenhum orçamento lançado";
      proximo = { rotulo: "Criar orçamento", href: `/orcamentos/novo?obra=${obraId}` };
      break;
    case "elaboracao":
      detalhe = orcamento!.itens ? orc : `Orçamento ${orcamento!.rotulo} criado, ainda sem serviços`;
      proximo = { rotulo: orcamento!.itens ? "Continuar orçamento" : "Incluir serviços", href: orcamento!.itens ? `/orcamentos/${orcamento!.id}` : `/orcamentos/${orcamento!.id}/montar` };
      break;
    case "cotacao":
      detalhe = `${n(cotacao.respostas, "proposta recebida", "propostas recebidas")} de ${n(cotacao.convidados, "fornecedor", "fornecedores")}`
        + (prazoVencido ? " · prazo encerrado, resultado a homologar" : "");
      proximo = { rotulo: prazoVencido || principalCot?.situacao === "encerrada" ? "Conferir resultado da cotação" : "Acompanhar cotação", href: `/cotacoes/${principalCot!.id}` };
      break;
    case "cotado":
      detalhe = `${orc} · resultado da cotação homologado`;
      proximo = { rotulo: "Revisar e aprovar orçamento", href: `/orcamentos/${orcamento?.id ?? principalCot!.orcamentoId}` };
      break;
    case "aprovado":
      detalhe = d.contratacao?.situacao === "autorizada" ? `${orc} · contratada definida${d.contratacao.empresa ? `: ${d.contratacao.empresa}` : ""}`
        : d.contratacao ? `${orc} · escolha da contratada em análise` : orc;
      proximo = d.contratacao?.situacao === "em_analise" ? { rotulo: "Concluir escolha da contratada", href: `/orcamentos/${aprovado!.id}/contratacao` }
        : { rotulo: d.contratacao ? "Cadastrar contrato" : "Criar contrato", href: `/contratos/novo?orcamento=${aprovado!.id}` };
      break;
    case "contratacao":
      detalhe = `Contrato ${k!.numero}${k!.empresa ? ` · ${k!.empresa}` : ""} · falta assinar`;
      proximo = { rotulo: "Concluir contrato", href: `/contratos/${k!.id}` };
      break;
    case "contratada":
      detalhe = `Contrato ${k!.numero}${k!.empresa ? ` · ${k!.empresa}` : ""} · nenhuma medição`;
      proximo = d.linhaBase === false ? { rotulo: "Aprovar linha de base", href: `/obras/${obraId}/cronograma` }
        : d.situacaoObra !== "em_execucao" ? { rotulo: "Iniciar execução", href: `/obras/${obraId}#situacao` }
        : { rotulo: "Registrar serviços executados", href: `/obras/${obraId}/medicoes#nova-medicao` };
      break;
    case "execucao":
    case "paralisada":
      detalhe = k ? `Contrato ${k.numero}${k.empresa ? ` · ${k.empresa}` : ""} · ${n(d.medicoes, "medição", "medições")}` : "Execução direta";
      {
        const ma = d.medicaoAberta;
        const nn = ma ? String(ma.numero).padStart(2, "0") : "";
        proximo = fase === "paralisada" ? { rotulo: "Ver medições", href: `/obras/${obraId}/medicoes` }
          : ma?.situacao === "atestada" ? { rotulo: `Conferir medição ${nn}`, href: `/medicoes/${ma.id}` }
          : ma ? { rotulo: `Continuar medição ${nn}`, href: `/medicoes/${ma.id}` }
          : d.aPagar ? { rotulo: "Registrar pagamento", href: `/pagamentos?obra=${obraId}` }
          : k && pct != null && pct >= 99.95 ? { rotulo: "Registrar conclusão da obra", href: `/obras/${obraId}#encerramento` }
          : { rotulo: k ? "Registrar serviços executados" : "Ver medições", href: k ? `/obras/${obraId}/medicoes#nova-medicao` : `/obras/${obraId}/medicoes` };
      }
      break;
    case "concluida":
      if (k?.situacao === "encerrado") detalhe = `Contrato ${k.numero} encerrado`;
      else if (d.situacaoObra === "concluida") {
        detalhe = "Obra concluída · falta o recebimento provisório";
        proximo = { rotulo: "Registrar recebimento provisório", href: `/obras/${obraId}#encerramento` };
      } else if (d.situacaoObra === "recebida_provisoriamente") {
        detalhe = "Recebida provisoriamente · falta o recebimento definitivo";
        proximo = { rotulo: "Registrar recebimento definitivo", href: `/obras/${obraId}#encerramento` };
      } else if (k?.situacao === "vigente") {
        detalhe = `Recebida em definitivo · falta encerrar o contrato ${k.numero}`;
        proximo = { rotulo: "Encerrar contrato", href: `/contratos/${k.id}#encerramento` };
      } else detalhe = "Obra entregue";
      break;
    case "cancelada":
      detalhe = "Obra cancelada";
      break;
  }
  return { fase, marcos: m, orcamento, cotacao, detalhe, proximo, percentualMedido: pct };
}

export type ObraNoPanorama = {
  id: string; codigo: string; nome: string; tipo: TipoObra; intervencao: Intervencao | null; formaExecucao: FormaExecucao; municipio: string | null; uf: string | null;
  endereco: string | null; situacao: Situacao; dataFimPrevista: string | null; atrasada: boolean; criadoEm: Date;
  contrato: DadosFase["contrato"]; medido: string; pago: string; encontradoEm: string | null;
} & PanoramaFase;

export const ORDENS = ["recentes", "nome", "prazo", "valor", "fase"] as const;
export type Ordem = (typeof ORDENS)[number];
export const ROTULO_ORDEM: Record<Ordem, string> = {
  recentes: "Mais recentes", nome: "Nome (A a Z)", prazo: "Término mais próximo", valor: "Maior valor", fase: "Fase da obra",
};

export type FiltrosPanorama = { busca?: string; fase?: string; tipo?: string; intervencao?: string; forma?: string; municipio?: string; situacao?: string; ordem?: string; atrasadas?: boolean; obraId?: string };

/**
 * Lista das obras com a fase de cada uma, os valores (orçado, contratado, medido) e o próximo passo.
 * A busca procura no que o engenheiro costuma ter em mãos: nome, código, endereço, município, processo,
 * licitação, convênio, número do contrato, empresa (nome ou CNPJ) e nome do orçamento.
 */
export async function panoramaDasObras(a: Ator, f: FiltrosPanorama = {}) {
  const verOrc = pode(a, "orcamento.ver");
  const verCot = pode(a, "cotacao.ver");
  const base = await comContexto(ctx(a), async (c) => {
    const params: unknown[] = [];
    const cond: string[] = [];
    if (!pode(a, "obra.ver_todas")) {
      params.push(a.id);
      cond.push(`exists (select 1 from vinculo_obra v where v.obra_id = o.id and v.usuario_id = $${params.length} and (v.fim is null or v.fim >= hoje_local()))`);
    }
    if (f.obraId) { params.push(f.obraId); cond.push(`o.id = $${params.length}`); }
    const termo = f.busca?.trim();
    let encontrado = "null::text";
    if (termo) {
      params.push(`%${termo}%`);
      const p = `unaccent_simples($${params.length})`;
      const dig = termo.replace(/\D/g, "");
      const cnpj = dig.length >= 4 ? (params.push(`%${dig}%`), `$${params.length}`) : null;
      const em = (col: string) => `unaccent_simples(coalesce(${col}, '')) like ${p}`;
      const contrato = `exists (select 1 from contrato k left join empresa e on e.id = k.empresa_id where k.obra_id = o.id and (${em("k.numero")} or ${em("k.processo")} or ${em("e.razao_social")}${cnpj ? ` or e.cnpj like ${cnpj}` : ""}))`;
      const orcamento = `exists (select 1 from orcamento r where r.obra_id = o.id and ${em("r.nome")})`;
      const imovel = `exists (select 1 from imovel im where im.id = o.imovel_id and ${em("im.nome")})`;
      cond.push(`(${em("o.nome")} or ${em("o.codigo")} or ${em("o.municipio")} or ${em("o.endereco")} or ${em("o.processo_administrativo")}
                 or ${em("o.licitacao")} or ${em("o.convenio")} or ${em("o.art_numero")} or ${contrato} or ${orcamento} or ${imovel})`);
      encontrado = `case when ${em("o.nome")} or ${em("o.codigo")} then null
                         when ${em("o.municipio")} or ${em("o.endereco")} then 'Endereço'
                         when ${em("o.processo_administrativo")} then 'Processo ' || o.processo_administrativo
                         when ${em("o.licitacao")} then 'Licitação ' || o.licitacao
                         when ${em("o.convenio")} then 'Convênio ' || o.convenio
                         when ${em("o.art_numero")} then 'ART ' || o.art_numero
                         when ${contrato} then 'Contrato ou empresa'
                         when ${imovel} then 'Imóvel'
                         else 'Nome do orçamento' end`;
    }
    if (f.tipo && (TIPOS_OBRA as readonly string[]).includes(f.tipo)) { params.push(f.tipo); cond.push(`o.tipo = $${params.length}`); }
    const intervencao = lerIntervencao(f.intervencao);
    if (intervencao === "nenhuma") cond.push("o.intervencao is null");
    else if (intervencao) { params.push(intervencao); cond.push(`o.intervencao = $${params.length}`); }
    if (f.forma && (FORMAS_EXECUCAO as readonly string[]).includes(f.forma)) { params.push(f.forma); cond.push(`o.forma_execucao = $${params.length}`); }
    if (f.situacao && (SITUACOES as readonly string[]).includes(f.situacao)) { params.push(f.situacao); cond.push(`o.situacao = $${params.length}`); }
    if (f.municipio?.trim()) { params.push(f.municipio.trim()); cond.push(`o.municipio = $${params.length}`); }
    const obras = (await c.query(
      `select o.id, o.codigo, o.nome, o.tipo, o.intervencao, o.forma_execucao as "formaExecucao", o.municipio, o.uf, o.endereco, o.situacao,
              to_char(o.data_fim_prevista, 'YYYY-MM-DD') as "dataFimPrevista",
              (o.data_fim_prevista < hoje_local() and o.situacao not in ('concluida','recebida_provisoriamente','recebida_definitivamente','cancelada')) as atrasada,
              o.criado_em as "criadoEm", ${encontrado} as "encontradoEm"
         from obra o ${cond.length ? `where ${cond.join(" and ")}` : ""}`, params)).rows;
    const ids = obras.map((o) => o.id as string);
    if (!ids.length) return { obras, itens: [], cotacoes: [], contratos: [], municipios: [], contratacoes: [] };
    const [itens, cotacoes, contratos, municipios, contratacoes] = await Promise.all([
      verOrc ? c.query(
        `select r.id, count(i.id)::int as itens from orcamento r left join orcamento_item i on i.orcamento_id = r.id
          where r.obra_id = any($1::uuid[]) group by r.id`, [ids]) : Promise.resolve({ rows: [] }),
      verCot ? c.query(
        `select s.obra_id as "obraId", s.id, s.numero, s.titulo, s.situacao, s.prazo, s.orcamento_id as "orcamentoId",
                (select count(*)::int from convite_cotacao v where v.solicitacao_id = s.id) as convidados,
                (select count(*)::int from convite_cotacao v where v.solicitacao_id = s.id and v.situacao = 'respondeu') as respostas,
                p.economia::text as economia, p.total_resultado::text as resultado
           from solicitacao_cotacao s
           left join lateral (select economia, total_resultado from apuracao p where p.solicitacao_id = s.id order by p.numero desc limit 1) p on true
          where s.obra_id = any($1::uuid[]) and s.situacao <> 'cancelada'
          order by s.situacao = 'aberta' desc, s.prazo, s.criado_em desc`, [ids]) : Promise.resolve({ rows: [] }),
      c.query(
        `select distinct on (k.obra_id) k.obra_id as "obraId", k.id, k.numero, k.situacao, k.valor_inicial::text as valor,
                e.razao_social as empresa, k.data_assinatura is not null as assinado,
                coalesce((select sum(m.valor_bruto) from medicao m where m.contrato_id = k.id and m.situacao = 'aprovada'), 0)::text as medido,
                (select count(*)::int from medicao m where m.contrato_id = k.id and m.situacao <> 'cancelada') as medicoes,
                coalesce((select sum(p.valor) from pagamento p join medicao m on m.id = p.medicao_id where m.contrato_id = k.id), 0)::text as pago,
                exists (select 1 from cronograma g where g.contrato_id = k.id and g.situacao = 'linha_base') as "linhaBase",
                (select json_build_object('id', m.id, 'numero', m.numero, 'situacao', m.situacao) from medicao m
                  where m.contrato_id = k.id and m.situacao in ('rascunho', 'atestada') order by m.situacao = 'atestada' desc, m.numero limit 1) as "medicaoAberta",
                (select count(*)::int from medicao m where m.contrato_id = k.id and m.situacao = 'aprovada'
                    and m.valor_liquido > coalesce((select sum(p.valor) from pagamento p where p.medicao_id = m.id), 0)) as "aPagar"
           from contrato k left join empresa e on e.id = k.empresa_id
          where k.obra_id = any($1::uuid[]) and k.situacao <> 'rescindido'
          order by k.obra_id, k.situacao = 'vigente' desc, k.criado_em desc`, [ids]),
      c.query(`select distinct municipio from obra where municipio is not null and btrim(municipio) <> '' order by 1`),
      verCot ? c.query(
        `select t.obra_id as "obraId", t.situacao, e.razao_social as empresa
           from contratacao t join orcamento r on r.id = t.orcamento_id and r.situacao = 'aprovado'
           left join contratacao_proposta p on p.id = t.vencedora_id left join empresa e on e.id = p.empresa_id
          where t.obra_id = any($1::uuid[]) and t.situacao <> 'cancelada'`, [ids]) : Promise.resolve({ rows: [] }),
    ]);
    return { obras, itens: itens.rows, cotacoes: cotacoes.rows, contratos: contratos.rows, municipios: municipios.rows.map((r) => r.municipio as string), contratacoes: contratacoes.rows };
  });

  const orcs = verOrc && base.obras.length ? await listarOrcamentos(a, f.obraId ? { obraId: f.obraId } : {}) : [];
  const itensPorOrc = new Map(base.itens.map((r) => [r.id as string, r.itens as number]));
  const porObra = <T extends { obraId: string | null }>(lista: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of lista) if (x.obraId) m.set(x.obraId, [...(m.get(x.obraId) ?? []), x]);
    return m;
  };
  const orcPorObra = porObra(orcs.filter((o) => o.situacao === "rascunho" || o.situacao === "aprovado")
    .map((o) => ({ obraId: o.obraId, id: o.id, numero: o.numero, versao: o.versao, situacao: o.situacao, itens: itensPorOrc.get(o.id) ?? 0, total: o.total })));
  const cotPorObra = porObra(base.cotacoes.map((r) => ({ ...r, prazo: new Date(r.prazo).toISOString() }) as CotacaoResumo & { obraId: string }));
  const kPorObra = new Map(base.contratos.map((k) => [k.obraId as string, k]));
  const tPorObra = new Map(base.contratacoes.map((t) => [t.obraId as string, { situacao: t.situacao, empresa: t.empresa }]));

  let lista: ObraNoPanorama[] = base.obras.map((o) => {
    const k = kPorObra.get(o.id);
    const contrato = k ? { id: k.id, numero: k.numero, situacao: k.situacao, valor: k.valor, empresa: k.empresa, assinado: k.assinado } : null;
    const p = faseDaObra(o.id, {
      situacaoObra: o.situacao, orcamentos: orcPorObra.get(o.id) ?? [], cotacoes: cotPorObra.get(o.id) ?? [],
      contrato, medido: k?.medido ?? "0", medicoes: k?.medicoes ?? 0, pago: k?.pago ?? "0",
      linhaBase: k ? !!k.linhaBase : undefined, medicaoAberta: k?.medicaoAberta ?? null, aPagar: k?.aPagar ?? 0,
      contratacao: tPorObra.get(o.id) ?? null,
    });
    if (p.proximo && !podeAbrir(a, p.proximo.href)) p.proximo = null;
    return { ...o, ...p, contrato, medido: k?.medido ?? "0", pago: k?.pago ?? "0" } as ObraNoPanorama;
  });

  // O próximo passo vem da mesma regra de tarefas da ficha da obra, já pelo perfil de quem está logado.
  const quadros = await tarefasDasObras(a, lista.map((o) => o.id)).catch((e) => { console.error("Tarefas das obras", e); return {} as Awaited<ReturnType<typeof tarefasDasObras>>; });
  for (const o of lista) {
    const q = quadros[o.id];
    if (!q) continue;
    const t = q.minhas[0];
    o.proximo = t ? { rotulo: t.titulo, href: t.href } : null;
    o.aguardando = !t && q.orientacao ? q.orientacao.aguardando : null;
  }

  const contagem = Object.fromEntries(FASES.map((x) => [x, 0])) as Record<Fase, number>;
  for (const o of lista) contagem[o.fase]++;
  const atrasadas = lista.filter((o) => o.atrasada).length;
  const totais = {
    orcado: lista.reduce((s, o) => s + Number(o.orcamento?.total ?? 0), 0),
    contratado: lista.reduce((s, o) => s + Number(o.contrato?.valor ?? 0), 0),
    medido: lista.reduce((s, o) => s + Number(o.medido), 0),
    cotacoesAbertas: lista.reduce((s, o) => s + o.cotacao.abertas, 0),
  };
  if (f.fase && (FASES as readonly string[]).includes(f.fase)) lista = lista.filter((o) => o.fase === f.fase);
  if (f.atrasadas) lista = lista.filter((o) => o.atrasada);

  const valorDe = (o: ObraNoPanorama) => Number(o.contrato?.valor ?? o.orcamento?.total ?? 0);
  const ordem = (ORDENS as readonly string[]).includes(f.ordem ?? "") ? (f.ordem as Ordem) : "recentes";
  const cmp: Record<Ordem, (x: ObraNoPanorama, y: ObraNoPanorama) => number> = {
    recentes: (x, y) => +new Date(y.criadoEm) - +new Date(x.criadoEm),
    nome: (x, y) => x.nome.localeCompare(y.nome, "pt-BR"),
    prazo: (x, y) => (x.dataFimPrevista ?? "9999").localeCompare(y.dataFimPrevista ?? "9999"),
    valor: (x, y) => valorDe(y) - valorDe(x),
    fase: (x, y) => FASES.indexOf(x.fase) - FASES.indexOf(y.fase),
  };
  lista.sort((x, y) => cmp[ordem](x, y) || x.codigo.localeCompare(y.codigo));
  return { obras: lista, contagem, atrasadas, totais, municipios: base.municipios, verOrcamento: verOrc, verCotacao: verCot };
}

/** Fase de uma obra só, para o cabeçalho da ficha. */
export async function faseDeUmaObra(a: Ator, obraId: string) {
  const p = await panoramaDasObras(a, { obraId });
  return p.obras[0] ?? null;
}
