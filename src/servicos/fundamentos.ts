/**
 * Fundamentos usados nas orientações do sistema, com a fonte oficial e a data em que o texto foi conferido.
 *
 * Três níveis na tela:
 * 1. a orientação curta, dentro da tarefa (campo `orientacao`);
 * 2. "Ver fundamento": dispositivo, texto, a quem se aplica, fonte e data da revisão;
 * 3. o histórico do registro, que guarda o fundamento escolhido, a versão do documento e a decisão.
 *
 * Só entram dispositivos conferidos na fonte oficial. A decisão continua com a autoridade competente:
 * o sistema orienta e só bloqueia quando a regra é objetiva e se aplica ao caso.
 */

export type TipoFundamento = "lei" | "orientacao_tcu" | "clausula" | "norma_interna";
export const ROTULO_TIPO_FUNDAMENTO: Record<TipoFundamento, string> = {
  lei: "Exigência legal",
  orientacao_tcu: "Orientação do TCU",
  clausula: "Cláusula do contrato",
  norma_interna: "Norma interna",
};

/** A quem o dispositivo se aplica. Obras e reformas são contratos de escopo predefinido. */
export type Aplicacao = "todos" | "escopo" | "continuo";
export const ROTULO_APLICACAO: Record<Aplicacao, string> = {
  todos: "Todos os contratos regidos pela Lei 14.133/2021",
  escopo: "Contratos de escopo predefinido, como obras e reformas",
  continuo: "Somente serviços e fornecimentos contínuos (não se aplica a obra por escopo)",
};

export type Fundamento = {
  id: string;
  dispositivo: string;
  tipo: TipoFundamento;
  /** O que a pessoa precisa saber, em uma frase. */
  orientacao: string;
  /** Trecho do texto oficial. */
  texto: string;
  aplica: Aplicacao;
  fonte: { nome: string; url: string };
  revisadoEm: string;
};

export const REVISAO_FUNDAMENTOS = "2026-12-01";
const LEI_14133 = { nome: "Lei 14.133/2021, texto compilado no Planalto", url: "https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2021/lei/l14133.htm" };
const LEI_10192 = { nome: "Lei 10.192/2001, texto no Planalto", url: "https://www.planalto.gov.br/ccivil_03/leis/leis_2001/l10192.htm" };
const tcu = (item: string, caminho: string) => ({
  nome: `TCU, Licitações e Contratos: Orientações e Jurisprudência, item ${item}`,
  url: `https://licitacoesecontratos.tcu.gov.br/${caminho}/`,
});

const f = (x: Omit<Fundamento, "revisadoEm">): Fundamento => ({ ...x, revisadoEm: REVISAO_FUNDAMENTOS });

export const FUNDAMENTOS_CATALOGO: Fundamento[] = [
  f({
    id: "art124-I-a", dispositivo: "Lei 14.133/2021, art. 124, I, a", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Mudança de projeto ou de especificação para melhor adequação técnica: alteração unilateral, formalizada por termo aditivo.",
    texto: "Os contratos regidos por esta Lei poderão ser alterados, com as devidas justificativas, nos seguintes casos: I - unilateralmente pela Administração: a) quando houver modificação do projeto ou das especificações, para melhor adequação técnica a seus objetivos;",
  }),
  f({
    id: "art124-I-b", dispositivo: "Lei 14.133/2021, art. 124, I, b", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Acréscimo ou supressão de quantidades: termo aditivo, dentro dos limites do art. 125.",
    texto: "I - unilateralmente pela Administração: [...] b) quando for necessária a modificação do valor contratual em decorrência de acréscimo ou diminuição quantitativa de seu objeto, nos limites permitidos por esta Lei;",
  }),
  f({
    id: "art124-II-d", dispositivo: "Lei 14.133/2021, art. 124, II, d", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Reequilíbrio econômico-financeiro: alteração por acordo entre as partes, formalizada por termo aditivo, e não por apostila.",
    texto: "II - por acordo entre as partes: [...] d) para restabelecer o equilíbrio econômico-financeiro inicial do contrato em caso de força maior, caso fortuito ou fato do príncipe ou em decorrência de fatos imprevisíveis ou previsíveis de consequências incalculáveis, que inviabilizem a execução do contrato tal como pactuado, respeitada, em qualquer caso, a repartição objetiva de risco estabelecida no contrato.",
  }),
  f({
    id: "art125", dispositivo: "Lei 14.133/2021, art. 125", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Acréscimos e supressões unilaterais até 25% do valor inicial atualizado; em reforma de edifício, acréscimos até 50%.",
    texto: "Nas alterações unilaterais a que se refere o inciso I do caput do art. 124 desta Lei, o contratado será obrigado a aceitar, nas mesmas condições contratuais, acréscimos ou supressões de até 25% (vinte e cinco por cento) do valor inicial atualizado do contrato que se fizerem nas obras, nos serviços ou nas compras, e, no caso de reforma de edifício ou de equipamento, o limite para os acréscimos será de 50% (cinquenta por cento).",
  }),
  f({
    id: "art127", dispositivo: "Lei 14.133/2021, art. 127", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Serviço novo sem preço no contrato: aplicar sobre o preço de referência a relação entre a proposta e o orçamento-base.",
    texto: "Se o contrato não contemplar preços unitários para obras ou serviços cujo aditamento se fizer necessário, esses serão fixados por meio da aplicação da relação geral entre os valores da proposta e o do orçamento-base da Administração sobre os preços referenciais ou de mercado vigentes na data do aditamento, respeitados os limites estabelecidos no art. 125 desta Lei.",
  }),
  f({
    id: "art130", dispositivo: "Lei 14.133/2021, art. 130", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Se a alteração unilateral mudar os encargos do contratado, o reequilíbrio vai no mesmo termo aditivo.",
    texto: "Caso haja alteração unilateral do contrato que aumente ou diminua os encargos do contratado, a Administração deverá restabelecer, no mesmo termo aditivo, o equilíbrio econômico-financeiro inicial.",
  }),
  f({
    id: "art131", dispositivo: "Lei 14.133/2021, art. 131", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "O pedido de reequilíbrio é feito durante a vigência do contrato; após a extinção, cabe termo indenizatório.",
    texto: "A extinção do contrato não configurará óbice para o reconhecimento do desequilíbrio econômico-financeiro, hipótese em que será concedida indenização por meio de termo indenizatório. Parágrafo único. O pedido de restabelecimento do equilíbrio econômico-financeiro deverá ser formulado durante a vigência do contrato e antes de eventual prorrogação nos termos do art. 107 desta Lei.",
  }),
  f({
    id: "art132", dispositivo: "Lei 14.133/2021, art. 132", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "O contratado só executa a alteração depois do termo aditivo formalizado, salvo antecipação justificada, com formalização em até 1 mês.",
    texto: "A formalização do termo aditivo é condição para a execução, pelo contratado, das prestações determinadas pela Administração no curso da execução do contrato, salvo nos casos de justificada necessidade de antecipação de seus efeitos, hipótese em que a formalização deverá ocorrer no prazo máximo de 1 (um) mês.",
  }),
  f({
    id: "art134", dispositivo: "Lei 14.133/2021, art. 134", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Criação, alteração ou extinção de tributo ou encargo legal após a proposta, com repercussão comprovada nos preços, altera os preços para mais ou para menos.",
    texto: "Os preços contratados serão alterados, para mais ou para menos, conforme o caso, se houver, após a data da apresentação da proposta, criação, alteração ou extinção de quaisquer tributos ou encargos legais ou a superveniência de disposições legais, com comprovada repercussão sobre os preços contratados.",
  }),
  f({
    id: "art136", dispositivo: "Lei 14.133/2021, art. 136", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Apostila serve para registros que não alteram o contrato, como o reajuste previsto no próprio contrato.",
    texto: "Registros que não caracterizam alteração do contrato podem ser realizados por simples apostila, dispensada a celebração de termo aditivo, como nas seguintes situações: I - variação do valor contratual para fazer face ao reajuste ou à repactuação de preços previstos no próprio contrato; II - atualizações, compensações ou penalizações financeiras decorrentes das condições de pagamento previstas no contrato; III - alterações na razão ou na denominação social do contratado; IV - empenho de dotações orçamentárias.",
  }),
  f({
    id: "art92-p3", dispositivo: "Lei 14.133/2021, art. 92, V e § 3º", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "O contrato traz o índice de reajuste e a data-base, vinculada à data do orçamento estimado.",
    texto: "São necessárias em todo contrato cláusulas que estabeleçam: [...] V - o preço e as condições de pagamento, os critérios, a data-base e a periodicidade do reajustamento de preços [...]. § 3º Independentemente do prazo de duração, o contrato deverá conter cláusula que estabeleça o índice de reajustamento de preço, com data-base vinculada à data do orçamento estimado, e poderá ser estabelecido mais de um índice específico ou setorial, em conformidade com a realidade de mercado dos respectivos insumos.",
  }),
  f({
    id: "art25-p7", dispositivo: "Lei 14.133/2021, art. 25, § 7º", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "O edital prevê o índice de reajuste, com data-base na data do orçamento estimado.",
    texto: "Independentemente do prazo de duração do contrato, será obrigatória a previsão no edital de índice de reajustamento de preço, com data-base vinculada à data do orçamento estimado e com a possibilidade de ser estabelecido mais de um índice específico ou setorial, em conformidade com a realidade de mercado dos respectivos insumos.",
  }),
  f({
    id: "lei10192", dispositivo: "Lei 10.192/2001, art. 2º, § 1º, e art. 3º, § 1º", tipo: "lei", aplica: "todos", fonte: LEI_10192,
    orientacao: "Reajuste com periodicidade de pelo menos um ano, contada da data-base da proposta ou do orçamento.",
    texto: "Art. 2º [...] § 1º É nula de pleno direito qualquer estipulação de reajuste ou correção monetária de periodicidade inferior a um ano. [...] Art. 3º [...] § 1º A periodicidade anual nos contratos de que trata o caput deste artigo será contada a partir da data limite para apresentação da proposta ou do orçamento a que essa se referir.",
  }),
  f({
    id: "art135", dispositivo: "Lei 14.133/2021, art. 135", tipo: "lei", aplica: "continuo", fonte: LEI_14133,
    orientacao: "Repactuação é própria de serviços contínuos com dedicação exclusiva ou predominância de mão de obra.",
    texto: "Os preços dos contratos para serviços contínuos com regime de dedicação exclusiva de mão de obra ou com predominância de mão de obra serão repactuados para manutenção do equilíbrio econômico-financeiro, mediante demonstração analítica da variação dos custos contratuais [...]",
  }),
  f({
    id: "art107", dispositivo: "Lei 14.133/2021, art. 107", tipo: "lei", aplica: "continuo", fonte: LEI_14133,
    orientacao: "Prorrogação sucessiva até 10 anos é de serviços e fornecimentos contínuos; não serve para obra por escopo.",
    texto: "Os contratos de serviços e fornecimentos contínuos poderão ser prorrogados sucessivamente, respeitada a vigência máxima decenal, desde que haja previsão em edital e que a autoridade competente ateste que as condições e os preços permanecem vantajosos para a Administração, permitida a negociação com o contratado ou a extinção contratual sem ônus para qualquer das partes.",
  }),
  f({
    id: "art111", dispositivo: "Lei 14.133/2021, art. 111", tipo: "lei", aplica: "escopo", fonte: LEI_14133,
    orientacao: "Em obra por escopo, a vigência se prorroga automaticamente enquanto o objeto não for concluído; se o atraso for culpa do contratado, há mora e sanções.",
    texto: "Na contratação que previr a conclusão de escopo predefinido, o prazo de vigência será automaticamente prorrogado quando seu objeto não for concluído no período firmado no contrato. Parágrafo único. Quando a não conclusão decorrer de culpa do contratado: I - o contratado será constituído em mora, aplicáveis a ele as respectivas sanções administrativas; II - a Administração poderá optar pela extinção do contrato e, nesse caso, adotará as medidas admitidas em lei para a continuidade da execução contratual.",
  }),
  f({
    id: "art115-p5", dispositivo: "Lei 14.133/2021, art. 115, § 5º", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Impedimento, paralisação ou suspensão ordenada: o cronograma se prorroga pelo tempo correspondente, anotado por apostila.",
    texto: "Em caso de impedimento, ordem de paralisação ou suspensão do contrato, o cronograma de execução será prorrogado automaticamente pelo tempo correspondente, anotadas tais circunstâncias mediante simples apostila.",
  }),
  f({
    id: "art103-p4", dispositivo: "Lei 14.133/2021, art. 103, §§ 4º e 5º", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Risco que a matriz atribui ao contratado não gera reequilíbrio, salvo alteração unilateral ou mudança de tributos.",
    texto: "§ 4º A matriz de alocação de riscos definirá o equilíbrio econômico-financeiro inicial do contrato em relação a eventos supervenientes e deverá ser observada na solução de eventuais pleitos das partes. § 5º Sempre que atendidas as condições do contrato e da matriz de alocação de riscos, será considerado mantido o equilíbrio econômico-financeiro, renunciando as partes aos pedidos de restabelecimento do equilíbrio relacionados aos riscos assumidos [...]",
  }),
  f({
    id: "art140", dispositivo: "Lei 14.133/2021, art. 140, I", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Obra é recebida provisoriamente pelo fiscal e definitivamente por servidor ou comissão designada, ambos por termo detalhado.",
    texto: "O objeto do contrato será recebido: I - em se tratando de obras e serviços: a) provisoriamente, pelo responsável por seu acompanhamento e fiscalização, mediante termo detalhado, quando verificado o cumprimento das exigências de caráter técnico; b) definitivamente, por servidor ou comissão designada pela autoridade competente, mediante termo detalhado que comprove o atendimento das exigências contratuais;",
  }),
  f({
    id: "art140-p6", dispositivo: "Lei 14.133/2021, art. 140, § 6º", tipo: "lei", aplica: "todos", fonte: LEI_14133,
    orientacao: "Depois do recebimento definitivo, o contratado responde por pelo menos 5 anos pela solidez, segurança e funcionalidade da obra.",
    texto: "Em se tratando de obra, o recebimento definitivo pela Administração não eximirá o contratado, pelo prazo mínimo de 5 (cinco) anos, admitida a previsão de prazo de garantia superior no edital e no contrato, da responsabilidade objetiva pela solidez e pela segurança dos materiais e dos serviços executados e pela funcionalidade da construção, da reforma, da recuperação ou da ampliação do bem imóvel [...]",
  }),
  f({
    id: "tcu-reequilibrio", dispositivo: "TCU, manual de licitações e contratos, item 6.2.2.1.1", tipo: "orientacao_tcu", aplica: "todos",
    fonte: tcu("6.2.2.1.1", "6-2-2-1-1-reequilibrio-economico-financeiro-recomposicao-ou-revisao-2"),
    orientacao: "O fato deve ser posterior à proposta, estar fora da álea ordinária e respeitar a matriz de riscos; o pedido é feito durante a vigência.",
    texto: "O manual do TCU lista força maior, caso fortuito, fato do príncipe (inclusive tributos e encargos legais), fato da Administração e fatos imprevisíveis ou de consequências incalculáveis; exige que o fato seja superveniente à proposta e que a matriz de riscos seja respeitada.",
  }),
  f({
    id: "tcu-reajuste", dispositivo: "TCU, manual de licitações e contratos, item 6.2.2.1.2", tipo: "orientacao_tcu", aplica: "todos",
    fonte: tcu("6.2.2.1.2", "6-2-2-1-2-reajuste-em-sentido-estrito"),
    orientacao: "Reajuste em sentido estrito: índice previsto no contrato, após um ano da data-base.",
    texto: "Orientação do TCU sobre o reajuste em sentido estrito, aplicado pelo índice previsto no contrato e registrado por apostila.",
  }),
  f({
    id: "tcu-alteracao", dispositivo: "TCU, manual de licitações e contratos, item 6.2", tipo: "orientacao_tcu", aplica: "todos",
    fonte: tcu("6.2", "6-2-alteracao-do-contrato"),
    orientacao: "Visão geral das alterações contratuais, unilaterais e por acordo.",
    texto: "Orientação do TCU sobre as hipóteses de alteração do contrato e sua formalização.",
  }),
];

const PORID = new Map(FUNDAMENTOS_CATALOGO.map((x) => [x.id, x]));
export const fundamento = (id: string) => PORID.get(id) ?? null;
export const fundamentos = (ids: string[]) => ids.map((i) => PORID.get(i)).filter((x): x is Fundamento => !!x);

/** O contrato é de escopo (obra, reforma) ou contínuo. Hoje o sistema só tem obras e reformas. */
export const aplicacaoDoContrato = (natureza: string): Exclude<Aplicacao, "todos"> => (natureza === "servico_continuo" ? "continuo" : "escopo");
export const seAplica = (x: Fundamento, contrato: Exclude<Aplicacao, "todos">) => x.aplica === "todos" || x.aplica === contrato;

// ---------------------------------------------------------------------------
// O que aconteceu com o contrato?
// ---------------------------------------------------------------------------
export type Ocorrencia = "quantidade" | "especificacao" | "atraso" | "reajuste" | "repactuacao" | "evento" | "erro_material";

export type CasoAlteracao = {
  id: Ocorrencia;
  rotulo: string;
  pergunta: string;
  /** Instrumento cabível, em palavras. */
  instrumento: string;
  /** Para onde a tarefa leva. */
  acao: "aditivo" | "apostila" | "prazo" | "rerratificacao" | "nao_se_aplica";
  orientacao: string;
  campos: string[];
  fundamentos: string[];
  /** Fundamento padrão gravado no termo. */
  fundamentoPadrao?: string;
  aplica: Aplicacao;
};

export const CASOS_ALTERACAO: CasoAlteracao[] = [
  {
    id: "quantidade", rotulo: "Mudou a quantidade", pergunta: "Será preciso executar mais ou menos de algum serviço, ou incluir serviço novo?",
    instrumento: "Termo aditivo", acao: "aditivo", aplica: "todos",
    orientacao: "Informe item a item a variação. Acréscimos e supressões são somados separadamente e não passam do limite legal. Serviço novo usa preço de referência ajustado pela relação da proposta.",
    campos: ["Itens e variação de quantidade", "Serviços novos com preço e fonte", "Justificativa técnica", "Efeito no prazo, se houver"],
    fundamentos: ["art124-I-b", "art125", "art127", "art132", "tcu-alteracao"], fundamentoPadrao: "Lei 14.133/2021, art. 124, I, b, e art. 125",
  },
  {
    id: "especificacao", rotulo: "Mudou a especificação ou o projeto", pergunta: "O projeto ou a especificação técnica precisou ser modificado?",
    instrumento: "Termo aditivo", acao: "aditivo", aplica: "todos",
    orientacao: "Descreva a modificação técnica e seus efeitos na planilha. Se os encargos do contratado mudarem, o reequilíbrio entra no mesmo termo aditivo.",
    campos: ["Modificação técnica e justificativa", "Itens afetados", "Efeito nos encargos (reequilíbrio no mesmo termo)", "Efeito no prazo, se houver"],
    fundamentos: ["art124-I-a", "art125", "art130", "art132"], fundamentoPadrao: "Lei 14.133/2021, art. 124, I, a, e art. 130",
  },
  {
    id: "atraso", rotulo: "Atrasou ou vai precisar de mais prazo", pergunta: "A execução atrasou, parou ou vai precisar de mais tempo?",
    instrumento: "Pedido de prazo; termo aditivo ou apostila, conforme a causa", acao: "prazo", aplica: "todos",
    orientacao: "Registre o pedido, simule o impacto no cronograma e decida o prazo concedido. Paralisação ordenada pela Administração prorroga o cronograma pelo tempo parado, por apostila. Em obra por escopo, a vigência se prorroga enquanto o objeto não for concluído; atraso por culpa do contratado gera mora e sanções.",
    campos: ["Causa do atraso e responsável", "Dias solicitados e etapa afetada", "Impacto na etapa e no término da obra", "Dias concedidos e decisão"],
    fundamentos: ["art115-p5", "art111", "art132"],
  },
  {
    id: "reajuste", rotulo: "Chegou a data do reajuste", pergunta: "Passou um ano da data-base e o contrato prevê índice de reajuste?",
    instrumento: "Apostila", acao: "apostila", aplica: "todos",
    orientacao: "Aplique o índice da cláusula de reajuste. É registro por apostila, porque está previsto no próprio contrato.",
    campos: ["Índice da cláusula de reajuste", "Número-índice da data-base e o atual", "Data a partir da qual valem os novos preços"],
    fundamentos: ["art136", "art92-p3", "lei10192", "tcu-reajuste"], fundamentoPadrao: "Lei 14.133/2021, art. 136, I, e cláusula de reajuste do contrato",
  },
  {
    id: "repactuacao", rotulo: "Repactuação de custos de mão de obra", pergunta: "O contrato é de serviço contínuo com dedicação exclusiva de mão de obra?",
    instrumento: "Não se aplica a obra por escopo", acao: "nao_se_aplica", aplica: "continuo",
    orientacao: "Repactuação é própria de serviços contínuos com mão de obra dedicada. Em obra, variação de custos é tratada por reajuste (índice) ou, se houver evento extraordinário, por reequilíbrio.",
    campos: ["Demonstração analítica da variação dos custos", "Acordo ou convenção coletiva"],
    fundamentos: ["art135", "art136"],
  },
  {
    id: "evento", rotulo: "Evento extraordinário mudou os custos", pergunta: "Força maior, caso fortuito, fato do príncipe, mudança de tributo ou encargo, ou fato imprevisível afetou os preços?",
    instrumento: "Termo aditivo de reequilíbrio", acao: "aditivo", aplica: "todos",
    orientacao: "Registre o pedido, o evento e a análise com memória de cálculo. Confira a matriz de riscos: risco atribuído ao contratado não gera reequilíbrio. A decisão é da autoridade competente e a formalização é por termo aditivo.",
    campos: ["Evento e data", "Data do pedido (durante a vigência)", "Alocação do risco na matriz", "Memória de cálculo e percentual", "Processo ou parecer", "Data a partir da qual valem os novos preços"],
    fundamentos: ["art124-II-d", "art134", "art103-p4", "art131", "tcu-reequilibrio"], fundamentoPadrao: "Lei 14.133/2021, art. 124, II, d",
  },
  {
    id: "erro_material", rotulo: "Erro material em documento", pergunta: "Há erro de digitação ou de redação que não muda objeto, valor, prazo nem quantidade?",
    instrumento: "Rerratificação", acao: "rerratificacao", aplica: "todos",
    orientacao: "Registre onde se lê e leia-se, com o motivo. Se a correção mexer em valor, prazo, quantidade ou objeto, não é erro material: use o instrumento cabível.",
    campos: ["Documento e trecho", "Onde se lê / leia-se", "Motivo", "Pontos ratificados"],
    fundamentos: [],
  },
];
