/** Pasta de Excel do prazo estimado: sequência das etapas e conta de cada serviço. */
import { abaTabela, capa, FORMATO, novaPasta, type Linha } from "../lib/excel-modelo";
import { dataCurta, unidadeMedida } from "../lib/formato";
import { ROTULO_DEPENDENCIA } from "./cpm";
import { JORNADA, type prazoEstimado } from "./prazo-estimado";
import { ROTULO_FONTE } from "./precos";

type Prazo = Awaited<ReturnType<typeof prazoEstimado>>;

export async function pastaDoPrazoEstimado(p: Prazo, quem: { orgao: string; nome: string }) {
  const un = p.unidade === "mes" ? "mês" : "semana";
  const doc = {
    orgao: quem.orgao, titulo: `${p.orcamento.rotulo} · prazo estimado`,
    subtitulo: `${p.orcamento.obraCodigo} · ${p.orcamento.obraNome}`, geradoEm: new Date(), geradoPor: quem.nome,
  };
  const wb = novaPasta(doc);
  const comServico = p.etapas.filter((e) => e.linhas.length);
  await capa(wb, doc, [
    ["Obra", `${p.orcamento.obraCodigo} · ${p.orcamento.obraNome}`],
    ["Orçamento", `${p.orcamento.rotulo} · ${p.orcamento.nome}`],
    ["Início previsto", dataCurta(p.orcamento.inicio)],
    ["Prazo do cronograma", `${p.periodos} ${p.unidade === "mes" ? "meses" : "semanas"}, cerca de ${p.diasDoPrazo} dias de trabalho`],
    ["Como a duração é calculada", `Horas do ofício principal ÷ (pessoas × ${JORNADA} h por dia), mais a espera técnica. As bases de preços publicam o consumo de mão de obra, não o prazo: equipe e espera são premissas do engenheiro.`],
    ["Sequência", p.temDependencias ? `As dependências entre etapas pedem ${p.diasDaSequencia} dias de trabalho.` : "Sem dependências informadas entre as etapas."],
  ], [
    ["Dias de trabalho do cronograma", p.diasDoPrazo, "0"],
    ...(p.temDependencias ? [["Dias pela sequência das etapas", p.diasDaSequencia, "0"] as [string, number, string]] : []),
    ["Horas de mão de obra", p.horas, "0"],
    ["Serviços fora do período da etapa", p.fora, "0"],
    ["Serviços sem duração", p.semDuracao, "0"],
  ]);

  await abaTabela(wb, doc, "Etapas", {
    titulo: "Sequência das etapas", paisagem: true,
    nota: "Início e término em dias de trabalho contados do primeiro dia da obra. A duração da etapa é a do serviço mais demorado, porque os serviços da etapa correm juntos.",
    colunas: [
      { titulo: "Etapa", largura: 40 }, { titulo: "Duração (dias)", largura: 13, formato: "0" }, { titulo: "Depende de", largura: 34 },
      { titulo: "Início (dia)", largura: 12, formato: "0" }, { titulo: "Término (dia)", largura: 12, formato: "0" }, { titulo: "Folga (dias)", largura: 12, formato: "0" },
      { titulo: "No cronograma", largura: 20 }, { titulo: "Conferência", largura: 60 },
    ],
    linhas: comServico.map((e): Linha => ({ valores: [
      `${e.ordem}. ${e.nome}`, e.duracao || null,
      e.dependencias.map((d) => `${d.ordem}. ${d.nome} (${ROTULO_DEPENDENCIA[d.tipo].toLowerCase()}${d.defasagem ? `, ${d.defasagem > 0 ? "+" : ""}${d.defasagem} dias` : ""})`).join("; "),
      e.duracao ? e.inicioDia : null, e.duracao ? e.terminoDia : null, p.temDependencias && e.duracao ? e.folga : null,
      e.janela.definida ? (e.janela.de === e.janela.ate ? `${un} ${e.janela.de}` : `${un} ${e.janela.de} a ${e.janela.ate}`) : "Sem distribuição",
      [...e.conflitos, ...(e.fora ? [`${e.fora} ${e.fora === 1 ? "serviço passa" : "serviços passam"} do período da etapa.`] : [])].join(" ") || "De acordo",
    ] })),
  });

  await abaTabela(wb, doc, "Serviços", {
    titulo: "Prazo estimado dos serviços", paisagem: true,
    colunas: [
      { titulo: "Item", largura: 8, alinhar: "left" }, { titulo: "Fonte", largura: 12 }, { titulo: "Código", largura: 12 }, { titulo: "Serviço", largura: 52 },
      { titulo: "Und.", largura: 7 }, { titulo: "Quantidade", largura: 12, formato: FORMATO.quantidade }, { titulo: "Ofício principal", largura: 30 },
      { titulo: "h por und.", largura: 10, formato: "0.0000" }, { titulo: "Horas", largura: 11, formato: FORMATO.numero }, { titulo: "Pessoas", largura: 9, formato: "0" },
      { titulo: "Espera (dias)", largura: 10, formato: "0" }, { titulo: "Duração (dias)", largura: 11, formato: "0" }, { titulo: "Origem", largura: 16 }, { titulo: "Cabe na etapa", largura: 14 },
    ],
    linhas: [
      ...comServico.flatMap((e): Linha[] => [
        { tipo: "grupo", valores: [`${e.ordem}. ${e.nome}`, null, null, null, null, null, null, null, null, null, null, null, null, null] },
        ...e.linhas.map((l): Linha => ({ valores: [
          l.numero, ROTULO_FONTE[l.fonte as keyof typeof ROTULO_FONTE] ?? l.fonte, l.codigo ?? "", l.descricao, unidadeMedida(l.unidade), Number(l.quantidade),
          l.oficio?.replace(/ COM ENCARGOS COMPLEMENTARES/i, "") ?? "", l.coeficiente, l.horas || null, l.horas ? l.equipe : null, l.esperaDias || null, l.dias,
          l.origem === "informada" ? "Informada" : l.origem === "calculada" ? "Calculada" : l.origem === "acompanha_prazo" ? "Todo o prazo" : "Sem mão de obra", l.cabe == null ? "" : l.cabe ? "Sim" : "Não",
        ] })),
      ]),
      { tipo: "total", valores: ["Horas do ofício principal", null, null, null, null, null, null, null, Math.round(comServico.reduce((t, e) => t + e.linhas.reduce((x, l) => x + l.horas, 0), 0) * 10) / 10, null, null, null, null, null] },
    ],
  });
  return wb;
}
