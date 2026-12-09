import { abaTabela, capa, dataExcel, FORMATO, novaPasta, responderPlanilha, type Linha } from "@/lib/excel-modelo";
import { dataCurta, diaLocal, mesAno } from "@/lib/formato";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { ROTULO_RETENCAO, rotuloMedicao } from "@/servicos/medicoes";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { descreverRecorte, painelPagamentos, referenciaDoPagamento, ROTULO_CRITERIO, vesperaDoInicio } from "@/servicos/pagamentos";
import { pode } from "@/servicos/permissoes";

/** Planilha de Pagamentos com os mesmos filtros da tela: medições, a pagar, retenções e pagamentos. */
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  if (!pode(ator, "medicao.ver")) return new Response("Sem acesso.", { status: 404 });
  const q = new URL(req.url).searchParams;
  const vc = vocabulario(await perfilDaEmpresa(ator));
  const ex = vc.pagamento === "recebimento";
  const W = ex ? { aPagar: "a receber", APagar: "A receber", Pago: "Recebido", falta: "Falta receber", Pagamentos: "Recebimentos" }
    : { aPagar: "a pagar", APagar: "A pagar", Pago: "Pago", falta: "Falta pagar", Pagamentos: "Pagamentos" };
  const p = await painelPagamentos(ator, {
    criterio: q.get("criterio"), de: q.get("de"), ate: q.get("ate"), competencia: q.get("competencia"),
    obraId: q.get("obra"), contratoId: q.get("contrato"), empresaId: q.get("contratada"),
  });
  const { totais: t, recorte: r } = p;
  const porCompetencia = r.criterio === "competencia";
  const n = (v: string | null) => Number(v ?? 0);
  const recorte = descreverRecorte(p);
  const fim = dataCurta(r.fim);
  const doc = { orgao: u.orgaoNome, titulo: `${W.Pagamentos}, retenções e saldo ${W.aPagar}`, subtitulo: recorte, geradoEm: new Date(), geradoPor: u.nome };
  const wb = novaPasta(doc);
  const vespera = vesperaDoInicio(r);
  await capa(wb, doc, [
    ["Critério", ROTULO_CRITERIO[r.criterio]],
    ["Recorte", recorte],
    ["Conferência", porCompetencia
      ? `Aprovado − retido = líquido; líquido − pago = a pagar. Pago inclui pagamentos destas medições em qualquer data.`
      : `A pagar ${vespera ? `em ${dataCurta(vespera)}` : "no início"} + líquido aprovado no período − pago no período = a pagar em ${fim}.`],
  ], porCompetencia
    ? [[`${W.APagar} (R$)`, n(t.aPagar)], [`${W.Pago} (R$)`, n(t.pago)], ["Aprovado (R$)", n(t.aprovado)], ["Retido (R$)", n(t.retido)],
       ["Medido (R$)", n(t.medido)], ["Glosado (R$)", n(t.glosado)], ["Líquido (R$)", n(t.liquido)], ["A recolher (R$)", n(t.aRecolher)]]
    : [[`${W.Pago} no período (R$)`, n(t.pago)], ["Recolhido no período (R$)", n(t.recolhido)], ["Aprovado no período (R$)", n(t.aprovado)], [`${W.APagar} em ${fim} (R$)`, n(t.aPagar)],
       ["Medido no período (R$)", n(t.medido)], ["Glosado no período (R$)", n(t.glosado)], ["Líquido no período (R$)", n(t.liquido)], [`A pagar antes do período (R$)`, n(t.aPagarInicio)]]);

  const medicao = (m: { numero: number; ajuste: boolean }) => rotuloMedicao(m);
  await abaTabela(wb, doc, "Medições", {
    titulo: porCompetencia ? "Medições da competência" : "Medições aprovadas no período", paisagem: true,
    colunas: [
      { titulo: "Medição", largura: 16 }, { titulo: "Competência", largura: 12, alinhar: "center" }, { titulo: "Obra", largura: 14 }, { titulo: "Contrato", largura: 14 },
      { titulo: vc.empresa, largura: 30 }, { titulo: "Aprovada em", largura: 12, formato: FORMATO.data, alinhar: "center" },
      { titulo: "Medido", largura: 16, formato: FORMATO.moeda }, { titulo: "Reajuste", largura: 14, formato: FORMATO.moeda }, { titulo: "Glosado", largura: 14, formato: FORMATO.moeda },
      { titulo: "Aprovado", largura: 16, formato: FORMATO.moeda }, { titulo: "Retido", largura: 14, formato: FORMATO.moeda }, { titulo: "Líquido", largura: 16, formato: FORMATO.moeda },
      { titulo: porCompetencia ? W.Pago : `${W.Pago} até ${fim}`, largura: 16, formato: FORMATO.moeda }, { titulo: "Saldo", largura: 16, formato: FORMATO.moeda },
    ],
    linhas: [
      ...p.medicoes.map((m): Linha => ({ valores: [medicao(m), mesAno(m.competencia), m.obraCodigo, m.contratoNumero, m.empresaNome ?? "", dataExcel(diaLocal(m.aprovadaEm)),
        n(m.medido), n(m.reajuste), n(m.glosado), n(m.aprovado), n(m.retido), n(m.liquido), n(m.pago), n(m.falta)] })),
      ...(p.medicoes.length ? [{ tipo: "total" as const, valores: ["Total", "", "", "", "", null, n(t.medido), n(t.reajuste), n(t.glosado), n(t.aprovado), n(t.retido), n(t.liquido),
        p.medicoes.reduce((s, m) => s + n(m.pago), 0), p.medicoes.reduce((s, m) => s + n(m.falta), 0)] }] : []),
    ],
  });
  await abaTabela(wb, doc, "A pagar", {
    titulo: porCompetencia ? `Medições ${W.aPagar}` : `${W.APagar} em ${fim}`, paisagem: true,
    colunas: [
      { titulo: "Medição", largura: 16 }, { titulo: "Competência", largura: 12, alinhar: "center" }, { titulo: "Obra", largura: 14 }, { titulo: "Contrato", largura: 14 },
      { titulo: vc.empresa, largura: 30 }, { titulo: "Aprovada em", largura: 12, formato: FORMATO.data, alinhar: "center" }, { titulo: "Nota fiscal", largura: 14 },
      { titulo: "Líquido", largura: 16, formato: FORMATO.moeda }, { titulo: W.Pago, largura: 16, formato: FORMATO.moeda }, { titulo: W.falta, largura: 16, formato: FORMATO.moeda },
    ],
    linhas: [
      ...p.aPagar.map((m): Linha => ({ valores: [medicao(m), mesAno(m.competencia), m.obraCodigo, m.contratoNumero, m.empresaNome ?? "", dataExcel(diaLocal(m.aprovadaEm)),
        m.notaFiscal ?? "", n(m.liquido), n(m.pago), n(m.falta)] })),
      ...(p.aPagar.length ? [{ tipo: "total" as const, valores: ["Total", "", "", "", "", null, "", p.aPagar.reduce((s, m) => s + n(m.liquido), 0),
        p.aPagar.reduce((s, m) => s + n(m.pago), 0), n(t.aPagar)] }] : []),
    ],
  });
  await abaTabela(wb, doc, "Retenções", {
    titulo: porCompetencia ? "Retenções destas medições" : `Retenções recolhidas no período e pendentes em ${fim}`, paisagem: true,
    colunas: [
      { titulo: "Retenção", largura: 22 }, { titulo: "Medição", largura: 16 }, { titulo: "Competência", largura: 12, alinhar: "center" }, { titulo: "Obra", largura: 14 },
      { titulo: "Contrato", largura: 14 }, { titulo: vc.empresa, largura: 30 }, { titulo: "Valor", largura: 15, formato: FORMATO.moeda },
      { titulo: "Situação", largura: 16 }, { titulo: "Data", largura: 12, formato: FORMATO.data, alinhar: "center" }, { titulo: "Documento", largura: 18 },
    ],
    linhas: [
      ...p.retencoes.map((x): Linha => {
        const caucao = x.tipo === "caucao";
        const naPosicao = x.recolhidaEm && (porCompetencia || x.recolhidaEm <= r.fim);
        const situacao = naPosicao ? (caucao ? "Devolvida" : "Recolhida") : caucao ? "Em garantia" : "A recolher";
        return { valores: [x.tipo === "outra" && x.descricao ? x.descricao : ROTULO_RETENCAO[x.tipo], medicao(x), mesAno(x.competencia), x.obraCodigo, x.contratoNumero,
          x.empresaNome ?? "", n(x.valor), situacao, dataExcel(x.recolhidaEm), x.documento ?? ""] };
      }),
      ...(p.retencoes.length ? [{ tipo: "total" as const, valores: ["Total", "", "", "", "", "", p.retencoes.reduce((s, x) => s + n(x.valor), 0), "", null, ""] }] : []),
    ],
    nota: `Recolhido ${porCompetencia ? "" : "no período "}R$ ${n(t.recolhido).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} · a recolher R$ ${n(t.aRecolher).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} · caução em garantia R$ ${n(t.caucaoEmGarantia).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`,
  });
  await abaTabela(wb, doc, "Pagamentos", {
    titulo: porCompetencia ? `${W.Pagamentos} destas medições` : `${W.Pagamentos} no período`, paisagem: true,
    colunas: [
      { titulo: "Data", largura: 12, formato: FORMATO.data, alinhar: "center" }, { titulo: "Referente a", largura: 16 }, { titulo: "Competência", largura: 12, alinhar: "center" },
      { titulo: "Obra", largura: 14 }, { titulo: "Contrato", largura: 14 }, { titulo: vc.empresa, largura: 30 }, { titulo: "Empenho", largura: 16 },
      { titulo: "Ordem bancária", largura: 16 }, { titulo: "Valor", largura: 16, formato: FORMATO.moeda },
    ],
    linhas: [
      ...p.pagamentos.map((g): Linha => ({ valores: [dataExcel(g.data), g.estornoDe ? `Estorno: ${g.estornoMotivo ?? ""}` : referenciaDoPagamento(g), mesAno(g.competencia), g.obraCodigo, g.contratoNumero, g.empresaNome ?? "",
        g.empenho ?? "", g.ordemBancaria ?? "", n(g.valor)] })),
      ...(p.pagamentos.length ? [{ tipo: "total" as const, valores: ["Total", "", "", "", "", "", "", "", p.pagamentos.reduce((s, g) => s + n(g.valor), 0)] }] : []),
    ],
  });
  const sufixo = [r.criterio === "pagamento" ? "por-pagamento" : "por-competencia", r.de, r.ate && r.ate !== r.de ? r.ate : null].filter(Boolean).join("-");
  return responderPlanilha(wb, `pagamentos-${sufixo}.xlsx`);
}
