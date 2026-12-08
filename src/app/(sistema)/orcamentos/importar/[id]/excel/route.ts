import { abaTabela, capa, FORMATO, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { origemTxt, ROTULO_SITUACAO_ITEM } from "@/lib/importar-orcamento/conferir";
import { obterImportacao } from "@/servicos/importacao-orcamento";
import { SemPermissao } from "@/servicos/permissoes";

/** Planilha da conferência: sintética reconstruída, analítica por composição e linhas ignoradas, cada valor com a origem. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  const { id } = await params;
  let m: Awaited<ReturnType<typeof obterImportacao>>;
  try { m = await obterImportacao(ator, id); } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response("Importação não encontrada.", { status: 404 });
    throw e;
  }
  const c = m.conferencia;
  const doc = { orgao: u.orgaoNome, titulo: `Conferência da importação · ${m.nome ?? "planilha"}`, subtitulo: m.arquivos.map((a) => a.nome).join(", "), geradoEm: new Date(), geradoPor: u.nome };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ["Arquivos", m.arquivos.map((a) => a.nome).join(", ")],
    ["Base", m.leitura.base?.texto ?? "Não informada na planilha"],
    ["BDI", c.bdi ? `${c.bdi.valor.replace(".", ",")}% (${c.bdi.origem})` : "Não informado"],
    ["Regra", c.regraMotivo],
    ["Situação", c.podeConcluir ? "Pronta para gravar" : `${c.criticos.length} pendência(s) crítica(s)`],
  ], [["Custo direto (R$)", Number(c.totais.custoDireto)], ["Total com BDI (R$)", Number(c.totais.comBdi)],
    ...(c.totais.arquivoComBdi ? [["Total do arquivo (R$)", Number(c.totais.arquivoComBdi)] as [string, number]] : [])]);

  const moeda = (titulo: string) => ({ titulo, largura: 16, formato: FORMATO.moeda });
  await abaTabela(wb, doc, "Sintética", {
    titulo: "Sintética reconstruída", paisagem: true,
    colunas: [{ titulo: "Item", largura: 8 }, { titulo: "Código", largura: 14 }, { titulo: "Base", largura: 10 }, { titulo: "Descrição", largura: 50 },
      { titulo: "Unid.", largura: 8 }, { titulo: "Quant.", largura: 12, formato: "#,##0.0000", alinhar: "right" }, moeda("Custo unitário"), moeda("Custo adotado"),
      moeda("Total sem BDI"), { titulo: "Situação", largura: 20 }, { titulo: "Origem", largura: 40 }],
    linhas: c.itens.map((i): Linha => ({ valores: [i.item.item ?? "", i.item.codigo ?? "", i.item.fonteTexto ?? i.item.fonte, i.item.descricao, i.item.unidade,
      i.item.quantidade, i.item.custoUnitario, i.custoAdotado == null ? null : Number(i.custoAdotado), Number(i.totalCalculado), ROTULO_SITUACAO_ITEM[i.situacao], origemTxt(i.item.origem)] })),
  });
  await abaTabela(wb, doc, "Analítica", {
    titulo: "Composições lidas", paisagem: true,
    colunas: [{ titulo: "Composição", largura: 14 }, { titulo: "Código", largura: 14 }, { titulo: "Descrição", largura: 50 }, { titulo: "Unid.", largura: 8 },
      { titulo: "Coeficiente", largura: 14, formato: "0.0000000", alinhar: "right" }, moeda("Preço"), { titulo: "Origem", largura: 40 }],
    linhas: m.leitura.composicoes.flatMap((k): Linha[] => [
      { tipo: "grupo", valores: [k.codigo, "", k.descricao, k.unidade, null, k.custoInformado, origemTxt(k.origem)] },
      ...k.linhas.map((l): Linha => ({ valores: [l.auxiliar ? "Auxiliar" : "", l.codigo, l.descricao, l.unidade, l.coeficiente, l.preco, origemTxt(l.origem)] })),
    ]),
  });
  if (m.leitura.ignoradas.length) {
    await abaTabela(wb, doc, "Ignoradas", {
      titulo: "Linhas ignoradas",
      colunas: [{ titulo: "Origem", largura: 40 }, { titulo: "Motivo", largura: 36 }, { titulo: "Texto", largura: 50 }],
      linhas: m.leitura.ignoradas.map((g): Linha => ({ valores: [origemTxt(g.origem), g.motivo, g.texto] })),
    });
  }
  return responderPlanilha(wb, `conferencia-${(m.nome ?? "importacao").replace(/[^\w-]+/g, "-").slice(0, 40)}.xlsx`);
}
