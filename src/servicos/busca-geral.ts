import { comContexto, type Contexto } from "../lib/db";
import { type Ator } from "./obras";
import { pode } from "./permissoes";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

export type Achado = { id: string; titulo: string; linha: string; href: string };
export type GrupoBusca = "obras" | "orcamentos" | "contratos" | "medicoes" | "documentos" | "cotacoes" | "empresas";
/** Os achados de cada grupo e, em `mais`, os grupos que têm mais resultados do que os mostrados. */
export type ResultadoBusca = Record<GrupoBusca, Achado[]> & { mais: GrupoBusca[] };

export const LIMITE_BUSCA = 8;
// Busca um a mais do que mostra: é assim que se sabe, com certeza, se há mais resultados.
const LIMITE = LIMITE_BUSCA + 1;

/**
 * Busca geral do topo: um termo procura ao mesmo tempo em obras, orçamentos, contratos, medições (também pela
 * nota fiscal, pelo empenho e pela ordem bancária), documentos, cotações e empresas, sem diferenciar acento e maiúscula. CNPJ e números podem ser digitados com ou sem pontuação.
 * Cada grupo respeita o perfil (quem não vê contratos não recebe contratos) e as obras a que a pessoa tem acesso.
 */
export async function buscaGeral(a: Ator, termo: string): Promise<ResultadoBusca> {
  const t = termo.trim();
  const vazio: ResultadoBusca = { obras: [], orcamentos: [], contratos: [], medicoes: [], documentos: [], cotacoes: [], empresas: [], mais: [] };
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

    const [obras, orcamentos, contratos, cotacoes, empresas, medicoes, documentos] = await Promise.all([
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
      pode(a, "medicao.ver") ? c.query(
        `select m.id, m.numero, m.ajuste, m.situacao, k.numero as contrato, b.codigo as obra, e.razao_social as empresa,
                (select string_agg(distinct x, ' · ') from (
                   select 'NF ' || n.numero as x from nota_fiscal n where n.medicao_id = m.id and ${em("n.numero")}
                   union all select 'empenho ' || g.empenho from pagamento g where g.medicao_id = m.id and ${em("g.empenho")}
                   union all select 'ordem bancária ' || g.ordem_bancaria from pagamento g where g.medicao_id = m.id and ${em("g.ordem_bancaria")}) y) as achou
           from medicao m join contrato k on k.id = m.contrato_id join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
          where ${acesso("k.obra_id")} and m.situacao <> 'cancelada' and (
                exists (select 1 from nota_fiscal n where n.medicao_id = m.id and ${em("n.numero")})
             or exists (select 1 from pagamento g where g.medicao_id = m.id and (${em("g.empenho")} or ${em("g.ordem_bancaria")} or ${em("g.liquidacao")}))
             or ${em("'medicao ' || lpad(m.numero::text, 2, '0') || ' ' || b.codigo || ' contrato ' || k.numero")})
          order by m.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "documentos.ver") ? c.query(
        `select d.id, d.titulo, d.numero, d.tipo, b.codigo as obra from documento d join obra b on b.id = d.obra_id
          where ${acesso("d.obra_id")} and d.superado_por is null
            and (${em("d.titulo")} or ${em("d.numero")} or ${em("d.tipo")} or ${em("d.profissional")} or ${em("d.emissor")})
          order by d.criado_em desc limit ${LIMITE}`, args) : nada,
    ]);
    const sit = (s: unknown) => String(s ?? "").replace(/_/g, " ");
    const fmtCnpj = (v: string) => v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
    const r: ResultadoBusca = {
      obras: obras.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string, linha: [r.codigo, [r.municipio, r.uf].filter(Boolean).join(" / ")].filter(Boolean).join(" · "), href: `/obras/${r.id}` })),
      orcamentos: orcamentos.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string, linha: `Orçamento ${String(r.numero).padStart(3, "0")} v${r.versao} · ${sit(r.situacao)} · ${r.obra}`, href: `/orcamentos/${r.id}` })),
      contratos: contratos.rows.map((r) => ({ id: r.id as string, titulo: `Contrato ${r.numero}`, linha: [r.empresa, r.obra, sit(r.situacao)].filter(Boolean).join(" · "), href: `/contratos/${r.id}` })),
      cotacoes: cotacoes.rows.map((r) => ({ id: r.id as string, titulo: r.titulo as string, linha: `Cotação ${r.numero ?? "sem número"} · ${sit(r.situacao)} · ${r.obra}`, href: `/cotacoes/${r.id}` })),
      empresas: empresas.rows.map((r) => ({ id: r.id as string, titulo: r.razao_social as string, linha: `CNPJ ${fmtCnpj(r.cnpj as string)} · ${r.tipo}`, href: r.tipo === "fornecedor" ? "/suprimentos/fornecedores" : "/contratos/empresas" })),
      medicoes: medicoes.rows.map((r) => ({ id: r.id as string, titulo: `Medição ${String(r.numero).padStart(2, "0")}${r.ajuste ? " (ajuste)" : ""} · contrato ${r.contrato}`,
        linha: [r.obra, r.empresa, sit(r.situacao), r.achou].filter(Boolean).join(" · "), href: `/medicoes/${r.id}` })),
      documentos: documentos.rows.map((r) => ({ id: r.id as string, titulo: r.titulo as string,
        linha: [r.tipo, r.numero ? `nº ${r.numero}` : null, r.obra].filter(Boolean).join(" · "), href: `/documentos/${r.id}` })),
      mais: [],
    };
    for (const g of ["obras", "orcamentos", "contratos", "medicoes", "documentos", "cotacoes", "empresas"] as GrupoBusca[]) {
      if (r[g].length > LIMITE_BUSCA) { r.mais.push(g); r[g] = r[g].slice(0, LIMITE_BUSCA); }
    }
    return r;
  });
}
