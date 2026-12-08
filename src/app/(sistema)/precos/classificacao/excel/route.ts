import { abaTabela, capa, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { unidadeMedida } from "@/lib/formato";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { coberturaDasClasses, matrizDoCatalogo } from "@/servicos/matriz-classificacao";
import { pode } from "@/servicos/permissoes";
import { ROTULO_FONTE } from "@/servicos/precos";
import { ROTULO_CONFERENCIA } from "../../cobertura/rotulos";

const SITUACAO: Record<string, string> = { a_revisar: "A revisar", validado: "Validado", sem_classe: "Sem classe" };

export async function GET() {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  if (!pode(ator, "orcamento.ver")) return new Response("Sem acesso.", { status: 404 });
  const [cl, m] = await Promise.all([coberturaDasClasses(ator), matrizDoCatalogo(ator)]);
  const doc = { orgao: u.orgaoNome, titulo: "Classificação dos serviços", subtitulo: "Classe oficial, grupo do catálogo, quantitativo e etapa", geradoEm: new Date(), geradoPor: u.nome };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ...cl.fontes.map((f): [string, string] => [`Composições ${ROTULO_FONTE[f.fonte]} com classe`, `${f.comClasse.toLocaleString("pt-BR")} de ${f.total.toLocaleString("pt-BR")}`]),
    ["Grupos a revisar", String(cl.revisar.filter((g) => g.situacao === "a_revisar").length)],
    ["Serviços do catálogo conferidos", `${m.linhas.filter((l) => l.cobertura === "ok").length} de ${m.linhas.length}`],
  ]);
  await abaTabela(wb, doc, "Matriz", {
    titulo: "Catálogo do modo construção: classificação, quantitativo e etapa", paisagem: true,
    colunas: [
      { titulo: "Grupo do catálogo", largura: 20 }, { titulo: "Item", largura: 22 }, { titulo: "Tipos de obra", largura: 34 }, { titulo: "Serviço", largura: 30 },
      { titulo: "Condição", largura: 18 }, { titulo: "Fonte", largura: 9 }, { titulo: "Código", largura: 14 }, { titulo: "Classe oficial", largura: 10, alinhar: "center" },
      { titulo: "Classificação de origem", largura: 34 }, { titulo: "Grupo na base (assunto)", largura: 24 }, { titulo: "Regra de quantitativo", largura: 30 },
      { titulo: "Unid.", largura: 7, alinhar: "center" }, { titulo: "Etapa sugerida", largura: 20 }, { titulo: "Cobertura", largura: 16 }, { titulo: "Evidência", largura: 60 },
    ],
    linhas: m.linhas.map((l): Linha => ({ valores: [
      l.grupoCatalogo, l.itemNome, l.tiposObra.join(", "), l.servico, l.condicao ?? "", ROTULO_FONTE[l.fonte] ?? l.fonte, l.codigo.replace(/^i:/, ""),
      l.classeOrigem ?? "", l.grupoOrigem ?? "", l.assunto ?? "", l.medida, unidadeMedida(l.unidadeRegra), l.etapa, ROTULO_CONFERENCIA[l.cobertura][0], l.evidencia,
    ] })),
  });
  await abaTabela(wb, doc, "Classes", {
    titulo: "As 29 classes do manual da Caixa e a cobertura nas três bases",
    colunas: [{ titulo: "Classe", largura: 9, alinhar: "center" }, { titulo: "Nome oficial", largura: 50 }, { titulo: "Grupos", largura: 9, formato: "#,##0" },
      { titulo: "SINAPI", largura: 11, formato: "#,##0" }, { titulo: "SICRO", largura: 11, formato: "#,##0" }, { titulo: "SCO-Rio", largura: 11, formato: "#,##0" },
      { titulo: "Candidata a revisar", largura: 14, formato: "#,##0" }],
    linhas: cl.classes.map((c): Linha => ({ valores: [c.sigla, c.nome, c.grupos, c.composicoes.sinapi, c.composicoes.sicro, c.composicoes.sco, c.aRevisar] })),
  });
  await abaTabela(wb, doc, "Grupos a revisar", {
    titulo: "Grupos publicados sem classe única (SINAPI, SICRO e SCO-Rio)", paisagem: true,
    colunas: [{ titulo: "Base", largura: 10 }, { titulo: "Grupo publicado", largura: 50 }, { titulo: "Classes possíveis", largura: 18 }, { titulo: "Composições", largura: 12, formato: "#,##0" },
      { titulo: "Situação", largura: 12 }, { titulo: "Validado por", largura: 20 }, { titulo: "Observação", largura: 50 }],
    linhas: cl.revisar.map((g): Linha => ({ valores: [ROTULO_FONTE[g.fonte], g.fonte === "sinapi" ? g.grupo : `${g.grupo} · ${g.nome}`, g.situacao === "validado" ? g.classe ?? "" : g.candidatas.join(", "), g.composicoes, SITUACAO[g.situacao] ?? g.situacao, g.validadoPor ?? "", g.observacao ?? ""] })),
  });
  return responderPlanilha(wb, "classificacao-dos-servicos.xlsx");
}
