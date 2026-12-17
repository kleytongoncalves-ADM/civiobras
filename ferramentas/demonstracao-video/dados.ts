/** Dados fictícios da demonstração em vídeo. Pessoas, empresas, órgão e cidade são inventados. */
export const DADOS = {
  orgao: { nome: "Prefeitura Municipal de Vila Exemplo", cnpj: "00.394.000/0001-90", municipio: "Vila Exemplo", uf: "RJ" },
  unidade: { nome: "Secretaria Municipal de Obras", sigla: "SMO" },
  /** Cada perfil com e-mail no domínio fictício da prefeitura. */
  usuarios: {
    direcao: { email: "helena.duarte@vilaexemplo.exemplo" },
    engenheiro: { email: "carla.nogueira@vilaexemplo.exemplo" },
    gestor_contrato: { email: "marcos.teixeira@vilaexemplo.exemplo" },
    fiscal: { email: "rafael.pinto@vilaexemplo.exemplo" },
    financeiro: { email: "paulo.mendes@vilaexemplo.exemplo" },
    administrativo: { email: "juliana.reis@vilaexemplo.exemplo" },
    campo: { email: "sebastiao.lima@vilaexemplo.exemplo" },
    contratada: { email: "obras@construtoraexemplo.exemplo" },
  } as Record<string, { email: string }>,
  obra: { nome: "REFORMA DA ESCOLA MUNICIPAL HORIZONTE", municipio: "Vila Exemplo", uf: "RJ" },
  /** Fornecedor que responde à cotação pelo link, na área do fornecedor. */
  fornecedor: { email: "vendas@materiaislitoral.exemplo" },
  endereco: "Rua das Acácias, 120, Centro (endereço fictício)",
  orcamento: "Orçamento da reforma da Escola Municipal Horizonte",
  objeto: "Reforma e adequação da Escola Municipal Horizonte",
  /** Trechos da planilha de referência que citam o órgão de origem. */
  trocas: [["Paleta CREA-RJ", "Paleta da escola"], ["UNIDADE CREA-RJ RIO DAS OSTRAS", "REFORMA DA ESCOLA MUNICIPAL HORIZONTE"]] as [string, string][],
};
