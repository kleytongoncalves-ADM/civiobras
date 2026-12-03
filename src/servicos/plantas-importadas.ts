/**
 * Anexar planta: guarda o PDF de um estudo, a leitura feita pelo leitor geral (no navegador, como o IFC)
 * e aplica o resultado conferido ao desenho, com a mesma trava de revisão do salvamento normal.
 * Aplicar duas vezes o mesmo arquivo não duplica nada: os ids dos elementos vêm do hash do PDF.
 */
import { armazenamento, caminhoDoArquivo } from "../lib/armazenamento";
import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import type { Ator } from "./obras";
import { exigir } from "./permissoes";
import { validarGeometria } from "./estudos-planta";
import { elementosDaLeitura, mesclarNaGeometria, type Decisoes, type ResumoAplicacao } from "./planta/leitura-pdf/converter";
import type { Leitura } from "./planta/leitura-pdf/reconhecer";
import type { Geometria } from "./planta/quantitativos";
import { plantaAplicavel } from "./plantas-importadas-rotulos";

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

export async function listarImportacoes(a: Ator, estudoId: string): Promise<Importacao[]> {
  exigir(a, "orcamento.ver");
  if (!uuid(estudoId)) return [];
  return comContexto(ctx(a), async (c) => (await c.query(`select ${COLUNAS} from planta_importada p ${JUNCOES} where p.estudo_id = $1 order by p.criado_em desc limit 50`, [estudoId])).rows);
}

export async function obterImportacao(a: Ator, id: string): Promise<Importacao & { estudoId: string; leitura: LeituraDoArquivo }> {
  exigir(a, "orcamento.ver");
  if (!uuid(id)) throw new ErroDeRegra("Planta não encontrada.");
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

/** Confere a estrutura da leitura (feita no navegador) antes de guardar. Medidas fora do razoável são recusadas. */
export function validarLeitura(v: unknown): LeituraDoArquivo {
  const folhas = lista<Leitura>((v as LeituraDoArquivo)?.folhas, 500, "folhas");
  if (!folhas.length) throw new ErroDeRegra("Leitura inválida (nenhuma folha).");
  return {
    folhas: folhas.map((f) => {
      if (!f || typeof f !== "object" || !f.folha || !num(f.folha.numero, 1, 500)) throw new ErroDeRegra("Leitura inválida (folha).");
      const paredes = lista<Leitura["paredes"][number]>(f.paredes, 3000, "paredes").map((p) => {
        if (!ID.test(p.id) || !pto(p.a) || !pto(p.b) || !num(p.espessura, 0.01, 2)) throw new ErroDeRegra("Leitura inválida (parede).");
        return { id: p.id, a: p.a, b: p.b, espessura: p.espessura, tracos: lista<number>(p.tracos, 400, "traços").filter((x) => num(x, 0, 1e7)), nome: txt(p.nome, 80) || "Parede" };
      });
      const idsParedes = new Set(paredes.map((p) => p.id));
      const aberturas = lista<Leitura["aberturas"][number]>(f.aberturas, 3000, "aberturas").map((o) => {
        if (!ID.test(o.id) || (o.tipo !== "porta" && o.tipo !== "janela") || !idsParedes.has(o.paredeId) || !num(o.posicao, 0, 1e4) || !num(o.largura, 0.2, 10) || !pto(o.centro)) throw new ErroDeRegra("Leitura inválida (abertura).");
        return {
          id: o.id, tipo: o.tipo, paredeId: o.paredeId, posicao: o.posicao, largura: o.largura, centro: o.centro, nome: txt(o.nome, 80) || undefined,
          lado: o.lado === "direita" ? "direita" as const : o.lado === "esquerda" ? "esquerda" as const : undefined,
          sentido: o.sentido === "B" ? "B" as const : o.sentido === "A" ? "A" as const : undefined,
          tracos: lista<number>(o.tracos, 100, "traços").filter((x) => num(x, 0, 1e7)),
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
  const existe = await comContexto(ctx(a), (c) => c.query("select partes from planta_importada where id = $1", [id]));
  if (!existe.rows[0]) throw new ErroDeRegra("Planta não encontrada.");
  await arm.guardar(caminhoDaParte(a.orgaoId, id, parte), bytes, "application/pdf");
  if (parte === total - 1) await comContexto(ctx(a), (c) => c.query("update planta_importada set partes = $2 where id = $1", [id, total]));
}

/** Uma parte do PDF original, para a mesa de conferência (quem vê o orçamento vê a planta). */
export async function lerParteDoPdf(a: Ator, id: string, parte: number): Promise<Buffer | null> {
  exigir(a, "orcamento.ver");
  if (!uuid(id) || !Number.isInteger(parte) || parte < 0 || parte >= LIMITE_PARTES_PDF) return null;
  const r = await comContexto(ctx(a), (c) => c.query("select partes from planta_importada where id = $1", [id]));
  if (!r.rows[0] || parte >= r.rows[0].partes) return null;
  return (await armazenamento()?.ler(caminhoDaParte(a.orgaoId, id, parte))) ?? null;
}

/** Troca a leitura (por exemplo, depois de calibrar por dois pontos), enquanto nada foi aplicado. */
export async function substituirLeitura(a: Ator, id: string, leitura: unknown) {
  exigir(a, "orcamento.editar");
  if (!uuid(id)) throw new ErroDeRegra("Planta não encontrada.");
  const l = validarLeitura(leitura);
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
  if (!uuid(id)) throw new ErroDeRegra("Planta não encontrada.");
  return comContexto(ctx(a), async (c) => {
    const imp = (await c.query("select estudo_id, hash, leitura, decisoes, elementos_aplicados from planta_importada where id = $1 for update", [id])).rows[0];
    if (!imp) throw new ErroDeRegra("Planta não encontrada.");
    const leitura = imp.leitura as LeituraDoArquivo;
    const decisoes = decisoesValidas(d.decisoes ?? imp.decisoes, leitura.folhas.length);
    const folha = leitura.folhas[decisoes.folha];
    if (!folha.paredes.length && !folha.ambientes.length) throw new ErroDeRegra("Esta folha não tem paredes nem ambientes reconhecidos para aplicar.");
    const est = (await c.query("select geometria, revisao, tipo from estudo_planta where id = $1 for update", [imp.estudo_id])).rows[0];
    if (!est) throw new ErroDeRegra("Estudo não encontrado.");
    if (!plantaAplicavel(est.tipo)) throw new ErroDeRegra("O leitor reconhece plantas de edificação. Neste tipo de obra o PDF fica anexado para consulta e as medidas são lançadas no modo construção.");
    if (est.revisao !== d.revisao) throw new ErroDeRegra("O desenho foi alterado em outra janela. Recarregue a página para aplicar a planta.");
    const geo = est.geometria as Geometria;
    if (decisoes.pavimentoId && decisoes.pavimentoId !== "terreo" && !(geo.pavimentos ?? []).some((p) => p.id === decisoes.pavimentoId)) throw new ErroDeRegra("Pavimento não encontrado.");
    const { elementos } = elementosDaLeitura(folha, imp.hash, decisoes);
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
  const r = await comContexto(ctx(a), (c) => c.query("select id from planta_importada where estudo_id = $1 and hash like $2 limit 1", [estudoId, `${prefixo.slice(1)}%`]));
  return (r.rows[0]?.id as string) ?? null;
}
