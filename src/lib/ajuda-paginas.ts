/** Passo a passo curto de cada área, mostrado no topo da página em "Como funciona". */
export type AreaAjuda = "inicio" | "obras" | "obra" | "orcamentos" | "contratos" | "contrato" | "cronograma" | "medicoes" | "pagamentos" | "diario" | "suprimentos" | "equipes" | "qualidade" | "seguranca" | "documentos" | "usuarios" | "auditoria";
export type PassoAjuda = { titulo: string; texto: string };

export const AJUDA: Record<AreaAjuda, { resumo: string; passos: PassoAjuda[] }> = {
  inicio: {
    resumo: "O que pede a sua ação hoje, a situação das obras e os totais dos contratos.",
    passos: [
      { titulo: "Comece pelo que fazer agora", texto: "Cada obra mostra o próximo passo com um botão que leva direto à tela certa." },
      { titulo: "Veja as pendências", texto: "Medições para conferir, documentos vencidos e requisições aguardando aparecem logo abaixo." },
      { titulo: "Clique nos números", texto: "Cada bloco da situação das obras abre a lista já filtrada." },
      { titulo: "Cadastre pelo botão Novo", texto: "No topo da tela. Ele pergunta se é obra nova, obra em andamento, só orçamento ou só contrato." },
    ],
  },
  obras: {
    resumo: "Todas as obras do seu acesso, com a fase de cada uma e o próximo passo.",
    passos: [
      { titulo: "Cadastre pelo Começar", texto: "Obra nova, obra que já está em andamento ou contrato sem obra. Nada do que foi feito fora precisa ser refeito." },
      { titulo: "Filtre pela fase", texto: "Os botões de fase e o quadro por fase mostram onde cada obra está." },
      { titulo: "Abra a obra", texto: "O resumo da obra junta contratos, medições, pagamentos e pendências num lugar só." },
    ],
  },
  obra: {
    resumo: "A obra é o centro: tudo o que acontece nela aparece aqui, com o próximo passo de cada parte.",
    passos: [
      { titulo: "Siga a próxima ação", texto: "O botão Minha próxima ação mostra o que depende de você nesta obra." },
      { titulo: "Acompanhe o ciclo", texto: "Orçamento e cotação são opcionais. A obra pode seguir só com o contrato." },
      { titulo: "Use as abas", texto: "Contratos, cronograma, acompanhamento, medições, pagamentos e documentos ficam nas abas acima." },
      { titulo: "Complete os dados quando puder", texto: "Campos vazios não travam nada. Use Editar obra para completar." },
    ],
  },
  orcamentos: {
    resumo: "Orçamentos com preços SINAPI, SICRO e SCO, ligados a uma obra ou soltos.",
    passos: [
      { titulo: "Crie ou importe", texto: "Novo orçamento monta a planilha pelas bases oficiais. Importar planilhas traz uma planilha pronta." },
      { titulo: "Ligue à obra quando quiser", texto: "O orçamento pode nascer sem obra, como estudo ou estimativa." },
      { titulo: "Aprove", texto: "O orçamento aprovado pode virar contrato sem redigitar os itens." },
    ],
  },
  contratos: {
    resumo: "Contratos com e sem obra: valor, aditivos, vigência, medições e pagamentos.",
    passos: [
      { titulo: "Cadastre o contrato", texto: "Gere a partir de um orçamento aprovado ou cadastre um contrato já assinado." },
      { titulo: "Escolha como acompanhar", texto: "Por itens da planilha, por etapas ou pelo valor global." },
      { titulo: "Registre o que acontece", texto: "Serviços executados, pagamentos e aditivos. O saldo é atualizado sozinho." },
    ],
  },
  contrato: {
    resumo: "A ficha do contrato: situação financeira, planilha, medições, pagamentos, alterações e documentos.",
    passos: [
      { titulo: "Confira a situação", texto: "Contratado, executado, medido, pago e saldo aparecem no resumo." },
      { titulo: "Registre serviços executados", texto: "Na aba Medições. O fiscal confere e o gestor aprova." },
      { titulo: "Registre pagamentos", texto: "Na aba Pagamentos, com ou sem medição. O sistema só registra; o pagamento é feito pelo financeiro." },
      { titulo: "Altere por aditivo", texto: "Valor, prazo e itens mudam por aditivo ou apostilamento, na aba Alterações." },
    ],
  },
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
    resumo: "Registra os pagamentos feitos pelo setor financeiro, fora do CiviObras, e mostra o saldo de cada contrato.",
    passos: [
      { titulo: "Escolha o contrato", texto: "Em Registrar pagamento, escolha o contrato. O saldo e o que já foi pago aparecem na hora." },
      { titulo: "Informe o pagamento", texto: "Data, valor e referência. Medição, nota fiscal, empenho e comprovante são opcionais." },
      { titulo: "Corrija por estorno", texto: "Um pagamento lançado errado não é apagado: registre o estorno com o motivo." },
      { titulo: "Acompanhe e exporte", texto: "Filtre por competência ou pela data do pagamento. Planilha e relatório saem com os mesmos filtros." },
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
