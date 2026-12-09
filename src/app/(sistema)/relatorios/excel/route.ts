import { abaTabela, capa, dataExcel, FORMATO, novaPasta, responderPlanilha, type Coluna, type Linha } from "@/lib/excel-modelo";
import { mesAno } from "@/lib/formato";
import { comoAtor, usuarioAtual } from "@/lib/sessao";
import { ROTULO_SITUACAO_CONTRATO, rotuloContrato } from "@/servicos/contratos";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { pode } from "@/servicos/permissoes";
import { relatorios, type Valores } from "@/servicos/relatorios";

/** Os relatórios gerenciais numa planilha, uma aba por relatório, com os filtros da tela. */
export async function GET(req: Request) {
  const u = await usuarioAtual();
  if (!u) return new Response("Sessão encerrada.", { status: 401 });
  const ator = comoAtor(u);
  if (!pode(ator, "contrato.ver")) return new Response("Sem acesso.", { status: 404 });
  const q = new URL(req.url).searchParams;
  const d = await relatorios(ator, { obraId: q.get("obra"), empresaId: q.get("empresa") });
  const t = d.total;
  const n = (v: string | null | undefined) => (v == null ? null : Number(v));
  const vc = vocabulario(await perfilDaEmpresa(ator));
  const P = vc.pago, D = vc.pagamento === "recebimento" ? "A receber" : "Devido";
  const obraSel = q.get("obra") ? d.obras.find((o) => o.obraId === q.get("obra")) : null;
  const empSel = q.get("empresa") ? d.empresas.find((e) => e.empresaId === q.get("empresa")) : null;
  const recorte = [q.get("obra") ? (obraSel ? `Obra ${obraSel.codigo ?? obraSel.nome}` : "Obra selecionada, sem contratos") : "Todas as obras",
    q.get("empresa") ? (empSel ? empSel.nome : "empresa selecionada, sem contratos") : "todas as empresas"].join(" · ");
  const doc = { orgao: u.orgaoNome, titulo: "Relatórios de obras e contratos", subtitulo: recorte, geradoEm: new Date(), geradoPor: u.nome };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ["Recorte", recorte],
    ["Contratos", `${t.contratos} (${t.contratosVigentes} vigentes)`],
    ["Regra", "Executado, medido, aprovado, faturado e pago são registros separados. Cada contrato entra uma vez em cada soma."],
  ], [["Contratado (R$)", n(t.contratado)!], ["Executado (R$)", n(t.executado)!], ["Medido (R$)", n(t.medido)!], ["Aprovado (R$)", n(t.aprovado)!],
      ["Faturado (R$)", n(t.faturado)!], [`${P} (R$)`, n(t.pago)!], [`${D} (R$)`, n(t.devido)!], ["Saldo a executar (R$)", n(t.saldo)!]]);

  const moeda = (titulo: string, largura = 16): Coluna => ({ titulo, largura, formato: FORMATO.moeda });
  const colValores: Coluna[] = [moeda("Contratado"), moeda("Executado"), moeda("Medido"), moeda(P), moeda(D), moeda("Saldo a executar")];
  const val = (v: Valores) => [n(v.contratado), n(v.executado), n(v.medido), n(v.pago), n(v.devido), n(v.saldo)];

  await abaTabela(wb, doc, "Por obra", {
    titulo: "Financeiro por obra", paisagem: true,
    colunas: [{ titulo: "Código", largura: 14 }, { titulo: "Obra", largura: 40 }, { titulo: "Contratos", largura: 10, alinhar: "center" }, ...colValores],
    linhas: [
      ...d.obras.filter((o) => o.contratos > 0).map((o): Linha => ({ valores: [o.codigo ?? "", o.nome, o.contratos, ...val(o)] })),
      { tipo: "total", valores: ["Total", "", t.contratos, ...val(t)] },
    ],
  });
  await abaTabela(wb, doc, "Por contrato", {
    titulo: `${vc.pagamentos} por contrato`, paisagem: true,
    colunas: [{ titulo: "Contrato", largura: 18 }, { titulo: "Obra", largura: 14 }, { titulo: "Empresa", largura: 32 }, moeda("Valor atual"), moeda("Aprovado"), moeda("Faturado"), moeda(P), moeda(`${P} sem medição`), moeda(D)],
    linhas: [
      ...d.contratos.map((k): Linha => ({ valores: [rotuloContrato(k), k.obraCodigo ?? "Sem obra", k.empresaNome ?? "", n(k.s.valorAtual), n(k.s.aprovado), n(k.s.faturado), n(k.s.pago), n(k.s.pagoSemMedicao), n(k.s.devido)] })),
      { tipo: "total", valores: ["Total", "", "", n(t.contratado), n(t.aprovado), n(t.faturado), n(t.pago), d.contratos.reduce((s, k) => s + Number(k.s.pagoSemMedicao), 0), n(t.devido)] },
    ],
  });
  await abaTabela(wb, doc, "Aditivos e vigências", {
    titulo: "Aditivos e vigências", paisagem: true,
    colunas: [{ titulo: "Contrato", largura: 18 }, { titulo: "Obra", largura: 14 }, { titulo: "Situação", largura: 12 }, moeda("Valor inicial"), moeda("Acréscimos"), moeda("Supressões"),
      { titulo: "Aditivos", largura: 10, alinhar: "center" }, moeda("Valor atual"), { titulo: "Vigência inicial", largura: 13, formato: FORMATO.data, alinhar: "center" },
      { titulo: "Vigência atual", largura: 13, formato: FORMATO.data, alinhar: "center" }],
    linhas: d.contratos.map((k): Linha => ({ valores: [rotuloContrato(k), k.obraCodigo ?? "Sem obra", ROTULO_SITUACAO_CONTRATO[k.situacao], n(k.valorInicial), n(k.acrescimos), n(k.supressoes),
      k.aditivosAssinados, n(k.s.valorAtual), dataExcel(k.vigenciaInicial), dataExcel(k.vigenciaFim)] })),
  });
  await abaTabela(wb, doc, "Evolução mensal", {
    titulo: "Evolução mensal (medido pela competência, pago pela data)",
    colunas: [{ titulo: "Mês", largura: 12, alinhar: "center" }, moeda("Medido no mês"), moeda(`${P} no mês`), moeda("Medido acumulado"), moeda(`${P} acumulado`)],
    linhas: d.meses.map((m): Linha => ({ valores: [mesAno(m.mes), n(m.medido), n(m.pago), n(m.medidoAcumulado), n(m.pagoAcumulado)] })),
  });
  await abaTabela(wb, doc, "Empresas", {
    titulo: vc.pagamento === "recebimento" ? "Clientes" : "Empresas contratadas", paisagem: true,
    colunas: [{ titulo: "Empresa", largura: 36 }, { titulo: "CNPJ", largura: 18 }, { titulo: "Contratos", largura: 10, alinhar: "center" }, ...colValores],
    linhas: d.empresas.map((e): Linha => ({ valores: [e.nome, e.cnpj ?? "", e.contratos, ...val(e)] })),
  });
  await abaTabela(wb, doc, "Comparativo", {
    titulo: "Orçado × contratado × executado × pago", paisagem: true,
    colunas: [{ titulo: "Código", largura: 14 }, { titulo: "Obra", largura: 36 }, moeda("Orçado"), moeda("Contratado"), moeda("Executado"), moeda("Medido"), moeda(P)],
    linhas: [
      ...d.obras.map((o): Linha => ({ valores: [o.codigo ?? "", o.nome, n(o.orcado), n(o.contratado), n(o.executado), n(o.medido), n(o.pago)] })),
      { tipo: "total", valores: ["Total", "", n(t.orcado), n(t.contratado), n(t.executado), n(t.medido), n(t.pago)] },
    ],
  });
  return responderPlanilha(wb, "relatorios-civiobras.xlsx");
}
