/**
 * Reunião com o fornecedor selecionado: marcada depois que o resultado da escolha da contratada é autorizado.
 * A equipe envia a mensagem pronta por e-mail ou WhatsApp; o e-mail só sai sozinho quando o órgão ligou o
 * envio automático. A reunião aparece na contratação, nas pendências da obra e na área do fornecedor.
 */
import type { PoolClient } from "pg";
import { comContexto, ErroDeRegra, pool, type Contexto } from "../lib/db";
import { contaRepresentaEmpresa } from "../lib/email-empresa";
import { envioAutomatico, registrar } from "./comunicacao";
import { enviarEmail, emailDeReuniao } from "./email";
import type { Fornecedor } from "./fornecedores";
import type { Ator } from "./obras";
import { exigir, pode } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export type SituacaoReuniao = "marcada" | "realizada" | "cancelada";
export const ROTULO_SITUACAO_REUNIAO: Record<SituacaoReuniao, string> = { marcada: "Marcada", realizada: "Realizada", cancelada: "Cancelada" };

export type DadosDaReuniao = { data: string; hora: string; local?: string | null; link?: string | null; observacao?: string | null };
export type ReuniaoDaSelecao = {
  id: string; contratacaoId: string; propostaId: string; empresaId: string; empresaNome: string; empresaEmail: string | null; empresaTelefone: string | null;
  data: string; hora: string; local: string | null; link: string | null; observacao: string | null; situacao: SituacaoReuniao;
  motivoCancelamento: string | null; avisoEmail: "enviado" | "falhou" | null; marcadaPor: string | null; marcadaEm: Date;
};

export class ReuniaoInvalida extends Error {
  constructor(public erros: Record<string, string>) { super("Confira os dados da reunião."); this.name = "ReuniaoInvalida"; }
}

/** Confere data, hora e local ou link. A data não pode estar no passado. */
export function validarReuniao(d: DadosDaReuniao, dia = hoje()): Record<string, string> {
  const e: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data ?? "") || Number.isNaN(Date.parse(`${d.data}T00:00:00Z`))) e.data = "Informe a data da reunião.";
  else if (d.data < dia) e.data = "A data da reunião não pode estar no passado.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.hora ?? "")) e.hora = "Informe a hora, de 00:00 a 23:59.";
  const local = limpo(d.local), link = limpo(d.link);
  if (!local && !link) e.local = "Informe o local ou o link da reunião.";
  if (link && !/^https:\/\/\S+$/i.test(link)) e.link = "O link precisa começar com https://.";
  if (local && local.length > 200) e.local = "O local pode ter até 200 caracteres.";
  if ((d.observacao ?? "").length > 500) e.observacao = "A observação pode ter até 500 caracteres.";
  return e;
}

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export const diaDaSemana = (iso: string) => DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

export type MensagemDaReuniao = { assunto: string; texto: string };

/** Mensagem pronta, igual para e-mail e WhatsApp: quem convida, sobre o quê, quando e onde. */
export function mensagemDaReuniao(d: {
  orgao: string; empresa: string; objeto: string; obra: string; data: string; hora: string; local: string | null; link: string | null; observacao?: string | null; cancelada?: boolean;
}): MensagemDaReuniao {
  const quando = `${dataBr(d.data)} (${diaDaSemana(d.data)}), às ${d.hora}`;
  if (d.cancelada) {
    return {
      assunto: `Reunião cancelada: ${d.objeto}`,
      texto: `Prezados,\n\n${d.orgao} informa que a reunião de ${quando} sobre ${d.objeto} (${d.obra}) foi cancelada. Uma nova data será combinada.\n\nAtenciosamente,\n${d.orgao}`,
    };
  }
  const onde = [d.local ? `Local: ${d.local}` : null, d.link ? `Link: ${d.link}` : null].filter(Boolean).join("\n");
  return {
    assunto: `Reunião sobre ${d.objeto}: ${dataBr(d.data)} às ${d.hora}`,
    texto: [
      "Prezados,", "",
      `${d.orgao} convida ${d.empresa}, selecionada para ${d.objeto} (${d.obra}), para uma reunião.`, "",
      `Data e hora: ${quando} (horário de Brasília)`, onde,
      ...(limpo(d.observacao) ? ["", `Pauta: ${limpo(d.observacao)}`] : []),
      "", "Confirme a presença respondendo a esta mensagem.", "", "Atenciosamente,", d.orgao,
    ].join("\n"),
  };
}

const COLUNAS = `r.id, r.contratacao_id as "contratacaoId", r.proposta_id as "propostaId", r.empresa_id as "empresaId", e.razao_social as "empresaNome",
  e.email as "empresaEmail", e.telefone as "empresaTelefone", to_char(r.data, 'YYYY-MM-DD') as data, to_char(r.hora, 'HH24:MI') as hora, r.local, r.link, r.observacao,
  r.situacao, r.motivo_cancelamento as "motivoCancelamento", r.aviso_email as "avisoEmail", u.nome as "marcadaPor", r.criado_em as "marcadaEm"`;

function obraVisivel(a: Ator, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  return {
    sql: `exists (select 1 from vinculo_obra v where v.obra_id = r.obra_id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local()))`,
    params: [a.id],
  };
}

export type ReuniaoComMensagem = ReuniaoDaSelecao & { mensagem: MensagemDaReuniao };

/** Reuniões da contratação, a que está marcada primeiro, cada uma com a mensagem pronta para enviar. */
export async function reunioesDaContratacao(a: Ator, contratacaoId: string): Promise<ReuniaoComMensagem[]> {
  if (!pode(a, "cotacao.ver") || !uuid(contratacaoId)) return [];
  return comContexto(ctx(a), async (c) => {
    const v = obraVisivel(a, 2);
    const linhas = (await c.query(
      `select ${COLUNAS}, t.objeto, b.nome as obra, g.nome as orgao
         from reuniao_selecao r join empresa e on e.id = r.empresa_id join contratacao t on t.id = r.contratacao_id
         join obra b on b.id = r.obra_id join orgao g on g.id = r.orgao_id left join usuario u on u.id = r.criado_por
        where r.contratacao_id = $1 and ${v.sql} order by r.situacao = 'marcada' desc, r.data desc, r.hora desc`, [contratacaoId, ...v.params])).rows;
    return linhas.map(({ objeto, obra, orgao, ...r }) => ({
      ...r, mensagem: mensagemDaReuniao({ orgao, empresa: r.empresaNome, objeto, obra, data: r.data, hora: r.hora, local: r.local, link: r.link, observacao: r.observacao }),
    })) as ReuniaoComMensagem[];
  });
}

/** O órgão ligou o envio automático de e-mail: o aviso da reunião sai sozinho para a empresa com e-mail. */
export async function avisoDeReuniaoAutomatico(a: Ator): Promise<boolean> {
  return comContexto(ctx(a), async (c) => !!(await envioAutomatico(c)).email);
}

type Base = { id: string; obraId: string; objeto: string; obra: string; orgao: string; empresaId: string; empresa: string; email: string | null; cnpj: string };

/** A contratação precisa estar autorizada e a proposta, entre as selecionadas. */
async function selecionada(c: PoolClient, a: Ator, contratacaoId: string, propostaId: string): Promise<Base> {
  if (!uuid(contratacaoId) || !uuid(propostaId)) throw new ErroDeRegra("Fornecedor não encontrado.");
  const v = pode(a, "obra.ver_todas") ? { sql: "true", params: [] as unknown[] } : {
    sql: "exists (select 1 from vinculo_obra v where v.obra_id = t.obra_id and v.usuario_id = $3 and (v.fim is null or v.fim >= hoje_local()))", params: [a.id],
  };
  const l = (await c.query(
    `select t.id, t.obra_id as "obraId", t.objeto, b.nome as obra, g.nome as orgao, t.situacao, p.empresa_id as "empresaId", e.razao_social as empresa, e.email, e.cnpj,
            (t.vencedora_id = p.id or exists (select 1 from contratacao_vencedor w where w.proposta_id = p.id)) as venceu
       from contratacao t join contratacao_proposta p on p.contratacao_id = t.id join empresa e on e.id = p.empresa_id
       join obra b on b.id = t.obra_id join orgao g on g.id = t.orgao_id
      where t.id = $1 and p.id = $2 and ${v.sql} for update of t`, [contratacaoId, propostaId, ...v.params])).rows[0];
  if (!l) throw new ErroDeRegra("Fornecedor não encontrado nesta contratação.");
  if (l.situacao !== "autorizada") throw new ErroDeRegra("A reunião é marcada depois que o resultado é autorizado.");
  if (!l.venceu) throw new ErroDeRegra("A reunião é marcada com o fornecedor selecionado.");
  return l as Base;
}

export type ResultadoDaMarcacao = { id: string; remarcada: boolean; email: "enviado" | "falhou" | "manual" };

/**
 * Marca a reunião com o fornecedor selecionado, ou remarca a que está em aberto. Com o envio automático de
 * e-mail ligado e a empresa com e-mail, o aviso sai na hora; senão a equipe envia a mensagem pronta.
 */
export async function marcarReuniao(a: Ator, contratacaoId: string, propostaId: string, d: DadosDaReuniao): Promise<ResultadoDaMarcacao> {
  exigir(a, "cotacao.solicitar");
  const erros = validarReuniao(d);
  if (Object.keys(erros).length) throw new ReuniaoInvalida(erros);
  const dados = { data: d.data, hora: d.hora, local: limpo(d.local), link: limpo(d.link), observacao: limpo(d.observacao) };
  const r = await comContexto(ctx(a), async (c) => {
    const b = await selecionada(c, a, contratacaoId, propostaId);
    const aberta = (await c.query("select id from reuniao_selecao where contratacao_id = $1 and empresa_id = $2 and situacao = 'marcada' for update", [contratacaoId, b.empresaId])).rows[0];
    let id: string;
    if (aberta) {
      id = aberta.id;
      await c.query("update reuniao_selecao set data = $2, hora = $3, local = $4, link = $5, observacao = $6, aviso_email = null where id = $1",
        [id, dados.data, dados.hora, dados.local, dados.link, dados.observacao]);
    } else {
      id = (await c.query(
        `insert into reuniao_selecao (orgao_id, contratacao_id, proposta_id, empresa_id, obra_id, data, hora, local, link, observacao)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [a.orgaoId, contratacaoId, propostaId, b.empresaId, b.obraId, dados.data, dados.hora, dados.local, dados.link, dados.observacao])).rows[0].id;
      await c.query("insert into reuniao_selecao_portal (reuniao_id, orgao_id, cnpj) values ($1,$2,$3)", [id, a.orgaoId, b.cnpj]);
    }
    const auto = (await envioAutomatico(c)).email;
    return { id, remarcada: !!aberta, base: b, auto };
  });

  let email: ResultadoDaMarcacao["email"] = "manual";
  if (r.auto && r.base.email) {
    const m = mensagemDaReuniao({ orgao: r.base.orgao, empresa: r.base.empresa, objeto: r.base.objeto, obra: r.base.obra, ...dados });
    const envio = await enviarEmail({ para: r.base.email, assunto: m.assunto, ...emailDeReuniao(m), responderPara: r.auto.responderPara, nomeRemetente: r.auto.nome });
    if (envio.situacao !== "sem_servico") {
      email = envio.situacao;
      await comContexto(ctx(a), async (c) => {
        await c.query("update reuniao_selecao set aviso_email = $2 where id = $1", [r.id, envio.situacao]);
        await registrar(c, { canal: "email", modo: "automatico", situacao: envio.situacao, empresaId: r.base.empresaId, destino: r.base.email, assunto: m.assunto,
          erro: envio.situacao === "falhou" ? envio.erro : null, usuarioId: a.id });
      });
    }
  }
  return { id: r.id, remarcada: r.remarcada, email };
}

async function emAberto(c: PoolClient, a: Ator, id: string) {
  if (!uuid(id)) throw new ErroDeRegra("Reunião não encontrada.");
  const v = obraVisivel(a, 2);
  const l = (await c.query(`select r.id, r.situacao from reuniao_selecao r where r.id = $1 and ${v.sql} for update`, [id, ...v.params])).rows[0];
  if (!l) throw new ErroDeRegra("Reunião não encontrada.");
  if (l.situacao !== "marcada") throw new ErroDeRegra("Esta reunião já foi encerrada.");
}

/** Reunião feita: sai das pendências da obra e fica no histórico. */
export async function concluirReuniao(a: Ator, id: string): Promise<void> {
  exigir(a, "cotacao.solicitar");
  await comContexto(ctx(a), async (c) => {
    await emAberto(c, a, id);
    await c.query("update reuniao_selecao set situacao = 'realizada' where id = $1", [id]);
  });
}

export async function cancelarReuniao(a: Ator, id: string, motivo: string): Promise<void> {
  exigir(a, "cotacao.solicitar");
  const m = limpo(motivo);
  if (!m || m.length < 5) throw new ErroDeRegra("Informe o motivo do cancelamento.");
  await comContexto(ctx(a), async (c) => {
    await emAberto(c, a, id);
    await c.query("update reuniao_selecao set situacao = 'cancelada', motivo_cancelamento = $2 where id = $1", [id, m.slice(0, 300)]);
  });
}

/** A equipe abriu o e-mail ou o WhatsApp com a mensagem pronta: fica no histórico de comunicação. */
export async function registrarAvisoManual(a: Ator, id: string, canal: "email" | "whatsapp"): Promise<void> {
  if (!pode(a, "cotacao.ver") || !uuid(id)) return;
  await comContexto(ctx(a), async (c) => {
    const v = obraVisivel(a, 2);
    const l = (await c.query(
      `select r.empresa_id, e.email, e.telefone, t.objeto, to_char(r.data, 'DD/MM/YYYY') as data, to_char(r.hora, 'HH24:MI') as hora
         from reuniao_selecao r join empresa e on e.id = r.empresa_id join contratacao t on t.id = r.contratacao_id where r.id = $1 and ${v.sql}`, [id, ...v.params])).rows[0];
    if (!l) return;
    await registrar(c, { canal, modo: "manual", situacao: "aberto", empresaId: l.empresa_id, destino: canal === "email" ? l.email : l.telefone,
      assunto: `Reunião sobre ${l.objeto}: ${l.data} às ${l.hora}`, usuarioId: a.id });
  });
}

// ---------------------------------------------------------------------------
// Área do fornecedor
// ---------------------------------------------------------------------------
export type ReuniaoNaArea = {
  id: string; orgao: string; obra: string; objeto: string; data: string; hora: string; local: string | null; link: string | null; observacao: string | null;
  situacao: SituacaoReuniao; motivoCancelamento: string | null;
};

/**
 * Reuniões que esta conta pode ver: o documento só localiza; vale a ligação da conta com a empresa no órgão
 * ou o e-mail que o órgão cadastrou para ela (mesma regra das seleções).
 */
export async function reunioesDoFornecedor(f: Fornecedor): Promise<ReuniaoNaArea[]> {
  const r = await pool().query("select reuniao_id, orgao_id from reuniao_selecao_portal where cnpj = $1", [f.cnpj]);
  if (!r.rows.length) return [];
  const emails = (await pool().query("select email from acesso_fornecedor where conta_id = $1 and ativo", [f.contaId])).rows.map((l) => l.email as string);
  const porOrgao = new Map<string, string[]>();
  for (const l of r.rows) porOrgao.set(l.orgao_id, [...(porOrgao.get(l.orgao_id) ?? []), l.reuniao_id]);
  const lista: ReuniaoNaArea[] = [];
  for (const [orgaoId, ids] of porOrgao) {
    const linhas = await comContexto({ usuarioId: null, orgaoId }, async (c) => (await c.query(
      `select r.id, g.nome as orgao, b.nome as obra, t.objeto, to_char(r.data, 'YYYY-MM-DD') as data, to_char(r.hora, 'HH24:MI') as hora, r.local, r.link, r.observacao,
              r.situacao, r.motivo_cancelamento as "motivoCancelamento", e.email, e.conta_fornecedor_id as "contaId"
         from reuniao_selecao r join contratacao t on t.id = r.contratacao_id join orgao g on g.id = r.orgao_id join obra b on b.id = r.obra_id join empresa e on e.id = r.empresa_id
        where r.id = any($1::uuid[])`, [ids])).rows);
    for (const { email, contaId, ...l } of linhas) if (contaRepresentaEmpresa(f.contaId, emails, { email, contaId })) lista.push(l as ReuniaoNaArea);
  }
  const peso = (s: SituacaoReuniao) => (s === "marcada" ? 0 : 1);
  return lista.sort((x, y) => peso(x.situacao) - peso(y.situacao) || (x.situacao === "marcada" ? `${x.data}${x.hora}`.localeCompare(`${y.data}${y.hora}`) : `${y.data}${y.hora}`.localeCompare(`${x.data}${x.hora}`)));
}
