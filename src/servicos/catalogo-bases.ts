/**
 * Catálogo das bases oficiais carregadas no banco (SINAPI, SICRO e SCO-Rio) para o modo construção.
 *
 * Tudo sai dos registros do banco: nada de código, preço ou equivalência fixos aqui. A busca cobre
 * composições e insumos (material, mão de obra, equipamento), por código, descrição, nome usual,
 * sigla e característica técnica, com o filtro do tipo de obra por cima. Cada registro é identificado
 * pela fonte, pelo código e pela natureza; a versão do preço é a tabela (competência, regime e localidade).
 */
import { motivoSemPreco } from "../lib/sem-preco";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { custoAjustado } from "./precos";
import type { Ator } from "./obras";
import { CONTEXTOS, filtroDoContexto } from "./planta/contextos";
import { CATALOGO } from "./planta/catalogo";
import {
  caracteristicas, diametroDe, interpretarBusca, lerRef, LOCALIDADE_DA_FONTE, montarRef, naturezaDoInsumo, nomeCurto, padraoDasAlternativas, padraoDoDiametro,
  usosDoRegistro, classeDaUnidade, unidadeCanonica, mesmaUnidade, semAcento, type BuscaInterpretada, type Caracteristicas, type ClasseUnidade, type FonteRef, type Natureza, type TipoRef, type Uso,
} from "./planta/referencias";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const FONTES_OFICIAIS = ["sinapi", "sicro", "sco"] as const;

// ---------------------------------------------------------------------------
// Bases (versões de preço) usadas por um estudo
// ---------------------------------------------------------------------------
export type BaseUsada = {
  tabelaId: string; fonte: FonteRef; uf: string; localidade: string; mes: string; regime: string; principal: boolean;
  /** A base de outra fonte não tem o mesmo regime da principal (ex.: SCO-Rio só publica desonerado). */
  regimeDiferente: boolean;
  /** Estudo em uma base só: não completa preço com outras fontes nem competências. */
  unica?: boolean;
};

/**
 * A base principal do estudo e uma base de cada outra fonte oficial: a escolhida e guardada no estudo,
 * ou a mais recente liberada da mesma UF, de preferência no mesmo regime.
 */
export async function basesParaEstudo(a: Ator, principalId: string, escolhidas: Partial<Record<string, string>> = {}): Promise<BaseUsada[]> {
  if (!uuid(principalId)) throw new ErroDeRegra("Base de preços não encontrada.");
  return comContexto(ctx(a), async (c) => {
    const r = await c.query(
      `select id, fonte::text, uf, to_char(mes, 'YYYY-MM') as mes, regime::text from tabela_preco
        where situacao = 'liberada' order by mes desc, fonte`);
    const todas = r.rows as { id: string; fonte: FonteRef; uf: string; mes: string; regime: string }[];
    const principal = todas.find((t) => t.id === principalId)
      ?? (await c.query("select id, fonte::text, uf, to_char(mes, 'YYYY-MM') as mes, regime::text from tabela_preco where id = $1", [principalId])).rows[0];
    if (!principal) throw new ErroDeRegra("Base de preços não encontrada.");
    const out: BaseUsada[] = [{ ...principal, tabelaId: principal.id, localidade: LOCALIDADE_DA_FONTE(principal.fonte, principal.uf), principal: true, regimeDiferente: false }];
    if (escolhidas.modo === "unica") { out[0].unica = true; return out; }
    for (const fonte of FONTES_OFICIAIS) {
      if (fonte === principal.fonte) continue;
      const candidatas = todas.filter((t) => t.fonte === fonte && t.uf === principal.uf);
      const t = candidatas.find((x) => x.id === escolhidas[fonte])
        ?? candidatas.find((x) => x.regime === principal.regime) ?? candidatas[0];
      if (t) out.push({ ...t, tabelaId: t.id, localidade: LOCALIDADE_DA_FONTE(t.fonte, t.uf), principal: false, regimeDiferente: t.regime !== principal.regime });
    }
    return out;
  });
}

/** Todas as versões liberadas das fontes oficiais na UF da base principal, para escolher a competência de cada fonte. */
export async function basesDisponiveis(a: Ator, principalId: string): Promise<BaseUsada[]> {
  if (!uuid(principalId)) throw new ErroDeRegra("Base de preços não encontrada.");
  return comContexto(ctx(a), async (c) => {
    const p = (await c.query("select fonte::text, uf, regime::text from tabela_preco where id = $1", [principalId])).rows[0];
    if (!p) throw new ErroDeRegra("Base de preços não encontrada.");
    const r = await c.query(
      `select id, fonte::text, uf, to_char(mes, 'YYYY-MM') as mes, regime::text from tabela_preco
        where situacao = 'liberada' and uf = $1 and fonte in ('sinapi', 'sicro', 'sco') order by fonte, mes desc, regime`, [p.uf]);
    return r.rows.map((t) => ({ tabelaId: t.id, fonte: t.fonte, uf: t.uf, mes: t.mes, regime: t.regime, localidade: LOCALIDADE_DA_FONTE(t.fonte, t.uf), principal: t.id === principalId, regimeDiferente: t.regime !== p.regime }));
  });
}

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------
export type Registro = {
  ref: string; tipo: TipoRef; id: string; fonte: FonteRef; codigo: string; descricao: string; nome: string; unidade: string;
  natureza: Natureza; tabelaId: string; mes: string; regime: string; uf: string; localidade: string;
  classificacao: string | null; assunto: string | null;
  /** Custo unitário na base, sem BDI. Nulo quando não há preço válido nesta competência. */
  custo: string | null;
  situacao: "com_preco" | "sem_preco"; motivo: string | null;
  caracteristicas: Caracteristicas; usos: Uso[]; classe: ClasseUnidade;
  /** Atende ao diâmetro pedido como nominal (DN) ou só pela dimensão em mm. */
  diametro: "nominal" | "dimensao" | null;
};

export type FiltroCatalogo = {
  bases: BaseUsada[];
  termo?: string;
  /** Sem contexto (ou com `todo`), busca em todo o catálogo. */
  contexto?: string | null; disciplina?: string | null; atividade?: string | null; todo?: boolean;
  natureza?: "servico" | "insumo" | Natureza | null;
  fonte?: string | null;
  /** Só registros nesta unidade (troca de referência de um serviço já medido). */
  unidade?: string | null;
  limite?: number; deslocamento?: number;
};

export type ResultadoCatalogo = {
  registros: Registro[]; total: number; interpretacao: BuscaInterpretada;
  /** Quantos dos encontrados não têm preço válido na competência (para avisar separado). */
  semPreco: number;
  /** Fontes em que houve correspondência. */
  porFonte: Record<string, number>;
};

/**
 * Comparação sem acento e sem caixa: o padrão (já sem acento) vira classes com as letras acentuadas e
 * roda com ~* direto na descrição. Evita translate()/unaccent_simples() linha a linha, 10x mais lentos.
 */
const ACENTOS: Record<string, string> = { a: "aáàâãäAÁÀÂÃÄ", e: "eéèêëEÉÈÊË", i: "iíìîïIÍÌÎÏ", o: "oóòôõöOÓÒÔÕÖ", u: "uúùûüUÚÙÛÜ", c: "cçCÇ" };
export function regexSemAcento(padrao: string): string {
  let out = "", dentro = false;
  for (let k = 0; k < padrao.length; k++) {
    const ch = padrao[k];
    if (ch === "\\") { out += ch + (padrao[k + 1] ?? ""); k++; continue; }
    if (ch === "[" && !dentro) { dentro = true; out += ch; continue; }
    if (ch === "]" && dentro) { dentro = false; out += ch; continue; }
    const v = ACENTOS[ch];
    out += v ? (dentro ? v : `[${v}]`) : ch;
  }
  return out;
}
const UNIDADE = (col: string) => `replace(upper(translate(${col}, '²³Êê', '23EE')), ' ', '')`;

function condicoes(f: FiltroCatalogo, p: unknown[], alias: "k" | "i", interp: BuscaInterpretada): string[] {
  const cond: string[] = [];
  const desc = `${alias}.descricao ~*`;
  const textos: string[] = [];
  for (const g of interp.grupos) { p.push(regexSemAcento(padraoDasAlternativas(g))); textos.push(`${desc} $${p.length}`); }
  if (interp.diametro) { p.push(regexSemAcento(padraoDoDiametro(interp.diametro.valor))); textos.push(`${desc} $${p.length}`); }
  const porTexto = textos.length ? textos.join(" and ") : null;
  if (interp.codigo) {
    p.push(interp.codigo.trim());
    const cod = `(upper(${alias}.codigo) = upper($${p.length}) or upper(${alias}.codigo) like upper($${p.length}) || '%')`;
    cond.push(porTexto ? `(${cod} or (${porTexto}))` : cod);
  } else if (porTexto) cond.push(porTexto);
  if (f.unidade) { p.push(unidadeCanonica(f.unidade)); cond.push(`${UNIDADE(`${alias}.unidade`)} = $${p.length}`); }
  if (f.fonte) { p.push(f.fonte); cond.push(`${alias}.fonte::text = $${p.length}`); }
  if (!f.todo && f.contexto) {
    const fc = filtroDoContexto(f.contexto, f.disciplina, f.atividade);
    if (!fc) cond.push("false");
    else {
      const partes: string[] = [];
      if (alias === "k" && fc.assuntos.length) { p.push(fc.assuntos); partes.push(`k.assunto_id = any($${p.length}::text[])`); }
      if (fc.padrao) { p.push(regexSemAcento(fc.padrao)); partes.push(`${desc} $${p.length}`); }
      cond.push(partes.length ? `(${partes.join(" or ")})` : "false");
    }
  }
  return cond;
}

export async function buscarNoCatalogo(a: Ator, f: FiltroCatalogo): Promise<ResultadoCatalogo> {
  const interp = interpretarBusca(f.termo ?? "");
  const bases = f.bases.filter((b) => uuid(b.tabelaId));
  const vazio: ResultadoCatalogo = { registros: [], total: 0, interpretacao: interp, semPreco: 0, porFonte: {} };
  if (!bases.length) return vazio;
  const semFiltro = !interp.grupos.length && !interp.codigo && !interp.diametro && (f.todo || !f.contexto);
  if (semFiltro) return vazio;
  const principal = bases.find((b) => b.principal)?.fonte ?? null;
  const limite = Math.min(Math.max(f.limite ?? 30, 1), 60);
  const desloc = Math.max(f.deslocamento ?? 0, 0);
  const querComposicao = !f.natureza || f.natureza === "servico";
  const querInsumo = !f.natureza || f.natureza !== "servico";
  const tipoInsumo = f.natureza && f.natureza !== "servico" && f.natureza !== "insumo"
    ? ({ material: "material", mao_de_obra: "mao_de_obra", equipamento: "equipamento", servico_terceiro: "servico", taxa: "taxa" } as Record<string, string>)[f.natureza] ?? null : null;

  return comContexto(ctx(a), async (c) => {
    const p: unknown[] = [bases.map((b) => b.tabelaId)];
    const partes: string[] = [];
    // Ordem: código exato, prefixo do código, depois pontos por DN nominal e por começar com o termo pedido
    // ("tubo DN 100" põe os tubos antes dos drenos que usam tubo DN 100).
    const rank = (alias: string) => {
      const casos: string[] = [];
      if (interp.codigo) { p.push(interp.codigo.trim()); casos.push(`when upper(${alias}.codigo) = upper($${p.length}) then 0 when upper(${alias}.codigo) like upper($${p.length}) || '%' then 1`); }
      const pontos: string[] = [];
      if (interp.diametro?.nominal) { p.push(regexSemAcento(`(dn\\s*=?\\s*${interp.diametro.valor}([^0-9]|$)|diametro nominal( de)?\\s*${interp.diametro.valor})`)); pontos.push(`(case when ${alias}.descricao ~* $${p.length} then 0 else 2 end)`); }
      if (interp.grupos.length) { p.push(regexSemAcento(`^(${padraoDasAlternativas(interp.grupos[0])})`)); pontos.push(`(case when ${alias}.descricao ~* $${p.length} then 0 else 1 end)`); }
      const resto = pontos.length ? `2 + ${pontos.join(" + ")}` : "2";
      return casos.length ? `case ${casos.join(" ")} else ${resto} end` : resto;
    };
    if (querComposicao) {
      const cond = condicoes(f, p, "k", interp);
      partes.push(`select 'composicao' as tipo, k.id, k.fonte::text as fonte, k.codigo, k.descricao, k.unidade, 'servico' as natureza, k.assunto_id as assunto,
          nullif(case when cl.codigo = cl.nome then cl.nome else concat_ws(' ', cl.codigo, cl.nome) end, '') as classificacao,
          t.id as tabela, ${rank("k")} as rk
        from composicao k join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = k.fonte
        left join classificacao cl on cl.id = k.classificacao_id
       where k.aprovada ${cond.map((x) => `and ${x}`).join(" ")}`);
    }
    if (querInsumo) {
      const cond = condicoes(f, p, "i", interp);
      if (tipoInsumo) { p.push(tipoInsumo); cond.push(`i.tipo::text = $${p.length}`); }
      partes.push(`select 'insumo' as tipo, i.id, i.fonte::text as fonte, i.codigo, i.descricao, i.unidade, i.tipo::text as natureza, null as assunto,
          i.grupo as classificacao, t.id as tabela, ${rank("i")} as rk
        from insumo i join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = i.fonte
       where true ${cond.map((x) => `and ${x}`).join(" ")}`);
    }
    const uniao = partes.join(" union all ");
    const totais = (await c.query(`select fonte, count(*)::int as n from (${uniao}) r group by fonte`, p)).rows as { fonte: string; n: number }[];
    const total = totais.reduce((s, x) => s + x.n, 0);
    if (!total) return vazio;
    const pagina = (await c.query(
      `select r.*, x.material::text as material, x.mao_de_obra::text as mao_de_obra, x.equipamento::text as equipamento, x.sem_preco, x.insumos, pi.preco::text as preco
         from (select * from (${uniao}) r order by rk, (tipo <> 'composicao'), length(descricao) > 160, descricao, fonte limit ${limite} offset ${desloc}) r
         left join lateral (select * from custo_composicao(r.id, r.tabela)) x on r.tipo = 'composicao'
         left join preco_insumo pi on r.tipo = 'insumo' and pi.insumo_id = r.id and pi.tabela_id = r.tabela
        order by rk, (tipo <> 'composicao'), length(descricao) > 160, descricao, fonte`, p)).rows;
    const registros = pagina.map((l) => montarRegistro(l, bases, principal, interp));
    // Quantos não têm preço entre todos os encontrados: conta rápida nas primeiras 300 linhas (a lista avisa quando passa disso).
    const semPreco = registros.filter((x) => x.situacao === "sem_preco").length;
    return { registros, total, interpretacao: interp, semPreco, porFonte: Object.fromEntries(totais.map((x) => [x.fonte, x.n])) };
  });
}

type LinhaBruta = {
  tipo: TipoRef; id: string; fonte: FonteRef; codigo: string; descricao: string; unidade: string; natureza: string; assunto: string | null;
  classificacao: string | null; tabela: string; material?: string | null; mao_de_obra?: string | null; equipamento?: string | null;
  sem_preco?: number | null; insumos?: number | null; preco?: string | null;
};

function montarRegistro(l: LinhaBruta, bases: BaseUsada[], principal: string | null, interp?: BuscaInterpretada): Registro {
  const base = bases.find((b) => b.tabelaId === l.tabela)!;
  const natureza: Natureza = l.tipo === "composicao" ? "servico" : naturezaDoInsumo(l.natureza);
  let custo: string | null = null;
  if (l.tipo === "composicao") {
    if (l.insumos && !((l.sem_preco ?? 0) > 0)) {
      custo = custoAjustado({ material: l.material ?? "0", mao_de_obra: l.mao_de_obra ?? "0", equipamento: l.equipamento ?? "0", sem_preco: 0, insumos: l.insumos }, "arredondar").custo;
    }
  } else custo = l.preco ?? null;
  // O mesmo motivo aparece na lista de Montar orçamento (src/lib/sem-preco.ts).
  const motivo = motivoSemPreco({ tipo: l.tipo, insumos: l.insumos, semPreco: l.sem_preco, valor: custo });
  if (motivo) custo = null;
  const car = caracteristicas(l.descricao, l.tipo, natureza);
  const d = diametroDe(car);
  return {
    ref: montarRef({ tipo: l.tipo, fonte: l.fonte, codigo: l.codigo }, principal),
    tipo: l.tipo, id: l.id, fonte: l.fonte, codigo: l.codigo, descricao: l.descricao, nome: nomeCurto(l.descricao), unidade: l.unidade,
    natureza, tabelaId: l.tabela, mes: base.mes, regime: base.regime, uf: base.uf, localidade: base.localidade,
    classificacao: l.classificacao, assunto: l.assunto, custo, situacao: custo == null ? "sem_preco" : "com_preco", motivo,
    caracteristicas: car, usos: usosDoRegistro(l.tipo, natureza, l.unidade), classe: classeDaUnidade(l.unidade),
    diametro: interp?.diametro && d === interp.diametro.valor ? (car.dn != null ? "nominal" : "dimensao") : null,
  };
}

// ---------------------------------------------------------------------------
// Resolução de referências guardadas no estudo
// ---------------------------------------------------------------------------
async function linhasDasRefs(a: Ator, refs: string[], bases: BaseUsada[]): Promise<Map<string, LinhaBruta>> {
  const principal = bases.find((b) => b.principal)!;
  const porChave = new Map<string, { ref: string; tipo: TipoRef; fonte: string; codigo: string }>();
  for (const ref of refs) {
    const r = lerRef(ref);
    if (!r) continue;
    porChave.set(ref, { ref, tipo: r.tipo, fonte: r.fonte ?? principal.fonte, codigo: r.codigo });
  }
  const out = new Map<string, LinhaBruta>();
  if (!porChave.size) return out;
  const pedidos = [...porChave.values()];
  return comContexto(ctx(a), async (c) => {
    const p = [bases.map((b) => b.tabelaId), pedidos.map((x) => x.tipo), pedidos.map((x) => x.fonte), pedidos.map((x) => x.codigo), pedidos.map((x) => x.ref)];
    const r = await c.query(
      `with q as (select * from unnest($2::text[], $3::text[], $4::text[], $5::text[]) as q(tipo, fonte, codigo, ref)),
       achados as (
         select q.ref, 'composicao' as tipo, k.id, k.fonte::text as fonte, k.codigo, k.descricao, k.unidade, 'servico' as natureza, k.assunto_id as assunto,
                nullif(case when cl.codigo = cl.nome then cl.nome else concat_ws(' ', cl.codigo, cl.nome) end, '') as classificacao, t.id as tabela,
                -- A composição própria do órgão tem prioridade sobre a pública de mesmo código.
                row_number() over (partition by q.ref order by (k.orgao_id is null)) as ordem
           from q join composicao k on q.tipo = 'composicao' and k.codigo = q.codigo and (k.fonte::text = q.fonte or k.fonte = 'propria') and k.aprovada
           join tabela_preco t on t.id = any($1::uuid[]) and (t.fonte = k.fonte or (k.fonte = 'propria' and t.fonte::text = q.fonte))
           left join classificacao cl on cl.id = k.classificacao_id
         union all
         select q.ref, 'insumo', i.id, i.fonte::text, i.codigo, i.descricao, i.unidade, i.tipo::text, null, i.grupo, t.id, 1
           from q join insumo i on q.tipo = 'insumo' and i.codigo = q.codigo and i.fonte::text = q.fonte
           join tabela_preco t on t.id = any($1::uuid[]) and t.fonte = i.fonte)
       select r.*, x.material::text as material, x.mao_de_obra::text as mao_de_obra, x.equipamento::text as equipamento, x.sem_preco, x.insumos, pi.preco::text as preco
         from achados r
         left join lateral (select * from custo_composicao(r.id, r.tabela)) x on r.tipo = 'composicao'
         left join preco_insumo pi on r.tipo = 'insumo' and pi.insumo_id = r.id and pi.tabela_id = r.tabela
        where r.ordem = 1`, p);
    for (const l of r.rows) out.set(l.ref, l);
    return out;
  });
}

export async function registrosDasRefs(a: Ator, refs: string[], bases: BaseUsada[]): Promise<Map<string, Registro>> {
  const principal = bases.find((b) => b.principal)?.fonte ?? null;
  const linhas = await linhasDasRefs(a, refs, bases);
  const out = new Map<string, Registro>();
  for (const [ref, l] of linhas) out.set(ref, { ...montarRegistro(l, bases, principal), ref });
  // Nenhum item sem preço: o que não tem preço (ou não existe) na competência em uso é procurado nas
  // outras competências liberadas da mesma fonte e UF, da mais recente para a mais antiga, primeiro no mesmo regime.
  let faltam = refs.filter((r) => !out.get(r)?.custo);
  if (!faltam.length || !bases.length || bases.some((b) => b.unica)) return out;
  const reservas = await basesReserva(a, bases);
  for (const rodada of reservas) {
    if (!faltam.length) break;
    const extra = await linhasDasRefs(a, faltam, rodada);
    for (const [ref, l] of extra) {
      const reg = { ...montarRegistro(l, rodada, principal), ref };
      if (reg.custo != null || !out.has(ref)) out.set(ref, reg);
    }
    faltam = faltam.filter((r) => !out.get(r)?.custo);
  }
  return out;
}

/** Rodadas de bases reserva: em cada rodada, a próxima competência de cada fonte oficial (mesma UF). */
async function basesReserva(a: Ator, bases: BaseUsada[]): Promise<BaseUsada[][]> {
  const principal = bases.find((b) => b.principal) ?? bases[0];
  const usadas = new Set(bases.map((b) => b.tabelaId));
  const todas = await comContexto(ctx(a), async (c) => (await c.query(
    `select id, fonte::text, uf, to_char(mes, 'YYYY-MM') as mes, regime::text from tabela_preco
      where situacao = 'liberada' and uf = $1 and fonte in ('sinapi', 'sicro', 'sco') order by mes desc`, [principal.uf])).rows as { id: string; fonte: FonteRef; uf: string; mes: string; regime: string }[]);
  const porFonte = FONTES_OFICIAIS.map((f) => todas.filter((t) => t.fonte === f && !usadas.has(t.id))
    .sort((x, y) => Number(y.regime === principal.regime) - Number(x.regime === principal.regime) || y.mes.localeCompare(x.mes)));
  const rodadas: BaseUsada[][] = [];
  for (let k = 0; k < Math.max(0, ...porFonte.map((l) => l.length)); k++) {
    const r: BaseUsada[] = porFonte.map((l) => l[k]).filter(Boolean).map((t) => ({ tabelaId: t.id, fonte: t.fonte, uf: t.uf, mes: t.mes, regime: t.regime, localidade: LOCALIDADE_DA_FONTE(t.fonte, t.uf), principal: false, regimeDiferente: t.regime !== principal.regime }));
    // linhasDasRefs resolve a fonte da referência pela base principal da rodada: mantém a mesma fonte principal.
    const p = r.find((b) => b.fonte === principal.fonte);
    if (p) p.principal = true; else r.unshift({ ...principal });
    rodadas.push(r);
  }
  return rodadas;
}

// ---------------------------------------------------------------------------
// Ficha: descrição oficial, versão, composição analítica e o que está incluído
// ---------------------------------------------------------------------------
export type LinhaFicha = { tipo: "insumo" | "composicao"; codigo: string; descricao: string; unidade: string; natureza: string | null; coeficiente: string; preco: string | null; total: string | null };
export type Ficha = Registro & {
  linhas: LinhaFicha[];
  /** Materiais que a composição já fornece (decomposição analítica até o último nível). */
  materiaisIncluidos: { codigo: string; descricao: string; unidade: string; coeficiente: string }[];
  incluiMaoDeObra: boolean; incluiEquipamento: boolean;
  /** Para insumo: quantas composições da mesma base o utilizam. */
  usadoEm: number | null; exemplosDeUso: { codigo: string; descricao: string }[];
  custoPublicado: string | null;
};

export async function fichaDoRegistro(a: Ator, ref: string, bases: BaseUsada[]): Promise<Ficha> {
  const reg = (await registrosDasRefs(a, [ref], bases)).get(ref);
  if (!reg) throw new ErroDeRegra("Referência não encontrada nas bases carregadas.");
  return comContexto(ctx(a), async (c) => {
    const mes = `${reg.mes}-01`;
    if (reg.tipo === "composicao") {
      const linhas = (await c.query(
        `select case when ci.insumo_id is null then 'composicao' else 'insumo' end as tipo, coalesce(i.codigo, s.codigo) as codigo,
                coalesce(i.descricao, s.descricao) as descricao, coalesce(i.unidade, s.unidade) as unidade, i.tipo::text as natureza,
                ci.coeficiente::text as coeficiente,
                case when ci.insumo_id is not null then p.preco::text when sc.insumos > 0 and sc.sem_preco = 0 then round(sc.material + sc.mao_de_obra + sc.equipamento, 2)::text end as preco
           from composicao_item ci
           left join insumo i on i.id = ci.insumo_id
           left join composicao s on s.id = ci.subcomposicao_id
           left join preco_insumo p on p.insumo_id = ci.insumo_id and p.tabela_id = $2
           left join lateral (select * from custo_composicao(ci.subcomposicao_id, $2)) sc on ci.subcomposicao_id is not null
          where ci.composicao_id = $1 and ci.mes is not distinct from mes_da_estrutura($1, $3::date)
          order by (ci.insumo_id is null), coalesce(i.tipo::text, 'z'), coalesce(i.descricao, s.descricao)`, [reg.id, reg.tabelaId, mes])).rows;
      const folhas = (await c.query(
        `select i.codigo, i.descricao, i.unidade, i.tipo::text as tipo, round(x.coeficiente, 7)::text as coeficiente
           from insumos_da_composicao($1, $2::date) x join insumo i on i.id = x.insumo_id order by i.tipo, x.coeficiente desc`, [reg.id, mes])).rows;
      const cp = (await c.query("select custo::text from custo_publicado where tabela_id = $1 and composicao_id = $2", [reg.tabelaId, reg.id])).rows[0]?.custo ?? null;
      return {
        ...reg,
        linhas: linhas.map((l) => ({ ...l, total: l.preco == null ? null : (Number(l.coeficiente) * Number(l.preco)).toFixed(2) })),
        materiaisIncluidos: folhas.filter((x) => x.tipo === "material").map(({ codigo, descricao, unidade, coeficiente }) => ({ codigo, descricao, unidade, coeficiente })),
        incluiMaoDeObra: folhas.some((x) => x.tipo === "mao_de_obra"), incluiEquipamento: folhas.some((x) => x.tipo === "equipamento"),
        usadoEm: null, exemplosDeUso: [], custoPublicado: cp,
      };
    }
    const uso = await c.query(
      `select count(distinct k.id)::int as n, (array_agg(distinct k.codigo || '|' || left(k.descricao, 140)))[1:5] as ex
         from composicao_item ci join composicao k on k.id = ci.composicao_id where ci.insumo_id = $1`, [reg.id]);
    return {
      ...reg, linhas: [], materiaisIncluidos: [], incluiMaoDeObra: reg.natureza === "mao_de_obra", incluiEquipamento: reg.natureza === "equipamento",
      usadoEm: uso.rows[0]?.n ?? 0,
      exemplosDeUso: ((uso.rows[0]?.ex ?? []) as string[]).filter(Boolean).map((s) => { const [codigo, ...d] = s.split("|"); return { codigo, descricao: d.join("|") }; }),
      custoPublicado: null,
    };
  });
}

// ---------------------------------------------------------------------------
// Dupla contagem
// ---------------------------------------------------------------------------
export type Duplicidade = { ref: string; rotulo: string; nivel: "certo" | "provavel"; motivo: string };

/**
 * Antes de acrescentar um componente ao mesmo elemento (ou conjunto), confere o que já está incluído:
 * - o insumo novo já aparece na decomposição analítica de um serviço lançado (ex.: tubo avulso + serviço que fornece e assenta o tubo);
 * - a composição nova fornece um material que outro serviço lançado já fornece;
 * - dois serviços de assentamento do mesmo diâmetro no mesmo trecho.
 */
export async function conferirDuplicidade(a: Ator, novo: string, existentes: { ref: string; rotulo: string }[], bases: BaseUsada[]): Promise<Duplicidade[]> {
  const todas = [novo, ...existentes.map((e) => e.ref)];
  const regs = await registrosDasRefs(a, todas, bases);
  const n = regs.get(novo);
  if (!n) return [];
  const folhas = await comContexto(ctx(a), async (c) => {
    const m = new Map<string, { id: string; tipo: string; descricao: string }[]>();
    for (const ref of todas) {
      const r = regs.get(ref);
      if (!r) continue;
      if (r.tipo === "insumo") { m.set(ref, [{ id: r.id, tipo: r.natureza === "material" ? "material" : r.natureza, descricao: r.descricao }]); continue; }
      const q = await c.query(
        `select i.id, i.tipo::text as tipo, i.descricao from insumos_da_composicao($1, $2::date) x join insumo i on i.id = x.insumo_id`, [r.id, `${r.mes}-01`]);
      m.set(ref, q.rows);
    }
    return m;
  });
  const fn = folhas.get(novo) ?? [];
  const out: Duplicidade[] = [];
  const cn = n.caracteristicas;
  for (const e of existentes) {
    if (e.ref === novo) { out.push({ ...e, nivel: "certo", motivo: "A mesma referência já está lançada." }); continue; }
    const r = regs.get(e.ref);
    const fe = folhas.get(e.ref) ?? [];
    if (!r) continue;
    const idsE = new Set(fe.map((x) => x.id));
    if (n.tipo === "insumo") {
      if (idsE.has(n.id)) out.push({ ...e, nivel: "certo", motivo: `${n.nome} já faz parte da composição ${r.codigo}: somar de novo duplica o custo.` });
      continue;
    }
    const materiais = fn.filter((x) => x.tipo === "material" && idsE.has(x.id));
    const relevantes = materiais.filter((x) => /^(tubo|caixa|tampao|grelha|bloco|tijolo|telha|piso|porcelanato|revestimento|manta|bomba|motobomba|portao|porta|janela|luminaria)/i.test(x.descricao));
    if (relevantes.length) {
      out.push({ ...e, nivel: "certo", motivo: `As duas composições fornecem ${nomeCurto(relevantes[0].descricao, 70)}${relevantes.length > 1 ? ` e mais ${relevantes.length - 1} material(is)` : ""}.` });
      continue;
    }
    const ce = r.caracteristicas;
    const d1 = diametroDe(cn), d2 = diametroDe(ce);
    if (d1 && d1 === d2 && cn.escopo && ce.escopo && cn.escopo !== "fornecimento" && ce.escopo !== "fornecimento"
      && /^(tubo|assentamento)/i.test(n.descricao) && /^(tubo|assentamento)/i.test(r.descricao)) {
      out.push({ ...e, nivel: "provavel", motivo: `Os dois serviços incluem o assentamento de tubo de ${d1} mm no mesmo trecho. Confira o escopo antes de somar.` });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Cobertura das bases: carregados × pesquisáveis × utilizáveis
// ---------------------------------------------------------------------------
export type Pendencia = { fonte: string; tipo: TipoRef; codigo: string; descricao: string; unidade: string; motivo: string };
export type CoberturaTabela = {
  tabelaId: string; fonte: FonteRef; uf: string; localidade: string; mes: string; regime: string;
  composicoes: { carregadas: number; pesquisaveis: number; comPreco: number; semEstrutura: number; insumoSemPreco: number; semAssunto: number; quantidadeInformada: number; comCustoPublicado: number };
  insumos: { carregados: number; pesquisaveis: number; comPreco: number; semPreco: number; porNatureza: Record<string, number> };
  utilizaveis: number; carregados: number;
};
/** Matriz por especialidade (tipo de obra → disciplina): quantos registros cada fonte oferece e quantos têm preço. */
export type LinhaMatriz = { contexto: string; disciplina: string; porFonte: Record<string, { encontrados: number; comPreco: number }>; situacao: "atendida" | "parcial" | "intervencao" };
/** Conferência do próprio catálogo do modo construção contra as bases carregadas. */
export type ConferenciaRegra = { item: string; regra: string; ref: string; unidadeRegra: string; situacao: "ok" | "nao_encontrada" | "sem_preco" | "unidade" | "aplicacao"; detalhe: string };
export type Confundivel = { codigo: string; ocorrencias: string; motivo: string };
export type Cobertura = {
  geradoEm: string; tabelas: CoberturaTabela[]; pendencias: Pendencia[]; semAssunto: Pendencia[]; quantidadeInformada: Pendencia[];
  matriz: LinhaMatriz[]; catalogo: ConferenciaRegra[]; confundiveis: Confundivel[];
};

let cacheCobertura: { em: number; valor: Cobertura } | null = null;

/**
 * Levantamento completo, conferível contra o banco: para cada base liberada, quantos registros foram carregados,
 * quantos a busca alcança (todo registro com código e descrição), quantos têm preço válido na competência e por quê
 * os demais não têm. Calcula a partir dos coeficientes (como o orçamento calcula), sem depender do custo publicado.
 */
export async function coberturaDasBases(a: Ator, forcar = false): Promise<Cobertura> {
  if (!forcar && cacheCobertura && Date.now() - cacheCobertura.em < 10 * 60_000) return cacheCobertura.valor;
  const valor = await comContexto(ctx(a), async (c) => {
    const tabelas = (await c.query(
      `select id, fonte::text, uf, to_char(mes, 'YYYY-MM') as mes, mes as data, regime::text from tabela_preco
        where situacao = 'liberada' and orgao_id is null and fonte in ('sinapi', 'sicro', 'sco') order by fonte, mes desc, regime`)).rows;
    const out: CoberturaTabela[] = [];
    const pendencias: Pendencia[] = [];
    const semAssunto: Pendencia[] = [];
    const quantidadeInformada: Pendencia[] = [];
    // Para a matriz: registros com preço na competência mais recente de cada fonte.
    const comPrecoDaFonte = new Map<string, Set<string>>();
    const porFonte = new Map<string, { comps: { id: string; codigo: string; descricao: string; unidade: string; assunto: string | null }[]; itens: { k: string; mes: string | null; i: string | null; s: string | null; coef: number }[]; insumos: { id: string; codigo: string; descricao: string; unidade: string; tipo: string }[] }>();
    for (const t of tabelas) {
      if (!porFonte.has(t.fonte)) {
        const comps = (await c.query(
          "select id, codigo, descricao, unidade, assunto_id as assunto from composicao where orgao_id is null and fonte = $1 and aprovada", [t.fonte])).rows;
        const itens = (await c.query(
          `select ci.composicao_id as k, to_char(ci.mes, 'YYYY-MM') as mes, ci.insumo_id as i, ci.subcomposicao_id as s, ci.coeficiente::float8 as coef
             from composicao_item ci join composicao k on k.id = ci.composicao_id where k.orgao_id is null and k.fonte = $1`, [t.fonte])).rows;
        const insumos = (await c.query("select id, codigo, descricao, unidade, tipo::text from insumo where orgao_id is null and fonte = $1", [t.fonte])).rows;
        porFonte.set(t.fonte, { comps, itens, insumos });
      }
      const d = porFonte.get(t.fonte)!;
      const precos = new Map<string, number>((await c.query("select insumo_id, preco::float8 as p from preco_insumo where tabela_id = $1", [t.id])).rows.map((r) => [r.insumo_id, r.p]));
      const publicados = new Set<string>((await c.query("select composicao_id from custo_publicado where tabela_id = $1", [t.id])).rows.map((r) => r.composicao_id));
      // Estrutura válida na competência: o mês mais recente até a data-base; sem ele, o mais antigo (igual a mes_da_estrutura).
      const porComp = new Map<string, typeof d.itens>();
      for (const it of d.itens) { const l = porComp.get(it.k); if (l) l.push(it); else porComp.set(it.k, [it]); }
      const estrutura = new Map<string, typeof d.itens>();
      for (const [k, l] of porComp) {
        const meses = [...new Set(l.map((x) => x.mes ?? ""))].sort();
        const ate = meses.filter((m) => m <= t.mes);
        const m = ate.length ? ate[ate.length - 1] : meses[0];
        estrutura.set(k, l.filter((x) => (x.mes ?? "") === m));
      }
      const memo = new Map<string, { custo: number; semPreco: number; insumos: number }>();
      const calc = (k: string, prof = 0): { custo: number; semPreco: number; insumos: number } => {
        const m = memo.get(k);
        if (m) return m;
        const r = { custo: 0, semPreco: 0, insumos: 0 };
        if (prof > 12) return r;
        for (const it of estrutura.get(k) ?? []) {
          if (it.i) { r.insumos++; const p = precos.get(it.i); if (p == null) r.semPreco++; else r.custo += it.coef * p; }
          else if (it.s) { const s = calc(it.s, prof + 1); r.insumos += s.insumos; r.semPreco += s.semPreco; r.custo += it.coef * s.custo; }
        }
        memo.set(k, r);
        return r;
      };
      const precificados = primeiraTabela(out, t.fonte) ? new Set<string>() : null;
      const cmp = { carregadas: d.comps.length, pesquisaveis: 0, comPreco: 0, semEstrutura: 0, insumoSemPreco: 0, semAssunto: 0, quantidadeInformada: 0, comCustoPublicado: 0 };
      const primeiraDaFonte = !out.some((x) => x.fonte === t.fonte);
      for (const k of d.comps) {
        if (k.codigo?.trim() && k.descricao?.trim()) cmp.pesquisaveis++;
        if (publicados.has(k.id)) cmp.comCustoPublicado++;
        if (!k.assunto) { cmp.semAssunto++; if (primeiraDaFonte) semAssunto.push({ fonte: t.fonte, tipo: "composicao", codigo: k.codigo, descricao: k.descricao, unidade: k.unidade, motivo: "Sem assunto atribuído: localizável por código e descrição na busca em todo o catálogo" }); }
        if (classeDaUnidade(k.unidade) === "digitada") { cmp.quantidadeInformada++; if (primeiraDaFonte) quantidadeInformada.push({ fonte: t.fonte, tipo: "composicao", codigo: k.codigo, descricao: k.descricao, unidade: k.unidade, motivo: `Unidade ${k.unidade} sem medida no desenho: entra direto no orçamento com quantidade informada` }); }
        const r = calc(k.id);
        const tab = `${t.mes} ${t.regime === "desonerado" ? "desonerado" : "não desonerado"}`;
        if (!r.insumos) { cmp.semEstrutura++; pendencias.push({ fonte: t.fonte, tipo: "composicao", codigo: k.codigo, descricao: k.descricao, unidade: k.unidade, motivo: `Cadastrada sem composição analítica na tabela ${tab}` }); }
        else if (r.semPreco) { cmp.insumoSemPreco++; pendencias.push({ fonte: t.fonte, tipo: "composicao", codigo: k.codigo, descricao: k.descricao, unidade: k.unidade, motivo: `${r.semPreco} insumo(s) sem preço na tabela ${tab}` }); }
        else if (r.custo > 0) { cmp.comPreco++; precificados?.add(k.id); }
        else pendencias.push({ fonte: t.fonte, tipo: "composicao", codigo: k.codigo, descricao: k.descricao, unidade: k.unidade, motivo: `Custo zero na tabela ${tab}` });
      }
      const ins = { carregados: d.insumos.length, pesquisaveis: 0, comPreco: 0, semPreco: 0, porNatureza: {} as Record<string, number> };
      for (const i of d.insumos) {
        if (i.codigo?.trim() && i.descricao?.trim()) ins.pesquisaveis++;
        ins.porNatureza[i.tipo] = (ins.porNatureza[i.tipo] ?? 0) + 1;
        const p = precos.get(i.id);
        if (p != null && p > 0) { ins.comPreco++; precificados?.add(i.id); }
        else {
          ins.semPreco++;
          pendencias.push({ fonte: t.fonte, tipo: "insumo", codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, motivo: `${p == null ? "Sem preço" : "Preço zero"} na tabela ${t.mes} ${t.regime === "desonerado" ? "desonerado" : "não desonerado"}` });
        }
      }
      if (precificados) comPrecoDaFonte.set(t.fonte, precificados);
      out.push({
        tabelaId: t.id, fonte: t.fonte, uf: t.uf, localidade: LOCALIDADE_DA_FONTE(t.fonte, t.uf), mes: t.mes, regime: t.regime,
        composicoes: cmp, insumos: ins, carregados: cmp.carregadas + ins.carregados, utilizaveis: cmp.comPreco + ins.comPreco,
      });
    }
    // Matriz por especialidade, com os mesmos filtros do caminho "O que você quer executar?".
    const jsRegex = (padrao: string) => new RegExp(padrao.replace(/\\m|\\M/g, "\\b"));
    const descricoes = new Map<string, { comps: { id: string; assunto: string | null; d: string }[]; insumos: { id: string; d: string }[] }>();
    for (const [f, d] of porFonte) descricoes.set(f, { comps: d.comps.map((k) => ({ id: k.id, assunto: k.assunto, d: semAcento(k.descricao) })), insumos: d.insumos.map((i) => ({ id: i.id, d: semAcento(i.descricao) })) });
    const matriz: LinhaMatriz[] = [];
    for (const ctxo of CONTEXTOS) for (const disc of ctxo.disciplinas) {
      const filtro = filtroDoContexto(ctxo.id, disc.id);
      if (!filtro) continue;
      const re = filtro.padrao ? jsRegex(filtro.padrao) : null;
      const assuntos = new Set(filtro.assuntos);
      const linha: LinhaMatriz = { contexto: ctxo.nome, disciplina: disc.nome, porFonte: {}, situacao: "intervencao" };
      for (const [f, d] of descricoes) {
        const precos = comPrecoDaFonte.get(f) ?? new Set<string>();
        let encontrados = 0, comPreco = 0;
        for (const k of d.comps) if ((k.assunto && assuntos.has(k.assunto)) || re?.test(k.d)) { encontrados++; if (precos.has(k.id)) comPreco++; }
        if (re) for (const i of d.insumos) if (re.test(i.d)) { encontrados++; if (precos.has(i.id)) comPreco++; }
        linha.porFonte[f] = { encontrados, comPreco };
      }
      const total = Object.values(linha.porFonte).reduce((t, x) => t + x.comPreco, 0);
      const fontesComPreco = Object.values(linha.porFonte).filter((x) => x.comPreco > 0).length;
      linha.situacao = total === 0 ? "intervencao" : fontesComPreco >= 2 || total >= 20 ? "atendida" : "parcial";
      matriz.push(linha);
    }
    // Códigos que podem ser confundidos: o mesmo código em fontes diferentes, ou iguais sem pontuação e sufixo na mesma fonte.
    const confundiveis: Confundivel[] = [];
    const porCodigo = new Map<string, string[]>();
    for (const [f, d] of porFonte) for (const k of [...d.comps.map((x) => ({ ...x, t: "composição" })), ...d.insumos.map((x) => ({ ...x, t: "insumo" }))]) {
      const chave = k.codigo.toUpperCase().replace(/\([A-Z0-9]\)$/, "").replace(/[^A-Z0-9]/g, "");
      const l = porCodigo.get(chave);
      const rotulo = `${f.toUpperCase()} ${k.codigo} (${k.t})`;
      if (l) l.push(rotulo); else porCodigo.set(chave, [rotulo]);
    }
    for (const [chave, l] of porCodigo) if (l.length > 1) {
      const fontes = new Set(l.map((x) => x.split(" ")[0]));
      confundiveis.push({ codigo: chave, ocorrencias: l.join("; "), motivo: fontes.size > 1 ? "Mesmo código em fontes diferentes: a referência guarda a fonte." : "Códigos iguais sem pontuação ou sufixo na mesma fonte: confira a descrição." });
    }
    const catalogo = await conferirCatalogo(c, tabelas);
    return { geradoEm: new Date().toISOString(), tabelas: out, pendencias, semAssunto, quantidadeInformada, matriz, catalogo, confundiveis: confundiveis.slice(0, 500) };
  });
  cacheCobertura = { em: Date.now(), valor };
  return valor;
}

const primeiraTabela = (out: CoberturaTabela[], fonte: string) => !out.some((x) => x.fonte === fonte);

/** Aplicação esperada pelo grupo do catálogo do modo construção (para apontar material oferecido no lugar errado). */
const APLICACAO_DO_GRUPO: Record<string, string[]> = { Drenagem: ["Águas pluviais", "Drenagem"] };

/**
 * Confere cada código usado pelo catálogo do modo construção na competência mais recente de cada fonte:
 * se existe, se tem preço, se a unidade bate com a medida do desenho e se a aplicação combina com o grupo.
 */
async function conferirCatalogo(c: import("pg").PoolClient, tabelas: { id: string; fonte: string; mes: string }[]): Promise<ConferenciaRegra[]> {
  const ultima = new Map<string, { id: string; fonte: string; mes: string }>();
  for (const t of tabelas) if (!ultima.has(t.fonte)) ultima.set(t.fonte, t);
  const pedidos: { item: string; grupo: string; regra: string; ref: string; unidade: string }[] = [];
  for (const it of CATALOGO) for (const r of it.regras) {
    const codigos = new Set<string>([r.codigo, ...Object.values(r.porOpcao?.codigos ?? {}), ...(r.porFaixa?.faixas.map((f) => f.codigo) ?? [])].filter(Boolean) as string[]);
    for (const ref of codigos) pedidos.push({ item: it.nome, grupo: it.grupo, regra: r.nome, ref, unidade: r.unidade });
  }
  const out: ConferenciaRegra[] = [];
  const cache = new Map<string, { descricao: string; unidade: string; custo: number | null; semEstrutura: boolean } | null>();
  for (const p of pedidos) {
    const ref = lerRef(p.ref);
    const fonte = ref?.fonte ?? "sinapi";
    const t = ultima.get(fonte);
    const chave = `${fonte}:${ref?.tipo}:${ref?.codigo}`;
    if (!cache.has(chave)) {
      const params = [fonte, ref?.codigo, t?.id];
      const r = !t || !ref ? null
        : ref.tipo === "insumo" ? (await c.query(
          `select i.descricao, i.unidade, pi.preco::float8 as custo, false as "semEstrutura"
             from insumo i left join preco_insumo pi on pi.insumo_id = i.id and pi.tabela_id = $3
            where i.fonte::text = $1 and i.codigo = $2 and i.orgao_id is null`, params)).rows[0]
        : (await c.query(
          `select k.descricao, k.unidade,
                  case when x.insumos > 0 and x.sem_preco = 0 then (x.material + x.mao_de_obra + x.equipamento)::float8 end as custo,
                  coalesce(x.insumos, 0) = 0 as "semEstrutura"
             from composicao k left join lateral (select * from custo_composicao(k.id, $3)) x on true
            where k.fonte::text = $1 and k.codigo = $2 and k.orgao_id is null and k.aprovada`, params)).rows[0];
      cache.set(chave, r ?? null);
    }
    const r = cache.get(chave);
    const base = { item: p.item, regra: p.regra, ref: p.ref, unidadeRegra: p.unidade };
    if (!r) { out.push({ ...base, situacao: "nao_encontrada", detalhe: `Código ausente em ${fonte.toUpperCase()}${t ? ` ${t.mes}` : ""}` }); continue; }
    if (r.custo == null || r.custo <= 0) { out.push({ ...base, situacao: "sem_preco", detalhe: r.semEstrutura ? "Sem composição analítica na competência" : "Insumo sem preço na competência" }); continue; }
    if (!mesmaUnidade(r.unidade, p.unidade)) { out.push({ ...base, situacao: "unidade", detalhe: `Composição em ${r.unidade}, desenho mede em ${p.unidade}` }); continue; }
    const esperado = APLICACAO_DO_GRUPO[p.grupo];
    const aplicacao = caracteristicas(r.descricao, ref?.tipo).aplicacao;
    const insumoDeUsoDuplo = ref?.tipo === "insumo" && /drenagem\s*\/\s*esgoto/i.test(r.descricao);
    if (esperado && aplicacao && !esperado.includes(aplicacao) && !insumoDeUsoDuplo) { out.push({ ...base, situacao: "aplicacao", detalhe: `Composição de ${aplicacao.toLowerCase()} usada em ${p.grupo.toLowerCase()}: ${nomeCurto(r.descricao, 90)}` }); continue; }
    out.push({ ...base, situacao: "ok", detalhe: nomeCurto(r.descricao, 90) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lista de compras: materiais do estudo, sem custo duplicado
// ---------------------------------------------------------------------------
export type ItemParaCompra = { ref: string; quantidade: number; nome: string; unidade?: string };
export type OrigemCompra = { ref: string; nome: string; via: "composicao" | "direto"; quantidade: number };
export type LinhaCompra = {
  fonte: FonteRef; codigo: string; descricao: string; unidade: string; natureza: string;
  /** Quantidade a comprar: a que vem dos serviços; o lançamento avulso só soma quando nenhum serviço fornece o material. */
  quantidade: number; preco: number | null; total: number | null;
  origens: OrigemCompra[];
  /** Material lançado avulso e também fornecido por um serviço: quantidade e valor que o orçamento paga a mais. */
  duplicado: { quantidade: number; valor: number | null } | null;
};
export type ListaDeCompras = { linhas: LinhaCompra[]; total: number; semPreco: number; duplicado: number; servicos: number; semEstrutura: string[] };

/**
 * Explode cada serviço lançado em materiais (decomposição analítica até o último nível, como o custo da composição)
 * e junta com os materiais lançados avulsos. Mão de obra, equipamento e encargos da mão de obra (taxas) não entram: são contratados, não comprados.
 * Quando um material lançado avulso já vem dentro de um serviço, a lista conta uma vez só e mostra o valor em dobro.
 */
export async function listaDeCompras(a: Ator, itens: ItemParaCompra[], bases: BaseUsada[]): Promise<ListaDeCompras> {
  const validos = itens.filter((x) => Number.isFinite(x.quantidade) && x.quantidade > 0);
  const regs = await registrosDasRefs(a, [...new Set(validos.map((x) => x.ref))], bases);
  type Acc = Omit<LinhaCompra, "quantidade" | "total" | "duplicado"> & { qServico: number; qDireto: number };
  const mapa = new Map<string, Acc>();
  const semEstrutura: string[] = [];
  let servicos = 0;
  await comContexto(ctx(a), async (c) => {
    const folhasDe = new Map<string, { id: string; codigo: string; descricao: string; unidade: string; tipo: string; coeficiente: number; preco: number | null }[]>();
    for (const it of validos) {
      const r = regs.get(it.ref);
      if (!r) continue;
      // Unidade do desenho diferente da referência: a quantidade não serve para comprar (o orçamento também deixa pendente).
      if (it.unidade && !mesmaUnidade(r.unidade, it.unidade)) continue;
      const somar = (f: { id: string; codigo: string; descricao: string; unidade: string; tipo: string; preco: number | null }, q: number, via: "composicao" | "direto") => {
        const chave = `${r.fonte}|${f.id}`;
        let l = mapa.get(chave);
        if (!l) { l = { fonte: r.fonte, codigo: f.codigo, descricao: f.descricao, unidade: f.unidade, natureza: f.tipo, preco: f.preco, origens: [], qServico: 0, qDireto: 0 }; mapa.set(chave, l); }
        if (via === "composicao") l.qServico += q; else l.qDireto += q;
        const o = l.origens.find((x) => x.ref === it.ref && x.via === via);
        if (o) o.quantidade += q; else l.origens.push({ ref: it.ref, nome: it.nome, via, quantidade: q });
      };
      if (r.tipo === "insumo") {
        if (r.natureza === "mao_de_obra" || r.natureza === "equipamento" || r.natureza === "taxa") continue;
        somar({ id: r.id, codigo: r.codigo, descricao: r.descricao, unidade: r.unidade, tipo: r.natureza ?? "material", preco: r.custo == null ? null : Number(r.custo) }, it.quantidade, "direto");
        continue;
      }
      servicos++;
      const chaveF = `${r.id}|${r.tabelaId}`;
      let folhas = folhasDe.get(chaveF);
      if (!folhas) {
        folhas = (await c.query(
          `select i.id, i.codigo, i.descricao, i.unidade, i.tipo::text as tipo, x.coeficiente::float8 as coeficiente, p.preco::float8 as preco
             from insumos_da_composicao($1, $2::date) x join insumo i on i.id = x.insumo_id
             left join preco_insumo p on p.insumo_id = i.id and p.tabela_id = $3
            where i.tipo not in ('mao_de_obra', 'equipamento', 'taxa')`, [r.id, `${r.mes}-01`, r.tabelaId])).rows;
        folhasDe.set(chaveF, folhas);
      }
      if (!folhas.length) { if (!semEstrutura.includes(it.ref)) semEstrutura.push(it.ref); continue; }
      for (const f of folhas) somar(f, f.coeficiente * it.quantidade, "composicao");
    }
  });
  const q4 = (v: number) => Math.round(v * 10000) / 10000;
  const m2 = (v: number) => Math.round(v * 100) / 100;
  const linhas: LinhaCompra[] = [...mapa.values()].map(({ qServico, qDireto, ...l }) => {
    const quantidade = q4(qServico > 0 ? qServico : qDireto);
    const dobro = qServico > 0 && qDireto > 0 ? q4(qDireto) : 0;
    return {
      ...l, quantidade, origens: l.origens.map((o) => ({ ...o, quantidade: q4(o.quantidade) })),
      total: l.preco == null ? null : m2(quantidade * l.preco),
      duplicado: dobro ? { quantidade: dobro, valor: l.preco == null ? null : m2(dobro * l.preco) } : null,
    };
  }).filter((l) => l.quantidade > 0)
    .sort((x, y) => Number(!!y.duplicado) - Number(!!x.duplicado) || (y.total ?? 0) - (x.total ?? 0) || x.descricao.localeCompare(y.descricao));
  return {
    linhas,
    total: m2(linhas.reduce((s, l) => s + (l.total ?? 0), 0)),
    semPreco: linhas.filter((l) => l.preco == null).length,
    duplicado: m2(linhas.reduce((s, l) => s + (l.duplicado?.valor ?? 0), 0)),
    servicos, semEstrutura,
  };
}
