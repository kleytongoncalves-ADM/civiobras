/**
 * Pastas de Excel do contrato e da medição. Ficam fora das rotas para que o teste de totais
 * leia os mesmos números que o usuário baixa e compare com a tela, a posição e o painel.
 */
import { abaTabela, capa, FORMATO, novaPasta, type Linha } from "../lib/excel-modelo";
import { dataCurta, obraRotulo, unidadeMedida } from "../lib/formato";
import {
  formatarCnpj, ROTULO_EXECUTOR, ROTULO_MODALIDADE, ROTULO_NATUREZA, ROTULO_REGIME_EXECUCAO, ROTULO_SITUACAO_CONTRATO, rotuloContrato, type ContratoCompleto,
} from "./contratos";
import { ROTULO_PAGAMENTO, ROTULO_RETENCAO, ROTULO_SITUACAO_MEDICAO, ROTULO_TRAMITE, rotuloMedicao, type obterMedicao } from "./medicoes";
import { ROTULO_FONTE } from "./precos";

export type Quem = { orgao: string; nome: string };
const n = (v: string | number | null | undefined) => (v == null ? null : Number(v));

export async function pastaDoContrato(k: ContratoCompleto, quem: Quem) {
  const doc = {
    orgao: quem.orgao, titulo: `${rotuloContrato(k)} · planilha contratual`,
    subtitulo: `${k.obraId ? `${k.obraCodigo} · ${k.obraNome}` : "Sem obra"} · ${ROTULO_SITUACAO_CONTRATO[k.situacao]}`, geradoEm: new Date(), geradoPor: quem.nome,
  };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ["Obra", `${k.obraId ? `${k.obraCodigo} · ${k.obraNome}` : "Sem obra"}`],
    ["Objeto", k.objeto],
    ["Contratada", k.empresaNome ? `${k.empresaNome} · CNPJ ${formatarCnpj(k.empresaCnpj!)}` : "Equipe própria"],
    ["Regime de execução", ROTULO_REGIME_EXECUCAO[k.regime]],
    ["Situação", ROTULO_SITUACAO_CONTRATO[k.situacao]],
    ["Processo", k.processo ?? ""],
    ["Assinatura", dataCurta(k.dataAssinatura)],
    ["Ordem de serviço", dataCurta(k.dataOrdemServico)],
    ["Prazo de execução", k.prazoExecucaoDias ? `${k.prazoExecucaoDias} dias corridos, até ${dataCurta(k.fimExecucao)}` : ""],
    ["Fim da vigência", dataCurta(k.vigenciaFim)],
    ["Reajuste", k.indiceReajuste ? `${k.indiceReajuste}, data-base ${dataCurta(k.dataBase)}` : "Sem reajuste"],
    ["Limite de acréscimo", `${k.limiteAditivo}% (${ROTULO_NATUREZA[k.natureza].toLowerCase()})`],
    ["Gestor do contrato", k.gestorNome ?? ""],
    ["Fiscal", k.fiscalNome ?? ""],
    ["Orçamento de origem", k.orcamentoRotulo ? `${k.orcamentoRotulo} · ${k.orcamentoNome}` : "Contrato cadastrado sem orçamento"],
  ], [
    ["Valor inicial", Number(k.valorInicial)],
    ...(Number(k.valorContratual) !== Number(k.valorInicial) ? [["Valor com aditivos", Number(k.valorContratual)] as [string, number]] : []),
    ...(Number(k.valorAtual) !== Number(k.valorContratual) ? [["Valor atualizado com reajustes", Number(k.valorAtual)] as [string, number]] : []),
    ["Valor orçado", Number(k.valorOrcado)],
    ["Desconto da proposta", Number(k.desconto), FORMATO.pct],
    ["Itens", k.itens.length, "0"],
  ]);

  await abaTabela(wb, doc, "Planilha", {
    titulo: "Planilha contratual", paisagem: true,
    nota: Number(k.desconto) > 0 ? `Preço unitário = preço do orçamento com desconto de ${k.desconto.replace(".", ",")}% da proposta.` : undefined,
    colunas: [
      { titulo: "Item", largura: 8, alinhar: "left" }, { titulo: "Fonte", largura: 13 }, { titulo: "Código", largura: 12 }, { titulo: "Descrição", largura: 58 },
      { titulo: "Und.", largura: 7 }, { titulo: "Quantidade", largura: 12, formato: FORMATO.quantidade }, { titulo: "Preço unitário", largura: 15, formato: FORMATO.moeda },
      { titulo: "Total", largura: 16, formato: FORMATO.moeda }, { titulo: "Executor", largura: 15 },
    ],
    linhas: [
      ...k.etapas.flatMap((e): Linha[] => [
        { tipo: "grupo", valores: [e.nome, null, null, null, null, null, null, n(e.total), null] },
        ...e.itens.map((i): Linha => ({ valores: [i.numero, ROTULO_FONTE[i.fonte], i.codigo ?? "", i.descricao, unidadeMedida(i.unidade), n(i.quantidade), n(i.precoUnitario), n(i.total), ROTULO_EXECUTOR[i.executor]] })),
      ]),
      { tipo: "total", valores: ["Valor do contrato", null, null, null, null, null, null, n(k.valorContratual), null] },
    ],
  });

  if (k.garantias.length) {
    await abaTabela(wb, doc, "Garantias", {
      titulo: "Garantias contratuais", paisagem: false,
      colunas: [
        { titulo: "Modalidade", largura: 22 }, { titulo: "Instituição", largura: 26 }, { titulo: "Documento", largura: 18 },
        { titulo: "Início", largura: 12 }, { titulo: "Vencimento", largura: 12 }, { titulo: "Liberação", largura: 24 }, { titulo: "Valor", largura: 16, formato: FORMATO.moeda },
      ],
      linhas: [
        ...k.garantias.map((g): Linha => ({ valores: [ROTULO_MODALIDADE[g.modalidade], g.instituicao ?? "", g.documento ?? "", dataCurta(g.inicio), dataCurta(g.vencimento),
          g.liberadaEm ? `${dataCurta(g.liberadaEm)} · ${g.liberacaoDocumento ?? ""}` : "", n(g.valor)] })),
        { tipo: "total", valores: [`Total (${k.garantiaPct.replace(".", ",")}% do contrato)`, null, null, null, null, null, n(k.garantiaTotal)] },
      ],
    });
  }
  return wb;
}

export async function pastaDaMedicao(m: Awaited<ReturnType<typeof obterMedicao>>, quem: Quem) {
  const rotuloK = rotuloContrato({ numero: m.contratoNumero, regime: m.regime });
  const direta = m.regime === "direta";
  const doc = {
    orgao: quem.orgao, titulo: `${rotuloMedicao(m)} · ${rotuloK}`,
    subtitulo: `${obraRotulo(m.obraCodigo, m.obraNome)} · ${ROTULO_SITUACAO_MEDICAO[m.situacao]}`, geradoEm: new Date(), geradoPor: quem.nome,
  };
  const wb = novaPasta(doc);
  await capa(wb, doc, [
    ["Obra", obraRotulo(m.obraCodigo, m.obraNome)],
    ["Contrato", `${rotuloK}${m.processo ? ` · processo ${m.processo}` : ""}`],
    ["Contratada", m.empresaNome ? `${m.empresaNome} · CNPJ ${formatarCnpj(m.empresaCnpj!)}` : "Equipe própria"],
    ["Objeto", m.objeto],
    ["Período", `${dataCurta(m.periodoInicio)} a ${dataCurta(m.periodoFim)}`],
    ["Situação", `${ROTULO_SITUACAO_MEDICAO[m.situacao]}${m.situacaoPagamento ? ` · ${ROTULO_PAGAMENTO[m.situacaoPagamento]}` : ""}`],
    ["Fiscal", m.atestadaPorNome ?? m.fiscalNome ?? ""],
    ["Gestor do contrato", m.aprovadaPorNome ?? m.gestorNome ?? ""],
    ...(m.ajuste ? [["Motivo do ajuste", m.observacao ?? ""] as [string, string]] : []),
  ], [
    ["Valor medido", Number(m.bruto)],
    ...(Number(m.reajuste) !== 0 ? [["Reajuste", Number(m.reajuste)] as [string, number]] : []),
    ["Glosas", Number(m.glosa)],
    ["Retenções", Number(m.retencao)],
    [direta ? "Valor apropriado" : "Líquido a pagar", Number(m.liquido)],
    ["Acumulado no contrato", m.acumuladoPct, FORMATO.pct],
  ]);

  await abaTabela(wb, doc, "Boletim", {
    titulo: "Planilha de medição", paisagem: true,
    nota: "Valor = quantidade medida × preço unitário contratual. Linhas sem quantidade nesta medição mostram o acumulado do item.",
    colunas: [
      { titulo: "Item", largura: 8, alinhar: "left" }, { titulo: "Descrição", largura: 50 }, { titulo: "Und.", largura: 7 },
      { titulo: "Contratado", largura: 12, formato: FORMATO.quantidade }, { titulo: "Anterior", largura: 12, formato: FORMATO.quantidade },
      { titulo: "Nesta medição", largura: 13, formato: FORMATO.quantidade }, { titulo: "Acumulado", largura: 12, formato: FORMATO.quantidade },
      { titulo: "Saldo", largura: 12, formato: FORMATO.quantidade }, { titulo: "Preço unitário", largura: 14, formato: FORMATO.moeda },
      { titulo: "Valor nesta medição", largura: 16, formato: FORMATO.moeda }, { titulo: "Memória de cálculo e local", largura: 40 },
    ],
    linhas: [
      ...m.etapas.flatMap((e): Linha[] => [
        { tipo: "grupo", valores: [e.nome, null, null, null, null, null, null, null, null, n(e.valorNesta), null] },
        ...e.linhas.map((l): Linha => ({ valores: [
          l.numero, l.descricao, unidadeMedida(l.unidade), n(l.contratado), n(l.anterior), Number(l.nesta) ? n(l.nesta) : null, n(l.acumulado), n(l.saldo),
          n(l.precoUnitario), Number(l.nesta) ? n(l.valorNesta) : null, [l.memoria, l.local && `Local: ${l.local}`].filter(Boolean).join(" · "),
        ] })),
      ]),
      { tipo: "total", valores: ["Valor medido", null, null, null, null, null, null, null, null, n(m.bruto), null] },
    ],
  });

  await abaTabela(wb, doc, "Demonstrativo", {
    titulo: direta ? "Demonstrativo do valor" : "Demonstrativo do valor a pagar", paisagem: false,
    colunas: [{ titulo: "Lançamento", largura: 60 }, { titulo: "Valor", largura: 18, formato: FORMATO.moeda }],
    linhas: [
      { valores: ["Valor medido a preços do contrato", n(m.bruto)] },
      ...(n(m.reajuste) !== 0 ? [{ valores: [`(+) Reajuste de ${String(m.reajustePctAplicado).replace(".", ",")}%`, n(m.reajuste)] } as Linha] : []),
      ...m.glosas.map((g): Linha => ({ valores: [`(−) Glosa: ${g.motivo}${g.itemNumero ? ` (item ${g.itemNumero}${g.quantidade ? `, ${Number(g.quantidade).toLocaleString("pt-BR")} ${unidadeMedida(g.unidade ?? "")}` : ""})` : ""}`, -Number(g.valor)] })),
      { tipo: "grupo", valores: ["Valor da nota fiscal", n(m.valorNota)] },
      ...m.retencoes.map((r): Linha => ({ valores: [`(−) ${ROTULO_RETENCAO[r.tipo]}${r.descricao ? ` · ${r.descricao}` : ""}: ${r.aliquota.replace(".", ",")}% sobre R$ ${Number(r.base).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, -Number(r.valor)] })),
      { tipo: "total", valores: [direta ? "Valor apropriado" : "Líquido a pagar", n(m.liquido)] },
      ...m.pagamentos.map((p): Linha => ({ valores: [`Pago em ${dataCurta(p.data)} · empenho ${p.empenho ?? ""}${p.ordemBancaria ? ` · ${p.ordemBancaria}` : ""}`, n(p.valor)] })),
      ...(m.situacao === "aprovada" && !direta ? [{ tipo: "total", valores: ["Falta pagar", n(m.aPagar)] } as Linha] : []),
    ],
  });

  await abaTabela(wb, doc, "Tramitação", {
    titulo: "Tramitação da medição", paisagem: false,
    colunas: [{ titulo: "Etapa", largura: 26 }, { titulo: "Responsável", largura: 26 }, { titulo: "Data e hora", largura: 18 }, { titulo: "Observação", largura: 50 }],
    linhas: m.tramites.map((t): Linha => ({ valores: [
      ROTULO_TRAMITE[t.acao] ?? t.acao, t.por ?? "",
      new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(t.em)), t.observacao ?? "",
    ] })),
  });
  return wb;
}
