import { abaTabela, capa, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { mesAno, unidadeMedida } from "@/lib/formato";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { coberturaDasBases, type Pendencia } from "@/servicos/catalogo-bases";
import { ROTULO_CONFERENCIA, ROTULO_FONTE_CURTO, ROTULO_SITUACAO_MATRIZ } from "../rotulos";

const COLUNAS_PENDENCIA = [
  { titulo: "Fonte", largura: 10 }, { titulo: "Tipo", largura: 12 }, { titulo: "Código", largura: 16 },
  { titulo: "Descrição", largura: 70 }, { titulo: "Unid.", largura: 8, alinhar: "center" as const }, { titulo: "Motivo", largura: 40 },
];
const linhasPendencia = (l: Pendencia[]) => l.map((p): Linha => ({ valores: [ROTULO_FONTE_CURTO[p.fonte] ?? p.fonte, p.tipo === "insumo" ? "Insumo" : "Composição", p.codigo, p.descricao, unidadeMedida(p.unidade), p.motivo] }));

export async function GET() {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  if (!pode(ator, "orcamento.ver")) return new Response("Sem acesso.", { status: 404 });
  const c = await coberturaDasBases(ator);
  const fontes = [...new Set(c.tabelas.map((t) => t.fonte))];
  const doc = { orgao: u.orgaoNome, titulo: "Cobertura das bases de preços", subtitulo: c.tabelas.map((t) => `${ROTULO_FONTE_CURTO[t.fonte]} ${mesAno(`${t.mes}-01`)}`).filter((x, i, a) => a.indexOf(x) === i).join(" · "), geradoEm: new Date(c.geradoEm), geradoPor: u.nome };
  const wb = novaPasta(doc);
  const carregados = c.tabelas.reduce((s, t) => s + t.carregados, 0), utilizaveis = c.tabelas.reduce((s, t) => s + t.utilizaveis, 0);
  await capa(wb, doc, [
    ["Tabelas liberadas", String(c.tabelas.length)],
    ["Registros carregados", carregados.toLocaleString("pt-BR")],
    ["Utilizáveis (com preço)", utilizaveis.toLocaleString("pt-BR")],
    ["Catálogo do modo construção", `${c.catalogo.length} usos de código, ${c.catalogo.filter((r) => r.situacao !== "ok").length} com pendência`],
  ]);
  await abaTabela(wb, doc, "Tabelas", {
    titulo: "Carregados, pesquisáveis e utilizáveis por tabela", paisagem: true,
    colunas: [
      { titulo: "Fonte", largura: 10 }, { titulo: "Local", largura: 16 }, { titulo: "Competência", largura: 12, alinhar: "center" }, { titulo: "Regime", largura: 16 },
      { titulo: "Composições", largura: 12, formato: "#,##0" }, { titulo: "Com preço", largura: 11, formato: "#,##0" }, { titulo: "Sem estrutura", largura: 12, formato: "#,##0" },
      { titulo: "Insumo sem preço", largura: 14, formato: "#,##0" }, { titulo: "Sem classificação", largura: 14, formato: "#,##0" }, { titulo: "Quantidade informada", largura: 14, formato: "#,##0" },
      { titulo: "Insumos", largura: 10, formato: "#,##0" }, { titulo: "Insumos com preço", largura: 14, formato: "#,##0" },
      { titulo: "Pesquisáveis", largura: 12, formato: "#,##0" }, { titulo: "Utilizáveis", largura: 12, formato: "#,##0" },
    ],
    linhas: c.tabelas.map((t): Linha => ({ valores: [ROTULO_FONTE_CURTO[t.fonte], t.localidade, mesAno(`${t.mes}-01`), t.regime === "desonerado" ? "Desonerado" : "Não desonerado",
      t.composicoes.carregadas, t.composicoes.comPreco, t.composicoes.semEstrutura, t.composicoes.insumoSemPreco, t.composicoes.semAssunto, t.composicoes.quantidadeInformada,
      t.insumos.carregados, t.insumos.comPreco, t.composicoes.pesquisaveis + t.insumos.pesquisaveis, t.utilizaveis] })),
  });
  await abaTabela(wb, doc, "Especialidades", {
    titulo: "Registros com preço por tipo de obra e disciplina", paisagem: true,
    colunas: [{ titulo: "Tipo de obra", largura: 22 }, { titulo: "Disciplina", largura: 30 },
      ...fontes.flatMap((f) => [{ titulo: `${ROTULO_FONTE_CURTO[f]} com preço`, largura: 14, formato: "#,##0" }, { titulo: `${ROTULO_FONTE_CURTO[f]} encontrados`, largura: 14, formato: "#,##0" }]),
      { titulo: "Situação", largura: 16 }],
    linhas: c.matriz.map((l): Linha => ({ valores: [l.contexto, l.disciplina, ...fontes.flatMap((f) => [l.porFonte[f]?.comPreco ?? 0, l.porFonte[f]?.encontrados ?? 0]), ROTULO_SITUACAO_MATRIZ[l.situacao][0]] })),
  });
  await abaTabela(wb, doc, "Catálogo", {
    titulo: "Códigos do catálogo do modo construção", paisagem: true,
    colunas: [{ titulo: "Item", largura: 24 }, { titulo: "Serviço", largura: 30 }, { titulo: "Referência", largura: 16 }, { titulo: "Unid. do desenho", largura: 12, alinhar: "center" }, { titulo: "Situação", largura: 18 }, { titulo: "Detalhe", largura: 70 }],
    linhas: c.catalogo.map((r): Linha => ({ valores: [r.item, r.regra, r.ref, unidadeMedida(r.unidadeRegra), ROTULO_CONFERENCIA[r.situacao][0], r.detalhe] })),
  });
  await abaTabela(wb, doc, "Sem preço", { titulo: "Registros sem preço válido na competência", paisagem: true, colunas: COLUNAS_PENDENCIA, linhas: linhasPendencia(c.pendencias) });
  await abaTabela(wb, doc, "Sem classificação", { titulo: "Composições sem grupo na base oficial", paisagem: true, colunas: COLUNAS_PENDENCIA, linhas: linhasPendencia(c.semAssunto) });
  await abaTabela(wb, doc, "Quantidade informada", { titulo: "Serviços sem medida no desenho", paisagem: true, colunas: COLUNAS_PENDENCIA, linhas: linhasPendencia(c.quantidadeInformada) });
  await abaTabela(wb, doc, "Confundíveis", {
    titulo: "Códigos que podem ser confundidos", paisagem: true,
    colunas: [{ titulo: "Código", largura: 16 }, { titulo: "Ocorrências", largura: 70 }, { titulo: "Observação", largura: 50 }],
    linhas: c.confundiveis.map((x): Linha => ({ valores: [x.codigo, x.ocorrencias, x.motivo] })),
  });
  return responderPlanilha(wb, "cobertura-das-bases.xlsx");
}
