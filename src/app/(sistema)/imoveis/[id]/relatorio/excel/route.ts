import { abaTabela, capa, dataExcel, FORMATO, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta } from "@/lib/formato";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { conteudoDoImovel, financeiroDoImovel, periodoPedido, ROTULO_TIPO_IMOVEL } from "@/servicos/imoveis";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { ROTULO_SITUACAO, rotuloIntervencao, type Situacao } from "@/servicos/rotulos";

const ESCOPO = "Entram só os gastos registrados no CiviObras. Água, luz e pessoal ficam de fora.";

/** Planilha do relatório do imóvel, com o mesmo período da tela: intervenções, obras, orçamentos e pagamentos. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  if (!pode(ator, "imovel.ver")) return new Response("Sem acesso.", { status: 404 });
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const pedido = periodoPedido({ de: q.get("de"), ate: q.get("ate"), mes: q.get("mes"), ano: q.get("ano") });
  let dados: Awaited<ReturnType<typeof conteudoDoImovel>>, f: Awaited<ReturnType<typeof financeiroDoImovel>>;
  try {
    [dados, f] = await Promise.all([conteudoDoImovel(ator, id), financeiroDoImovel(ator, id, pedido)]);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) return new Response("Imóvel não encontrado.", { status: 404 });
    throw e;
  }
  const i = dados.imovel;
  const t = f.totais;
  const verOrc = pode(ator, "orcamento.ver");
  const fin = f.verFinanceiro;
  const periodo = f.periodo ? `${dataCurta(f.periodo.de)} a ${dataCurta(f.periodo.ate)}` : "Sem lançamentos";
  const doc = { orgao: u.orgaoNome, titulo: `Relatório do imóvel · ${i.nome}`, subtitulo: `Período apurado: ${periodo}`, geradoEm: new Date(), geradoPor: u.nome };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ["Imóvel", `${i.nome} (${ROTULO_TIPO_IMOVEL[i.tipo]})`],
    ["Município", `${i.municipio} / ${i.uf}`],
    ["Período apurado", periodo],
    ["O que entra", ESCOPO],
  ], fin
    ? [["Contratado (R$)", t.contratado], ["Medido no período (R$)", f.noPeriodo.medido], ["Pago no período (R$)", f.noPeriodo.pago], ["Orçado aprovado (R$)", t.orcado]]
    : []);

  const moedaCol = (titulo: string) => ({ titulo, largura: 18, formato: FORMATO.moeda });
  const soma = (g: (l: (typeof f.porIntervencao)[number]) => number) => f.porIntervencao.reduce((s, l) => s + g(l), 0);
  await abaTabela(wb, doc, "Por intervenção", {
    titulo: "Por tipo de intervenção",
    colunas: [{ titulo: "Intervenção", largura: 26 }, { titulo: "Obras", largura: 10, formato: "0", alinhar: "right" },
      ...(verOrc ? [moedaCol("Orçado")] : []), ...(fin ? [moedaCol("Contratado"), moedaCol("Medido no período"), moedaCol("Pago no período")] : [])],
    linhas: [
      ...f.porIntervencao.map((l): Linha => ({ valores: [rotuloIntervencao(l.intervencao), l.obras, ...(verOrc ? [l.orcado] : []),
        ...(fin ? [l.contratado, l.medidoNoPeriodo, l.pagoNoPeriodo] : [])] })),
      ...(f.porIntervencao.length ? [{ tipo: "total" as const, valores: ["Total", soma((l) => l.obras), ...(verOrc ? [soma((l) => l.orcado)] : []),
        ...(fin ? [soma((l) => l.contratado), soma((l) => l.medidoNoPeriodo), soma((l) => l.pagoNoPeriodo)] : [])] }] : []),
    ],
    nota: `Orçado e contratado são a posição atual das obras. Medido e pago somam os lançamentos do período. ${ESCOPO}`,
  });

  await abaTabela(wb, doc, "Obras", {
    titulo: "Obras do imóvel", paisagem: true,
    colunas: [{ titulo: "Código", largura: 14 }, { titulo: "Obra", largura: 40 }, { titulo: "Intervenção", largura: 20 }, { titulo: "Situação", largura: 22 },
      ...(verOrc ? [moedaCol("Orçado")] : []),
      ...(fin ? [moedaCol("Contratado"), moedaCol("Medido"), moedaCol("Pago"), moedaCol("A pagar"), moedaCol("Saldo a medir"), moedaCol("Medido no período"), moedaCol("Pago no período")] : [])],
    linhas: [
      ...f.obras.map((o): Linha => ({ valores: [o.codigo, o.nome, rotuloIntervencao(o.intervencao), ROTULO_SITUACAO[o.situacao as Situacao] ?? o.situacao,
        ...(verOrc ? [o.orcado] : []), ...(fin ? [o.contratado, o.medido, o.pago, o.aPagar, o.saldo, o.medidoNoPeriodo, o.pagoNoPeriodo] : [])] })),
      ...(f.obras.length && fin ? [{ tipo: "total" as const, valores: ["Total", "", "", "", ...(verOrc ? [f.obras.reduce((s, o) => s + o.orcado, 0)] : []),
        t.contratado, t.medido, t.pago, t.aPagar, t.saldo, f.noPeriodo.medido, f.noPeriodo.pago] }] : []),
    ],
  });

  if (verOrc) {
    const ROTULO_ORC: Record<string, string> = { rascunho: "Em elaboração", aprovado: "Aprovado", cancelado: "Cancelado" };
    await abaTabela(wb, doc, "Orçamentos", {
      titulo: "Orçamentos do imóvel",
      colunas: [{ titulo: "Orçamento", largura: 14 }, { titulo: "Nome", largura: 44 }, { titulo: "Vínculo", largura: 22 }, { titulo: "Situação", largura: 18 }, moedaCol("Valor com BDI")],
      linhas: f.orcamentos.map((o): Linha => ({ valores: [o.rotulo, o.nome, o.obraCodigo ? `Obra ${o.obraCodigo}` : "Direto no imóvel", ROTULO_ORC[o.situacao] ?? o.situacao, o.total] })),
      nota: `Aprovados: R$ ${t.orcado.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`,
    });
  }

  if (fin) {
    await abaTabela(wb, doc, "Pagamentos", {
      titulo: "Pagamentos no período",
      colunas: [{ titulo: "Data", largura: 12, formato: FORMATO.data, alinhar: "center" }, { titulo: "Obra", largura: 14 }, { titulo: "Contrato", largura: 16 },
        { titulo: "Empresa", largura: 38 }, { titulo: "Medição", largura: 10, formato: "0", alinhar: "right" }, moedaCol("Valor")],
      linhas: [
        ...f.pagamentos.map((p): Linha => ({ valores: [dataExcel(p.data), p.obraCodigo, p.contratoNumero, p.empresa ?? "Execução direta", p.medicao ?? "Sem medição", p.valor] })),
        ...(f.pagamentos.length ? [{ tipo: "total" as const, valores: ["Total", "", "", "", null, f.noPeriodo.pago] }] : []),
      ],
    });
    await abaTabela(wb, doc, "Por mês", {
      titulo: "Medido e pago por mês",
      colunas: [{ titulo: "Mês", largura: 12, alinhar: "center" }, moedaCol("Medido"), moedaCol("Pago")],
      linhas: [
        ...f.mensal.map((m): Linha => ({ valores: [`${m.mes.slice(5, 7)}/${m.mes.slice(0, 4)}`, m.medido, m.pago] })),
        ...(f.mensal.length ? [{ tipo: "total" as const, valores: ["Total", f.noPeriodo.medido, f.noPeriodo.pago] }] : []),
      ],
    });
  }
  const sufixo = f.periodo ? `${f.periodo.de}-a-${f.periodo.ate}` : "sem-lancamentos";
  return responderPlanilha(wb, `imovel-${(i.codigo ?? i.nome).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "relatorio"}-${sufixo}.xlsx`);
}
