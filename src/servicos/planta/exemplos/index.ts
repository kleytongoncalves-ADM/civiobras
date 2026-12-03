/**
 * Estudos de exemplo do modo construção: um por tipo de obra, mais um prédio de vários andares.
 * Cada um reproduz uma planta de referência real (programa habitacional, memoriais de prefeituras do RJ)
 * com medidas de projeto. Ficam na lista de estudos e só são criados quando a pessoa abre.
 */
import type { TipoEstudo } from "../catalogo";
import type { Geometria } from "../quantitativos";
import { casaExemplo, NOME_CASA_EXEMPLO } from "../casa-exemplo";
import { casaPopular, NOME_CASA_POPULAR, NOME_PREDIO, predio } from "./edificacao";
import {
  manutencaoEscola, NOME_DRENAGEM, NOME_MANUTENCAO, NOME_PRACA, NOME_QUIOSQUE, NOME_REFORMA,
  pracaDeBairro, quiosque, redeDrenagem, reformaApartamento,
} from "./outros-tipos";

export type Exemplo = { id: string; nome: string; tipo: TipoEstudo; gerar: () => Geometria };

export const EXEMPLOS: Exemplo[] = [
  { id: "casa-popular", nome: NOME_CASA_POPULAR, tipo: "edificacao", gerar: casaPopular },
  { id: "predio", nome: NOME_PREDIO, tipo: "edificacao", gerar: predio },
  { id: "casa-piscina", nome: NOME_CASA_EXEMPLO, tipo: "edificacao", gerar: casaExemplo },
  { id: "reforma", nome: NOME_REFORMA, tipo: "reforma", gerar: reformaApartamento },
  { id: "manutencao", nome: NOME_MANUTENCAO, tipo: "manutencao", gerar: manutencaoEscola },
  { id: "praca", nome: NOME_PRACA, tipo: "urbanizacao", gerar: pracaDeBairro },
  { id: "drenagem", nome: NOME_DRENAGEM, tipo: "drenagem", gerar: redeDrenagem },
  { id: "quiosque", nome: NOME_QUIOSQUE, tipo: "livre", gerar: quiosque },
];

export const exemploPorId = (id: string) => EXEMPLOS.find((e) => e.id === id);
export const NOMES_DE_EXEMPLO = new Set(EXEMPLOS.map((e) => e.nome));
