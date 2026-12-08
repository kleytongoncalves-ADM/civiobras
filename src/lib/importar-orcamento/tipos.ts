/** Tipos da importação de orçamento (planilha sintética e analítica). Ficam gravados em JSON na importação. */
export type Celula = string | number | null;
export type Folha = { arquivo: string; aba: string; linhas: Celula[][]; semValor: string[] };

export type FonteItem = "sinapi" | "sicro" | "sco" | "propria";
export type TipoLinha = "material" | "mao_de_obra" | "equipamento" | "servico" | "taxa";
export type RegimeBase = "desonerado" | "nao_desonerado";

/** Onde o valor estava: arquivo, aba, linha (contada a partir de 1) e, quando houver, a célula. */
export type Origem = { arquivo: string; aba: string; linha: number; celula?: string };

export type TipoAba = "sintetica" | "analitica" | "ignorada";
export const COLUNAS = [
  "item", "codigo", "fonte", "descricao", "tipo", "unidade", "quantidade", "coeficiente",
  "custoUnit", "precoUnit", "unitario", "totalSem", "totalCom", "total", "bdi",
] as const;
export type Coluna = (typeof COLUNAS)[number];
export type MapaColunas = Partial<Record<Coluna, number>>;
export const ROTULO_COLUNA: Record<Coluna, string> = {
  item: "Item", codigo: "Código", fonte: "Base (banco)", descricao: "Descrição", tipo: "Tipo", unidade: "Unidade", quantidade: "Quantidade",
  coeficiente: "Coeficiente", custoUnit: "Custo unitário sem BDI", precoUnit: "Preço unitário com BDI", unitario: "Preço unitário",
  totalSem: "Total sem BDI", totalCom: "Total com BDI", total: "Total", bdi: "BDI do item",
};

export type AbaLida = {
  chave: string; arquivo: string; aba: string;
  tipo: TipoAba; tipoDetectado: TipoAba;
  linhaCabecalho: number | null;
  colunas: MapaColunas;
  rotulos: string[];
  /** O preço unitário único da aba já inclui o BDI? null quando não deu para saber. */
  unitarioComBdi: boolean | null;
  linhasLidas: number;
  motivo?: string;
};

export type ItemSintetico = {
  item: string | null; codigo: string | null; fonteTexto: string | null; fonte: FonteItem;
  descricao: string; unidade: string; quantidade: number | null;
  /** Custo unitário sem BDI, como está na planilha ou calculado do preço com BDI. */
  custoUnitario: number | null;
  precoUnitario: number | null; totalArquivo: number | null;
  bdiItem: number | null; tipoBdi: "obra" | "fornecimento";
  etapa: string;
  origem: Origem;
  avisos: string[];
};

export type LinhaAnalitica = {
  codigo: string; descricao: string; unidade: string; tipo: TipoLinha; coeficiente: number; preco: number | null; parcial: number | null;
  auxiliar: boolean; fonteTexto: string | null; origem: Origem;
};

export type Composicao = {
  item: string | null; codigo: string; fonteTexto: string | null; fonte: FonteItem; descricao: string; unidade: string;
  custoInformado: number | null; linhas: LinhaAnalitica[]; origem: Origem;
};

export type Ignorada = { origem: Origem; motivo: string; texto: string };
export type ValorComOrigem = { valor: number; origem: Origem };

export type BaseLida = { fonte: FonteItem | null; texto: string; uf: string | null; mes: string | null; regime: RegimeBase | null; origem: Origem };

export type Leitura = {
  abas: AbaLida[];
  itens: ItemSintetico[];
  composicoes: Composicao[];
  ignoradas: Ignorada[];
  vazias: number;
  totais: { semBdi: ValorComOrigem | null; comBdi: ValorComOrigem | null };
  bdi: ValorComOrigem | null;
  bdiFornecimento: ValorComOrigem | null;
  base: BaseLida | null;
  formulasSemValor: { origem: Origem; campo: string }[];
};

/** Correções feitas pela pessoa na conferência. */
export type Ajustes = {
  tipos?: Record<string, TipoAba>;
  colunas?: Record<string, MapaColunas>;
  unitarioComBdi?: Record<string, boolean>;
  bdi?: string | null;
  bdiFornecimento?: string | null;
  arredondamento?: "arredondar" | "truncar" | null;
  /** Por item (índice): usar o valor da sintética, o da analítica, ou o índice da composição escolhida entre as candidatas. */
  escolhas?: Record<string, "sintetica" | "analitica" | number>;
  /** Itens deixados de fora (índices). */
  excluidos?: number[];
  aceiteDiferenca?: string | null;
};
