import type { Perfil } from "./rotulos";

export type Acao =
  | "obra.ver_todas"
  | "obra.criar"
  | "obra.editar"
  | "obra.mudar_situacao"
  | "obra.vincular"
  | "usuario.gerenciar"
  | "auditoria.ver"
  | "orcamento.ver"
  | "orcamento.editar"
  | "orcamento.aprovar"
  | "precos.composicao_propria"
  | "precos.aprovar_composicao"
  | "contrato.ver"
  | "contrato.editar"
  | "contrato.assinar"
  | "cronograma.ver"
  | "cronograma.editar"
  | "cronograma.linha_base"
  | "cronograma.avanco"
  | "medicao.ver"
  | "medicao.elaborar"
  | "medicao.atestar"
  | "medicao.aprovar"
  | "medicao.ajustar"
  | "pagamento.registrar"
  | "aditivo.elaborar"
  | "aditivo.assinar"
  | "revisao.registrar"
  | "diario.ver"
  | "diario.lancar"
  | "diario.assinar"
  | "diario.visto"
  | "diario.ajustar_avanco"
  | "qualidade.ver"
  | "qualidade.registrar"
  | "qualidade.corrigir"
  | "qualidade.verificar"
  | "seguranca.ver"
  | "seguranca.registrar"
  | "seguranca.encerrar"
  | "suprimentos.ver"
  | "suprimentos.requisitar"
  | "suprimentos.aprovar"
  | "suprimentos.comprar"
  | "suprimentos.estoque"
  | "equipes.ver"
  | "equipes.gerenciar"
  | "equipes.apontar"
  | "documentos.ver"
  | "documentos.enviar"
  | "documentos.dispensar"
  | "gerencial.ver"
  | "cotacao.ver"
  | "cotacao.solicitar"
  | "cotacao.apurar"
  | "cotacao.homologar"
  | "imovel.ver"
  | "imovel.gerenciar"
  | "veiculo.ver"
  | "veiculo.gerenciar"
  | "os.ver"
  | "os.gerenciar";

export type Quem = { perfil: Perfil; administrador: boolean };

const MATRIZ: Record<Exclude<Acao, "usuario.gerenciar">, Perfil[]> = {
  "obra.ver_todas": ["direcao"],
  "obra.criar": ["direcao", "engenheiro", "administrativo"],
  "obra.editar": ["direcao", "engenheiro", "administrativo"],
  "obra.mudar_situacao": ["direcao", "engenheiro", "gestor_contrato"],
  "obra.vincular": ["direcao", "engenheiro", "gestor_contrato", "administrativo"],
  "auditoria.ver": ["direcao"],
  "orcamento.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro"],
  "orcamento.editar": ["direcao", "engenheiro"],
  "orcamento.aprovar": ["direcao", "engenheiro"],
  "precos.composicao_propria": ["direcao", "engenheiro"],
  "precos.aprovar_composicao": ["direcao", "engenheiro"],
  "contrato.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro"],
  "contrato.editar": ["direcao", "gestor_contrato", "administrativo"],
  "contrato.assinar": ["direcao", "gestor_contrato"],
  "cronograma.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo"],
  "cronograma.editar": ["direcao", "gestor_contrato", "engenheiro"],
  "cronograma.linha_base": ["direcao", "engenheiro"],
  "cronograma.avanco": ["direcao", "engenheiro", "fiscal"],
  "medicao.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro"],
  "medicao.elaborar": ["direcao", "engenheiro", "fiscal"],
  "medicao.atestar": ["direcao", "fiscal"],
  "medicao.aprovar": ["direcao", "gestor_contrato"],
  "medicao.ajustar": ["direcao", "gestor_contrato", "fiscal", "engenheiro", "financeiro"],
  "pagamento.registrar": ["direcao", "administrativo", "financeiro"],
  "aditivo.elaborar": ["direcao", "gestor_contrato", "engenheiro", "administrativo"],
  "aditivo.assinar": ["direcao", "gestor_contrato"],
  "revisao.registrar": ["direcao", "gestor_contrato", "administrativo"],
  "diario.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "campo", "contratada"],
  "diario.lancar": ["direcao", "engenheiro", "fiscal", "campo", "contratada"],
  "diario.assinar": ["direcao", "engenheiro", "contratada"],
  "diario.visto": ["direcao", "gestor_contrato", "fiscal"],
  "diario.ajustar_avanco": ["direcao", "fiscal"],
  "qualidade.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "campo", "contratada"],
  "qualidade.registrar": ["direcao", "engenheiro", "fiscal"],
  "qualidade.corrigir": ["direcao", "engenheiro", "campo", "contratada"],
  "qualidade.verificar": ["direcao", "fiscal"],
  "seguranca.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "campo", "contratada"],
  "seguranca.registrar": ["direcao", "engenheiro", "fiscal", "campo", "contratada"],
  "seguranca.encerrar": ["direcao", "engenheiro", "fiscal"],
  "suprimentos.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo"],
  "suprimentos.requisitar": ["direcao", "engenheiro", "campo"],
  "suprimentos.aprovar": ["direcao", "engenheiro", "gestor_contrato"],
  "suprimentos.comprar": ["direcao", "gestor_contrato", "administrativo"],
  "suprimentos.estoque": ["direcao", "engenheiro", "administrativo", "campo"],
  "equipes.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo"],
  "equipes.gerenciar": ["direcao", "engenheiro", "administrativo"],
  "equipes.apontar": ["direcao", "engenheiro", "campo"],
  "documentos.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo", "contratada"],
  "documentos.enviar": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "contratada"],
  "documentos.dispensar": ["direcao", "engenheiro"],
  "gerencial.ver": ["direcao", "gestor_contrato", "engenheiro", "administrativo", "financeiro"],
  "cotacao.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro"],
  "cotacao.solicitar": ["direcao", "gestor_contrato", "engenheiro", "administrativo"],
  "cotacao.apurar": ["direcao", "gestor_contrato", "engenheiro"],
  "cotacao.homologar": ["direcao", "gestor_contrato"],
  "imovel.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo"],
  "imovel.gerenciar": ["direcao", "engenheiro", "administrativo"],
  "veiculo.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo"],
  "veiculo.gerenciar": ["direcao", "administrativo"],
  "os.ver": ["direcao", "gestor_contrato", "engenheiro", "fiscal", "administrativo", "financeiro", "campo"],
  "os.gerenciar": ["direcao", "gestor_contrato", "engenheiro", "administrativo"],
};

/** O administrador do sistema pode tudo. Os demais seguem a matriz por perfil. */
export function pode(quem: Quem, acao: Acao): boolean {
  if (quem.administrador) return true;
  if (acao === "usuario.gerenciar") return false;
  return MATRIZ[acao].includes(quem.perfil);
}

/** Perfis que a matriz libera para a ação, na ordem em que estão cadastrados. Cópia: a matriz não se altera por aqui. */
export function perfisDe(acao: Exclude<Acao, "usuario.gerenciar">): Perfil[] {
  return [...MATRIZ[acao]];
}

/**
 * Se a tarefa é do perfil da pessoa, sem a exceção do administrador do sistema.
 * Serve para dizer de quem é a vez: o administrador pode tudo, mas a próxima ação dele segue o cargo.
 */
export function cabeAoPerfil(quem: Quem, acao: Acao): boolean {
  if (acao === "usuario.gerenciar") return quem.administrador;
  return MATRIZ[acao].includes(quem.perfil);
}

export class SemPermissao extends Error {
  constructor(mensagem = "Sem permissão para esta ação.") {
    super(mensagem);
    this.name = "SemPermissao";
  }
}

export function exigir(quem: Quem, acao: Acao) {
  if (!pode(quem, acao)) throw new SemPermissao();
}

/** Diz se o perfil consegue abrir o destino de um atalho. Atalhos para páginas fechadas ao perfil não devem aparecer. */
export function podeAbrir(quem: Quem, href: string): boolean {
  const h = href.split(/[?#]/)[0];
  if (h.startsWith("/orcamentos/novo") || h.startsWith("/orcamentos/importar") || h.endsWith("/montar")) return pode(quem, "orcamento.editar");
  if (h.includes("/cotacoes/nova")) return pode(quem, "cotacao.solicitar");
  if (h.startsWith("/cotacoes/")) return pode(quem, "cotacao.ver");
  if (h.startsWith("/orcamentos/")) return pode(quem, "orcamento.ver");
  if (h.startsWith("/contratos/novo")) return pode(quem, "contrato.editar");
  if (h.startsWith("/contratos/") || h.startsWith("/aditivos/")) return pode(quem, "contrato.ver");
  if (h.startsWith("/nao-conformidades/")) return pode(quem, "qualidade.ver");
  if (h.startsWith("/seguranca/")) return pode(quem, "seguranca.ver");
  if (h.endsWith("/cronograma")) return pode(quem, "cronograma.ver");
  if (h === "/pagamentos/registrar") return pode(quem, "pagamento.registrar");
  if (h.startsWith("/medicoes/") || h.endsWith("/medicoes") || h === "/pagamentos") return pode(quem, "medicao.ver");
  if (h.startsWith("/diario/")) return pode(quem, "diario.ver");
  if (/^\/obras\/[^/]+\/editar$/.test(h)) return pode(quem, "obra.editar");
  if (h === "/imoveis/novo" || /^\/imoveis\/[^/]+\/editar$/.test(h)) return pode(quem, "imovel.gerenciar");
  if (h.startsWith("/imoveis")) return pode(quem, "imovel.ver");
  if (h.startsWith("/veiculos")) return pode(quem, "veiculo.ver");
  if (h.startsWith("/ordens-servico")) return pode(quem, "os.ver");
  return true;
}

/** Perfis que acompanham os contratos da casa mesmo sem estar ligados a uma obra. */
const CENTRAIS_DE_CONTRATO: Perfil[] = ["gestor_contrato", "administrativo", "financeiro"];

/**
 * Filtro SQL de acesso ao contrato (alias k). Quem vê todas as obras vê tudo. Os demais veem os contratos
 * das obras a que estão ligados; contrato sem obra, os perfis centrais e quem foi designado nele.
 * Usa um único parâmetro, o id do ator, na posição n.
 */
export function acessoAoContrato(a: Quem & { id: string }, n: number) {
  if (pode(a, "obra.ver_todas")) return { sql: "true", params: [] as unknown[] };
  const central = a.administrador || CENTRAIS_DE_CONTRATO.includes(a.perfil);
  return {
    sql: `(exists (select 1 from vinculo_obra v where v.obra_id = k.obra_id and v.usuario_id = $${n} and (v.fim is null or v.fim >= hoje_local()))
       or (k.obra_id is null and (${central ? "true" : "false"} or k.gestor_id = $${n} or k.fiscal_id = $${n} or k.criado_por = $${n})))`,
    params: [a.id] as unknown[],
  };
}
