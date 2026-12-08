import { ErroDeRegra } from "@/lib/db";
import { abaTabela, capa, FORMATO, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { unidade } from "@/lib/unidade";
import { formatarCnpj } from "@/servicos/contratos";
import { planilhaDaProposta } from "@/servicos/cotacao-proposta-planilha";
import { obterSolicitacao, protocolo } from "@/servicos/cotacoes";
import { SemPermissao } from "@/servicos/permissoes";
import { ROTULO_FONTE, ROTULO_REGIME, type Fonte, type Regime } from "@/servicos/precos";

const FUSO = "America/Sao_Paulo";
const quando = (d: Date | string) => new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesAno = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`;
const arquivo = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).toLowerCase();

/** Planilha da proposta de um fornecedor: itens, preço do fornecedor e preço de referência, no modelo CiviObras. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string; conviteId: string }> }) {
  const { id, conviteId } = await params;
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  let s;
  try {
    s = await obterSolicitacao(comoAtor(u), id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response(e.message, { status: 404 });
    throw e;
  }
  const d = planilhaDaProposta(s, conviteId);
  if (!d) return new Response(s.precosVisiveis ? "Proposta não encontrada." : "As propostas ficam fechadas até o encerramento do prazo.", { status: 404 });
  const p = d.proposta;
  const numero = String(s.numero).padStart(3, "0");
  const fonte = ROTULO_FONTE[s.fonte as Fonte] ?? s.fonte;
  const doc = { orgao: u.orgaoNome, titulo: `Proposta de ${p.fornecedor}`, subtitulo: `Cotação nº ${numero} · ${s.titulo} · ${s.obraCodigo} · ${s.obraNome}`, geradoEm: new Date(), geradoPor: u.nome };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ["Fornecedor", `${p.fornecedor} · CNPJ ${formatarCnpj(p.cnpj)}`],
    ["Cotação", `Nº ${numero} · ${s.titulo}`],
    ["Obra", `${s.obraCodigo} · ${s.obraNome}`],
    ["Referência de preços", `${fonte} ${s.uf} ${mesAno(s.mes)} · ${ROTULO_REGIME[s.regime as Regime] ?? s.regime}`],
    ["Proposta", `Versão ${p.versao}, recebida em ${quando(p.enviadaEm)} · protocolo ${protocolo(p.resumo, p.versao)}`],
    ["Responsável", [p.responsavelNome, p.responsavelCargo, p.responsavelTelefone].filter(Boolean).join(" · ")],
    ...(p.origem === "equipe" ? [["Origem", `Lançada pela equipe${p.documento ? ` a partir de: ${p.documento}` : ""}`] as [string, string]] : []),
    ["Prazo de entrega", p.prazoEntrega != null ? `${p.prazoEntrega} dias` : ""],
    ["Pagamento", [p.pagamentoDias != null ? `${p.pagamentoDias} dias` : "", p.condicaoPagamento ?? ""].filter(Boolean).join(" · ")],
    ["Garantia", p.garantiaMeses != null ? `${p.garantiaMeses} meses` : ""],
    ["Validade da proposta", p.validadeDias != null ? `${p.validadeDias} dias` : ""],
    ["Frete", s.freteIncluso ? "Incluso nos preços" : d.frete > 0 ? `R$ ${d.frete.toFixed(2).replace(".", ",")} à parte` : "Sem frete à parte"],
    ["Observação do fornecedor", p.observacao ?? ""],
  ], [
    ["Total do fornecedor", d.totalComFrete],
    ["Referência dos itens cotados", d.refCotados],
    ["Diferença para a referência", d.diferenca],
  ]);
  const linhas: Linha[] = d.itens.map((i): Linha => ({ valores: [i.item, i.codigo, i.descricao, unidade(i.unidade), i.quantidade, i.refUnitario, i.refTotal, i.precoUnitario, i.total, i.diferenca, i.diferencaPct, i.marca, i.modelo, i.situacao, i.observacao] }));
  linhas.push({ tipo: "total", valores: ["Total dos itens", "", "", "", null, null, d.totalReferencia, null, d.totalFornecedor, d.diferenca, null, "", "", "", ""] });
  await abaTabela(wb, doc, "Proposta", {
    titulo: `Proposta de ${p.fornecedor}`, paisagem: true,
    nota: `Preços do fornecedor como foram enviados, sem o frete. Diferença = total do fornecedor menos total de referência, nos itens que têm os dois preços.${d.frete > 0 ? ` Frete cobrado à parte: R$ ${d.frete.toFixed(2).replace(".", ",")}. Total com o frete: R$ ${d.totalComFrete.toFixed(2).replace(".", ",")}.` : ""}`,
    colunas: [{ titulo: "Item", largura: 6, alinhar: "center" }, { titulo: "Código", largura: 12 }, { titulo: "Material", largura: 48 }, { titulo: "Und.", largura: 7, alinhar: "center" },
      { titulo: "Quantidade", largura: 13, formato: "#,##0.0000" }, { titulo: "Preço de referência", largura: 15, formato: '"R$" #,##0.0000' }, { titulo: "Total de referência", largura: 17, formato: FORMATO.moeda },
      { titulo: "Preço do fornecedor", largura: 15, formato: '"R$" #,##0.0000' }, { titulo: "Total do fornecedor", largura: 17, formato: FORMATO.moeda },
      { titulo: "Diferença", largura: 15, formato: FORMATO.moeda }, { titulo: "Diferença (%)", largura: 11, formato: "0.0%" },
      { titulo: "Marca", largura: 18 }, { titulo: "Modelo", largura: 16 }, { titulo: "Situação", largura: 20 }, { titulo: "Observação", largura: 30 }],
    linhas,
  });
  return responderPlanilha(wb, `proposta-${s.obraCodigo}-${numero}-${arquivo(p.fornecedor)}.xlsx`);
}
