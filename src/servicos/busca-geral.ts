import { comContexto, type Contexto } from "../lib/db";
import { type Ator } from "./obras";
import { pode } from "./permissoes";
import { ROTULO_TIPO_IMOVEL, type TipoImovel } from "./imoveis";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });

export type Achado = { id: string; titulo: string; linha: string; href: string };
export type GrupoBusca = "imoveis" | "obras" | "orcamentos" | "contratos" | "medicoes" | "documentos" | "cotacoes" | "empresas";
/** Os achados de cada grupo e, em `mais`, os grupos que têm mais resultados do que os mostrados. */
/** Os achados de cada grupo, em `mais` os grupos que têm mais resultados do que os mostrados e, em `direto`, o endereço
 * quando o termo pede um registro só ("medição 03 aprovada", "contrato 045/2026") e ele é o único achado do grupo. */
export type ResultadoBusca = Record<GrupoBusca, Achado[]> & { mais: GrupoBusca[]; direto: string | null };

export const LIMITE_BUSCA = 8;
// Busca um a mais do que mostra: é assim que se sabe, com certeza, se há mais resultados.
const LIMITE = LIMITE_BUSCA + 1;

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "em", "no", "na", "nos", "nas", "para", "com", "por", "n", "no.", "nº", "n."]);

/** Separa o termo em palavras (sem acento, sem as palavras vazias) e reconhece "medição 03" e "contrato ..." no começo. */
export function lerTermo(termo: string) {
  let t = semAcento(termo.trim());
  let numeroMedicao: number | null = null;
  const m = /(^|\s)medi(?:cao|coes)\s*(?:n\.?|no|nº|numero)?\s*0*(\d{1,3})(?=\s|$)/.exec(t);
  if (m) { numeroMedicao = Number(m[2]); t = `${t.slice(0, m.index)} medicao ${t.slice(m.index + m[0].length)}`; }
  const palavras = t.split(/\s+/).filter((w) => w && !PALAVRAS_VAZIAS.has(w));
  return { palavras: palavras.length ? palavras : [t], numeroMedicao, tipo: palavras[0] ?? null };
}

/**
 * Busca geral do topo: um termo procura ao mesmo tempo em imóveis, obras, orçamentos, contratos, medições, documentos, cotações e empresas,
 * sem diferenciar acento e maiúscula. Cada palavra precisa aparecer no registro, em qualquer ordem: "medição 03 aprovada",
 * "ART execução OB-2026-006", "empenho 2026NE0101", "processo 2026/55", "fornecedor cimento". CNPJ vai com ou sem pontuação.
 * Cada grupo respeita o perfil (quem não vê contratos não recebe contratos) e as obras a que a pessoa tem acesso.
 */
export async function buscaGeral(a: Ator, termo: string): Promise<ResultadoBusca> {
  const t = termo.trim();
  const vazio: ResultadoBusca = { imoveis: [], obras: [], orcamentos: [], contratos: [], medicoes: [], documentos: [], cotacoes: [], empresas: [], mais: [], direto: null };
  if (t.length < 2) return vazio;
  const todas = pode(a, "obra.ver_todas");
  const lido = lerTermo(t);
  return comContexto(ctx(a), async (c) => {
    const padroes = lido.palavras.map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`);
    // $1 = padrões (um por palavra), $2 = usuário (quando não vê todas).
    const acesso = (col: string) => todas ? "true"
      : `exists (select 1 from vinculo_obra v where v.obra_id = ${col} and v.usuario_id = $2 and (v.fim is null or v.fim >= hoje_local()))`;
    const todasAsPalavras = (...cols: string[]) => `unaccent_simples(concat_ws(' ', ${cols.join(", ")})) like all ($1::text[])`;
    const algumaPalavra = (col: string) => `unaccent_simples(coalesce(${col}, '')) like any ($1::text[])`;
    const cnpjFmt = (col: string) => `regexp_replace(${col}, '^(\\d{2})(\\d{3})(\\d{3})(\\d{4})(\\d{2})$', '\\1.\\2.\\3/\\4-\\5')`;
    const args = todas ? [padroes] : [padroes, a.id];
    const nada = Promise.resolve({ rows: [] as Record<string, unknown>[] });
    const situacaoMedicao = `case m.situacao when 'rascunho' then 'em elaboracao rascunho' when 'atestada' then 'atestada' when 'aprovada' then 'aprovada' else m.situacao::text end`;
    const paga = `case when m.situacao = 'aprovada' and coalesce((select sum(valor) from pagamento where medicao_id = m.id), 0) >= m.valor_liquido then 'paga' end`;

    const [obras, orcamentos, contratos, cotacoes, empresas, medicoes, documentos, imoveis] = await Promise.all([
      c.query(
        `select o.id, o.nome, o.codigo, o.municipio, o.uf from obra o
          where ${acesso("o.id")} and ${todasAsPalavras("'obra'", "o.codigo", "o.nome", "o.municipio", "o.uf", "o.endereco", "'processo'", "o.processo_administrativo",
            "'licitacao'", "o.licitacao", "'convenio'", "o.convenio", "'art'", "o.art_numero", "'ordem de servico os'", "o.ordem_servico_numero", "(select i.nome from imovel i where i.id = o.imovel_id)")}
          order by o.criado_em desc limit ${LIMITE}`, args),
      pode(a, "orcamento.ver") ? c.query(
        `select r.id, r.nome, r.numero, r.versao, r.situacao, b.nome as obra from orcamento r join obra b on b.id = r.obra_id
          where ${acesso("r.obra_id")} and r.situacao <> 'cancelado'
            and ${todasAsPalavras("'orcamento'", "r.nome", "lpad(r.numero::text, 3, '0')", "'v' || r.versao", "r.situacao::text", "b.nome", "b.codigo")}
          order by r.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "contrato.ver") ? c.query(
        `select k.id, k.numero, k.objeto, k.situacao, e.razao_social as empresa, b.nome as obra
           from contrato k join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
          where ${acesso("k.obra_id")} and ${todasAsPalavras("'contrato'", "k.numero", "k.objeto", "'processo'", "k.processo", "e.razao_social", "e.cnpj", cnpjFmt("e.cnpj"),
            "b.nome", "b.codigo", "k.situacao::text")}
          order by k.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "cotacao.ver") ? c.query(
        `select s.id, s.numero, s.titulo, s.situacao, b.nome as obra from solicitacao_cotacao s join obra b on b.id = s.obra_id
          where ${acesso("s.obra_id")} and s.situacao <> 'cancelada' and ${todasAsPalavras("'cotacao'", "s.numero::text", "s.titulo", "s.situacao::text", "b.nome", "b.codigo")}
          order by s.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "contrato.ver") || pode(a, "cotacao.ver") ? c.query(
        `select e.id, e.razao_social, e.cnpj, e.tipo from empresa e
          where ${todasAsPalavras("e.razao_social", "'cnpj'", "e.cnpj", cnpjFmt("e.cnpj"), "e.tipo::text", "case when e.tipo::text = 'fornecedor' then 'fornecedores' else 'empresa contratada' end")}
          order by e.razao_social limit ${LIMITE}`, [padroes]) : nada,
      pode(a, "medicao.ver") ? c.query(
        `select m.id, m.numero, m.ajuste, m.situacao, k.numero as contrato, b.codigo as obra, e.razao_social as empresa,
                (select string_agg(distinct x, ' · ') from (
                   select 'NF ' || n.numero as x from nota_fiscal n where n.medicao_id = m.id and ${algumaPalavra("n.numero")}
                   union all select 'empenho ' || g.empenho from pagamento g where g.medicao_id = m.id and ${algumaPalavra("g.empenho")}
                   union all select 'ordem bancária ' || g.ordem_bancaria from pagamento g where g.medicao_id = m.id and ${algumaPalavra("g.ordem_bancaria")}) y) as achou
           from medicao m join contrato k on k.id = m.contrato_id join obra b on b.id = k.obra_id left join empresa e on e.id = k.empresa_id
          where ${acesso("k.obra_id")} and m.situacao <> 'cancelada'${lido.numeroMedicao != null ? ` and m.numero = ${lido.numeroMedicao}` : ""}
            and ${todasAsPalavras("'medicao'", "lpad(m.numero::text, 2, '0')", "case when m.ajuste then 'ajuste' end", situacaoMedicao, paga, "b.codigo", "b.nome",
              "'contrato'", "k.numero", "e.razao_social",
              "(select string_agg('nf nota fiscal ' || n.numero, ' ') from nota_fiscal n where n.medicao_id = m.id)",
              "(select string_agg(concat_ws(' ', 'empenho', g.empenho, 'liquidacao', g.liquidacao, 'ordem bancaria ob', g.ordem_bancaria, 'pagamento'), ' ') from pagamento g where g.medicao_id = m.id)")}
          order by m.criado_em desc limit ${LIMITE}`, args) : nada,
      pode(a, "documentos.ver") ? c.query(
        `select d.id, d.titulo, d.numero, d.tipo, b.codigo as obra from documento d join obra b on b.id = d.obra_id
          where ${acesso("d.obra_id")} and d.superado_por is null
            and ${todasAsPalavras("'documento'", "d.titulo", "d.numero", "d.tipo", "case when d.categoria::text = 'art_rrt' then 'art rrt' else d.categoria::text end",
              "d.profissional", "d.emissor", "d.conselho", "d.registro", "b.codigo", "b.nome")}
          order by d.criado_em desc limit ${LIMITE}`, args) : nada,
      // Imóvel é do órgão inteiro: quem consulta imóveis vê todos, como na lista.
      pode(a, "imovel.ver") ? c.query(
        `select i.id, i.nome, i.tipo, i.municipio, i.uf, i.situacao from imovel i
          where ${todasAsPalavras("'imovel'", "i.nome", "i.codigo", "i.tipo", "i.municipio", "i.uf", "i.endereco", "i.cep", "case when i.situacao = 'inativo' then 'inativo' end")}
          order by i.situacao, i.nome limit ${LIMITE}`, [padroes]) : nada,
    ]);
    const sit = (s: unknown) => String(s ?? "").replace(/_/g, " ");
    const fmtCnpj = (v: string) => v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
    const r: ResultadoBusca = {
      imoveis: imoveis.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string,
        linha: [ROTULO_TIPO_IMOVEL[r.tipo as TipoImovel], [r.municipio, r.uf].filter(Boolean).join(" / "), r.situacao === "inativo" ? "inativo" : null].filter(Boolean).join(" · "), href: `/imoveis/${r.id}` })),
      obras: obras.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string, linha: [r.codigo, [r.municipio, r.uf].filter(Boolean).join(" / ")].filter(Boolean).join(" · "), href: `/obras/${r.id}` })),
      orcamentos: orcamentos.rows.map((r) => ({ id: r.id as string, titulo: r.nome as string, linha: `Orçamento ${String(r.numero).padStart(3, "0")} v${r.versao} · ${sit(r.situacao)} · ${r.obra}`, href: `/orcamentos/${r.id}` })),
      contratos: contratos.rows.map((r) => ({ id: r.id as string, titulo: `Contrato ${r.numero}`, linha: [r.empresa, r.obra, sit(r.situacao)].filter(Boolean).join(" · "), href: `/contratos/${r.id}` })),
      cotacoes: cotacoes.rows.map((r) => ({ id: r.id as string, titulo: r.titulo as string, linha: `Cotação ${r.numero ?? "sem número"} · ${sit(r.situacao)} · ${r.obra}`, href: `/cotacoes/${r.id}` })),
      empresas: empresas.rows.map((r) => ({ id: r.id as string, titulo: r.razao_social as string, linha: `CNPJ ${fmtCnpj(r.cnpj as string)} · ${r.tipo}`, href: r.tipo === "fornecedor" ? "/suprimentos/fornecedores" : "/contratos/empresas" })),
      medicoes: medicoes.rows.map((r) => ({ id: r.id as string, titulo: `Medição ${String(r.numero).padStart(2, "0")}${r.ajuste ? " (ajuste)" : ""} · contrato ${r.contrato}`,
        linha: [r.obra, r.empresa, sit(r.situacao), r.achou].filter(Boolean).join(" · "), href: `/medicoes/${r.id}` })),
      documentos: documentos.rows.map((r) => ({ id: r.id as string, titulo: r.titulo as string,
        linha: [r.tipo, r.numero ? `nº ${r.numero}` : null, r.obra].filter(Boolean).join(" · "), href: `/documentos/${r.id}` })),
      mais: [], direto: null,
    };
    for (const g of ["imoveis", "obras", "orcamentos", "contratos", "medicoes", "documentos", "cotacoes", "empresas"] as GrupoBusca[]) {
      if (r[g].length > LIMITE_BUSCA) { r.mais.push(g); r[g] = r[g].slice(0, LIMITE_BUSCA); }
    }
    // Pedido de um registro só: abre direto quando ele é o único do grupo.
    if (lido.numeroMedicao != null && r.medicoes.length === 1) r.direto = r.medicoes[0].href;
    else if (lido.tipo === "contrato" && r.contratos.length === 1 && lido.palavras.length > 1) r.direto = r.contratos[0].href;
    return r;
  });
}
