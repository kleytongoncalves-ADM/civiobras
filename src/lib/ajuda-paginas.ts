/** Passo a passo curto de cada área, mostrado no topo da página em "Como funciona". */
export type AreaAjuda = "cronograma" | "medicoes" | "pagamentos" | "diario" | "suprimentos" | "equipes" | "qualidade" | "seguranca" | "documentos" | "usuarios" | "auditoria";
export type PassoAjuda = { titulo: string; texto: string };

export const AJUDA: Record<AreaAjuda, { resumo: string; passos: PassoAjuda[] }> = {
  cronograma: {
    resumo: "Compara o que foi planejado com o que foi executado em cada obra.",
    passos: [
      { titulo: "Planeje", texto: "O cronograma nasce do orçamento: etapas, períodos e percentual de cada mês." },
      { titulo: "Congele a linha de base", texto: "Ao contratar, a linha de base registra o previsto. Ela só muda por aditivo de prazo." },
      { titulo: "Registre a semana", texto: "Informe a quantidade executada da atividade. O sistema calcula o percentual e o registro vai para o diário de obra." },
      { titulo: "Acompanhe o IDP", texto: "Realizado dividido pelo previsto. Abaixo de 0,95 a obra está atrasada." },
    ],
  },
  medicoes: {
    resumo: "Na medição, você registra quanto de cada serviço foi executado no período para conferência e aprovação.",
    passos: [
      { titulo: "Registre os serviços executados", texto: "No contrato, use Registrar serviços executados. O período já vem sugerido e os itens trazem o saldo de cada um." },
      { titulo: "Lance as quantidades e as fotos", texto: "Informe o executado no período, a memória de cálculo e, se quiser, a foto de cada item. A linha avisa quando passa do saldo." },
      { titulo: "Confira e aprove", texto: "O fiscal atesta e o gestor aprova, cada um com o seu login. Glosas e retenções saem do valor bruto." },
      { titulo: "Registre o pagamento", texto: "Com a medição aprovada, o financeiro registra a nota fiscal e o pagamento feito pelo setor financeiro." },
    ],
  },
  pagamentos: {
    resumo: "Registra e acompanha os pagamentos das medições aprovadas. O pagamento em si é feito pelo setor financeiro, fora do CiviObras.",
    passos: [
      { titulo: "Medição aprovada", texto: "Só entra aqui a medição aprovada, já com glosa e retenção descontadas." },
      { titulo: "Registre o pagamento", texto: "Data, valor, empenho, liquidação e ordem bancária. Pode haver mais de um pagamento por medição." },
      { titulo: "Escolha a visão", texto: "Pela competência da medição (quando foi executado) ou pela data do pagamento (quando saiu o dinheiro)." },
      { titulo: "Exporte", texto: "Planilha Excel e relatório saem com os mesmos filtros da tela." },
    ],
  },
  diario: {
    resumo: "O registro de cada dia de obra, assinado pelo login de quem lançou.",
    passos: [
      { titulo: "Lance o dia", texto: "Clima, efetivo, equipamentos, serviços executados com a quantidade, ocorrências e fotos." },
      { titulo: "No canteiro, sem internet", texto: "Use o Diário em campo no celular. Ele guarda e envia quando a conexão voltar." },
      { titulo: "Assine", texto: "Ao assinar, a quantidade do dia atualiza o avanço da atividade no cronograma." },
      { titulo: "Visto", texto: "O fiscal, ou quem a obra definir, confere e dá o visto. Dias úteis sem diário ficam destacados." },
    ],
  },
  suprimentos: {
    resumo: "Do pedido de material à entrega e ao estoque de cada obra.",
    passos: [
      { titulo: "Requisite", texto: "A obra pede o material com quantidade e data de que precisa." },
      { titulo: "Aprove e compre", texto: "Após aprovar, gere o pedido de compra, inclusive a partir de uma cotação." },
      { titulo: "Receba", texto: "Confira a entrega. A entrada no estoque é automática; atrasos ficam destacados." },
      { titulo: "Controle o estoque", texto: "Saídas para aplicação mostram o material consumido e o saldo de cada obra." },
    ],
  },
  equipes: {
    resumo: "Pessoas e equipamentos alocados em cada obra, com horas e custo.",
    passos: [
      { titulo: "Cadastre", texto: "Pessoas com função, ASO e treinamentos; equipamentos com manutenção." },
      { titulo: "Aloque na obra", texto: "Indique quem e o que trabalha em cada obra e em qual item do orçamento." },
      { titulo: "Aponte as horas", texto: "As horas viram custo e produtividade, comparados com o previsto no orçamento." },
      { titulo: "Fique em dia", texto: "ASO, treinamento, manutenção e certidões vencidas aparecem em destaque." },
    ],
  },
  qualidade: {
    resumo: "Inspeções de serviço e não conformidades até a correção.",
    passos: [
      { titulo: "Inspecione", texto: "Use as fichas de verificação de serviço em cada obra." },
      { titulo: "Abra a não conformidade", texto: "Descreva o problema, o responsável e o prazo para corrigir." },
      { titulo: "Corrija e verifique", texto: "A contratada corrige e o fiscal verifica antes de encerrar." },
      { titulo: "Impeditiva", texto: "Não conformidade marcada como impeditiva trava a medição do item até ser resolvida." },
      { titulo: "Vistoria da obra concluída", texto: "Na aba Vistoria, o inspetor marca os pontos na planta em grade, a contratada responde e o relatório comparativo sai em PDF." },
    ],
  },
  seguranca: {
    resumo: "Segurança do trabalho em cada obra em execução.",
    passos: [
      { titulo: "Inspecione o canteiro", texto: "Registre as inspeções de segurança e o que precisa ser corrigido." },
      { titulo: "Trate as ações", texto: "Cada ação corretiva tem responsável e prazo. As vencidas ficam em vermelho." },
      { titulo: "Registre acidentes", texto: "O contador de dias sem acidente recomeça a cada registro." },
    ],
  },
  documentos: {
    resumo: "ART, RRT, alvarás, licenças e demais documentos de cada obra, com validade.",
    passos: [
      { titulo: "Anexe", texto: "Envie o arquivo com tipo, número e validade." },
      { titulo: "Acompanhe a validade", texto: "Vencidos e a vencer em 30 dias aparecem primeiro." },
      { titulo: "Substitua", texto: "Ao renovar um alvará ou licença, anexe o novo e marque o antigo como substituído. O histórico fica guardado." },
    ],
  },
  usuarios: {
    resumo: "Quem acessa o sistema e o que cada um pode fazer.",
    passos: [
      { titulo: "Cadastre", texto: "Nome, e-mail, perfil e senha inicial. A pessoa troca a senha em Minha conta." },
      { titulo: "O perfil define o acesso", texto: "Direção, engenharia, fiscalização, financeiro e os demais veem só o que é da função." },
      { titulo: "Desative quando sair", texto: "O usuário desativado não entra mais, e tudo o que ele fez continua registrado." },
    ],
  },
  auditoria: {
    resumo: "Registro de quem fez o quê e quando. Ninguém consegue alterar.",
    passos: [
      { titulo: "Tudo fica registrado", texto: "Inclusões, alterações e exclusões nos cadastros, com o valor antes e depois." },
      { titulo: "Filtre", texto: "Escolha o assunto nos botões para ver só aquele tipo de registro." },
    ],
  },
};
