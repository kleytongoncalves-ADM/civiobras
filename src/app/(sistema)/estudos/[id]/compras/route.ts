import { abaTabela, capa, FORMATO, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { mesAno, unidadeMedida } from "@/lib/formato";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { obterEstudo } from "@/servicos/estudos-planta";
import { basesParaEstudo, listaDeCompras } from "@/servicos/catalogo-bases";
import { quantitativos } from "@/servicos/planta/quantitativos";
import { ROTULO_FONTE_CURTO } from "../../../precos/cobertura/rotulos";

const NATUREZA: Record<string, string> = { material: "Material", servico_terceiro: "Serviço de terceiro", taxa: "Taxa", servico: "Serviço" };

/** Lista de compras da versão salva do estudo, no modelo de planilha do CiviObras. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const a = comoAtor(u);
  if (!pode(a, "orcamento.ver")) return new Response("Sem acesso.", { status: 404 });
  const { id } = await params;
  try {
    const estudo = await obterEstudo(a, id);
    const bases = await basesParaEstudo(a, estudo.tabelaId, estudo.geometria.bases ?? {});
    const itens = quantitativos(estudo.geometria).lancamentos
      .filter((l) => l.codigo && l.quantidade > 0)
      .map((l) => ({ ref: l.codigo as string, quantidade: l.quantidade, nome: l.nome, unidade: l.unidade }));
    const lista = await listaDeCompras(a, itens, bases);
    const doc = {
      orgao: u.orgaoNome, titulo: "Lista de compras", subtitulo: `${estudo.nome} · ${bases.map((b) => `${ROTULO_FONTE_CURTO[b.fonte] ?? b.fonte} ${mesAno(`${b.mes}-01`)}`).join(" · ")}`,
      geradoEm: new Date(), geradoPor: u.nome,
    };
    const wb = novaPasta(doc);
    await capa(wb, doc, [
      ["Estudo", estudo.nome],
      ["Serviços decompostos", String(lista.servicos)],
      ["Materiais", String(lista.linhas.length)],
      ["Sem preço na competência", String(lista.semPreco)],
    ], [["Total de materiais (sem BDI)", lista.total, FORMATO.moeda], ...(lista.duplicado ? [["Lançado em dobro no orçamento", lista.duplicado, FORMATO.moeda] as [string, number, string]] : [])]);
    await abaTabela(wb, doc, "Compras", {
      titulo: "Materiais a comprar", paisagem: true,
      nota: "Quantidades tiradas da composição analítica de cada serviço. Material lançado avulso e já fornecido por um serviço entra uma vez só. Preços sem BDI.",
      colunas: [
        { titulo: "Fonte", largura: 9 }, { titulo: "Código", largura: 12 }, { titulo: "Descrição", largura: 62 }, { titulo: "Natureza", largura: 14 },
        { titulo: "Unid.", largura: 7, alinhar: "center" }, { titulo: "Quantidade", largura: 13, formato: FORMATO.quantidade },
        { titulo: "Preço unit.", largura: 13, formato: FORMATO.moeda }, { titulo: "Total", largura: 15, formato: FORMATO.moeda },
        { titulo: "Vem de", largura: 50 }, { titulo: "Em dobro no orçamento", largura: 18, formato: FORMATO.moeda },
      ],
      linhas: lista.linhas.map((l): Linha => ({ valores: [
        ROTULO_FONTE_CURTO[l.fonte] ?? l.fonte, l.codigo, l.descricao, NATUREZA[l.natureza] ?? l.natureza, unidadeMedida(l.unidade), l.quantidade,
        l.preco, l.total, l.origens.map((o) => `${o.nome}${o.via === "direto" ? " (avulso)" : ""}`).join("; "), l.duplicado?.valor ?? null,
      ] })).concat(lista.linhas.length ? [{ tipo: "total", valores: ["Total", "", "", "", "", null, null, lista.total, "", lista.duplicado || null] }] : []),
    });
    return responderPlanilha(wb, `lista-de-compras-${estudo.nome.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}.xlsx`);
  } catch (e) {
    if (e instanceof ErroDeRegra) return new Response(e.message, { status: 404 });
    throw e;
  }
}
