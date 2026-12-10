/**
 * Anexar planta: guarda o PDF de um estudo, a leitura feita pelo leitor geral (no navegador, como o IFC)
 * e aplica o resultado conferido ao desenho, com a mesma trava de revisão do salvamento normal.
 * Aplicar duas vezes o mesmo arquivo não duplica nada: os ids dos elementos vêm do hash do PDF.
 */
import { armazenamento, caminhoDoArquivo } from "../lib/armazenamento";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";
import { exigirEstudoVisivel, validarGeometria } from "./estudos-planta";
import { elementosDaLeitura, mesclarNaGeometria, type Decisoes, type ResumoAplicacao } from "./planta/leitura-pdf/converter";
import type { Leitura } from "./planta/leitura-pdf/reconhecer";
import type { Geometria } from "./planta/quantitativos";
import { CATALOGO, type TipoEstudo } from "./planta/catalogo";
import type { Levantamento } from "./planta/leitura-pdf/levantamento";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export const TAMANHO_DA_PARTE_PDF = 4 * 1024 * 1024;
export const LIMITE_PARTES_PDF = 10;
export const LIMITE_PDF = TAMANHO_DA_PARTE_PDF * LIMITE_PARTES_PDF;

export type LeituraDoArquivo = { folhas: Leitura[] };
import { ROTULO_SITUACAO_IMPORTACAO, type SituacaoImportacao } from "./plantas-importadas-rotulos";
export { ROTULO_SITUACAO_IMPORTACAO, type SituacaoImportacao };

export type Importacao = {
  id: string; arquivo: string; hash: string; tamanho: number; paginas: number; partes: number; versaoLeitor: string;
  situacao: SituacaoImportacao; decisoes: Decisoes & { folha?: number }; resumo: ResumoAplicacao | null;
  aplicadoNaRevisao: number | null; aplicadoEm: Date | null; aplicadoPor: string | null; criadoEm: Date; criadoPor: string | null;
  elementosAplicados: string[];
};

const COLUNAS = `p.id, p.arquivo, p.hash, p.tamanho::int as tamanho, p.paginas, p.partes, p.versao_leitor as "versaoLeitor", p.situacao, p.decisoes, p.resumo,
  p.aplicado_na_revisao as "aplicadoNaRevisao", p.aplicado_em as "aplicadoEm", ua.nome as "aplicadoPor", p.criado_em as "criadoEm", uc.nome as "criadoPor",
  p.elementos_aplicados as "elementosAplicados"`;
const JUNCOES = "left join usuario ua on ua.id = p.aplicado_por left join usuario uc on uc.id = p.criado_por";

/** A planta anexada segue o acesso do estudo: quem não alcança o estudo não lê nem altera o arquivo. */
async function exigirImportacaoVisivel(a: Ator, id: string): Promise<void> {
  if (!uuid(id)) throw new ErroDeRegra("Planta não encontrada.");
  const r = await comContexto(ctx(a), (c) => c.query("select estudo_id from planta_importada where id = $1", [id]));
  if (!r.rows[0]) throw new ErroDeRegra("Planta não encontrada.");
  try {
    await exigirEstudoVisivel(a, r.rows[0].estudo_id);
  } catch (e) {
    if (e instanceof ErroDeRegra) throw new ErroDeRegra("Planta não encontrada.");
    throw e;
  }
}

export async function listarImportacoes(a: Ator, estudoId: string): Promise<Importacao[]> {
  exigir(a, "orcamento.ver");
  if (!uuid(estudoId)) return [];
  await exigirEstudoVisivel(a, estudoId);
  return comContexto(ctx(a), async (c) => (await c.query(`select ${COLUNAS} from planta_importada p ${JUNCOES} where p.estudo_id = $1 order by p.criado_em desc limit 50`, [estudoId])).rows);
}

export async function obterImportacao(a: Ator, id: string): Promise<Importacao & { estudoId: string; leitura: LeituraDoArquivo }> {
  exigir(a, "orcamento.ver");
  await exigirImportacaoVisivel(a, id);
  const r = await comContexto(ctx(a), (c) => c.query(`select ${COLUNAS}, p.estudo_id as "estudoId", p.leitura from planta_importada p ${JUNCOES} where p.id = $1`, [id]));
  if (!r.rows[0]) throw new ErroDeRegra("Planta não encontrada.");
  return r.rows[0];
}

// ------------------------------------------------------------------ validação da leitura vinda do navegador
const num = (v: unknown, min = -1e5, max = 1e5) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const pto = (p: unknown) => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]);
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const lista = <T>(v: unknown, max: number, nome: string): T[] => {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > max) throw new ErroDeRegra(`Leitura inválida (${nome}).`);
  return v as T[];
};
const ID = /^[a-z]\d{1,4}$/;
const SITUACOES = new Set(["executar", "existente", "remover", "substituir"]);
const sit = (v: unknown) => (typeof v === "string" && SITUACOES.has(v) ? (v as "executar") : undefined);
const opc = <T>(ok: boolean, v: T) => (ok ? v : undefined);
const ETQ = /^[A-Z]{1,3}(?:-?\d{1,3})?$/;

/** Levantamento (áreas, traçados, símbolos) vindo do navegador: estrutura e limites. */
function validarLevantamento(v: unknown): Levantamento | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Levantamento;
  const pts = (ps: unknown, max: number) => { const l = lista<[number, number]>(ps, max, "pontos"); if (!l.every(pto)) throw new ErroDeRegra("Leitura inválida (levantamento)."); return l; };
  const etq = (e: unknown) => (typeof e === "string" && ETQ.test(e) ? e : undefined);
  return {
    areas: lista<Levantamento["areas"][number]>(x.areas, 2000, "áreas").map((a) => {
      if (!ID.test(a.id) || !num(a.area, 0, 1e7)) throw new ErroDeRegra("Leitura inválida (área).");
      return { id: a.id, nome: txt(a.nome, 80) || "Área", etiqueta: etq(a.etiqueta), descricao: txt(a.descricao, 160) || undefined, area: a.area, perimetro: num(a.perimetro, 0, 1e6) ? a.perimetro : 0,
        contorno: pts(a.contorno, 2000), dentro: opc(typeof a.dentro === "string" && ID.test(a.dentro), a.dentro), contem: lista<string>(a.contem, 500, "áreas").filter((i) => typeof i === "string" && ID.test(i)),
        liquida: num(a.liquida, -1e7, 1e7) ? a.liquida : a.area, cor: opc(typeof a.cor === "string" && /^#[0-9a-f]{6}$/i.test(a.cor), a.cor),
        tracos: lista<number>(a.tracos, 50, "traços").filter((t) => num(t, 0, 1e7)), textoIds: lista<number>(a.textoIds, 20, "textos").filter((t) => num(t, 0, 1e7)) };
    }),
    trechos: lista<Levantamento["trechos"][number]>(x.trechos, 3000, "traçados").map((t) => {
      if (!ID.test(t.id) || !num(t.comprimento, 0, 1e6)) throw new ErroDeRegra("Leitura inválida (traçado).");
      return { id: t.id, nome: txt(t.nome, 80) || "Traçado", etiqueta: etq(t.etiqueta), descricao: txt(t.descricao, 160) || undefined, dn: opc(num(t.dn, 10, 5000), t.dn),
        pontos: pts(t.pontos, 2000), comprimento: t.comprimento, partes: lista<number>(t.partes, 2000, "partes").filter((n) => num(n, 0, 1e6)),
        de: opc(typeof t.de === "string" && ID.test(t.de), t.de), ate: opc(typeof t.ate === "string" && ID.test(t.ate), t.ate),
        declividade: opc(num(t.declividade, -1, 1), t.declividade), declarado: opc(num(t.declarado, 0, 1e6), t.declarado), cor: opc(typeof t.cor === "string" && /^#[0-9a-f]{6}$/i.test(t.cor), t.cor),
        espessura: num(t.espessura, 0, 10) ? t.espessura : 0, tracos: lista<number>(t.tracos, 400, "traços").filter((n) => num(n, 0, 1e7)), textoId: opc(num(t.textoId, 0, 1e7), t.textoId) };
    }),
    simbolos: lista<Levantamento["simbolos"][number]>(x.simbolos, 5000, "símbolos").map((m) => {
      if (!ID.test(m.id) || !pto(m.centro) || !["circulo", "quadrado", "retangulo"].includes(m.forma)) throw new ErroDeRegra("Leitura inválida (símbolo).");
      return { id: m.id, forma: m.forma, marca: opc(["x", "ponto", "cruz"].includes(m.marca as string), m.marca), nomeForma: txt(m.nomeForma, 40), etiqueta: etq(m.etiqueta), descricao: txt(m.descricao, 160) || undefined,
        situacao: sit(m.situacao), potencia: opc(num(m.potencia, 0, 1e6), m.potencia), nivel: opc(num(m.nivel, -1e4, 1e4), m.nivel), profundidade: opc(num(m.profundidade, -100, 100), m.profundidade),
        pendente: txt(m.pendente, 400) || undefined, centro: m.centro, largura: num(m.largura, 0, 100) ? m.largura : 0, altura: num(m.altura, 0, 100) ? m.altura : 0,
        vista: txt(m.vista, 80) || undefined, tracos: lista<number>(m.tracos, 50, "traços").filter((n) => num(n, 0, 1e7)), textoId: opc(num(m.textoId, 0, 1e7), m.textoId), origemDescricao: txt(m.origemDescricao, 400) || undefined };
    }),
    camadas: lista<Levantamento["camadas"][number]>(x.camadas, 50, "camadas").filter((c) => num(c.espessura, 0, 5) && num(c.area, 0, 1e7) && num(c.volume, 0, 1e8))
      .map((c) => ({ nome: txt(c.nome, 60), espessura: c.espessura, area: c.area, volume: c.volume, areaId: txt(c.areaId, 6), frase: txt(c.frase, 300) })),
    vistas: lista<string>(x.vistas, 50, "vistas").map((t) => txt(t, 80)),
    resumo: lista<Levantamento["resumo"][number]>(x.resumo, 2000, "resumo").filter((r) => num(r.quantidade, -1e9, 1e9))
      .map((r) => ({ grupo: txt(r.grupo, 40), descricao: txt(r.descricao, 200), quantidade: r.quantidade, unidade: (["m²", "m", "m³", "un", "W", "%"].includes(r.unidade) ? r.unidade : "un") as "un", criterio: txt(r.criterio, 400), ids: lista<string>(r.ids, 2000, "ids").filter((i) => typeof i === "string" && ID.test(i)) })),
    pendencias: lista(x.pendencias, 200, "pendências"), avisos: lista<string>(x.avisos, 200, "avisos").map((t) => txt(t, 600)), tracosUsados: [], textosUsados: [],
  };
}

/** Confere a estrutura da leitura (feita no navegador) antes de guardar. Medidas fora do razoável são recusadas. */
export function validarLeitura(v: unknown): LeituraDoArquivo {
  const folhas = lista<Leitura>((v as LeituraDoArquivo)?.folhas, 500, "folhas");
  if (!folhas.length) throw new ErroDeRegra("Leitura inválida (nenhuma folha).");
  return {
    folhas: folhas.map((f) => {
      if (!f || typeof f !== "object" || !f.folha || !num(f.folha.numero, 1, 500)) throw new ErroDeRegra("Leitura inválida (folha).");
      const paredes = lista<Leitura["paredes"][number]>(f.paredes, 3000, "paredes").map((p) => {
        if (!ID.test(p.id) || !pto(p.a) || !pto(p.b) || !num(p.espessura, 0.01, 2)) throw new ErroDeRegra("Leitura inválida (parede).");
        return {
          id: p.id, a: p.a, b: p.b, espessura: p.espessura, tracos: lista<number>(p.tracos, 400, "traços").filter((x) => num(x, 0, 1e7)), nome: txt(p.nome, 80) || "Parede",
          situacao: sit(p.situacao), convencao: txt(p.convencao, 200) || undefined, altura: opc(num(p.altura, 0.5, 20), p.altura), fonteAltura: txt(p.fonteAltura, 200) || undefined, material: p.material === "drywall" || p.material === "bloco" ? p.material : undefined, fonteMaterial: txt(p.fonteMaterial, 200) || undefined, tracoSimples: p.tracoSimples === true || undefined,
        };
      });
      const idsParedes = new Set(paredes.map((p) => p.id));
      const aberturas = lista<Leitura["aberturas"][number]>(f.aberturas, 3000, "aberturas").map((o) => {
        if (!ID.test(o.id) || (o.tipo !== "porta" && o.tipo !== "janela") || !idsParedes.has(o.paredeId) || !num(o.posicao, 0, 1e4) || !num(o.largura, 0.2, 10) || !pto(o.centro)) throw new ErroDeRegra("Leitura inválida (abertura).");
        return {
          id: o.id, tipo: o.tipo, paredeId: o.paredeId, posicao: o.posicao, largura: o.largura, centro: o.centro, nome: txt(o.nome, 80) || undefined,
          lado: o.lado === "direita" ? "direita" as const : o.lado === "esquerda" ? "esquerda" as const : undefined,
          sentido: o.sentido === "B" ? "B" as const : o.sentido === "A" ? "A" as const : undefined,
          tracos: lista<number>(o.tracos, 100, "traços").filter((x) => num(x, 0, 1e7)),
          etiqueta: typeof o.etiqueta === "string" && ETQ.test(o.etiqueta) ? o.etiqueta : undefined, altura: opc(num(o.altura, 0.2, 6), o.altura), peitoril: opc(num(o.peitoril, 0, 5), o.peitoril),
          fonte: txt(o.fonte, 300) || undefined, situacao: sit(o.situacao),
        };
      });
      const ambientes = lista<Leitura["ambientes"][number]>(f.ambientes, 2000, "ambientes").map((r) => {
        const contorno = lista<[number, number]>(r.contorno, 500, "contorno");
        if (!ID.test(r.id) || contorno.length < 3 || !contorno.every(pto) || !num(r.area, 0, 1e6)) throw new ErroDeRegra("Leitura inválida (ambiente).");
        return { ...r, nome: txt(r.nome, 80) || "Ambiente", uso: txt(r.uso, 20), externo: !!r.externo, contorno, textoIds: lista<number>(r.textoIds, 20, "textos"), hachura: !!r.hachura };
      });
      const pecas = lista<Leitura["pecas"][number]>(f.pecas, 3000, "peças").map((x) => {
        if (!ID.test(x.id) || !pto(x.centro)) throw new ErroDeRegra("Leitura inválida (peça).");
        return { ...x, descricao: txt(x.descricao, 80), tracos: lista<number>(x.tracos, 100, "traços") };
      });
      return {
        ...f, paredes, aberturas, ambientes, pecas,
        cotas: lista(f.cotas, 2000, "cotas"), avisos: lista<string>(f.avisos, 200, "avisos").map((s) => txt(s, 600)), notas: lista<string>(f.notas, 400, "notas").map((s) => txt(s, 400)),
        naoUsados: lista<number>(f.naoUsados, 200000, "traços"), pendencias: lista(f.pendencias, 200, "pendências"),
        levantamento: validarLevantamento(f.levantamento), semParedes: f.semParedes === true || undefined, semPlanta: f.semPlanta === true || undefined,
        ajustes: validarAjustes(f.ajustes),
        legenda: f.legenda && typeof f.legenda === "object" ? {
          convencoes: lista<NonNullable<Leitura["legenda"]>["convencoes"][number]>(f.legenda.convencoes, 50, "convenções").map((c) => ({ padrao: (c.padrao && typeof c.padrao === "object" ? c.padrao : {}), significado: txt(c.significado, 200), situacao: sit(c.situacao), frase: txt(c.frase, 300) })),
          alturaParedes: f.legenda.alturaParedes && num(f.legenda.alturaParedes.valor, 0.5, 20) ? { valor: f.legenda.alturaParedes.valor, frase: txt(f.legenda.alturaParedes.frase, 300) } : undefined,
          alturaDivisorias: f.legenda.alturaDivisorias && num(f.legenda.alturaDivisorias.valor, 0.5, 20) ? { valor: f.legenda.alturaDivisorias.valor, frase: txt(f.legenda.alturaDivisorias.frase, 300) } : undefined,
          materialParedes: f.legenda.materialParedes && (f.legenda.materialParedes.valor === "drywall" || f.legenda.materialParedes.valor === "bloco") ? { valor: f.legenda.materialParedes.valor, frase: txt(f.legenda.materialParedes.frase, 300) } : undefined,
          terreno: f.legenda.terreno && num(f.legenda.terreno.cota, -1e4, 1e4) ? { cota: f.legenda.terreno.cota, frase: txt(f.legenda.terreno.frase, 300) } : undefined,
          ausencias: lista<string>(f.legenda.ausencias, 50, "frases").map((t) => txt(t, 400)),
          camadas: lista<NonNullable<Leitura["legenda"]>["camadas"][number]>(f.legenda.camadas, 50, "camadas").filter((c) => num(c.espessura, 0, 5)).map((c) => ({ nome: txt(c.nome, 60), espessura: c.espessura, frase: txt(c.frase, 300) })),
          frases: lista<string>(f.legenda.frases, 200, "frases").map((t) => txt(t, 400)),
          etiquetas: Object.fromEntries(Object.entries(f.legenda.etiquetas ?? {}).slice(0, 500).filter(([k]) => ETQ.test(k)).map(([k, e]) => [k, { descricao: txt(e?.descricao, 160) || undefined, situacao: sit(e?.situacao) }])),
        } : undefined,
      } as Leitura;
    }),
  };
}

function decisoesValidas(d: unknown, folhas: number): Decisoes & { folha: number } {
  const x = (d ?? {}) as Decisoes & { folha?: number };
  const folha = Number.isInteger(x.folha) && x.folha! >= 0 && x.folha! < folhas ? x.folha! : 0;
  return {
    folha,
    excluir: lista<string>(x.excluir, 10000, "exclusões").filter((s) => typeof s === "string" && ID.test(s)),
    alturaParedes: num(x.alturaParedes, 2, 12) ? Math.round(x.alturaParedes! * 100) / 100 : undefined,
    materialParedes: x.materialParedes === "drywall" ? "drywall" : x.materialParedes === "bloco" ? "bloco" : undefined,
    pavimentoId: typeof x.pavimentoId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(x.pavimentoId) ? x.pavimentoId : undefined,
    situacao: x.situacao === "existente" ? "existente" : undefined,
    mapa: x.mapa && typeof x.mapa === "object"
      ? Object.fromEntries(Object.entries(x.mapa).slice(0, 5000).filter(([k, v]) => ID.test(k) && typeof v === "string" && (v === "" || CATALOGO.some((i) => i.id === v && !i.automatico))))
      : undefined,
  };
}

// ------------------------------------------------------------------ registro, arquivo e aplicação
export type DadosImportacao = { arquivo: string; hash: string; tamanho: number; paginas: number; leitura: unknown };

/** Registra o PDF anexado. Se o mesmo arquivo já entrou neste estudo, devolve o registro existente. */
export async function registrarImportacao(a: Ator, estudoId: string, d: DadosImportacao): Promise<{ id: string; jaExistia: boolean }> {
  exigir(a, "orcamento.editar");
  if (!uuid(estudoId)) throw new ErroDeRegra("Estudo não encontrado.");
  const arquivo = txt(d.arquivo, 200).trim();
  if (!arquivo || !/\.pdf$/i.test(arquivo)) throw new ErroDeRegra("Anexe um arquivo PDF.");
  const hash = String(d.hash ?? "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new ErroDeRegra("Arquivo inválido.");
  if (!num(d.tamanho, 1, LIMITE_PDF)) throw new ErroDeRegra(`O PDF passa de ${LIMITE_PDF / 1024 / 1024} MB.`);
  if (!num(d.paginas, 1, 500) || !Number.isInteger(d.paginas)) throw new ErroDeRegra("O PDF precisa ter de 1 a 500 folhas.");
  const leitura = validarLeitura(d.leitura);
  await exigirEstudoVisivel(a, estudoId);
  return comContexto(ctx(a), async (c) => {
    if (!(await c.query("select 1 from estudo_planta where id = $1", [estudoId])).rowCount) throw new ErroDeRegra("Estudo não encontrado.");
    const ja = await c.query("select id from planta_importada where estudo_id = $1 and hash = $2", [estudoId, hash]);
    if (ja.rowCount) return { id: ja.rows[0].id as string, jaExistia: true };
    const r = await c.query(
      `insert into planta_importada (orgao_id, estudo_id, arquivo, hash, tamanho, paginas, versao_leitor, leitura)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [a.orgaoId, estudoId, arquivo, hash, Math.round(d.tamanho), d.paginas, txt(leitura.folhas[0]?.versao, 20) || "?", JSON.stringify(leitura)]);
    return { id: r.rows[0].id as string, jaExistia: false };
  });
}

const caminhoDaParte = (orgaoId: string, id: string, parte: number) => caminhoDoArquivo(orgaoId, "plantas", id, `original-${parte}.pdf`);
export const pdfGuardavel = () => armazenamento() != null;

/** Guarda uma parte do PDF original (até 4 MB). A última parte registra o total. */
export async function guardarParteDoPdf(a: Ator, id: string, parte: number, total: number, bytes: Buffer) {
  exigir(a, "orcamento.editar");
  const arm = armazenamento();
  if (!arm) throw new ErroDeRegra("Armazenamento de arquivos não configurado.");
  if (!uuid(id) || !Number.isInteger(parte) || !Number.isInteger(total) || total < 1 || total > LIMITE_PARTES_PDF || parte < 0 || parte >= total) throw new ErroDeRegra("Arquivo inválido.");
  if (!bytes.length || bytes.length > TAMANHO_DA_PARTE_PDF) throw new ErroDeRegra("Arquivo inválido.");
  if (parte === 0 && bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ErroDeRegra("O arquivo não é um PDF.");
  await exigirImportacaoVisivel(a, id);
  const existe = await comContexto(ctx(a), (c) => c.query("select partes from planta_importada where id = $1", [id]));
  if (!existe.rows[0]) throw new ErroDeRegra("Planta não encontrada.");
  await arm.guardar(caminhoDaParte(a.orgaoId, id, parte), bytes, "application/pdf");
  if (parte === total - 1) await comContexto(ctx(a), (c) => c.query("update planta_importada set partes = $2 where id = $1", [id, total]));
}

/** Uma parte do PDF original, para a mesa de conferência (quem vê o orçamento vê a planta). */
export async function lerParteDoPdf(a: Ator, id: string, parte: number): Promise<Buffer | null> {
  exigir(a, "orcamento.ver");
  if (!uuid(id) || !Number.isInteger(parte) || parte < 0 || parte >= LIMITE_PARTES_PDF) return null;
  try {
    await exigirImportacaoVisivel(a, id);
  } catch (e) {
    if (e instanceof ErroDeRegra) return null;
    throw e;
  }
  const r = await comContexto(ctx(a), (c) => c.query("select partes from planta_importada where id = $1", [id]));
  if (!r.rows[0] || parte >= r.rows[0].partes) return null;
  return (await armazenamento()?.ler(caminhoDaParte(a.orgaoId, id, parte))) ?? null;
}

/** Troca a leitura (por exemplo, depois de calibrar por dois pontos), enquanto nada foi aplicado. */
export async function substituirLeitura(a: Ator, id: string, leitura: unknown) {
  exigir(a, "orcamento.editar");
  if (!uuid(id)) throw new ErroDeRegra("Planta não encontrada.");
  const l = validarLeitura(leitura);
  await exigirImportacaoVisivel(a, id);
  await comContexto(ctx(a), async (c) => {
    const r = await c.query("update planta_importada set leitura = $2 where id = $1 and cardinality(elementos_aplicados) = 0 returning id", [id, JSON.stringify(l)]);
    if (!r.rowCount) throw new ErroDeRegra("Esta planta já foi aplicada. Para calibrar de novo, apague os elementos importados e anexe outra vez.");
  });
}

/** Guarda as decisões da conferência sem aplicar (para retomar depois). */
export async function guardarDecisoes(a: Ator, id: string, decisoes: unknown) {
  exigir(a, "orcamento.editar");
  const imp = await obterImportacao(a, id);
  const d = decisoesValidas(decisoes, imp.leitura.folhas.length);
  await comContexto(ctx(a), (c) => c.query("update planta_importada set decisoes = $2 where id = $1", [id, JSON.stringify(d)]));
}

/**
 * Aplica a folha escolhida ao desenho do estudo. Usa a revisão do desenho como trava (como salvarGeometria):
 * se o desenho mudou em outra janela, recusa. Repetir a aplicação devolve 0 novos e preserva as edições.
 */
export async function aplicarImportacao(a: Ator, id: string, d: { revisao: number; decisoes?: unknown }): Promise<{ revisao: number; resumo: ResumoAplicacao; geometria: Geometria }> {
  exigir(a, "orcamento.editar");
  await exigirImportacaoVisivel(a, id);
  return comContexto(ctx(a), async (c) => {
    const imp = (await c.query("select estudo_id, hash, leitura, decisoes, elementos_aplicados from planta_importada where id = $1 for update", [id])).rows[0];
    if (!imp) throw new ErroDeRegra("Planta não encontrada.");
    const leitura = imp.leitura as LeituraDoArquivo;
    const decisoes = decisoesValidas(d.decisoes ?? imp.decisoes, leitura.folhas.length);
    const folha = leitura.folhas[decisoes.folha];
    const est = (await c.query("select geometria, revisao, tipo from estudo_planta where id = $1 for update", [imp.estudo_id])).rows[0];
    if (!est) throw new ErroDeRegra("Estudo não encontrado.");
    decisoes.tipo = est.tipo as TipoEstudo;
    if (est.revisao !== d.revisao) throw new ErroDeRegra("O desenho foi alterado em outra janela. Recarregue a página para aplicar a planta.");
    const geo = est.geometria as Geometria;
    if (decisoes.pavimentoId && decisoes.pavimentoId !== "terreo" && !(geo.pavimentos ?? []).some((p) => p.id === decisoes.pavimentoId)) throw new ErroDeRegra("Pavimento não encontrado.");
    const { elementos } = elementosDaLeitura(folha, imp.hash, decisoes);
    if (!elementos.length) throw new ErroDeRegra("Nada desta folha tem item no catálogo deste tipo de obra. O PDF fica anexado para consulta; escolha os itens no levantamento ou desenhe no modo construção.");
    const { geometria, resumo } = mesclarNaGeometria(geo, elementos, imp.elementos_aplicados ?? []);
    const valida = validarGeometria(geometria);
    let revisao = est.revisao as number;
    if (resumo.novos > 0) {
      const r = await c.query("update estudo_planta set geometria = $2, revisao = revisao + 1 where id = $1 returning revisao", [imp.estudo_id, JSON.stringify(valida)]);
      revisao = r.rows[0].revisao;
    }
    const aplicados = [...new Set([...(imp.elementos_aplicados ?? []), ...elementos.filter((e) => valida.elementos.some((x) => x.id === e.id)).map((e) => e.id)])];
    const parcial = decisoes.excluir!.length > 0 || leitura.folhas.length > 1;
    await c.query(
      `update planta_importada set situacao = $2, decisoes = $3, resumo = $4, elementos_aplicados = $5,
         aplicado_na_revisao = case when $6 then $7 else aplicado_na_revisao end,
         aplicado_por = case when $6 then ctx_usuario() else aplicado_por end,
         aplicado_em = case when $6 then now() else aplicado_em end
       where id = $1`,
      [id, parcial ? "parcialmente_aplicado" : "aplicado", JSON.stringify(decisoes), JSON.stringify(resumo), aplicados, resumo.novos > 0, revisao]);
    return { revisao, resumo, geometria: valida };
  });
}

/** Importação de onde veio um elemento (pelo prefixo do id), para "Ver origem". */
export async function importacaoDoPrefixo(a: Ator, estudoId: string, prefixo: string): Promise<string | null> {
  exigir(a, "orcamento.ver");
  if (!uuid(estudoId) || !/^p[0-9a-f]{7}$/.test(prefixo)) return null;
  await exigirEstudoVisivel(a, estudoId);
  const r = await comContexto(ctx(a), (c) => c.query("select id from planta_importada where estudo_id = $1 and hash like $2 limit 1", [estudoId, `${prefixo.slice(1)}%`]));
  return (r.rows[0]?.id as string) ?? null;
}

/** Ajustes da conferência (escala por dois pontos e linhas que fecham ambientes), em coordenadas da folha. */
function validarAjustes(a: unknown): Leitura["ajustes"] {
  if (!a || typeof a !== "object") return undefined;
  const x = a as { ptPorMetro?: unknown; limites?: unknown };
  const ok = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6;
  const ponto = (q: unknown): q is [number, number] => Array.isArray(q) && q.length === 2 && ok(q[0]) && ok(q[1]);
  const ptPorMetro = ok(x.ptPorMetro) && (x.ptPorMetro as number) > 0.01 ? (x.ptPorMetro as number) : undefined;
  const limites = Array.isArray(x.limites) ? x.limites.slice(0, 50).filter((l): l is [[number, number], [number, number]] => Array.isArray(l) && l.length === 2 && ponto(l[0]) && ponto(l[1])) : [];
  if (!ptPorMetro && !limites.length) return undefined;
  return { ...(ptPorMetro ? { ptPorMetro } : {}), ...(limites.length ? { limites } : {}) };
}
