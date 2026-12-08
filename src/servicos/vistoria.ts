/**
 * Vistoria da obra concluída, na aba Qualidade.
 *
 * A) O inspetor abre a vistoria sobre a planta da obra, dividida em grade, e marca os quadros com problema:
 *    cada ponto tem descrição e foto e abre uma não conformidade.
 * B) Com a vistoria concluída, quem corrige (o engenheiro da contratada) responde ponto a ponto: causa,
 *    solução e planta anexada.
 * C) Com A e B prontos, o relatório comparativo sai dos próprios registros, lado a lado.
 *
 * O fluxo é reto: em andamento → concluída → respondida. As permissões são as da Qualidade: registra quem
 * abre não conformidade, responde quem registra a correção, retira ponto quem cancela não conformidade.
 */
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { armazenamento, caminhoDoArquivo, extensaoDoMime, type Armazenamento } from "../lib/armazenamento";
import { tipoDaImagem } from "../lib/assinatura-arquivo";
import { comContexto, ErroDeRegra } from "../lib/db";
import { COLUNAS_FOTO, ctxCampo, dataValida, exigirVer, hoje, lerGuardado, limpo, obraNoAcesso, uuid, type FotoResumo, type ObraCampo } from "./campo";
import { conferirArquivo } from "./documentos";
import type { Ator } from "./obras";
import { exigir, pode } from "./permissoes";
import { amostrarPercurso } from "./planta/geometria";
import { geometriaDoPavimento, pavimentosDe, trechosDe, type Geometria } from "./planta/quantitativos";
import { abrirNcDaVistoria, PRAZO_PADRAO, type Gravidade, type SituacaoNc } from "./qualidade";
import { validarReuniao } from "./reuniao-selecao";
import { GRADE, rotuloDoQuadro } from "./vistoria-grade";

export type SituacaoVistoria = "em_andamento" | "concluida" | "respondida";
export const ROTULO_SITUACAO_VISTORIA: Record<SituacaoVistoria, string> = {
  em_andamento: "Em andamento", concluida: "Aguardando a resposta da contratada", respondida: "Respondida",
};
/** Situações da obra em que a vistoria pode ser aberta. */
export const OBRA_EM_VISTORIA = ["concluida", "recebida_provisoriamente"] as const;
export const vistoriaLiberada = (situacaoDaObra: string) => (OBRA_EM_VISTORIA as readonly string[]).includes(situacaoDaObra);

export { GRADE, gradeSugerida, rotuloDoQuadro } from "./vistoria-grade";

export type Caixa = { x: number; y: number; largura: number; altura: number };

/** Retângulo que envolve o desenho do pavimento, com folga para as cotas. Sem desenho, vale o terreno. */
export function caixaDaPlanta(geo: Geometria, folga = 1.2): Caixa {
  const pts = geo.elementos.flatMap((e) => (e.pontos?.length && e.situacao !== "remover" ? amostrarPercurso(trechosDe(e)) : []));
  if (!pts.length) return { x: 0, y: 0, largura: geo.terreno.largura, altura: geo.terreno.profundidade };
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - folga, y0 = Math.min(...ys) - folga;
  return { x: x0, y: y0, largura: Math.max(...xs) + folga - x0, altura: Math.max(...ys) + folga - y0 };
}

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------
export type ResumoVistoria = {
  id: string; numero: number; data: string; plantaNome: string; situacao: SituacaoVistoria; pontos: number; respondidos: number;
  criadoPor: string | null; concluidaEm: Date | null; respondidaEm: Date | null;
};

export type AnexoDoPonto = { id: string; nome: string; mime: string; tamanho: number; temPrevia: boolean };
export type PontoDaVistoria = {
  id: string; numero: number; coluna: number; linha: number; quadro: string; descricao: string;
  ncId: string; ncNumero: number; ncSituacao: SituacaoNc; gravidade: Gravidade; responsavel: string; prazo: string;
  retiradoEm: Date | null; retiradoMotivo: string | null;
  causa: string | null; solucao: string | null; respondidoPor: string | null; respondidoEm: Date | null; anexo: AnexoDoPonto | null;
  fotos: FotoResumo[];
};

export type Apresentacao = { data: string; hora: string; local: string | null; link: string | null; por: string | null };
export type Vistoria = {
  id: string; obra: ObraCampo; numero: number; data: string; observacao: string | null; situacao: SituacaoVistoria; parecer: string | null;
  planta: { origem: "estudo"; nome: string; geometria: Geometria; caixa: Caixa } | { origem: "arquivo"; nome: string; largura: number; altura: number };
  colunas: number; linhas: number;
  criadoPor: string | null; criadoEm: Date; concluidaPor: string | null; concluidaEm: Date | null; respondidaPor: string | null; respondidaEm: Date | null;
  apresentacao: Apresentacao | null;
  /** Pontos válidos, na ordem em que foram marcados. */
  pontos: PontoDaVistoria[];
  retirados: PontoDaVistoria[];
  contratada: string | null;
  podeRegistrar: boolean; podeRetirar: boolean; podeResponder: boolean;
};

export type PlantasDaObra = {
  /** Estudos ligados à obra, com os pavimentos desenhados e o tamanho do desenho de cada um, em metros. */
  estudos: { id: string; nome: string; pavimentos: { id: string; nome: string; largura: number; altura: number }[] }[];
  /** Projetos em PDF ou imagem já anexados aos documentos da obra. */
  documentos: { versaoId: string; titulo: string; arquivo: string; mime: string }[];
};

export type PainelDeVistorias = {
  obra: ObraCampo; liberada: boolean; vistorias: ResumoVistoria[]; emAndamento: string | null; plantas: PlantasDaObra;
  podeRegistrar: boolean; podeResponder: boolean;
};

const contratadaDaObra = async (c: PoolClient, obraId: string) =>
  ((await c.query(
    `select e.razao_social from contrato k join empresa e on e.id = k.empresa_id
      where k.obra_id = $1 and k.situacao <> 'rascunho' order by k.data_assinatura desc nulls last limit 1`, [obraId])).rows[0]?.razao_social as string | undefined) ?? null;

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------
export async function painelDeVistorias(a: Ator, obraId: string): Promise<PainelDeVistorias> {
  exigirVer(a, "qualidade.ver");
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    const vistorias = (await c.query(
      `select v.id, v.numero, to_char(v.data, 'YYYY-MM-DD') as data, v.planta_nome as "plantaNome", v.situacao, u.nome as "criadoPor",
              v.concluida_em as "concluidaEm", v.respondida_em as "respondidaEm",
              (select count(*)::int from vistoria_ponto p where p.vistoria_id = v.id and p.retirado_em is null) as pontos,
              (select count(*)::int from vistoria_ponto p where p.vistoria_id = v.id and p.retirado_em is null and p.respondido_em is not null) as respondidos
         from vistoria v left join usuario u on u.id = v.criado_por where v.obra_id = $1 order by v.numero desc`, [obraId])).rows as ResumoVistoria[];
    const estudos = (await c.query("select id, nome, geometria from estudo_planta where obra_id = $1 order by alterado_em desc nulls last, criado_em desc", [obraId])).rows
      .filter((e) => (e.geometria as Geometria)?.elementos?.some((x) => x.pontos?.length))
      .map((e) => {
        const geo = e.geometria as Geometria;
        const pavimentos = pavimentosDe(geo).flatMap((p) => {
          const g = geometriaDoPavimento(geo, p.id);
          if (!g.elementos.some((x) => x.pontos?.length)) return [];
          const c = caixaDaPlanta(g);
          return [{ id: p.id, nome: p.nome, largura: c.largura, altura: c.altura }];
        });
        return { id: e.id as string, nome: e.nome as string, pavimentos };
      });
    const documentos = (await c.query(
      `select x.id as "versaoId", d.titulo, x.nome_arquivo as arquivo, x.mime
         from documento d join lateral (select v.id, v.nome_arquivo, v.mime from documento_versao v where v.documento_id = d.id order by v.numero desc limit 1) x on true
        where d.obra_id = $1 and d.categoria = 'projeto' and d.superado_por is null and x.mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
        order by d.criado_em desc`, [obraId])).rows as PlantasDaObra["documentos"];
    return {
      obra, liberada: vistoriaLiberada(obra.situacao), vistorias, emAndamento: vistorias.find((v) => v.situacao === "em_andamento")?.id ?? null,
      plantas: { estudos, documentos }, podeRegistrar: pode(a, "qualidade.registrar"), podeResponder: pode(a, "qualidade.corrigir"),
    };
  });
}

async function vistoriaNoAcesso(c: PoolClient, a: Ator, id: string, travar = false) {
  if (!uuid(id)) throw new ErroDeRegra("Vistoria não encontrada.");
  const v = (await c.query(
    `select v.id, v.obra_id as "obraId", v.numero, to_char(v.data, 'YYYY-MM-DD') as data, v.observacao, v.situacao, v.parecer, v.planta_origem as origem, v.planta_nome as "plantaNome",
            v.planta_geometria as geometria, v.planta_largura as largura, v.planta_altura as altura, v.colunas, v.linhas, uc.nome as "criadoPor", v.criado_em as "criadoEm",
            uk.nome as "concluidaPor", v.concluida_em as "concluidaEm", ur.nome as "respondidaPor", v.respondida_em as "respondidaEm",
            to_char(v.apresentacao_data, 'YYYY-MM-DD') as "apData", to_char(v.apresentacao_hora, 'HH24:MI') as "apHora", v.apresentacao_local as "apLocal", v.apresentacao_link as "apLink", ua.nome as "apPor"
       from vistoria v left join usuario uc on uc.id = v.criado_por left join usuario uk on uk.id = v.concluida_por left join usuario ur on ur.id = v.respondida_por
       left join usuario ua on ua.id = v.apresentacao_por
      where v.id = $1${travar ? " for update of v" : ""}`, [id])).rows[0];
  if (!v) throw new ErroDeRegra("Vistoria não encontrada.");
  const obra = await obraNoAcesso(c, a, v.obraId);
  return { v, obra };
}

export async function obterVistoria(a: Ator, id: string): Promise<Vistoria> {
  exigirVer(a, "qualidade.ver");
  return comContexto(ctxCampo(a), async (c) => {
    const { v, obra } = await vistoriaNoAcesso(c, a, id);
    const linhas = (await c.query(
      `select p.id, p.numero, p.coluna, p.linha, p.descricao, p.nao_conformidade_id as "ncId", n.numero as "ncNumero", n.situacao as "ncSituacao", n.gravidade, n.responsavel,
              to_char(n.prazo, 'YYYY-MM-DD') as prazo, p.retirado_em as "retiradoEm", p.retirado_motivo as "retiradoMotivo", p.causa, p.solucao, u.nome as "respondidoPor",
              p.respondido_em as "respondidoEm", x.id as "anexoId", x.nome as "anexoNome", x.mime as "anexoMime", x.tamanho as "anexoTamanho",
              (x.previa_conteudo is not null or x.previa_arquivo is not null) as "anexoPrevia"
         from vistoria_ponto p join nao_conformidade n on n.id = p.nao_conformidade_id left join usuario u on u.id = p.respondido_por
         left join vistoria_anexo x on x.ponto_id = p.id
        where p.vistoria_id = $1 order by p.numero`, [id])).rows;
    const fotos = linhas.length ? (await c.query(
      `select f.nao_conformidade_id as "ncId", ${COLUNAS_FOTO} from foto f left join usuario u on u.id = f.criado_por
        where f.nao_conformidade_id = any($1::uuid[]) order by f.tirada_em nulls last, f.criado_em`, [linhas.map((l) => l.ncId)])).rows : [];
    const pontos: PontoDaVistoria[] = linhas.map(({ anexoId, anexoNome, anexoMime, anexoTamanho, anexoPrevia, ...p }) => ({
      ...p, quadro: rotuloDoQuadro(p.coluna, p.linha),
      anexo: anexoId ? { id: anexoId, nome: anexoNome, mime: anexoMime, tamanho: anexoTamanho, temPrevia: anexoPrevia || String(anexoMime).startsWith("image/") } : null,
      fotos: fotos.filter((f) => f.ncId === p.ncId).map(({ ncId: _, ...f }) => f as FotoResumo),
    }));
    const geometria = v.geometria as Geometria | null;
    return {
      id: v.id, obra, numero: v.numero, data: v.data, observacao: v.observacao, situacao: v.situacao, parecer: v.parecer,
      planta: v.origem === "estudo" && geometria ? { origem: "estudo", nome: v.plantaNome, geometria, caixa: caixaDaPlanta(geometria) }
        : { origem: "arquivo", nome: v.plantaNome, largura: v.largura, altura: v.altura },
      colunas: v.colunas, linhas: v.linhas, criadoPor: v.criadoPor, criadoEm: v.criadoEm, concluidaPor: v.concluidaPor, concluidaEm: v.concluidaEm,
      respondidaPor: v.respondidaPor, respondidaEm: v.respondidaEm,
      apresentacao: v.apData ? { data: v.apData, hora: v.apHora, local: v.apLocal, link: v.apLink, por: v.apPor } : null,
      pontos: pontos.filter((p) => !p.retiradoEm), retirados: pontos.filter((p) => p.retiradoEm),
      contratada: await contratadaDaObra(c, v.obraId),
      podeRegistrar: pode(a, "qualidade.registrar"), podeRetirar: pode(a, "qualidade.verificar"), podeResponder: pode(a, "qualidade.corrigir"),
    };
  });
}

// ---------------------------------------------------------------------------
// A) Vistoria do inspetor
// ---------------------------------------------------------------------------
export type PlantaEscolhida =
  | { origem: "estudo"; estudoId: string; pavimentoId: string }
  | { origem: "arquivo"; nome: string; imagem: Buffer; largura: number; altura: number };
export type DadosDaVistoria = { data?: string | null; colunas: number; linhas: number; observacao?: string | null; planta: PlantaEscolhida };
export const TAMANHO_MAXIMO_PLANTA = 4_000_000;

function conferirGrade(colunas: number, linhas: number) {
  if (!Number.isInteger(colunas) || colunas < GRADE.colunasMin || colunas > GRADE.colunasMax) throw new ErroDeRegra(`A grade tem de ${GRADE.colunasMin} a ${GRADE.colunasMax} colunas.`);
  if (!Number.isInteger(linhas) || linhas < GRADE.linhasMin || linhas > GRADE.linhasMax) throw new ErroDeRegra(`A grade tem de ${GRADE.linhasMin} a ${GRADE.linhasMax} linhas.`);
}

/** Abre a vistoria sobre a planta escolhida. A planta e a grade ficam guardadas na vistoria e não mudam. */
export async function iniciarVistoria(a: Ator, obraId: string, d: DadosDaVistoria): Promise<string> {
  exigir(a, "qualidade.registrar");
  conferirGrade(d.colunas, d.linhas);
  const data = d.data || hoje();
  if (!dataValida(data)) throw new ErroDeRegra("Informe a data da vistoria.");
  if (data > hoje()) throw new ErroDeRegra("A data da vistoria não pode ser futura.");
  let mime: string | null = null;
  if (d.planta.origem === "arquivo") {
    mime = tipoDaImagem(d.planta.imagem);
    if (!mime) throw new ErroDeRegra("Não foi possível ler a planta. Envie um PDF ou uma imagem JPEG, PNG ou WebP.");
    if (d.planta.imagem.length > TAMANHO_MAXIMO_PLANTA) throw new ErroDeRegra("A imagem da planta passa de 4 MB.");
    if (!(d.planta.largura > 0 && d.planta.largura <= 6000 && d.planta.altura > 0 && d.planta.altura <= 6000)) throw new ErroDeRegra("Dimensões da planta inválidas.");
    if (!limpo(d.planta.nome)) throw new ErroDeRegra("Informe o nome da planta.");
  }
  const arm = armazenamento();
  const id = randomUUID();
  const enviados: string[] = [];
  return comContexto(ctxCampo(a), async (c) => {
    const obra = await obraNoAcesso(c, a, obraId);
    if (!vistoriaLiberada(obra.situacao)) throw new ErroDeRegra("A vistoria é feita com a obra concluída ou em recebimento provisório.");
    if ((await c.query("select 1 from vistoria where obra_id = $1 and situacao = 'em_andamento'", [obraId])).rowCount) {
      throw new ErroDeRegra("Já existe uma vistoria em andamento nesta obra. Conclua-a antes de abrir outra.");
    }
    let nome: string, geometria: Geometria | null = null, arquivo: string | null = null, conteudo: Buffer | null = null, largura: number | null = null, altura: number | null = null;
    if (d.planta.origem === "estudo") {
      if (!uuid(d.planta.estudoId)) throw new ErroDeRegra("Escolha a planta.");
      const e = (await c.query("select nome, geometria from estudo_planta where id = $1 and obra_id = $2", [d.planta.estudoId, obraId])).rows[0];
      if (!e) throw new ErroDeRegra("A planta escolhida não é desta obra.");
      const geo = e.geometria as Geometria;
      const pavimentoId = d.planta.pavimentoId;
      const pav = pavimentosDe(geo).find((p) => p.id === pavimentoId);
      if (!pav) throw new ErroDeRegra("Pavimento não encontrado na planta.");
      geometria = geometriaDoPavimento(geo, pav.id);
      if (!geometria.elementos.some((x) => x.pontos?.length)) throw new ErroDeRegra("Este pavimento ainda não tem desenho.");
      nome = pavimentosDe(geo).length > 1 ? `${e.nome} · ${pav.nome}` : e.nome;
    } else {
      nome = limpo(d.planta.nome)!.slice(0, 160);
      largura = Math.round(d.planta.largura); altura = Math.round(d.planta.altura);
      if (arm) {
        arquivo = caminhoDoArquivo(a.orgaoId, "vistorias", obraId, `${id}-planta.${extensaoDoMime(mime!)}`);
        enviados.push(arquivo);
        await arm.guardar(arquivo, d.planta.imagem, mime!);
      } else conteudo = d.planta.imagem;
    }
    await c.query(
      `insert into vistoria (id, orgao_id, obra_id, data, planta_origem, planta_nome, planta_geometria, planta_mime, planta_largura, planta_altura, planta_conteudo, planta_arquivo, colunas, linhas, observacao)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [id, a.orgaoId, obraId, data, d.planta.origem, nome, geometria ? JSON.stringify(geometria) : null, mime, largura, altura, conteudo, arquivo, d.colunas, d.linhas, limpo(d.observacao)]);
    return id;
  }).catch(desfazer(arm, enviados));
}

function desfazer(arm: Armazenamento | null, enviados: string[]) {
  return async (e: unknown): Promise<never> => {
    if (arm && enviados.length) await arm.remover(enviados).catch(() => {});
    throw e;
  };
}

export type DadosDoPonto = { coluna: number; linha: number; descricao: string; gravidade: string; responsavel?: string | null };

/** Marca um quadro da planta: registra o ponto e abre a não conformidade correspondente. */
export async function marcarPonto(a: Ator, vistoriaId: string, d: DadosDoPonto): Promise<{ id: string; numero: number; ncId: string }> {
  exigir(a, "qualidade.registrar");
  const descricao = limpo(d.descricao);
  if (!descricao || descricao.length < 5) throw new ErroDeRegra("Descreva o problema encontrado.");
  if (!["leve", "moderada", "grave"].includes(d.gravidade)) throw new ErroDeRegra("Escolha a gravidade.");
  return comContexto(ctxCampo(a), async (c) => {
    const { v } = await vistoriaNoAcesso(c, a, vistoriaId, true);
    if (v.situacao !== "em_andamento") throw new ErroDeRegra("A vistoria já foi concluída. Os pontos são marcados com ela em andamento.");
    if (!Number.isInteger(d.coluna) || !Number.isInteger(d.linha) || d.coluna < 1 || d.coluna > v.colunas || d.linha < 1 || d.linha > v.linhas) throw new ErroDeRegra("Quadro fora da grade da planta.");
    if ((await c.query("select 1 from vistoria_ponto where vistoria_id = $1 and coluna = $2 and linha = $3 and retirado_em is null", [vistoriaId, d.coluna, d.linha])).rowCount) {
      throw new ErroDeRegra(`O quadro ${rotuloDoQuadro(d.coluna, d.linha)} já tem um ponto marcado.`);
    }
    const numero = ((await c.query("select coalesce(max(numero), 0) + 1 as n from vistoria_ponto where vistoria_id = $1", [vistoriaId])).rows[0].n) as number;
    const quadro = rotuloDoQuadro(d.coluna, d.linha);
    const responsavel = limpo(d.responsavel) ?? (await contratadaDaObra(c, v.obraId)) ?? "Contratada";
    const ncId = await abrirNcDaVistoria(c, a, v.obraId, {
      titulo: `Vistoria ${String(v.numero).padStart(2, "0")} · ponto ${numero} (${quadro})`.slice(0, 160), descricao,
      local: `${v.plantaNome} · quadro ${quadro}`.slice(0, 200), gravidade: d.gravidade, responsavel,
    });
    const id = (await c.query(
      "insert into vistoria_ponto (orgao_id, vistoria_id, numero, coluna, linha, descricao, nao_conformidade_id) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [a.orgaoId, vistoriaId, numero, d.coluna, d.linha, descricao, ncId])).rows[0].id as string;
    return { id, numero, ncId };
  });
}

/**
 * Retira um ponto marcado por engano, com a vistoria ainda em andamento. A não conformidade do ponto é
 * cancelada com o motivo (mesma permissão do cancelamento de não conformidade).
 */
export async function retirarPonto(a: Ator, pontoId: string, motivo: string): Promise<void> {
  exigir(a, "qualidade.verificar");
  const m = limpo(motivo);
  if (!m || m.length < 5) throw new ErroDeRegra("Informe o motivo da retirada do ponto.");
  if (!uuid(pontoId)) throw new ErroDeRegra("Ponto não encontrado.");
  await comContexto(ctxCampo(a), async (c) => {
    const p = (await c.query("select vistoria_id, nao_conformidade_id, retirado_em from vistoria_ponto where id = $1", [pontoId])).rows[0];
    if (!p) throw new ErroDeRegra("Ponto não encontrado.");
    const { v } = await vistoriaNoAcesso(c, a, p.vistoria_id, true);
    if (v.situacao !== "em_andamento") throw new ErroDeRegra("A vistoria já foi concluída. O ponto não pode mais ser retirado.");
    if (p.retirado_em) throw new ErroDeRegra("Este ponto já foi retirado.");
    const nc = (await c.query("select situacao from nao_conformidade where id = $1 for update", [p.nao_conformidade_id])).rows[0];
    if (nc.situacao !== "aberta") throw new ErroDeRegra("A não conformidade deste ponto já recebeu correção. O ponto não pode ser retirado.");
    await c.query("update nao_conformidade set situacao = 'cancelada', cancelada_motivo = $2 where id = $1", [p.nao_conformidade_id, `Ponto retirado da vistoria: ${m}`.slice(0, 400)]);
    await c.query("update vistoria_ponto set retirado_em = now(), retirado_motivo = $2 where id = $1", [pontoId, m.slice(0, 300)]);
  });
}

/** Conclui a vistoria do inspetor (A). Depois disso os pontos não mudam e a resposta da contratada abre. */
export async function concluirVistoria(a: Ator, id: string, parecer?: string | null): Promise<{ pontos: number }> {
  exigir(a, "qualidade.registrar");
  return comContexto(ctxCampo(a), async (c) => {
    const { v } = await vistoriaNoAcesso(c, a, id, true);
    if (v.situacao !== "em_andamento") throw new ErroDeRegra("Esta vistoria já foi concluída.");
    const pontos = (await c.query("select count(*)::int as n from vistoria_ponto where vistoria_id = $1 and retirado_em is null", [id])).rows[0].n as number;
    const texto = limpo(parecer);
    if (!pontos && !texto) throw new ErroDeRegra("Sem pontos marcados, registre no parecer que a vistoria não encontrou problemas.");
    await c.query("update vistoria set parecer = $2 where id = $1", [id, texto?.slice(0, 2000) ?? null]);
    await c.query("update vistoria set situacao = 'concluida' where id = $1", [id]);
    // Sem pontos não há o que responder: a etapa B fica cumprida.
    if (!pontos) await c.query("update vistoria set situacao = 'respondida' where id = $1", [id]);
    return { pontos };
  });
}

// ---------------------------------------------------------------------------
// B) Resposta da contratada
// ---------------------------------------------------------------------------
export type ArquivoDaResposta = { nome: string; conteudo: Buffer; /** Imagem da primeira folha, quando o anexo é PDF. */ previa?: Buffer | null };
const TIPOS_DO_ANEXO = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
/** O anexo e a imagem da primeira folha seguem no mesmo envio: os dois juntos precisam caber no limite do formulário. */
export const TAMANHO_MAXIMO_ANEXO = 3.5 * 1024 * 1024;

/** Resposta de um ponto: causa, solução e, se houver, a planta anexada. Só depois de a vistoria estar concluída. */
export async function responderPonto(a: Ator, pontoId: string, d: { causa: string; solucao: string }, arquivo?: ArquivoDaResposta | null): Promise<void> {
  exigir(a, "qualidade.corrigir");
  const causa = limpo(d.causa), solucao = limpo(d.solucao);
  if (!causa || causa.length < 5) throw new ErroDeRegra("Descreva a causa do problema.");
  if (!solucao || solucao.length < 5) throw new ErroDeRegra("Descreva a solução.");
  if (!uuid(pontoId)) throw new ErroDeRegra("Ponto não encontrado.");
  let anexo: { nome: string; mime: string; ext: string } | null = null;
  if (arquivo?.conteudo?.length) {
    anexo = conferirArquivo({ nome: arquivo.nome, conteudo: arquivo.conteudo });
    if (!TIPOS_DO_ANEXO.includes(anexo.mime)) throw new ErroDeRegra("A planta anexada precisa ser PDF ou imagem JPEG, PNG ou WebP.");
    if (arquivo.conteudo.length > TAMANHO_MAXIMO_ANEXO) throw new ErroDeRegra("A planta anexada passa de 3,5 MB.");
    if (arquivo.previa?.length && (!tipoDaImagem(arquivo.previa) || arquivo.previa.length > 3_000_000)) throw new ErroDeRegra("Não foi possível ler a planta anexada.");
  }
  const arm = armazenamento();
  const enviados: string[] = [];
  const antigos: string[] = [];
  await comContexto(ctxCampo(a), async (c) => {
    const p = (await c.query("select vistoria_id, retirado_em from vistoria_ponto where id = $1", [pontoId])).rows[0];
    if (!p) throw new ErroDeRegra("Ponto não encontrado.");
    const { v } = await vistoriaNoAcesso(c, a, p.vistoria_id, true);
    if (v.situacao === "em_andamento") throw new ErroDeRegra("A resposta abre depois que a vistoria é concluída.");
    if (v.situacao === "respondida") throw new ErroDeRegra("A resposta já foi concluída.");
    if (p.retirado_em) throw new ErroDeRegra("Ponto retirado não recebe resposta.");
    await c.query("update vistoria_ponto set causa = $2, solucao = $3 where id = $1", [pontoId, causa.slice(0, 2000), solucao.slice(0, 2000)]);
    if (anexo && arquivo) {
      const anterior = (await c.query("delete from vistoria_anexo where ponto_id = $1 returning arquivo, previa_arquivo", [pontoId])).rows[0];
      if (anterior) antigos.push(...[anterior.arquivo, anterior.previa_arquivo].filter(Boolean));
      const id = randomUUID();
      const previa = anexo.mime === "application/pdf" && arquivo.previa?.length ? arquivo.previa : null;
      let caminho: string | null = null, caminhoPrevia: string | null = null;
      if (arm) {
        caminho = caminhoDoArquivo(a.orgaoId, "vistorias", v.obraId, `${id}.${anexo.ext}`);
        enviados.push(caminho);
        await arm.guardar(caminho, arquivo.conteudo, anexo.mime);
        if (previa) {
          caminhoPrevia = caminhoDoArquivo(a.orgaoId, "vistorias", v.obraId, `${id}-previa.jpg`);
          enviados.push(caminhoPrevia);
          await arm.guardar(caminhoPrevia, previa, "image/jpeg");
        }
      }
      await c.query(
        `insert into vistoria_anexo (id, orgao_id, ponto_id, nome, mime, tamanho, conteudo, arquivo, previa_conteudo, previa_arquivo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, a.orgaoId, pontoId, anexo.nome, anexo.mime, arquivo.conteudo.length, arm ? null : arquivo.conteudo, caminho, arm ? null : previa, caminhoPrevia]);
    }
  }).catch(desfazer(arm, enviados));
  if (arm && antigos.length) await arm.remover(antigos).catch(() => {});
}

/** Conclui a resposta (B). Todos os pontos precisam estar respondidos; depois disso o relatório comparativo fica pronto. */
export async function concluirResposta(a: Ator, id: string): Promise<void> {
  exigir(a, "qualidade.corrigir");
  await comContexto(ctxCampo(a), async (c) => {
    const { v } = await vistoriaNoAcesso(c, a, id, true);
    if (v.situacao === "em_andamento") throw new ErroDeRegra("A resposta abre depois que a vistoria é concluída.");
    if (v.situacao === "respondida") throw new ErroDeRegra("A resposta já foi concluída.");
    const falta = (await c.query("select count(*)::int as n from vistoria_ponto where vistoria_id = $1 and retirado_em is null and respondido_em is null", [id])).rows[0].n as number;
    if (falta) throw new ErroDeRegra(falta === 1 ? "Falta responder 1 ponto." : `Falta responder ${falta} pontos.`);
    await c.query("update vistoria set situacao = 'respondida' where id = $1", [id]);
  });
}

// ---------------------------------------------------------------------------
// C) Apresentação do relatório comparativo
// ---------------------------------------------------------------------------
/** Marca (ou remarca) a reunião de apresentação do relatório comparativo. Só com a resposta concluída. */
export async function marcarApresentacao(a: Ator, id: string, d: { data: string; hora: string; local?: string | null; link?: string | null }): Promise<void> {
  exigir(a, "qualidade.registrar");
  const erros = validarReuniao(d);
  const primeiro = Object.values(erros)[0];
  if (primeiro) throw new ErroDeRegra(primeiro);
  await comContexto(ctxCampo(a), async (c) => {
    const { v } = await vistoriaNoAcesso(c, a, id, true);
    if (v.situacao !== "respondida") throw new ErroDeRegra("A reunião de apresentação é marcada com o relatório comparativo pronto.");
    await c.query("update vistoria set apresentacao_data = $2, apresentacao_hora = $3, apresentacao_local = $4, apresentacao_link = $5, apresentacao_por = $6 where id = $1",
      [id, d.data, d.hora, limpo(d.local), limpo(d.link), a.id]);
  });
}

// ---------------------------------------------------------------------------
// Arquivos
// ---------------------------------------------------------------------------
/** Imagem da planta anexada à vistoria. */
export async function lerPlantaDaVistoria(a: Ator, id: string) {
  if (!pode(a, "qualidade.ver") || !uuid(id)) return null;
  const r = await comContexto(ctxCampo(a), async (c) => {
    const l = (await c.query("select obra_id, planta_mime as mime, planta_conteudo as bytes, planta_arquivo as arquivo from vistoria where id = $1 and planta_origem = 'arquivo'", [id])).rows[0];
    if (!l) return null;
    await obraNoAcesso(c, a, l.obra_id);
    return l as { mime: string; bytes: Buffer | null; arquivo: string | null };
  }).catch((e) => { if (e instanceof ErroDeRegra) return null; throw e; });
  return lerGuardado(r);
}

/** Planta anexada à resposta de um ponto: o arquivo enviado ou a imagem que vai ao relatório. */
export async function lerAnexoDaResposta(a: Ator, anexoId: string, previa: boolean): Promise<{ mime: string; bytes: Buffer; nome: string } | null> {
  if (!pode(a, "qualidade.ver") || !uuid(anexoId)) return null;
  const r = await comContexto(ctxCampo(a), async (c) => {
    const l = (await c.query(
      `select v.obra_id, x.nome, x.mime, x.conteudo, x.arquivo, x.previa_conteudo, x.previa_arquivo
         from vistoria_anexo x join vistoria_ponto p on p.id = x.ponto_id join vistoria v on v.id = p.vistoria_id where x.id = $1`, [anexoId])).rows[0];
    if (!l) return null;
    await obraNoAcesso(c, a, l.obra_id);
    const imagem = String(l.mime).startsWith("image/");
    if (previa && !imagem) return { nome: l.nome as string, mime: "image/jpeg", bytes: l.previa_conteudo as Buffer | null, arquivo: l.previa_arquivo as string | null };
    return { nome: l.nome as string, mime: l.mime as string, bytes: l.conteudo as Buffer | null, arquivo: l.arquivo as string | null };
  }).catch((e) => { if (e instanceof ErroDeRegra) return null; throw e; });
  if (!r || (!r.bytes && !r.arquivo)) return null;
  const lido = await lerGuardado(r);
  return lido ? { ...lido, nome: r.nome } : null;
}

export const rotuloVistoria = (v: { numero: number }) => `Vistoria ${String(v.numero).padStart(2, "0")}`;
export { PRAZO_PADRAO };
