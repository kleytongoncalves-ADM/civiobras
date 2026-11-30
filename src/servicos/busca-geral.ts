import { comContexto, type Contexto } from "../lib/db";
import { type Ator } from "./obras";
import { pode } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

export type Achado = { id: string; titulo: string; linha: string; href: string };
export type ResultadoBusca = { obras: Achado[]; orcamentos: Achado[]; contratos: Achado[]; cotacoes: Achado[]; empresas: Achado[] };

const LIMITE = 8;

/**
 * Busca geral do topo: um termo procura ao mesmo tempo em obras, orçamentos, contratos, cotações e
 * empresas, sem diferenciar acento e maiúscula. CNPJ e números podem ser digitados com ou sem pontuação.
 * Cada grupo respeita o perfil (quem não vê contratos não recebe contratos) e as obras a que a pessoa tem acesso.
 */
export async function buscaGeral(a: Ator, termo: string): Promise<ResultadoBusca> {
  const t = termo.trim();
  const vazio: ResultadoBusca = { obras: [], orcamentos: [], contratos: [], cotacoes: [], empresas: [] };
  if (t.length < 2) return vazio;
  const todas = pode(a, "obra.ver_todas");
  return comContexto(ctx(a), async (c) => {
    // Palavras na ordem digitada, com o que houver entre elas: "creche jardim" acha "Creche Municipal Jardim".
    const p = `%${t.replace(/[\\%_]/g, "\\$&").split(/\s+/).join("%")}%`;
    const dig = t.replace(/\D/g, "");
    const cnpj = dig.length >= 4 ? `%${dig}%` : "-";
    // $1 = termo, $2 = usuário (quando não vê todas), $3 = dígitos do CNPJ (só onde usa).
    const acesso = (col: string) => todas ? "true"
      : `exists (select 1 from vinculo_obra v where v.obra_id = ${col} and v.usuario_id = $2 and (v.fim is null or v.fim >= hoje_local()))`;
    const em = (col: string) => `unaccent_simples(coalesce(${col}, '')) like unaccent_simples($1)`;
    const args = todas ? [p] : [p, a.id];
    const nCnpj = todas ? "$2" : "$3";
    const argsCnpj = [...args, cnpj];
    const nada = Promise.resolve({ rows: [] as Record<string, unknown>[] });

    const [obras, orcamentos, contratos, cotacoes, empresas] = await Promise.all([
      c.query(
        `select o.id, o.nome, o.codigo, o.municipio, o.uf from obra o
          where ${acesso("o.id")} and (${em("o.nome")} or ${em("o.codigo")} or ${em("o.municipio")} or ${em("o.endereco")}
                or ${em("o.processo_administrativo")} or ${em("o.licitacao")} or ${em("o.convenio")})
          order by o.criado_em desc limit ${LIMITE}`, args),
      pode(a, "orcamento.ver") ? c.query(
        `select r.id, r.nome, r.numero, r.versao, r.situacao, b.nome as obra from orcamento r join obra b on b.id = r.obra_id
          where ${acesso("r.obra_id")} and r.situacao <> 'cancelado' and (${em("r.nome")} or ${em("b.nome")} or ${em("b.codigo")})
          order by r.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "contrato.ver") ? c.query(
        `select k.id, k.numero, k.objeto, k.situacao, e.razao_social as empresa, b.nome as obra
           from contrato k join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
          where ${acesso("k.obra_id")} and (${em("k.numero")} or ${em("k.objeto")} or ${em("k.processo")} or ${em("e.razao_social")} or e.cnpj like ${nCnpj})
          order by k.criado_em desc limit ${LIMITE}`, argsCnpj) : nada,
      pode(a, "cotacao.ver") ? c.query(
        `select s.id, s.numero, s.titulo, s.situacao, b.nome as obra from solicitacao_cotacao s join obra b on b.id = s.obra_id
          where ${acesso("s.obra_id")} and s.situacao <> 'cancelada' and (${em("s.titulo")} or ${em("b.nome")})
          order by s.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "contrato.ver") || pode(a, "cotacao.ver") ? c.query(
        `select e.id, e.razao_social, e.cnpj, e.tipo from empresa e where (${em("e.razao_social")} or e.cnpj like $2)
          order by e.razao_social limit ${LIMITE}`, [p, cnpj]) : nada,
    ]);
    const sit = (s: unknown) => String(s ?? "").replace(/_/g, " ");
    const fmtCnpj = (v: string) => v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
    return {
      obras: obras.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string, linha: [r.codigo, [r.municipio, r.uf].filter(Boolean).join(" / ")].filter(Boolean).join(" · "), href: `/obras/${r.id}` })),
      orcamentos: orcamentos.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string, linha: `Orçamento ${String(r.numero).padStart(3, "0")} v${r.versao} · ${sit(r.situacao)} · ${r.obra}`, href: `/orcamentos/${r.id}` })),
      contratos: contratos.rows.map((r) => ({ id: r.id as string, titulo: `Contrato ${r.numero}`, linha: [r.empresa, r.obra, sit(r.situacao)].filter(Boolean).join(" · "), href: `/contratos/${r.id}` })),
      cotacoes: cotacoes.rows.map((r) => ({ id: r.id as string, titulo: r.titulo as string, linha: `Cotação ${r.numero ?? "sem número"} · ${sit(r.situacao)} · ${r.obra}`, href: `/cotacoes/${r.id}` })),
      empresas: empresas.rows.map((r) => ({ id: r.id as string, titulo: r.razao_social as string, linha: `CNPJ ${fmtCnpj(r.cnpj as string)} · ${r.tipo}`, href: r.tipo === "fornecedor" ? "/suprimentos/fornecedores" : "/contratos/empresas" })),
    };
  });
}
