import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { exigir, pode, SemPermissao, type Quem } from "./permissoes";
import {
  FORMAS_EXECUCAO, INTERVENCOES, PAPEIS, SITUACOES, TIPOS_OBRA, lerIntervencao,
  type FormaExecucao, type Intervencao, type Papel, type Situacao, type TipoObra,
} from "./rotulos";

/** Quem executa a ação: identidade, órgão e perfil. */
export type Ator = Quem & { id: string; orgaoId: string };
const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

export type DadosObra = {
  codigo: string;
  nome: string;
  tipo: TipoObra;
  formaExecucao: FormaExecucao;
  endereco?: string | null;
  municipio?: string | null;
  uf?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  areaM2?: number | null;
  extensaoM?: number | null;
  fonteRecurso?: string | null;
  convenio?: string | null;
  processoAdministrativo?: string | null;
  licitacao?: string | null;
  artNumero?: string | null;
  ordemServicoNumero?: string | null;
  ordemServicoData?: string | null;
  dataInicioPrevista?: string | null;
  dataFimPrevista?: string | null;
  /** Imóvel (sede, unidade, inspetoria ou posto) atendido pela obra. Sem imóvel, é uma obra livre. */
  imovelId?: string | null;
  /** Obra nova, reforma, manutenção ou inspeção pós-obra. Obras antigas podem não ter. */
  intervencao?: Intervencao | null;
};

export type Obra = DadosObra & {
  id: string;
  imovelNome: string | null;
  situacao: Situacao;
  criadoEm: Date;
  alteradoEm: Date | null;
};

export type ResumoObra = Pick<Obra, "id" | "codigo" | "nome" | "tipo" | "formaExecucao" | "municipio" | "uf" | "situacao" | "dataFimPrevista" | "imovelId" | "imovelNome" | "intervencao">;

const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

/** Confere os dados da obra e devolve os erros por campo. Vazio quer dizer válido. */
export function validarObra(d: DadosObra): Record<string, string> {
  const e: Record<string, string> = {};
  if (!limpo(d.codigo)) e.codigo = "Informe o código da obra.";
  else if (d.codigo.trim().length > 30) e.codigo = "O código pode ter até 30 caracteres.";
  if (!limpo(d.nome)) e.nome = "Informe o nome da obra.";
  if (!TIPOS_OBRA.includes(d.tipo)) e.tipo = "Escolha o tipo da obra.";
  if (!FORMAS_EXECUCAO.includes(d.formaExecucao)) e.formaExecucao = "Escolha a forma de execução.";
  if (d.uf && !/^[A-Za-z]{2}$/.test(d.uf.trim())) e.uf = "A UF tem duas letras.";
  if (d.latitude != null && (Number.isNaN(d.latitude) || d.latitude < -90 || d.latitude > 90)) e.latitude = "Latitude entre -90 e 90.";
  if (d.longitude != null && (Number.isNaN(d.longitude) || d.longitude < -180 || d.longitude > 180)) e.longitude = "Longitude entre -180 e 180.";
  if ((d.latitude == null) !== (d.longitude == null)) e.latitude = e.latitude ?? "Informe latitude e longitude juntas.";
  if (d.areaM2 != null && (Number.isNaN(d.areaM2) || d.areaM2 < 0)) e.areaM2 = "A área não pode ser negativa.";
  if (d.extensaoM != null && (Number.isNaN(d.extensaoM) || d.extensaoM < 0)) e.extensaoM = "A extensão não pode ser negativa.";
  if (d.dataInicioPrevista && d.dataFimPrevista && d.dataFimPrevista < d.dataInicioPrevista)
    e.dataFimPrevista = "O término previsto não pode ser antes do início.";
  if (limpo(d.ordemServicoNumero) && !d.ordemServicoData) e.ordemServicoData = "Informe a data da ordem de serviço.";
  if (d.imovelId && !/^[0-9a-f-]{36}$/i.test(d.imovelId)) e.imovelId = "Escolha um imóvel da lista.";
  if (d.intervencao && !INTERVENCOES.includes(d.intervencao)) e.intervencao = "Escolha a intervenção da lista.";
  return e;
}

export class DadosInvalidos extends Error {
  constructor(public erros: Record<string, string>) {
    super("Dados inválidos.");
    this.name = "DadosInvalidos";
  }
}

const COLUNAS = `id, codigo, nome, tipo, forma_execucao as "formaExecucao", endereco, municipio, uf,
  latitude::float8 as latitude, longitude::float8 as longitude, area_m2::float8 as "areaM2", extensao_m::float8 as "extensaoM",
  fonte_recurso as "fonteRecurso", convenio, processo_administrativo as "processoAdministrativo", licitacao,
  art_numero as "artNumero", ordem_servico_numero as "ordemServicoNumero",
  to_char(ordem_servico_data, 'YYYY-MM-DD') as "ordemServicoData",
  to_char(data_inicio_prevista, 'YYYY-MM-DD') as "dataInicioPrevista",
  to_char(data_fim_prevista, 'YYYY-MM-DD') as "dataFimPrevista",
  situacao, criado_em as "criadoEm", alterado_em as "alteradoEm",
  imovel_id as "imovelId", (select i.nome from imovel i where i.id = imovel_id) as "imovelNome", intervencao`;

function valores(d: DadosObra) {
  return [
    d.codigo.trim(), d.nome.trim(), d.tipo, d.formaExecucao, limpo(d.endereco), limpo(d.municipio),
    limpo(d.uf)?.toUpperCase() ?? null, d.latitude ?? null, d.longitude ?? null, d.areaM2 ?? null, d.extensaoM ?? null,
    limpo(d.fonteRecurso), limpo(d.convenio), limpo(d.processoAdministrativo), limpo(d.licitacao),
    limpo(d.artNumero), limpo(d.ordemServicoNumero), d.ordemServicoData || null,
    d.dataInicioPrevista || null, d.dataFimPrevista || null, d.imovelId || null, d.intervencao || null,
  ];
}

/** O imóvel escolhido precisa existir no órgão e estar ativo (o vínculo que já existia continua valendo). */
async function conferirImovel(c: { query: (s: string, p: unknown[]) => Promise<{ rows: { situacao: string }[] }> }, imovelId: string | null | undefined, atual?: string | null) {
  if (!imovelId || imovelId === atual) return;
  const r = await c.query("select situacao from imovel where id = $1", [imovelId]);
  if (!r.rows[0]) throw new DadosInvalidos({ imovelId: "Imóvel não encontrado." });
  if (r.rows[0].situacao !== "ativo") throw new DadosInvalidos({ imovelId: "Este imóvel está inativo. Reative-o antes de vincular novas obras." });
}

/** Filtro de visibilidade: direção e administrador veem todas; os demais, só as obras a que estão vinculados. */
function filtroVisibilidade(a: Ator, alias: string, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `exists (select 1 from vinculo_obra v where v.obra_id = ${alias}.id and v.usuario_id = $${n}
                   and (v.fim is null or v.fim >= hoje_local()))`,
    params: [a.id],
  };
}

export async function criarObra(a: Ator, d: DadosObra): Promise<string> {
  exigir(a, "obra.criar");
  const erros = validarObra(d);
  if (Object.keys(erros).length) throw new DadosInvalidos(erros);
  return comContexto(ctx(a), async (c) => {
    await conferirImovel(c, d.imovelId);
    const r = await c.query(
      `insert into obra (orgao_id, codigo, nome, tipo, forma_execucao, endereco, municipio, uf, latitude, longitude,
                         area_m2, extensao_m, fonte_recurso, convenio, processo_administrativo, licitacao,
                         art_numero, ordem_servico_numero, ordem_servico_data, data_inicio_prevista, data_fim_prevista, imovel_id, intervencao)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) returning id`,
      [a.orgaoId, ...valores(d)],
    );
    const id = r.rows[0].id as string;
    // Quem cadastra sem ver todas as obras precisa ficar vinculado, ou perderia a obra de vista.
    if (!pode(a, "obra.ver_todas")) {
      const papel: Papel = a.perfil === "engenheiro" ? "responsavel_tecnico" : "administrativo";
      await c.query("insert into vinculo_obra (orgao_id, obra_id, usuario_id, papel) values ($1,$2,$3,$4)", [a.orgaoId, id, a.id, papel]);
    }
    return id;
  });
}

export async function editarObra(a: Ator, id: string, d: DadosObra): Promise<void> {
  exigir(a, "obra.editar");
  const erros = validarObra(d);
  if (Object.keys(erros).length) throw new DadosInvalidos(erros);
  const atual = await obterObra(a, id);
  await comContexto(ctx(a), async (c) => {
    await conferirImovel(c, d.imovelId, atual.imovelId);
    await c.query(
      `update obra set codigo=$2, nome=$3, tipo=$4, forma_execucao=$5, endereco=$6, municipio=$7, uf=$8, latitude=$9,
              longitude=$10, area_m2=$11, extensao_m=$12, fonte_recurso=$13, convenio=$14, processo_administrativo=$15,
              licitacao=$16, art_numero=$17, ordem_servico_numero=$18, ordem_servico_data=$19,
              data_inicio_prevista=$20, data_fim_prevista=$21, imovel_id=$22, intervencao=$23
        where id=$1`,
      [id, ...valores(d)],
    );
  });
}

export async function obterObra(a: Ator, id: string): Promise<Obra> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ErroDeRegra("Obra não encontrada.");
  return comContexto(ctx(a), async (c) => {
    const f = filtroVisibilidade(a, "o", 2);
    const r = await c.query(`select ${COLUNAS} from obra o where o.id = $1 and ${f.sql}`, [id, ...f.params]);
    if (!r.rows[0]) throw new ErroDeRegra("Obra não encontrada ou fora do seu acesso.");
    return r.rows[0] as Obra;
  });
}

export async function listarObras(a: Ator, filtros: { busca?: string; situacao?: string; imovelId?: string; semImovel?: boolean; intervencao?: string } = {}): Promise<ResumoObra[]> {
  return comContexto(ctx(a), async (c) => {
    const params: unknown[] = [];
    const cond: string[] = [];
    const f = filtroVisibilidade(a, "o", 1);
    cond.push(f.sql);
    params.push(...f.params);
    if (filtros.busca?.trim()) {
      params.push(`%${filtros.busca.trim()}%`);
      cond.push(`(o.nome ilike $${params.length} or o.codigo ilike $${params.length} or o.municipio ilike $${params.length})`);
    }
    if (filtros.situacao && (SITUACOES as readonly string[]).includes(filtros.situacao)) {
      params.push(filtros.situacao);
      cond.push(`o.situacao = $${params.length}`);
    }
    if (filtros.imovelId && /^[0-9a-f-]{36}$/i.test(filtros.imovelId)) {
      params.push(filtros.imovelId);
      cond.push(`o.imovel_id = $${params.length}`);
    }
    if (filtros.semImovel) cond.push("o.imovel_id is null");
    const intervencao = lerIntervencao(filtros.intervencao);
    if (intervencao === "nenhuma") cond.push("o.intervencao is null");
    else if (intervencao) {
      params.push(intervencao);
      cond.push(`o.intervencao = $${params.length}`);
    }
    const r = await c.query(
      `select id, codigo, nome, tipo, forma_execucao as "formaExecucao", municipio, uf, situacao,
              to_char(data_fim_prevista, 'YYYY-MM-DD') as "dataFimPrevista",
              imovel_id as "imovelId", (select i.nome from imovel i where i.id = o.imovel_id) as "imovelNome", intervencao
         from obra o where ${cond.join(" and ")} order by o.criado_em desc, o.codigo`,
      params,
    );
    return r.rows as ResumoObra[];
  });
}

export async function contarPorSituacao(a: Ator): Promise<Record<string, number>> {
  return comContexto(ctx(a), async (c) => {
    const f = filtroVisibilidade(a, "o", 1);
    const r = await c.query(`select situacao, count(*)::int as n from obra o where ${f.sql} group by situacao`, f.params);
    return Object.fromEntries(r.rows.map((l) => [l.situacao, l.n]));
  });
}

export async function mudarSituacao(a: Ator, obraId: string, para: Situacao, documento: string, justificativa?: string | null) {
  exigir(a, "obra.mudar_situacao");
  if (!SITUACOES.includes(para)) throw new ErroDeRegra("Situação inválida.");
  await obterObra(a, obraId);
  await comContexto(ctx(a), (c) => c.query("select mudar_situacao_obra($1, $2, $3, $4)", [obraId, para, documento, justificativa ?? null]));
}

export type Vinculo = { id: string; usuarioId: string; nome: string; papel: Papel; inicio: string; fim: string | null };

export async function listarVinculos(a: Ator, obraId: string): Promise<Vinculo[]> {
  await obterObra(a, obraId);
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `select v.id, v.usuario_id as "usuarioId", u.nome, v.papel, to_char(v.inicio,'YYYY-MM-DD') as inicio, to_char(v.fim,'YYYY-MM-DD') as fim
         from vinculo_obra v join usuario u on u.id = v.usuario_id
        where v.obra_id = $1 and (v.fim is null or v.fim >= hoje_local()) order by v.papel, u.nome`,
      [obraId],
    );
    return r.rows as Vinculo[];
  });
}

export async function vincular(a: Ator, obraId: string, usuarioId: string, papel: Papel) {
  exigir(a, "obra.vincular");
  if (!PAPEIS.includes(papel)) throw new ErroDeRegra("Papel inválido.");
  await obterObra(a, obraId);
  await comContexto(ctx(a), async (c) => {
    const u = await c.query("select 1 from usuario where id = $1 and orgao_id = $2 and ativo", [usuarioId, a.orgaoId]);
    if (!u.rowCount) throw new ErroDeRegra("Usuário não encontrado.");
    await c.query("insert into vinculo_obra (orgao_id, obra_id, usuario_id, papel) values ($1,$2,$3,$4)", [a.orgaoId, obraId, usuarioId, papel]);
  });
}

export async function encerrarVinculo(a: Ator, vinculoId: string) {
  exigir(a, "obra.vincular");
  await comContexto(ctx(a), async (c) => {
    const v = await c.query("select obra_id, papel from vinculo_obra where id = $1 and fim is null", [vinculoId]);
    if (!v.rows[0]) throw new ErroDeRegra("Vínculo não encontrado.");
    if (v.rows[0].papel === "fiscal") {
      const r = await c.query(
        `select o.situacao, (select count(*) from vinculo_obra x where x.obra_id = o.id and x.papel = 'fiscal' and x.fim is null)::int as fiscais
           from obra o where o.id = $1`,
        [v.rows[0].obra_id],
      );
      if (r.rows[0].situacao === "em_execucao" && r.rows[0].fiscais <= 1)
        throw new ErroDeRegra("Uma obra em execução não pode ficar sem fiscal. Vincule o novo fiscal antes de encerrar este.");
    }
    await c.query("update vinculo_obra set fim = hoje_local() where id = $1", [vinculoId]);
  });
}

export type Evento = { id: string; quando: Date; tipo: string; resumo: string; autor: string | null; registroTipo: string | null; registroId: string | null };

/** Página do registro que gerou o evento; sem registro, a linha do tempo da obra. */
export function destinoDoEvento(e: Pick<Evento, "registroTipo" | "registroId">, obraId: string): string {
  const id = e.registroId;
  switch (id && e.registroTipo) {
    case "orcamento": return `/orcamentos/${id}`;
    case "contrato": return `/contratos/${id}`;
    case "aditivo": return `/aditivos/${id}`;
    case "medicao": return `/medicoes/${id}`;
    case "diario": return `/diario/${id}`;
    case "cronograma": return `/obras/${obraId}/cronograma?versao=${id}`;
    case "nao_conformidade": return `/nao-conformidades/${id}`;
    case "ocorrencia_seguranca": return `/seguranca/ocorrencias/${id}`;
    case "imovel": return `/imoveis/${id}`;
    default: return `/obras/${obraId}/linha-do-tempo`;
  }
}

export async function linhaDoTempo(a: Ator, obraId: string): Promise<Evento[]> {
  await obterObra(a, obraId);
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `select e.id, e.quando, e.tipo, e.resumo, u.nome as autor, e.registro_tipo as "registroTipo", e.registro_id as "registroId"
         from obra_evento e left join usuario u on u.id = e.usuario_id
        where e.obra_id = $1 order by e.quando desc, e.id`,
      [obraId],
    );
    return r.rows as Evento[];
  });
}

export async function eventosRecentes(a: Ator, limite = 8): Promise<(Evento & { obraId: string; obraNome: string })[]> {
  return comContexto(ctx(a), async (c) => {
    const f = filtroVisibilidade(a, "o", 1);
    const r = await c.query(
      `select e.id, e.quando, e.tipo, e.resumo, u.nome as autor, e.registro_tipo as "registroTipo", e.registro_id as "registroId", o.id as "obraId", o.nome as "obraNome"
         from obra_evento e join obra o on o.id = e.obra_id left join usuario u on u.id = e.usuario_id
        where ${f.sql} order by e.quando desc limit ${Number(limite)}`,
      f.params,
    );
    return r.rows;
  });
}

// ---------------------------------------------------------------------------
// Arquivo: a obra arquivada some das listas e dos painéis, com todos os registros guardados.
// ---------------------------------------------------------------------------
export type ObraArquivada = { id: string; codigo: string; nome: string; arquivadaEm: Date; arquivadaPor: string | null };

async function comArquivadas<T>(a: Ator, fn: (c: Parameters<Parameters<typeof comContexto>[1]>[0]) => Promise<T>): Promise<T> {
  return comContexto(ctx(a), async (c) => {
    await c.query("select set_config('app.ver_arquivadas', 'sim', true)");
    return fn(c);
  });
}

export async function arquivarObra(a: Ator, obraId: string): Promise<void> {
  exigir(a, "obra.ver_todas");
  await comArquivadas(a, async (c) => {
    const r = await c.query("update obra set arquivada_em = now(), arquivada_por = $2 where id = $1 and arquivada_em is null", [obraId, a.id]);
    if (!r.rowCount) throw new ErroDeRegra("Obra não encontrada ou já arquivada.");
  });
}

export async function restaurarObra(a: Ator, obraId: string): Promise<void> {
  exigir(a, "obra.ver_todas");
  await comArquivadas(a, async (c) => {
    const r = await c.query("update obra set arquivada_em = null, arquivada_por = null where id = $1 and arquivada_em is not null", [obraId]);
    if (!r.rowCount) throw new ErroDeRegra("Obra não encontrada no arquivo.");
  });
}

export async function obrasArquivadas(a: Ator): Promise<ObraArquivada[]> {
  if (!pode(a, "obra.ver_todas")) return [];
  return comArquivadas(a, async (c) => (await c.query(
    `select o.id, o.codigo, o.nome, o.arquivada_em as "arquivadaEm", u.nome as "arquivadaPor"
       from obra o left join usuario u on u.id = o.arquivada_por where o.arquivada_em is not null order by o.codigo`)).rows);
}

export { SemPermissao };

/** Situação de cada parte do ciclo da obra, com o número de onde veio, para a ficha da obra. */
export type CicloDaObra = {
  orcamentos: { total: number; aprovado: { id: string; numero: number; versao: number } | null; rascunho: { id: string; numero: number; versao: number } | null; itens: number };
  contrato: { id: string; numero: string; situacao: string; valor: string; assinado: boolean; empresa: string | null } | null;
  /** Todos os contratos da obra (um por lote, quando a contratação foi dividida), o principal primeiro. */
  contratos: { id: string; numero: string; situacao: string; valor: string; assinado: boolean; empresa: string | null }[];
  cronograma: { id: string; versao: number; linhaBase: boolean } | null;
  medicoes: { total: number; aprovadas: number; ultima: { id: string; numero: number; situacao: string } | null; medido: string };
  pagamentos: { total: number; pago: string };
  cotacoes: { abertas: number; apuradas: number; respostas: number; convidados: number; prazo: string | null; economia: string | null;
    principal: { id: string; numero: number | null; situacao: string } | null };
};

export async function cicloDaObra(a: Ator, obraId: string): Promise<CicloDaObra> {
  return comContexto(ctx(a), async (c) => {
    const orc = (await c.query(
      `select o.id, o.numero, o.versao, o.situacao,
              (select count(*)::int from orcamento_item i where i.orcamento_id = o.id) as itens
         from orcamento o where o.obra_id = $1 and o.situacao in ('rascunho', 'aprovado')
        order by o.situacao = 'aprovado' desc, itens desc, o.criado_em desc`, [obraId])).rows;
    const aprovado = orc.find((o) => o.situacao === "aprovado") ?? null;
    const rascunho = orc.find((o) => o.situacao === "rascunho") ?? null;
    const contratos = (await c.query(
      `select k.id, k.numero, k.situacao, k.valor_inicial::text as valor, k.data_assinatura is not null as assinado, e.razao_social as empresa
         from contrato k left join empresa e on e.id = k.empresa_id
        where k.obra_id = $1 and k.situacao <> 'rescindido' order by k.situacao = 'vigente' desc, k.criado_em desc`, [obraId])).rows;
    const k = contratos[0] ?? null;
    const ids = contratos.map((x) => x.id);
    const cro = k ? (await c.query(
      `select id, versao, situacao = 'linha_base' as "linhaBase" from cronograma where contrato_id = $1 and situacao <> 'substituido'
        order by situacao = 'linha_base' desc, versao desc limit 1`, [k.id])).rows[0] ?? null : null;
    // Medições e pagamentos somam todos os contratos da obra; a "última" é a aberta mais recente, se houver.
    const med = k ? (await c.query(
      `select count(*) filter (where situacao <> 'cancelada')::int as total, count(*) filter (where situacao = 'aprovada')::int as aprovadas,
              coalesce(sum(valor_bruto) filter (where situacao = 'aprovada'), 0)::text as medido
         from medicao where contrato_id = any($1::uuid[])`, [ids])).rows[0] : { total: 0, aprovadas: 0, medido: "0" };
    const ultima = k ? (await c.query(
      `select id, numero, situacao from medicao where contrato_id = any($1::uuid[]) and situacao <> 'cancelada'
        order by situacao in ('rascunho', 'atestada') desc, criado_em desc limit 1`, [ids])).rows[0] ?? null : null;
    const pag = k ? (await c.query(
      `select (count(*) filter (where p.estorno_de is null and not exists (select 1 from pagamento z where z.estorno_de = p.id)))::int as total, coalesce(sum(p.valor), 0)::text as pago from pagamento p where p.contrato_id = any($1::uuid[])`, [ids])).rows[0] : { total: 0, pago: "0" };
    const cot = pode(a, "cotacao.ver") ? (await c.query(
      `select s.id, s.numero, s.situacao, s.prazo,
              (select count(*)::int from convite_cotacao v where v.solicitacao_id = s.id) as convidados,
              (select count(*)::int from convite_cotacao v where v.solicitacao_id = s.id and v.situacao = 'respondeu') as respostas,
              (select p.economia from apuracao p where p.solicitacao_id = s.id order by p.numero desc limit 1)::text as economia
         from solicitacao_cotacao s where s.obra_id = $1 and s.situacao <> 'cancelada'
        order by s.situacao in ('aberta', 'encerrada') desc, s.prazo, s.criado_em desc`, [obraId])).rows : [];
    const ativas = cot.filter((x) => x.situacao === "aberta" || x.situacao === "encerrada");
    const apuradas = cot.filter((x) => x.situacao === "apurada");
    const cotacoes = {
      abertas: ativas.length, apuradas: apuradas.length,
      respostas: ativas.reduce((t, x) => t + x.respostas, 0), convidados: ativas.reduce((t, x) => t + x.convidados, 0),
      prazo: ativas[0] ? new Date(ativas[0].prazo).toISOString() : null,
      economia: apuradas.length ? apuradas.reduce((t, x) => t + Number(x.economia ?? 0), 0).toFixed(2) : null,
      principal: cot[0] ? { id: cot[0].id, numero: cot[0].numero, situacao: cot[0].situacao } : null,
    };
    const curto = (o: { id: string; numero: number; versao: number }) => ({ id: o.id, numero: o.numero, versao: o.versao });
    return {
      orcamentos: { total: orc.length, aprovado: aprovado ? curto(aprovado) : null, rascunho: rascunho ? curto(rascunho) : null, itens: (rascunho ?? aprovado)?.itens ?? 0 },
      contrato: k, contratos, cronograma: cro, medicoes: { ...med, ultima }, pagamentos: pag, cotacoes,
    };
  });
}

/** Sugestão do próximo código no padrão OB-AAAA-NNN do ano corrente (a pessoa pode trocar). */
export async function proximoCodigoObra(a: Ator): Promise<string> {
  const ano = new Date().getFullYear();
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `select coalesce(max(substring(codigo from '^OB-${ano}-(\\d+)$')::int), 0) as n from obra where codigo ~ $1`,
      [`^OB-${ano}-\\d+$`]);
    return `OB-${ano}-${String(Number(r.rows[0]?.n ?? 0) + 1).padStart(3, "0")}`;
  });
}
