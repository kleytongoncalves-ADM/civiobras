/**
 * Estudo de planta (modo construção): o desenho no terreno, os preços da base e a geração do orçamento real.
 * O estudo pode existir sem obra. Ao gerar, cria (ou usa) a obra e o orçamento, sem duplicar itens
 * e sem passar por cima do que alguém mudou à mão no orçamento.
 */
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { ajustar, dec, mul, paraNumero, soma, texto, UM, div } from "../lib/decimal";
import { bdiPadrao, calcularBdi, type Bdi, type TipoObraBdi } from "./calculo";
import { criarObra, proximoCodigoObra, type Ator } from "./obras";
import { adicionarComposicao, adicionarInsumo, criarOrcamento, editarItem, etapaPeloNome, novaVersao, removerItem } from "./orcamentos";
import { exigir, pode } from "./permissoes";
import { CATALOGO, corValida, codigosDoCatalogo, itemDoCatalogo, SITUACOES, TIPO_OBRA_DO_ESTUDO, TIPOS_ESTUDO, type TipoEstudo } from "./planta/catalogo";
import { agrupar, MEDIDAS_POR_CLASSE, n2, quantitativos, r2, totalDe, TERREO, pavimentoDo, type Geometria, type Linha, type Preco } from "./planta/quantitativos";
import { refValida } from "./planta/referencias";
import { basesParaEstudo, registrosDasRefs, type BaseUsada } from "./catalogo-bases";

const MEDIDAS_DE_VINCULO = new Set<string>(Object.values(MEDIDAS_POR_CLASSE).flat());

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
import { exemploPorId } from "./planta/exemplos";
import { FRENTE_PRINCIPAL, frentesDe, itensDoTipo, liberado, tipoObra, type Inicio } from "./planta/tipos-obra";

const uuid = (v: string | null | undefined) => !!v && /^[0-9a-f-]{36}$/i.test(v);

export type ResumoEstudo = {
  id: string; nome: string; tipo: TipoEstudo; obraId: string | null; obra: string | null; orcamentoId: string | null; tipoObra: string | null;
  elementos: number; alteradoEm: Date; geradoEm: Date | null;
};

export type Estudo = {
  id: string; nome: string; tipo: TipoEstudo; tabelaId: string; obraId: string | null; orcamentoId: string | null;
  geometria: Geometria; revisao: number; geradoEm: Date | null; geradoNaRevisao: number | null; alteradoEm: Date;
  obra: { codigo: string; nome: string } | null;
  orcamento: { numero: number; versao: number; situacao: string } | null;
  tabela: { fonte: string; uf: string; mes: string; regime: string };
};

/**
 * Plantas sem obra ficam abertas a quem orça no órgão; plantas de uma obra seguem o acesso da obra
 * (direção vê todas; os demais, só as obras a que estão vinculados).
 */
function estudoVisivel(a: Ator, alias: string, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `(${alias}.obra_id is null or exists (select 1 from vinculo_obra v where v.obra_id = ${alias}.obra_id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local())))`,
    params: [a.id] as unknown[],
  };
}

/** Recusa quem não alcança o estudo (planta de uma obra a que a pessoa não está vinculada). */
export async function exigirEstudoVisivel(a: Ator, estudoId: string): Promise<void> {
  if (!uuid(estudoId)) throw new ErroDeRegra("Estudo não encontrado.");
  const vis = estudoVisivel(a, "e", 2);
  const r = await comContexto(ctx(a), (c) => c.query(`select 1 from estudo_planta e where e.id = $1 and ${vis.sql}`, [estudoId, ...vis.params]));
  if (!r.rowCount) throw new ErroDeRegra("Estudo não encontrado.");
}

export async function listarEstudos(a: Ator, f: { obraId?: string } = {}): Promise<ResumoEstudo[]> {
  exigir(a, "orcamento.ver");
  return comContexto(ctx(a), async (c) => {
    const vis = estudoVisivel(a, "e", 1);
    const params: unknown[] = [...vis.params];
    let onde = `where ${vis.sql}`;
    if (uuid(f.obraId)) { params.push(f.obraId); onde += ` and e.obra_id = $${params.length}`; }
    const r = await c.query(
      `select e.id, e.nome, e.tipo, e.obra_id as "obraId", concat_ws(' · ', o.codigo, o.nome) as obra, e.orcamento_id as "orcamentoId",
              e.geometria->'classificacao'->>'tipo' as "tipoObra",
              jsonb_array_length(coalesce(e.geometria->'elementos', '[]'::jsonb))::int as elementos,
              coalesce(e.alterado_em, e.criado_em) as "alteradoEm", e.gerado_em as "geradoEm"
         from estudo_planta e left join obra o on o.id = e.obra_id ${onde}
        order by coalesce(e.alterado_em, e.criado_em) desc limit 200`, params);
    return r.rows.map((l) => ({ ...l, obra: l.obraId ? l.obra : null }));
  });
}

/** `exemplo`: id de um dos estudos de exemplo; o desenho, o tipo e o terreno vêm dele. */
export type NovoEstudo = {
  exemplo?: string; nome: string; tipo: string; tabelaId: string; largura: number; profundidade: number; obraId?: string | null;
  /** Só a base escolhida, sem completar preço com as outras fontes e competências. */
  baseUnica?: boolean;
  /** Tipo de obra da nova classificação (casa, predio, manutencao-viaria...). Quando vem, define a família (`tipo`). */
  tipoObra?: string; inicio?: Inicio;
  /** Começar de uma planta salva: estudo de origem (o original fica como está). */
  origemId?: string | null;
  /** Começar pelo mapa: área de referência já recortada e convertida em metros locais. */
  referencia?: Geometria["referencia"];
};

export async function criarEstudo(a: Ator, d: NovoEstudo): Promise<string> {
  exigir(a, "orcamento.editar");
  const exemplo = d.exemplo ? exemploPorId(d.exemplo) : undefined;
  if (d.exemplo && !exemplo) throw new ErroDeRegra("Exemplo não encontrado.");
  const geoExemplo = exemplo ? validarGeometria(exemplo.gerar()) : null;
  const nome = (exemplo ? exemplo.nome : d.nome).trim();
  const novo = !exemplo && d.tipoObra ? tipoObra(d.tipoObra) : undefined;
  if (!exemplo && d.tipoObra && (!novo || !liberado(novo))) throw new ErroDeRegra("Escolha um tipo de obra disponível.");
  if (novo && d.inicio && !novo.inicios.includes(d.inicio)) throw new ErroDeRegra("Esta forma de começar não vale para o tipo de obra escolhido.");
  const tipo = exemplo ? exemplo.tipo : novo ? novo.familia : d.tipo;
  const referencia = novo && d.inicio === "mapa" ? (d.referencia ? referenciaValida(d.referencia) : null) : null;
  if (novo && d.inicio === "mapa" && !referencia) throw new ErroDeRegra("Selecione a área no mapa antes de abrir a planta.");
  // A rua importada vira o terreno de trabalho: o retângulo que envolve a seleção, com 10 m de folga.
  const caixa = referencia ? limitesDaReferencia(referencia) : null;
  const largura = geoExemplo ? geoExemplo.terreno.largura : caixa ? caixa.largura : d.largura;
  const profundidade = geoExemplo ? geoExemplo.terreno.profundidade : caixa ? caixa.profundidade : d.profundidade;
  if (!nome) throw new ErroDeRegra("Dê um nome ao estudo.");
  if (!TIPOS_ESTUDO.includes(tipo as TipoEstudo)) throw new ErroDeRegra("Escolha o tipo de obra.");
  if (!uuid(d.tabelaId)) throw new ErroDeRegra("Escolha a base de preços.");
  if (!(largura >= 2 && largura <= 2000 && profundidade >= 2 && profundidade <= 2000)) throw new ErroDeRegra("O terreno deve ter de 2 m a 2.000 m em cada lado.");
  return comContexto(ctx(a), async (c) => {
    const t = (await c.query("select situacao from tabela_preco where id = $1", [d.tabelaId])).rows[0];
    if (!t) throw new ErroDeRegra("Base de preços não encontrada.");
    if (t.situacao !== "liberada") throw new ErroDeRegra("Esta base de preços ainda está em conferência.");
    if (d.obraId && !exemplo) {
      if (!uuid(d.obraId) || !(await c.query("select 1 from obra where id = $1", [d.obraId])).rowCount) throw new ErroDeRegra("Obra não encontrada.");
    }
    // Cada exemplo existe uma vez por órgão: abrir de novo leva ao mesmo estudo.
    if (exemplo) {
      await c.query("select pg_advisory_xact_lock(hashtext($1), hashtext($2))", [a.orgaoId, exemplo.nome]);
      const anterior = await c.query("select id from estudo_planta where orgao_id = $1 and geometria->'terreno'->>'nome' = $2 and obra_id is null order by criado_em limit 1", [a.orgaoId, exemplo.nome]);
      if (anterior.rowCount) return anterior.rows[0].id as string;
    }
    let geo: Geometria = geoExemplo ?? { versao: 1, terreno: { largura, profundidade }, elementos: [], manuais: [] };
    if (novo && d.inicio === "salva") {
      if (!uuid(d.origemId)) throw new ErroDeRegra("Escolha a planta salva.");
      const o = (await c.query("select geometria from estudo_planta where id = $1", [d.origemId])).rows[0];
      if (!o) throw new ErroDeRegra("Planta salva não encontrada.");
      geo = validarGeometria(o.geometria);
    }
    if (novo) geo = { ...geo, classificacao: { categoria: novo.categoria, tipo: novo.id }, ...(referencia ? { referencia: deslocarReferencia(referencia, caixa!) } : {}) };
    if (d.baseUnica) geo = { ...geo, bases: { ...(geo.bases ?? {}), modo: "unica" } };
    const r = await c.query(
      "insert into estudo_planta (orgao_id, obra_id, nome, tipo, tabela_id, geometria) values ($1,$2,$3,$4,$5,$6) returning id",
      [a.orgaoId, exemplo ? null : d.obraId || null, nome.slice(0, 160), tipo, d.tabelaId, JSON.stringify(geo)]);
    return r.rows[0].id as string;
  });
}

export async function obterEstudo(a: Ator, id: string): Promise<Estudo> {
  exigir(a, "orcamento.ver");
  if (!uuid(id)) throw new ErroDeRegra("Estudo não encontrado.");
  const vis = estudoVisivel(a, "e", 2);
  return comContexto(ctx(a), async (c) => {
    const r = (await c.query(
      `select e.*, o.codigo as obra_codigo, o.nome as obra_nome, q.numero, q.versao, q.situacao as orc_situacao,
              t.fonte, t.uf, to_char(t.mes, 'YYYY-MM') as mes, t.regime
         from estudo_planta e
         join tabela_preco t on t.id = e.tabela_id
         left join obra o on o.id = e.obra_id
         left join orcamento q on q.id = e.orcamento_id
        where e.id = $1 and ${vis.sql}`, [id, ...vis.params])).rows[0];
    if (!r) throw new ErroDeRegra("Estudo não encontrado.");
    return {
      id: r.id, nome: r.nome, tipo: r.tipo, tabelaId: r.tabela_id, obraId: r.obra_id, orcamentoId: r.orcamento_id,
      geometria: r.geometria, revisao: r.revisao, geradoEm: r.gerado_em, geradoNaRevisao: r.gerado_na_revisao, alteradoEm: r.alterado_em ?? r.criado_em,
      obra: r.obra_id ? { codigo: r.obra_codigo, nome: r.obra_nome } : null,
      orcamento: r.orcamento_id ? { numero: r.numero, versao: r.versao, situacao: r.orc_situacao } : null,
      tabela: { fonte: r.fonte, uf: r.uf, mes: r.mes, regime: r.regime },
    };
  });
}

// ---------------------------------------------------------------------------
// Validação e gravação do desenho
// ---------------------------------------------------------------------------
const finito = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6;
const ponto = (p: unknown) => Array.isArray(p) && p.length === 2 && finito(p[0]) && finito(p[1]);

/** Confere a estrutura do desenho vindo do navegador e devolve uma cópia limpa. */
export function validarGeometria(g: unknown): Geometria {
  const x = g as Geometria;
  if (!x || typeof x !== "object" || x.versao !== 1 || !x.terreno || !Array.isArray(x.elementos)) throw new ErroDeRegra("Desenho inválido.");
  if (!finito(x.terreno.largura) || !finito(x.terreno.profundidade)) throw new ErroDeRegra("Terreno inválido.");
  if (x.terreno.contorno != null && (!Array.isArray(x.terreno.contorno) || x.terreno.contorno.length < 3 || x.terreno.contorno.length > 60 || !x.terreno.contorno.every(ponto))) throw new ErroDeRegra("Contorno do terreno inválido.");
  if (x.elementos.length > 3000) throw new ErroDeRegra("O desenho passou de 3.000 elementos.");
  const pavimentos = x.pavimentos;
  const idsPavimentos = new Set<string>();
  if (pavimentos != null) {
    if (!Array.isArray(pavimentos) || pavimentos.length < 1 || pavimentos.length > 50) throw new ErroDeRegra("Informe entre 1 e 50 pavimentos.");
    for (const p of pavimentos) {
      if (!p || typeof p.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(p.id) || idsPavimentos.has(p.id)
        || typeof p.nome !== "string" || !p.nome.trim() || p.nome.length > 60 || !finito(p.cota) || Math.abs(p.cota) > 1000 || (p.altura != null && (!finito(p.altura) || p.altura < 2 || p.altura > 20))) {
        throw new ErroDeRegra("Pavimento com identificação, nome ou cota inválida.");
      }
      idsPavimentos.add(p.id);
    }
    if (!idsPavimentos.has(TERREO.id)) throw new ErroDeRegra("O estudo precisa manter o pavimento térreo.");
  }
  const ids = new Set<string>();
  const elementos = x.elementos.map((e) => {
    if (!e || typeof e.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(e.id) || ids.has(e.id)) throw new ErroDeRegra("Elemento com identificação inválida.");
    ids.add(e.id);
    if (pavimentoDo(e) !== TERREO.id && !idsPavimentos.has(pavimentoDo(e))) throw new ErroDeRegra("Elemento vinculado a um pavimento inexistente.");
    if (!itemDoCatalogo(e.item) || itemDoCatalogo(e.item)!.automatico) throw new ErroDeRegra("Elemento fora do catálogo.");
    if (!SITUACOES.includes(e.situacao)) throw new ErroDeRegra("Situação do elemento inválida.");
    if (e.pontos && (!Array.isArray(e.pontos) || e.pontos.length > 500 || !e.pontos.every(ponto))) throw new ErroDeRegra("Pontos inválidos no desenho.");
    if (e.flechas && (!Array.isArray(e.flechas) || !e.flechas.every(finito))) throw new ErroDeRegra("Curvas inválidas no desenho.");
    for (const k of ["posicao", "rotacao", "recuo"] as const) if (e[k] != null && !finito(e[k])) throw new ErroDeRegra("Medida inválida no desenho.");
    const props: Record<string, number | string> = {};
    for (const [k, v] of Object.entries(e.props ?? {})) {
      if (k === "cor") {
        if (e.item === "pintura" && corValida(v)) props.cor = v.toLowerCase();
        continue;
      }
      // Referência escolhida para um serviço do elemento (troca de composição): qualquer fonte carregada.
      if (/^composicao:[A-Za-z0-9_-]{1,35}:[A-Za-z0-9./-]{0,20}$/.test(k)) {
        if (refValida(v) && v.length <= 60) props[k] = v;
        continue;
      }
      // Parte do conjunto retirada pela pessoa.
      if (/^omitir:[A-Za-z0-9_-]{1,35}$/.test(k)) {
        if (v === 1 || v === "1") props[k] = 1;
        continue;
      }
      if (!/^[a-zA-Z]{1,30}$/.test(k)) continue;
      if (typeof v === "number" && finito(v)) props[k] = v;
      else if (typeof v === "string" && v.length <= 40) props[k] = v;
    }
    return {
      pavimentoId: e.pavimentoId,
      origemMedida: e.origemMedida === "campo" || e.origemMedida === "projeto" || e.origemMedida === "estimativa" ? e.origemMedida : undefined,
      id: e.id, item: e.item, situacao: e.situacao, nome: typeof e.nome === "string" ? e.nome.slice(0, 80) : undefined,
      pontos: e.pontos, flechas: e.flechas, fechado: !!e.fechado || undefined, recuo: e.recuo, hospedeiro: typeof e.hospedeiro === "string" ? e.hospedeiro : undefined,
      posicao: e.posicao, face: e.face === "B" ? "B" as const : e.face === "A" ? "A" as const : undefined,
      intervalo: Array.isArray(e.intervalo) && e.intervalo.length === 2 && e.intervalo.every(finito) ? e.intervalo : undefined,
      rotacao: e.rotacao, props,
      ...(typeof e.frenteId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(e.frenteId) && e.frenteId !== FRENTE_PRINCIPAL ? { frenteId: e.frenteId } : {}),
    };
  });
  const porId = new Map(elementos.map((e) => [e.id, e]));
  for (const e of elementos) {
    const host = e.hospedeiro ? porId.get(e.hospedeiro) : undefined;
    if (host && pavimentoDo(host) !== pavimentoDo(e)) throw new ErroDeRegra("O elemento e seu encaixe devem estar no mesmo pavimento.");
  }
  const manuais = (x.manuais ?? []).slice(0, 400).map((m) => {
    if (!m || typeof m.id !== "string" || typeof m.nome !== "string" || !finito(m.quantidade) || m.quantidade < 0) throw new ErroDeRegra("Item manual inválido.");
    const codigo = String(m.codigo ?? "").trim().slice(0, 60);
    if (codigo && !refValida(codigo)) throw new ErroDeRegra("Referência de item inválida.");
    const vinculo = typeof m.elementoId === "string" && porId.has(m.elementoId) && typeof m.medida === "string" && MEDIDAS_DE_VINCULO.has(m.medida);
    if (!vinculo && m.quantidade <= 0) throw new ErroDeRegra("Informe a quantidade do item.");
    return {
      id: m.id.slice(0, 40), codigo, nome: m.nome.slice(0, 200), unidade: String(m.unidade ?? "UN").slice(0, 12).toUpperCase(), quantidade: m.quantidade,
      etapa: String(m.etapa || "Serviços complementares").slice(0, 80),
      ...(vinculo ? { elementoId: m.elementoId, medida: m.medida, ...(finito(m.fator) && m.fator! > 0 && m.fator! <= 1000 ? { fator: m.fator } : {}) } : {}),
      ...(typeof m.descricao === "string" && m.descricao.trim() ? { descricao: m.descricao.slice(0, 1000) } : {}),
    };
  });
  const bases: Geometria["bases"] = {};
  for (const f of ["sinapi", "sicro", "sco"] as const) if (uuid(x.bases?.[f])) bases[f] = x.bases![f];
  if (x.bases?.modo === "unica") bases.modo = "unica";
  // Classificação e frentes de trabalho: só tipos conhecidos.
  let classificacao: Geometria["classificacao"];
  if (x.classificacao != null) {
    const t = tipoObra(x.classificacao.tipo);
    if (!t) throw new ErroDeRegra("Tipo de obra desconhecido.");
    classificacao = { categoria: t.categoria, tipo: t.id, ...(x.classificacao.confirmada === false ? { confirmada: false } : {}) };
  }
  const idsFrentes = new Set<string>([FRENTE_PRINCIPAL]);
  const frentes = (Array.isArray(x.frentes) ? x.frentes : []).slice(0, 12).flatMap((f) => {
    if (!f || typeof f.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(f.id) || idsFrentes.has(f.id) || !tipoObra(f.tipo) || !liberado(tipoObra(f.tipo)!)) throw new ErroDeRegra("Frente de trabalho inválida.");
    idsFrentes.add(f.id);
    return [{ id: f.id, tipo: f.tipo, nome: String(f.nome || tipoObra(f.tipo)!.nome).trim().slice(0, 60) }];
  });
  for (const e of elementos) if (e.frenteId && !idsFrentes.has(e.frenteId)) throw new ErroDeRegra("Elemento ligado a uma frente que não existe.");
  const contorno = Array.isArray(x.terreno.contorno) && x.terreno.contorno.length >= 3 && x.terreno.contorno.length <= 60 && x.terreno.contorno.every(ponto) ? x.terreno.contorno : undefined;
  return {
    versao: 1, config: configValida(x.config),
    pavimentos: pavimentos?.map(({ id, nome, cota, altura }) => ({ id, nome: nome.trim(), cota, ...(finito(altura) && altura! >= 1.8 && altura! <= 20 ? { altura } : {}) })),
    terreno: { largura: x.terreno.largura, profundidade: x.terreno.profundidade, nome: x.terreno.nome?.slice(0, 80), ...(finito(x.terreno.norte) ? { norte: ((Math.round(x.terreno.norte as number) % 360) + 360) % 360 } : {}), ...(contorno ? { contorno } : {}) },
    elementos, manuais, ...(Object.keys(bases).length ? { bases } : {}),
    ...(classificacao ? { classificacao } : {}), ...(frentes.length ? { frentes } : {}),
    ...(x.referencia ? { referencia: referenciaValida(x.referencia) } : {}),
  };
}

const FOLGA_DA_RUA = 10;
/** Retângulo que envolve a seleção do mapa, com folga, para virar o terreno de trabalho. */
function limitesDaReferencia(r: NonNullable<Geometria["referencia"]>) {
  const pts = [...r.contorno, ...r.ruas.flatMap((v) => v.eixo)];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - FOLGA_DA_RUA, y0 = Math.min(...ys) - FOLGA_DA_RUA;
  const largura = Math.min(2000, Math.max(20, Math.max(...xs) + FOLGA_DA_RUA - x0)), profundidade = Math.min(2000, Math.max(20, Math.max(...ys) + FOLGA_DA_RUA - y0));
  return { x0, y0, largura: Math.round(largura * 100) / 100, profundidade: Math.round(profundidade * 100) / 100 };
}
/** Leva a seleção para dentro do terreno (canto superior esquerdo em 0,0), guardando o deslocamento na origem. */
function deslocarReferencia(r: NonNullable<Geometria["referencia"]>, c: { x0: number; y0: number }): NonNullable<Geometria["referencia"]> {
  const m = (p: [number, number]): [number, number] => [Math.round((p[0] - c.x0) * 1000) / 1000, Math.round((p[1] - c.y0) * 1000) / 1000];
  // A origem geográfica passa a corresponder ao novo 0,0 (x leste, y sul, em metros).
  const origem = { lat: r.origem.lat - c.y0 / 111320, lon: r.origem.lon + c.x0 / (111320 * Math.cos(r.origem.lat * Math.PI / 180)) };
  return { ...r, origem, contorno: r.contorno.map(m), ruas: r.ruas.map((v) => ({ ...v, eixo: v.eixo.map(m) })) };
}

/** Área de referência do mapa: cópia da seleção usada, com fonte, data e as ruas revisadas. */
function referenciaValida(r: NonNullable<Geometria["referencia"]>): Geometria["referencia"] {
  const pts = (v: unknown, max: number) => Array.isArray(v) && v.length <= max && v.every(ponto);
  if (!r || typeof r !== "object" || !r.origem || !finito(r.origem.lat) || !finito(r.origem.lon) || Math.abs(r.origem.lat) > 90 || Math.abs(r.origem.lon) > 180) throw new ErroDeRegra("Área de referência inválida.");
  if (!pts(r.contorno, 400) || !pts(r.contornoGeo, 400) || !Array.isArray(r.ruas) || r.ruas.length > 400) throw new ErroDeRegra("Área de referência inválida.");
  const txt = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  return {
    fonte: txt(r.fonte, 120), atribuicao: txt(r.atribuicao, 200), dataOrigem: txt(r.dataOrigem, 40), importadoEm: txt(r.importadoEm, 40), versao: finito(r.versao) ? r.versao : 1,
    origem: { lat: r.origem.lat, lon: r.origem.lon }, contorno: r.contorno, contornoGeo: r.contornoGeo, modo: r.modo === "trecho" ? "trecho" : "area",
    ruas: r.ruas.map((v) => {
      if (!v || typeof v.id !== "string" || !pts(v.eixo, 2000) || v.eixo.length < 2 || !finito(v.largura) || v.largura <= 0 || v.largura > 80) throw new ErroDeRegra("Rua de referência inválida.");
      return {
        id: v.id.slice(0, 40), nome: txt(v.nome, 120), eixo: v.eixo, largura: v.largura, ...(finito(v.faixas) ? { faixas: v.faixas } : {}),
        origemLargura: (["osm", "estimada", "campo", "projeto"] as const).includes(v.origemLargura) ? v.origemLargura : "estimada",
        ...(v.tipoOsm ? { tipoOsm: txt(v.tipoOsm, 40) } : {}), ...(v.selecionada ? { selecionada: true } : {}), ...(typeof v.sentidoUnico === "boolean" ? { sentidoUnico: v.sentidoUnico } : {}),
      };
    }),
    ...(r.imagem && typeof r.imagem.url === "string" && /^https:\/\/[a-z0-9.-]+\//i.test(r.imagem.url) ? { imagem: { url: r.imagem.url.slice(0, 300), atribuicao: txt(r.imagem.atribuicao, 200) } } : {}),
  };
}

/**
 * Lista autorizada no servidor: cada elemento novo precisa caber no catálogo da sua frente.
 * Elementos que já estavam salvos (estudos antigos, itens fora do novo catálogo) continuam: nada se apaga.
 */
export function conferirCatalogo(familia: TipoEstudo, g: Geometria, anterior?: Geometria | null) {
  const frentes = frentesDe(familia, g);
  const itens = new Map(frentes.map((f) => [f.id, autorizadosComPecas(f.tipo)]));
  const antes = new Map((anterior?.elementos ?? []).map((e) => [e.id, e.item]));
  // Cópia de um elemento que já estava no estudo (duplicar, andar acima) segue valendo, mesmo fora do catálogo novo.
  const jaUsados = new Set((anterior?.elementos ?? []).map((e) => `${e.frenteId ?? FRENTE_PRINCIPAL}|${e.item}`));
  for (const e of g.elementos) {
    if (antes.get(e.id) === e.item || jaUsados.has(`${e.frenteId ?? FRENTE_PRINCIPAL}|${e.item}`)) continue;
    const permitidos = itens.get(e.frenteId ?? FRENTE_PRINCIPAL);
    if (!permitidos) throw new ErroDeRegra("Elemento ligado a uma frente que não existe.");
    if (!permitidos.has(e.item)) {
      throw new ErroDeRegra(`${itemDoCatalogo(e.item)?.nome ?? e.item} não faz parte do catálogo de ${frentes.find((f) => f.id === (e.frenteId ?? FRENTE_PRINCIPAL))?.nome}. Adicione uma frente de trabalho para esse serviço.`);
    }
  }
}
/** Peças que cada conjunto monta: entram junto com ele, mesmo quando não aparecem soltas na lista do tipo. */
const PECAS_DO_CONJUNTO: Record<string, string[]> = {
  "conj-garagem": ["calcada", "muro", "portao", "pintura", "telhado"],
  "conj-varanda": ["piso", "telhado"], "conj-piscina": ["piscina", "deck"],
  "conj-calcada": ["calcada", "guia", "pisoTatil", "rampa"], "conj-drenagem": ["tubo", "pocoVisita", "bocaDeLobo"],
  ...Object.fromEntries(["conj-banheiro", "conj-quarto", "conj-sala", "conj-cozinha", "conj-servico"].map((c) => [c, ["piso", "parede", "porta", "janela", "pintura", "revestimento", "impermeabilizacao", "bacia", "lavatorio"]])),
};
export function autorizadosComPecas(tipo: string): Set<string> {
  const s = itensDoTipo(tipo);
  for (const i of [...s]) for (const p of PECAS_DO_CONJUNTO[i] ?? []) s.add(p);
  return s;
}

/** Opções da estrutura e da cobertura automáticas: só o que o sistema conhece, com limites. */
function configValida(c: unknown): Geometria["config"] {
  if (!c || typeof c !== "object") return undefined;
  const { estrutura: e, cobertura: k, acabamento: a } = c as { estrutura?: Record<string, unknown>; cobertura?: Record<string, unknown>; acabamento?: Record<string, unknown> };
  const um = <T extends string>(v: unknown, ok: readonly T[]) => (ok.includes(v as T) ? (v as T) : undefined);
  const faixa = (v: unknown, min: number, max: number) => (finito(v) && (v as number) >= min && (v as number) <= max ? (v as number) : undefined);
  const estrutura = e && typeof e === "object" ? { ligada: typeof e.ligada === "boolean" ? e.ligada : undefined, fundacao: um(e.fundacao, ["estaca", "sapata"] as const), soleira: faixa(e.soleira, 0, 1.5) } : undefined;
  const cobertura = k && typeof k === "object" ? {
    modo: um(k.modo, ["automatica", "manual"] as const), estilo: um(k.estilo, ["telhado", "platibanda", "laje"] as const),
    forma: um(k.forma, ["uma", "duas", "quatro"] as const), telha: um(k.telha, ["ceramica", "colonial", "concreto", "fibrocimento", "metalica", "termoacustica"] as const),
    inclinacao: faixa(k.inclinacao, 5, 100), beiral: faixa(k.beiral, 0, 1.5), calha: um(k.calha, ["sim", "nao"] as const),
    lajeDeForro: typeof k.lajeDeForro === "boolean" ? k.lajeDeForro : undefined,
    partesBaixas: um(k.partesBaixas, ["telhado", "terraco"] as const),
  } : undefined;
  const limpo = <T extends object>(o?: T) => (o ? (Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>) : undefined);
  const acabamento = a && typeof a === "object" ? { externo: um(a.externo, ["textura", "pintura", "nenhum"] as const), cor: typeof a.cor === "string" && /^#[0-9a-f]{6}$/i.test(a.cor) ? a.cor : undefined } : undefined;
  const r = { estrutura: limpo(estrutura), cobertura: limpo(cobertura), acabamento: limpo(acabamento) };
  return r.estrutura || r.cobertura || r.acabamento ? r : undefined;
}

/** Grava o desenho. A revisão evita que duas abas apaguem o trabalho uma da outra. */
export async function salvarGeometria(a: Ator, id: string, geometria: unknown, revisao: number): Promise<number> {
  exigir(a, "orcamento.editar");
  if (!uuid(id)) throw new ErroDeRegra("Estudo não encontrado.");
  const g = validarGeometria(geometria);
  await obterEstudo(a, id);
  return comContexto(ctx(a), async (c) => {
    const atual = (await c.query("select tipo, geometria from estudo_planta where id = $1", [id])).rows[0];
    if (atual) conferirCatalogo(atual.tipo, g, atual.geometria);
    const r = await c.query("update estudo_planta set geometria = $2, revisao = revisao + 1 where id = $1 and revisao = $3 returning revisao", [id, JSON.stringify(g), revisao]);
    if (!r.rowCount) {
      const existe = await c.query("select revisao from estudo_planta where id = $1", [id]);
      if (!existe.rowCount) throw new ErroDeRegra("Estudo não encontrado.");
      throw new ErroDeRegra("O desenho foi alterado em outra janela. Recarregue a página para continuar.");
    }
    return r.rows[0].revisao as number;
  });
}

export async function renomearEstudo(a: Ator, id: string, nome: string) {
  exigir(a, "orcamento.editar");
  if (!nome.trim()) throw new ErroDeRegra("Dê um nome ao estudo.");
  await obterEstudo(a, id);
  await comContexto(ctx(a), (c) => c.query("update estudo_planta set nome = $2 where id = $1", [id, nome.trim().slice(0, 160)]));
}

/**
 * Exclui o estudo, com as revisões guardadas e a memória de cálculo. O orçamento gerado a partir dele
 * continua como está: os itens ficam no orçamento, só deixam de apontar para o desenho.
 */
export async function excluirEstudo(a: Ator, id: string) {
  exigir(a, "orcamento.editar");
  await obterEstudo(a, id);
  await comContexto(ctx(a), async (c) => {
    const r = await c.query("delete from estudo_planta where id = $1", [id]);
    if (!r.rowCount) throw new ErroDeRegra("Estudo não encontrado.");
  });
}

// ---------------------------------------------------------------------------
// Preços
// ---------------------------------------------------------------------------
export const TIPO_BDI_DO_ESTUDO: Record<TipoEstudo, TipoObraBdi> = {
  edificacao: "edificacoes", reforma: "edificacoes", urbanizacao: "edificacoes", drenagem: "saneamento", manutencao: "edificacoes", livre: "edificacoes",
};

export type PrecosDoEstudo = { precos: Record<string, Preco>; bdi: string; origemBdi: string; bases: BaseUsada[] };

/**
 * Preço unitário com BDI de cada referência usada no estudo (catálogo, trocas e itens lançados do catálogo das bases).
 * Cada referência é resolvida na sua fonte e na versão guardada no estudo. Com orçamento já gerado, vale o BDI dele;
 * sem orçamento, o BDI padrão do tipo de obra (TCU).
 */
export async function precosDoEstudo(a: Ator, e: Pick<Estudo, "tabelaId" | "tipo" | "orcamentoId" | "tabela"> & { geometria?: Geometria }, extras: string[] = [], o: { apenasExtras?: boolean } = {}): Promise<PrecosDoEstudo> {
  // apenasExtras: resolve só as referências pedidas (ficha e inclusão pelo catálogo), sem recalcular o catálogo inteiro.
  const codigos = new Set([...(o.apenasExtras ? [] : codigosDoCatalogo()), ...extras.filter(refValida)]);
  if (!o.apenasExtras) for (const l of e.geometria ? quantitativos(e.geometria).lancamentos : []) if (l.codigo && refValida(l.codigo)) codigos.add(l.codigo);
  const bases = await basesParaEstudo(a, e.tabelaId, e.geometria?.bases ?? {});
  const registros = await registrosDasRefs(a, [...codigos], bases);
  let bdiObj: Bdi;
  let origem: string;
  let regra: "arredondar" | "truncar" = "arredondar";
  const orc = e.orcamentoId ? await comContexto(ctx(a), async (c) => (await c.query("select bdi_obra, arredondamento from orcamento where id = $1", [e.orcamentoId])).rows[0]) : null;
  if (orc) { bdiObj = orc.bdi_obra; regra = orc.arredondamento ?? "arredondar"; origem = "BDI do orçamento"; }
  else {
    const ano = Number(e.tabela.mes.slice(0, 4));
    bdiObj = bdiPadrao(TIPO_BDI_DO_ESTUDO[e.tipo], e.tabela.regime === "desonerado", ano);
    origem = "BDI padrão do tipo de obra (Acórdão TCU 2.622/2013)";
  }
  const bdi = calcularBdi(bdiObj);
  const taxa = soma(UM, div(bdi, dec(100)));
  const precos: Record<string, Preco> = {};
  for (const [ref, r] of registros) {
    precos[ref] = {
      codigo: ref, descricao: r.descricao, unidade: r.unidade, composicaoId: r.tipo === "composicao" ? r.id : "",
      unitario: r.custo == null ? null : paraNumero(ajustar(mul(dec(r.custo), taxa), 2, regra)),
      fonte: r.fonte, tipo: r.tipo, insumoId: r.tipo === "insumo" ? r.id : undefined, tabelaId: r.tabelaId, mes: r.mes, regime: r.regime,
      localidade: r.localidade, natureza: r.natureza, motivo: r.motivo,
    };
  }
  // Ofício que mais trabalha em cada serviço, para o prazo estimado (mesma conta do prazo do orçamento).
  const ids = Object.values(precos).map((p) => p.composicaoId).filter(Boolean);
  if (ids.length) {
    const r = await comContexto(ctx(a), (c) => c.query(
      `select k.id, m.descricao, m.coeficiente::float8 as coeficiente
         from unnest($1::uuid[]) as k(id)
         cross join lateral (
           select i.descricao, x.coeficiente from insumos_por_auxiliar(k.id, (select mes from tabela_preco where id = $2)) x
             join insumo i on i.id = x.insumo_id
            where i.tipo = 'mao_de_obra' and upper(i.unidade) = 'H' order by x.coeficiente desc limit 1) m`, [ids, e.tabelaId]));
    const porId = new Map(r.rows.map((x) => [x.id as string, x as { descricao: string; coeficiente: number }]));
    for (const p of Object.values(precos)) {
      const m = porId.get(p.composicaoId);
      p.horas = m ? m.coeficiente : null;
      p.oficio = m ? m.descricao : null;
    }
  }
  return { precos, bdi: texto(bdi), origemBdi: origem, bases };
}

// ---------------------------------------------------------------------------
// Geração do orçamento
// ---------------------------------------------------------------------------
export type AcaoGeracao = {
  tipo: "criar" | "atualizar" | "manter" | "remover" | "conflito" | "precificar";
  chave: string; codigo: string | null; nome: string; etapa: string; unidade: string;
  antes: number | null; depois: number | null; total: number | null; motivo?: string;
};
export type PlanoGeracao = {
  acoes: AcaoGeracao[]; total: number; obra: Estudo["obra"]; orcamento: Estudo["orcamento"];
  /** O orçamento atual está aprovado: gerar cria uma nova versão como proposta de revisão. */
  revisaoDeAprovado: boolean;
};

type Vinculo = { chave: string; item_id: string | null; quantidade_gerada: string; codigo: string | null; item_quantidade: string | null };

async function vinculos(a: Ator, estudoId: string, orcamentoId: string): Promise<Vinculo[]> {
  return comContexto(ctx(a), async (c) => (await c.query(
    `select v.chave, v.item_id, v.quantidade_gerada::text, v.codigo, i.quantidade::text as item_quantidade
       from estudo_planta_item v left join orcamento_item i on i.id = v.item_id
      where v.estudo_id = $1 and v.orcamento_id = $2`, [estudoId, orcamentoId])).rows);
}

function planejar(linhas: Linha[], vs: Vinculo[]): AcaoGeracao[] {
  const acoes: AcaoGeracao[] = [];
  const porChave = new Map(vs.map((v) => [v.chave, v]));
  for (const l of linhas) {
    const base = { chave: l.chave, codigo: l.codigo, nome: l.descricao ?? l.nome, etapa: l.etapa, unidade: l.unidade, depois: l.quantidade, total: l.total };
    if (l.unitario == null || l.unitario <= 0 || l.unidadeDiferente || !l.codigo) { acoes.push({ ...base, tipo: "precificar", antes: null, motivo: l.codigo ? "Sem preço na base" : "Sem composição definida" }); continue; }
    const v = porChave.get(l.chave);
    if (!v || !v.item_id || v.item_quantidade == null) { acoes.push({ ...base, tipo: "criar", antes: null }); continue; }
    const noOrc = Number(v.item_quantidade), gerada = Number(v.quantidade_gerada);
    if (Math.abs(noOrc - gerada) > 0.00005) acoes.push({ ...base, tipo: "conflito", antes: noOrc, motivo: `Alterado no orçamento (gerado ${n2(gerada)}, está ${n2(noOrc)})` });
    else if (Math.abs(noOrc - l.quantidade) > 0.00005) acoes.push({ ...base, tipo: "atualizar", antes: noOrc });
    else acoes.push({ ...base, tipo: "manter", antes: noOrc });
  }
  const atuais = new Set(linhas.map((l) => l.chave));
  for (const v of vs) {
    if (atuais.has(v.chave) || !v.item_id || v.item_quantidade == null) continue;
    const [etapa, cod] = v.chave.split("|");
    const noOrc = Number(v.item_quantidade), gerada = Number(v.quantidade_gerada);
    const base = { chave: v.chave, codigo: v.codigo, nome: cod, etapa, unidade: "", depois: 0, total: 0 };
    if (Math.abs(noOrc - gerada) > 0.00005) acoes.push({ ...base, tipo: "conflito", antes: noOrc, motivo: "Saiu da planta, mas foi alterado no orçamento" });
    else acoes.push({ ...base, tipo: "remover", antes: noOrc });
  }
  return acoes;
}

async function calcular(a: Ator, e: Estudo) {
  const { precos } = await precosDoEstudo(a, e);
  const { lancamentos, avisos } = quantitativos(e.geometria);
  const linhas = agrupar(lancamentos, precos);
  return { precos, lancamentos, avisos, linhas };
}

/** O que a geração vai fazer no orçamento, sem fazer: criar, atualizar, remover, conflitos e o que falta precificar. */
export async function planoDeGeracao(a: Ator, id: string): Promise<PlanoGeracao> {
  const e = await obterEstudo(a, id);
  const { linhas } = await calcular(a, e);
  const vs = e.orcamentoId ? await vinculos(a, e.id, e.orcamentoId) : [];
  return { acoes: planejar(linhas, vs), total: totalDe(linhas), obra: e.obra, orcamento: e.orcamento, revisaoDeAprovado: !!e.orcamento && e.orcamento.situacao !== "rascunho" };
}

export type ResultadoGeracao = { orcamentoId: string; obraId: string; criados: number; atualizados: number; removidos: number; conflitos: number; precificar: number; novaVersao: boolean };

/**
 * Leva o estudo ao orçamento real. Idempotente: gerar duas vezes seguidas não duplica nada.
 * Itens lançados à mão no orçamento ficam como estão; itens gerados e depois alterados à mão viram conflito.
 */
export async function gerarOrcamento(a: Ator, id: string, d: { obraId?: string | null; revisao?: number } = {}): Promise<ResultadoGeracao> {
  exigir(a, "orcamento.editar");
  const e = await obterEstudo(a, id);
  if (d.revisao != null && e.revisao !== d.revisao) throw new Error("A planta foi atualizada. Reabra o estudo e confira o orçamento.");
  const conferido = await calcular(a, e);
  if (conferido.linhas.some((l) => l.unitario == null || l.unitario <= 0 || l.unidadeDiferente)) {
    throw new ErroDeRegra("Vincule uma composição com preço e unidade compatível a cada serviço antes de gerar o orçamento.");
  }
  // 1. Obra: a do estudo, a escolhida ou uma nova "Em estudo".
  let obraId = e.obraId;
  if (!obraId) {
    if (d.obraId && uuid(d.obraId)) obraId = d.obraId;
    else {
      exigir(a, "obra.criar");
      obraId = await criarObra(a, { codigo: await proximoCodigoObra(a), nome: e.nome, tipo: TIPO_OBRA_DO_ESTUDO[e.tipo], formaExecucao: "contratada" });
    }
    await comContexto(ctx(a), (c) => c.query("update estudo_planta set obra_id = $2 where id = $1", [id, obraId]));
  }
  // 2. Orçamento: o rascunho do estudo; se aprovado, uma nova versão (proposta de revisão); senão, um novo.
  let orcId = e.orcamentoId;
  let nova = false;
  let anterior: string | null = null;
  if (orcId) {
    const o = await comContexto(ctx(a), async (c) => (await c.query("select situacao, obra_id, numero from orcamento where id = $1", [orcId])).rows[0]);
    if (o.situacao !== "rascunho") {
      const aberto = await comContexto(ctx(a), async (c) => (await c.query(
        "select id from orcamento where obra_id = $1 and numero = $2 and situacao = 'rascunho' order by versao desc limit 1", [o.obra_id, o.numero])).rows[0]?.id as string | undefined);
      anterior = orcId;
      if (o.situacao === "cancelado") orcId = null;
      else { orcId = aberto ?? (o.situacao === "aprovado" ? await novaVersao(a, orcId) : null); nova = !aberto && !!orcId; }
    }
  }
  if (!orcId) {
    orcId = await criarOrcamento(a, { obraId, nome: `Planta: ${e.nome}`.slice(0, 160), tabelaId: e.tabelaId, tipoObraBdi: TIPO_BDI_DO_ESTUDO[e.tipo] });
    anterior = null;
  }
  // Ao trocar de versão, os vínculos passam para os itens copiados (mesma etapa e mesma ordem).
  if (anterior && anterior !== orcId) await moverVinculos(a, e.id, anterior, orcId);

  const { linhas, lancamentos, precos } = await calcular(a, { ...e, orcamentoId: orcId });
  const vs = await vinculos(a, e.id, orcId);
  const acoes = planejar(linhas, vs);
  const porChave = new Map(vs.map((v) => [v.chave, v]));
  const linhaDe = new Map(linhas.map((l) => [l.chave, l]));
  const memoria = (l: Linha) => `Planta "${e.nome}": ${l.memorias.join("; ")}`.slice(0, 4000);
  const qtd = (v: number) => r2(v).toFixed(2).replace(".", ",");
  let criados = 0, atualizados = 0, removidos = 0;
  for (const ac of acoes) {
    const l = linhaDe.get(ac.chave);
    if (ac.tipo === "criar" && l && l.codigo) {
      const etapaId = await etapaPeloNome(a, orcId, l.etapa);
      const p = precos[l.codigo];
      const itemId = p.tipo === "insumo" && p.insumoId
        ? await adicionarInsumo(a, orcId, p.insumoId, { etapaId, quantidade: qtd(l.quantidade), memoria: memoria(l), tabelaId: p.tabelaId })
        : await adicionarComposicao(a, orcId, p.composicaoId, { etapaId, quantidade: qtd(l.quantidade), memoria: memoria(l), tabelaId: p.tabelaId });
      await comContexto(ctx(a), (c) => c.query(
        `insert into estudo_planta_item (orgao_id, estudo_id, orcamento_id, item_id, chave, codigo, quantidade_gerada) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (estudo_id, orcamento_id, chave) do update set item_id = excluded.item_id, quantidade_gerada = excluded.quantidade_gerada`,
        [a.orgaoId, e.id, orcId, itemId, l.chave, l.codigo, r2(l.quantidade)]));
      criados++;
    } else if ((ac.tipo === "atualizar" || ac.tipo === "manter") && l) {
      const v = porChave.get(ac.chave)!;
      await editarItem(a, orcId, v.item_id!, { quantidade: qtd(l.quantidade), memoria: memoria(l) });
      await comContexto(ctx(a), (c) => c.query("update estudo_planta_item set quantidade_gerada = $3 where estudo_id = $1 and orcamento_id = $2 and chave = $4", [e.id, orcId, r2(l.quantidade), l.chave]));
      if (ac.tipo === "atualizar") atualizados++;
    } else if (ac.tipo === "remover") {
      const v = porChave.get(ac.chave)!;
      await removerItem(a, orcId, v.item_id!);
      await comContexto(ctx(a), (c) => c.query("delete from estudo_planta_item where estudo_id = $1 and orcamento_id = $2 and chave = $3", [e.id, orcId, ac.chave]));
      removidos++;
    }
  }
  // Memória por elemento e fotografia da revisão.
  const total = totalDe(linhas);
  await comContexto(ctx(a), async (c) => {
    await c.query("delete from estudo_planta_lancamento where estudo_id = $1", [e.id]);
    for (const l of lancamentos) {
      const chave = `${l.etapa}|${l.codigo ?? `sem:${l.nome}`}`;
      await c.query(
        "insert into estudo_planta_lancamento (orgao_id, estudo_id, revisao, elemento_id, regra, chave, codigo, quantidade, memoria) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [a.orgaoId, e.id, e.revisao, l.elementoId, l.regra, chave, l.codigo, l.quantidade, l.memoria]);
    }
    await c.query(
      `insert into estudo_planta_revisao (orgao_id, estudo_id, revisao, geometria, total) values ($1,$2,$3,$4,$5)
       on conflict (estudo_id, revisao) do update set geometria = excluded.geometria, total = excluded.total`,
      [a.orgaoId, e.id, e.revisao, JSON.stringify(e.geometria), total]);
    await c.query("update estudo_planta set orcamento_id = $2, gerado_em = now(), gerado_na_revisao = $3 where id = $1", [e.id, orcId, e.revisao]);
  });
  return {
    orcamentoId: orcId, obraId, criados, atualizados, removidos, novaVersao: nova,
    conflitos: acoes.filter((x) => x.tipo === "conflito").length, precificar: acoes.filter((x) => x.tipo === "precificar").length,
  };
}

async function moverVinculos(a: Ator, estudoId: string, de: string, para: string) {
  await comContexto(ctx(a), async (c) => {
    await c.query(
      `insert into estudo_planta_item (orgao_id, estudo_id, orcamento_id, item_id, chave, codigo, quantidade_gerada)
       select v.orgao_id, v.estudo_id, $3, ni.id, v.chave, v.codigo, v.quantidade_gerada
         from estudo_planta_item v
         join orcamento_item oi on oi.id = v.item_id
         join orcamento_etapa oe on oe.id = oi.etapa_id
         join orcamento_etapa ne on ne.orcamento_id = $3 and ne.nome = oe.nome and ne.ordem = oe.ordem
         join orcamento_item ni on ni.etapa_id = ne.id and ni.ordem = oi.ordem and ni.codigo is not distinct from oi.codigo
        where v.estudo_id = $1 and v.orcamento_id = $2
       on conflict (estudo_id, orcamento_id, chave) do nothing`, [estudoId, de, para]);
  });
}

/** Revisões geradas, com o total de cada uma, para comparar. */
export async function revisoesDoEstudo(a: Ator, id: string) {
  await obterEstudo(a, id);
  return comContexto(ctx(a), async (c) => (await c.query(
    "select revisao, total::text, criado_em as \"criadoEm\" from estudo_planta_revisao where estudo_id = $1 order by revisao desc limit 30", [id])).rows as { revisao: number; total: string; criadoEm: Date }[]);
}

/** Estudo de origem de um item do orçamento e os elementos que o formam (para destacar na planta). */
export async function origemDoItem(a: Ator, itemId: string) {
  if (!uuid(itemId)) return null;
  return comContexto(ctx(a), async (c) => {
    const v = (await c.query("select estudo_id, chave from estudo_planta_item where item_id = $1 limit 1", [itemId])).rows[0];
    if (!v) return null;
    const els = (await c.query("select distinct elemento_id from estudo_planta_lancamento where estudo_id = $1 and chave = $2", [v.estudo_id, v.chave])).rows.map((r) => r.elemento_id as string);
    return { estudoId: v.estudo_id as string, elementos: els };
  });
}

/** Itens do orçamento que vieram de planta (para o selo "Da planta" e o link de volta). */
export async function itensDaPlanta(a: Ator, orcamentoId: string): Promise<Record<string, string>> {
  if (!uuid(orcamentoId)) return {};
  return comContexto(ctx(a), async (c) => {
    const r = await c.query("select item_id, estudo_id from estudo_planta_item where orcamento_id = $1 and item_id is not null", [orcamentoId]);
    return Object.fromEntries(r.rows.map((x) => [x.item_id, x.estudo_id]));
  });
}

export { CATALOGO };
