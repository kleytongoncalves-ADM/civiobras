/** Rótulos e regras simples da importação de planta, usados também no navegador. */
import { catalogoDoTipo, type TipoEstudo } from "./planta/catalogo";

/** A planta reconhecida (paredes, portas, ambientes) só cabe nos tipos de obra que têm esses itens. */
export const plantaAplicavel = (tipo: TipoEstudo) => catalogoDoTipo(tipo).some((i) => i.id === "parede");
export type SituacaoImportacao = "recebido" | "aguardando_revisao" | "parcialmente_aplicado" | "aplicado" | "substituido" | "cancelado" | "falhou";

export const ROTULO_SITUACAO_IMPORTACAO: Record<SituacaoImportacao, string> = {
  recebido: "Recebido", aguardando_revisao: "Aguardando conferência", parcialmente_aplicado: "Aplicado em parte", aplicado: "Aplicado",
  substituido: "Substituído", cancelado: "Cancelado", falhou: "Falhou",
};
