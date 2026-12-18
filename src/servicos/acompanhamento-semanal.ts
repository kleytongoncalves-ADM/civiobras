/**
 * Acompanhamento semanal da obra: leitura da semana (cronograma × andamento real) e registro do avanço.
 * O registro é uma linha de serviço no diário de obra, o mesmo cadastro que o diário já usa: o avanço só entra no
 * cronograma quando o diário é assinado, e diário assinado só recebe complemento. Não altera medição nem pagamento.
 */
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { armazenamento, caminhoDoArquivo } from "../lib/armazenamento";
import { comContexto, ErroDeRegra } from "../lib/db";
import { lerNumeroBr, paraNumero } from "../lib/decimal";
import { unidadeMedida } from "../lib/formato";
import {
  analiseDaSemana, avancoCalculado, coerenteComAEtapa, diaDoRegistro, emFoco, fraseDoStatus, semanaDe, statusDaAtividade, statusGeral,
  type ItemAnalise, type LinhaSemana, type ModoDoAvanco, type Semana, type StatusPrazo,
} from "./avanco-semanal";
import { ctxCampo, exigirNoDiario, hoje, inserirLinha, lerDiario, lerGuardado, limpo, obraNoAcesso, obrasVisiveis, uuid } from "./campo";
import { periodos, type Calendario, type Periodo } from "./cpm";
import type { CronogramaCompleto } from "./cronogramas";
import { conferirArquivo, type Arquivo } from "./documentos";
import type { Ator } from "./obras";
import { podeNoDiario } from "./perfis-do-diario";
import { pode, SemPermissao } from "./permissoes";

export type OpcaoAtividade = {
  id: string; codigo: string; nome: string; inicio: string | null; fim: string | null;
  /** Executado acumulado na data de referência da semana. */
  anterior: number;
  /** Unidade e quantidade prevista (item do contrato × parcela da atividade). Nulos quando a atividade não tem item. */
  unidade: string | null; prevista: number | null;
  /** Conta do avanço calculado: último avanço informado (%) e quantidade lançada em diário assinado depois dele. */
  base: number; acumulada: number;
  /** Códigos das predecessoras ainda sem 100%. */
  pendentes: string[];
  grupo: "semana" | "andamento" | "a_comecar" | "concluida";
  registrada: boolean;
  /** Dia do diário que recebe o registro desta atividade na semana. Nulo quando o registro dela já está em diário assinado e não há dia posterior livre. */
  dia: string | null;
};

export type AnexoDoRegistro = { id: string; nome: string; mime: string; tamanho: number };
export type RegistroDaSemana = {
  id: string; diarioId: string; diarioNumero: number; data: string; assinado: boolean;
  atividadeId: string; codigo: string; nome: string; descricao: string; local: string | null;
  quantidade: number | null; unidade: string | null; avancoPct: number | null; justificativa: string | null; ajuste: boolean;
  anexos: AnexoDoRegistro[]; fotos: number;
};

export type AcompanhamentoSemanal = {
  semana: Semana;
  linhas: (LinhaSemana & { foco: boolean; registrada: boolean; modo: ModoDoAvanco | null })[];
  /** Atividades (sem os marcos) por modo do avanço: calculado pela quantidade, informado à mão e levado pela medição. */
  modos: Record<ModoDoAvanco, number>;
  /** Quem pode registrar ajuste do avanço de atividade com item do contrato. */
  podeAjustar: boolean;
  opcoes: OpcaoAtividade[];
  registros: RegistroDaSemana[];
  resumo: { planejado: number; realizado: number; desvio: number; idp: number | null; prazoFinal: string; fimContrato: string | null; status: StatusPrazo | null; frase: string };
  analise: ItemAnalise[];
  /** Meses da escala das barras e os limites dela. */
  meses: Periodo[]; escala: { inicio: string; fim: string };
  podeRegistrar: boolean;
  /** Dia do diário que recebe o registro desta semana, e o motivo quando não há como registrar. */
  diaDoRegistro: string | null; motivoSemRegistro: string | null;
};

async function feriados(c: PoolClient): Promise<Calendario> {
  const r = await c.query("select to_char(data, 'YYYY-MM-DD') as d from feriado");
  return { tipo: "uteis", feriados: new Set(r.rows.map((l) => l.d as string)) };
}

async function diasAssinados(c: PoolClient, obraId: string, s: Pick<Semana, "inicio" | "fim">): Promise<Set<string>> {
  const r = await c.query("select to_char(data, 'YYYY-MM-DD') as d from diario where obra_id = $1 and data between $2 and $3 and situacao = 'assinado'", [obraId, s.inicio, s.fim]);
  return new Set(r.rows.map((l) => l.d as string));
}

/**
 * Leitura da semana. O cronograma precisa ter sido lido na data de referência da semana
 * (`obterCronograma(ator, id, semana.referencia)`), para o planejado e o real saírem da mesma conta da página.
 */
export async function acompanhamentoDaSemana(a: Ator, c: CronogramaCompleto, semana: Semana): Promise<AcompanhamentoSemanal> {
  const ref = semana.referencia;
  // Marco não recebe avanço: está cumprido quando a data chegou e o que vem antes dele terminou.
  const porCodigo = new Map(c.atividades.map((x) => [x.codigo, x]));
  const memo = new Map<string, number>();
  const realDe = (codigo: string, pilha: string[] = []): number => {
    const ja = memo.get(codigo);
    if (ja != null) return ja;
    const x = porCodigo.get(codigo);
    let v = 0;
    if (x && x.duracao > 0) v = x.avancoAtual;
    else if (x && !pilha.includes(codigo)) v = x.previstoHoje >= 100 && x.predecessoras.every((p) => realDe(p.codigo, [...pilha, codigo]) >= 100) ? 100 : 0;
    memo.set(codigo, v);
    return v;
  };

  const base: LinhaSemana[] = c.atividades.map((x) => {
    const marco = x.duracao === 0;
    const real = realDe(x.codigo);
    return {
      id: x.id, codigo: x.codigo, nome: x.nome, inicio: x.inicio, fim: x.fim, marco, critica: x.critica, peso: x.peso,
      planejado: x.previstoHoje, real, status: statusDaAtividade({ planejado: x.previstoHoje, real, fim: x.fim, referencia: ref }),
    };
  });

  const lidos = await comContexto(ctxCampo(a), async (k) => {
    const { diarioPerfis } = await obraNoAcesso(k, a, c.obraId);
    const itens = (await k.query(
      `select t.id, i.id as "itemId", i.numero, i.unidade, t.parcela::float8 as parcela, (quantidade_vigente(i.id) * t.parcela / 100)::float8 as prevista,
              coalesce(b.percentual, 0)::float8 as base,
              coalesce((select sum(s.quantidade) from diario_servico s join diario x on x.id = s.diario_id
                         where s.atividade_id = t.id and s.quantidade is not null and s.avanco_pct is null and x.situacao = 'assinado'
                           and (b.data is null or x.data > b.data or (x.data = b.data and x.assinado_em > b.criado_em))), 0)::float8 as acumulada
         from atividade t join item_servico i on i.id = t.item_servico_id
         left join lateral (select v.data, v.percentual, v.criado_em from avanco v
                             where v.atividade_id = t.id and (not v.calculado or v.herdado) order by v.data desc, v.criado_em desc limit 1) b on true
        where t.cronograma_id = $1`, [c.id])).rows as
      { id: string; itemId: string; numero: string; unidade: string; parcela: number; prevista: number; base: number; acumulada: number }[];
    const registros = pode(a, "diario.ver") ? (await k.query(
      `select s.id, d.id as "diarioId", d.numero as "diarioNumero", to_char(d.data, 'YYYY-MM-DD') as data, d.situacao = 'assinado' as assinado,
              s.atividade_id as "atividadeId", t.codigo, t.nome, s.descricao, s.local, s.quantidade::float8 as quantidade, s.unidade,
              s.avanco_pct::float8 as "avancoPct", s.justificativa, s.ajuste, (select count(*)::int from foto f where f.diario_id = d.id) as fotos
         from diario_servico s join diario d on d.id = s.diario_id join atividade t on t.id = s.atividade_id
        where d.obra_id = $1 and d.data between $2 and $3 and t.cronograma_id = $4
        order by d.data, t.ordem, s.id`, [c.obraId, semana.inicio, semana.fim, c.id])).rows as Omit<RegistroDaSemana, "anexos">[] : [];
    const anexos = registros.length ? (await k.query(
      `select id, servico_id as "servicoId", nome_arquivo as nome, mime, tamanho from diario_anexo where servico_id = any($1::uuid[]) order by enviado_em`,
      [registros.map((r) => r.id)])).rows as (AnexoDoRegistro & { servicoId: string })[] : [];
    const medido = pode(a, "medicao.ver") ? (await k.query(
      `select n.item_servico_id as "itemId", (sum(n.quantidade) / nullif(quantidade_vigente(n.item_servico_id), 0) * 100)::float8 as pct
         from item_medido n join medicao m on m.id = n.medicao_id
        where m.contrato_id = $1 and m.situacao in ('atestada', 'aprovada') and m.periodo_fim <= $2 group by n.item_servico_id`, [c.contratoId, ref])).rows as
      { itemId: string; pct: number | null }[] : null;
    return { diarioPerfis, itens, registros: registros.map((r) => ({ ...r, anexos: anexos.filter((x) => x.servicoId === r.id).map(({ id, nome, mime, tamanho }) => ({ id, nome, mime, tamanho })) })),
      medido, assinados: await diasAssinados(k, c.obraId, semana), cal: await feriados(k) };
  });

  const registradas = new Set(lidos.registros.map((r) => r.atividadeId));
  const dia = c.situacao === "linha_base" ? diaDoRegistro(semana, lidos.assinados, lidos.cal, c.inicio) : null;
  /** Último diário assinado da semana com registro da atividade: o novo registro dela só cabe depois dele. */
  const assinadoDe = new Map<string, string>();
  for (const r of lidos.registros) if (r.assinado && r.data > (assinadoDe.get(r.atividadeId) ?? "")) assinadoDe.set(r.atividadeId, r.data);
  const modoDe = new Map(c.atividades.map((x) => [x.id, x.modo]));
  const linhas = base.map((l) => ({ ...l, foco: emFoco(l, semana, registradas), registrada: registradas.has(l.id), modo: l.marco ? null : modoDe.get(l.id) ?? null }));
  const modos: Record<ModoDoAvanco, number> = { calculado: 0, informado: 0, medicao: 0 };
  for (const l of linhas) if (l.modo) modos[l.modo] += 1;
  const linhaDe = new Map(linhas.map((l) => [l.id, l]));
  const itemDe = new Map(lidos.itens.map((i) => [i.id, i]));

  // Atividades que recebem registro: as mesmas que o diário oferece (com duração e sem subdivisão).
  const codigos = c.atividades.map((x) => x.codigo);
  const opcoes: OpcaoAtividade[] = c.atividades
    .filter((x) => x.duracao > 0 && !codigos.some((k) => k.startsWith(`${x.codigo}.`)))
    .sort((x, y) => x.ordem - y.ordem)
    .map((x) => {
      const i = itemDe.get(x.id);
      const naSemana = !!x.inicio && !!x.fim && x.inicio <= semana.fim && x.fim >= semana.inicio;
      return {
        id: x.id, codigo: x.codigo, nome: x.nome, inicio: x.inicio, fim: x.fim, anterior: x.avancoAtual,
        unidade: i?.unidade ?? null, prevista: i && i.prevista > 0 ? i.prevista : null, base: i?.base ?? 0, acumulada: i?.acumulada ?? 0,
        pendentes: x.predecessoras.filter((p) => realDe(p.codigo) < 100).map((p) => p.codigo),
        grupo: x.avancoAtual >= 100 ? "concluida" : naSemana ? "semana" : x.avancoAtual > 0 ? "andamento" : "a_comecar",
        registrada: registradas.has(x.id),
        dia: assinadoDe.has(x.id) && c.situacao === "linha_base" ? diaDoRegistro(semana, lidos.assinados, lidos.cal, c.inicio, assinadoDe.get(x.id)) : dia,
      };
    });
  const opcaoDe = new Map(opcoes.map((o) => [o.id, o]));

  // Executado × medido por item do contrato (o item pode estar dividido em mais de uma atividade).
  const porItem = new Map<string, { numero: string; executado: number }>();
  for (const i of lidos.itens) {
    const atual = porItem.get(i.itemId) ?? { numero: i.numero, executado: 0 };
    atual.executado += (i.parcela * (linhaDe.get(i.id)?.real ?? 0)) / 100;
    porItem.set(i.itemId, atual);
  }
  const medidoDe = new Map((lidos.medido ?? []).map((m) => [m.itemId, m.pct ?? 0]));
  const itensAnalise = lidos.medido == null ? null
    : [...porItem].map(([id, v]) => ({ numero: v.numero, executado: v.executado, medido: medidoDe.get(id) ?? 0 })).filter((i) => i.executado > 0 || i.medido > 0);

  const analise = analiseDaSemana({
    registros: lidos.registros.map((r) => {
      const o = opcaoDe.get(r.atividadeId);
      return { codigo: r.codigo, descricao: r.descricao === `${r.codigo} ${r.nome}` ? null : r.descricao, diarioNumero: r.diarioNumero, assinado: r.assinado,
        evidencias: r.anexos.length + r.fotos, coerente: coerenteComAEtapa(o ? { inicio: o.inicio, fim: o.fim, pendentes: o.pendentes } : null, semana).ok };
    }),
    itens: itensAnalise,
    criticas: linhas.filter((l) => l.critica && !l.marco && l.real < 100 && l.real - l.planejado < -0.05)
      .map((l) => ({ codigo: l.codigo, desvio: l.real - l.planejado })).sort((x, y) => x.desvio - y.desvio),
  });

  const status = statusGeral(c.indicadores.idp);
  const escalaFim = [c.termino, c.fimContrato ?? c.termino].sort().at(-1)!;
  const podeLancar = podeNoDiario(a, lidos.diarioPerfis, "preenchem");
  return {
    semana, linhas, opcoes, registros: lidos.registros, modos, podeAjustar: pode(a, "diario.ajustar_avanco"),
    resumo: {
      planejado: c.indicadores.previstoPct, realizado: c.indicadores.realizadoPct, desvio: c.indicadores.realizadoPct - c.indicadores.previstoPct,
      idp: c.indicadores.idp, prazoFinal: c.termino, fimContrato: c.fimContrato, status, frase: fraseDoStatus(status),
    },
    analise, meses: periodos(c.inicio, escalaFim, "mes"), escala: { inicio: c.inicio, fim: escalaFim },
    podeRegistrar: podeLancar && !!dia, diaDoRegistro: dia,
    motivoSemRegistro: !podeLancar ? "Seu perfil consulta o acompanhamento. O registro é feito por quem lança o diário de obra."
      : c.situacao !== "linha_base" ? "O avanço é registrado na linha de base em vigor."
      : semana.fim < c.inicio ? "Semana anterior ao início do cronograma."
      : !dia ? "Os diários desta semana já estão assinados. Para corrigir, registre um complemento no diário." : null,
  };
}

// ---------------------------------------------------------------------------
// Registro da semana
// ---------------------------------------------------------------------------
export type NovoRegistroSemanal = {
  cronogramaId: string; atividadeId: string;
  /** Qualquer dia da semana (a tela manda a segunda-feira). */
  semana: string;
  local?: string | null; descricao?: string | null;
  /** Quantidade executada na semana, na unidade do item do contrato: é dela que sai o avanço da atividade com item. */
  quantidade?: string | null;
  /** Executado acumulado (%), só para atividade sem item do contrato ou para o ajuste. Sempre com justificativa. */
  percentual?: string | null;
  justificativa?: string | null;
  /** Ajuste do avanço de atividade com item, pela direção ou pelo fiscal: percentual informado no lugar da quantidade. */
  ajuste?: boolean;
  /** Evidências que não são foto: boletim em PDF, planilha de medição física. As fotos seguem para as fotos do diário. */
  anexos?: Arquivo[];
};

const EVIDENCIAS = new Set(["pdf", "jpg", "jpeg", "png", "webp", "xlsx", "xls"]);
export const EVIDENCIAS_ACEITAS = ".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls";
export const MAXIMO_DE_EVIDENCIAS = 6;
const pctTexto = (v: number) => `${String(Math.round(v * 100) / 100).replace(".", ",")}%`;

async function gravarAnexo(c: PoolClient, a: Ator, obraId: string, diarioId: string, servicoId: string, f: Arquivo, enviados: string[]) {
  const ok = conferirArquivo(f);
  if (!EVIDENCIAS.has(ok.ext)) throw new ErroDeRegra("Evidência não aceita. Envie foto, PDF ou planilha.");
  const id = randomUUID();
  const arm = armazenamento();
  let arquivo: string | null = null;
  if (arm) {
    arquivo = caminhoDoArquivo(a.orgaoId, "diarios", obraId, diarioId, `${id}.${ok.ext}`);
    enviados.push(arquivo);
    await arm.guardar(arquivo, f.conteudo, ok.mime);
  }
  await c.query(
    `insert into diario_anexo (id, orgao_id, diario_id, servico_id, nome_arquivo, mime, tamanho, sha256, conteudo, arquivo, enviado_por)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, a.orgaoId, diarioId, servicoId, ok.nome, ok.mime, f.conteudo.length, createHash("sha256").update(f.conteudo).digest("hex"), arm ? null : f.conteudo, arquivo, a.id]);
}

/**
 * Registra o avanço da semana como serviço no diário de obra. Atividade com item do contrato recebe a quantidade
 * executada e o avanço é calculado (acumulado ÷ previsto) quando o diário é assinado. Atividade sem item, e o ajuste
 * da direção ou do fiscal, recebem o percentual com justificativa. Semana já registrada também pede justificativa.
 */
export async function registrarAvancoSemanal(a: Ator, obraId: string, d: NovoRegistroSemanal) {
  if (!pode(a, "diario.ver")) throw new SemPermissao();
  const hj = hoje();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.semana ?? "")) throw new ErroDeRegra("Semana inválida.");
  if (d.semana > hj) throw new ErroDeRegra("Semana futura não recebe registro.");
  if (!uuid(d.cronogramaId) || !uuid(d.atividadeId)) throw new ErroDeRegra("Escolha a atividade do cronograma.");
  const anexos = d.anexos ?? [];
  if (anexos.length > MAXIMO_DE_EVIDENCIAS) throw new ErroDeRegra(`Envie até ${MAXIMO_DE_EVIDENCIAS} evidências por registro.`);
  const semana = semanaDe(d.semana, hj);
  const enviados: string[] = [];
  const sobras: string[] = [];
  const arm = armazenamento();

  const r = await comContexto(ctxCampo(a), async (c) => {
    exigirNoDiario(a, await obraNoAcesso(c, a, obraId), "preenchem");
    const k = (await c.query(
      "select id, to_char(inicio, 'YYYY-MM-DD') as inicio from cronograma where id = $1 and obra_id = $2 and situacao = 'linha_base'", [d.cronogramaId, obraId])).rows[0];
    if (!k) throw new ErroDeRegra("O avanço da semana é registrado na linha de base em vigor.");
    const at = (await c.query(
      `select t.id, t.codigo, t.nome, i.unidade, (quantidade_vigente(i.id) * t.parcela / 100)::float8 as prevista
         from atividade t left join item_servico i on i.id = t.item_servico_id where t.id = $1 and t.cronograma_id = $2`, [d.atividadeId, k.id])).rows[0] as
      { id: string; codigo: string; nome: string; unidade: string | null; prevista: number | null } | undefined;
    if (!at) throw new ErroDeRegra("Atividade não encontrada no cronograma da obra.");

    // Duas abas podem consultar a mesma semana antes de existir um diário.
    // Serializa a leitura e a gravação da obra/semana até o fim da transação.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `avanco-semanal:${obraId.toLowerCase()}:${semana.inicio}`,
    ]);

    // Semana já registrada: o que está em diário assinado não se corrige com data anterior a ele.
    const ja = (await c.query(
      `select s.id, s.diario_id as "diarioId", s.avanco_pct::float8 as pct, s.quantidade::float8 as quantidade, s.unidade,
              to_char(x.data, 'YYYY-MM-DD') as data, x.situacao = 'assinado' as assinado
         from diario_servico s join diario x on x.id = s.diario_id
        where x.obra_id = $1 and x.data between $2 and $3 and s.atividade_id = $4`, [obraId, semana.inicio, semana.fim, at.id])).rows as
      { id: string; diarioId: string; pct: number | null; quantidade: number | null; unidade: string | null; data: string; assinado: boolean }[];
    const ultimoAssinado = ja.filter((x) => x.assinado).map((x) => x.data).sort().at(-1) ?? null;
    const dia = diaDoRegistro(semana, await diasAssinados(c, obraId, semana), await feriados(c), k.inicio, ultimoAssinado);
    if (!dia) {
      throw new ErroDeRegra(semana.fim < k.inicio ? "Semana anterior ao início do cronograma."
        : ultimoAssinado ? "O registro desta atividade na semana já está em diário assinado. Corrija por complemento no diário ou no registro da próxima semana."
        : "Os diários desta semana já estão assinados. Para corrigir, registre um complemento no diário.");
    }
    let diarioId = (await c.query("select id from diario where obra_id = $1 and data = $2 for update", [obraId, dia])).rows[0]?.id as string | undefined;
    diarioId ??= (await c.query("insert into diario (orgao_id, obra_id, data) values ($1, $2, $3) returning id", [a.orgaoId, obraId, dia])).rows[0].id as string;
    const diario = await lerDiario(c, a, diarioId);
    if (diario.situacao !== "rascunho") throw new ErroDeRegra("Diário assinado não se altera. Registre um complemento.");
    const noDiario = diario.atividades.find((x) => x.id === at.id);
    if (!noDiario) throw new ErroDeRegra("Esta atividade não recebe avanço. Escolha uma atividade com duração.");
    const anterior = Number(noDiario.avanco);

    const prevista = noDiario.prevista;
    const ajuste = d.ajuste === true;
    let quantidade: number | null = null;
    let pct: number | null = null;
    if (prevista && !ajuste) {
      if (limpo(d.percentual)) throw new ErroDeRegra("Esta atividade tem item do contrato: informe a quantidade executada. O avanço é calculado pelo sistema.");
      const q = limpo(d.quantidade) ? lerNumeroBr(d.quantidade!) : null;
      if (q == null || q <= 0n) throw new ErroDeRegra("Informe a quantidade executada, maior que zero.");
      quantidade = paraNumero(q);
    } else {
      if (limpo(d.quantidade)) throw new ErroDeRegra(prevista ? "O ajuste informa só o percentual." : "Esta atividade não tem item do contrato. Informe o executado acumulado (%).");
      const p = limpo(d.percentual) ? lerNumeroBr(d.percentual!) : null;
      if (p == null) throw new ErroDeRegra(ajuste ? "Informe o avanço ajustado (%)." : "Informe o executado acumulado (%).");
      if (p < 0n || paraNumero(p) > 100) throw new ErroDeRegra("O executado acumulado vai de 0% a 100%.");
      pct = Math.round(paraNumero(p) * 100) / 100;
    }
    let justificativa = limpo(d.justificativa);
    // Semana já registrada só muda com justificativa. No mesmo diário em elaboração, o registro novo toma o lugar do anterior
    // e a justificativa guarda o que foi substituído; em outro dia, os dois ficam no histórico.
    if (ja.length && !justificativa) throw new ErroDeRegra("Esta atividade já tem registro nesta semana. Para mudar, informe a justificativa.");
    const trocados = ja.filter((x) => x.diarioId === diarioId);
    // O registro que sai deixa de contar no que já está lançado neste diário.
    diario.servicos = diario.servicos.filter((x) => !trocados.some((t) => t.id === x.id));
    if (trocados.length) {
      const antes = trocados.map((x) => [x.pct != null ? pctTexto(x.pct) : null, x.quantidade != null ? `${String(x.quantidade).replace(".", ",")} ${unidadeMedida(x.unidade)}`.trim() : null].filter(Boolean).join(", ")).filter(Boolean).join("; ");
      justificativa = `Substitui o registro anterior desta semana${antes ? ` (${antes})` : ""}. ${justificativa}`.slice(0, 500);
      const ids = trocados.map((x) => x.id);
      sobras.push(...(await c.query("select arquivo from diario_anexo where servico_id = any($1::uuid[]) and arquivo is not null", [ids])).rows.map((l) => l.arquivo as string));
      await c.query("delete from diario_servico where id = any($1::uuid[])", [ids]);
    }

    const servicoId = (await inserirLinha(c, a, diario, {
      tipo: "servico", descricao: limpo(d.descricao) ?? "", local: limpo(d.local), atividadeId: at.id, avancoPct: pct, quantidade, justificativa, ajuste,
    })) as string;
    for (const f of anexos) await gravarAnexo(c, a, obraId, diarioId, servicoId, f, enviados);
    // Com quantidade, o percentual é o que a atividade terá quando o diário for assinado, somando o que já está lançado nele.
    const noMesmoDiario = diario.servicos.filter((x) => x.atividadeId === at.id && x.quantidade != null && x.avancoPct == null).reduce((t, x) => t + (x.quantidade ?? 0), 0);
    const percentual = pct ?? avancoCalculado({ base: noDiario.base, acumulada: noDiario.acumulada + noMesmoDiario, prevista: prevista!, quantidade: quantidade! });
    return { diarioId, diarioNumero: diario.numero, data: dia, servicoId, percentual, calculado: pct == null, anterior, substituiu: trocados.length > 0 };
  }).catch(async (e) => {
    // Nada fica solto no armazenamento se a gravação no banco não acontecer.
    if (arm && enviados.length) await arm.remover(enviados).catch(() => {});
    throw e;
  });
  if (arm && sobras.length) await arm.remover(sobras).catch(() => {});
  return r;
}

/** Arquivo anexado a um diário, para quem consulta o diário da obra. */
export async function lerAnexoDoDiario(a: Ator, id: string): Promise<{ nome: string; mime: string; bytes: Buffer } | null> {
  if (!uuid(id) || !pode(a, "diario.ver")) return null;
  const r = await comContexto(ctxCampo(a), async (c) => {
    const v = obrasVisiveis(a, "d.obra_id", 2);
    return (await c.query(
      `select x.nome_arquivo as nome, x.mime, x.conteudo as bytes, x.arquivo from diario_anexo x join diario d on d.id = x.diario_id where x.id = $1 and ${v.sql}`,
      [id, ...v.params])).rows[0] as { nome: string; mime: string; bytes: Buffer | null; arquivo: string | null } | undefined;
  });
  if (!r) return null;
  const f = await lerGuardado(r);
  return f ? { nome: r.nome, mime: f.mime, bytes: f.bytes } : null;
}
