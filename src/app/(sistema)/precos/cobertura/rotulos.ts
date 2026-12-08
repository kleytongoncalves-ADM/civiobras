import type { ConferenciaRegra, LinhaMatriz } from "@/servicos/catalogo-bases";

export const ROTULO_SITUACAO_MATRIZ: Record<LinhaMatriz["situacao"], [string, string]> = {
  atendida: ["Atendida", "et-verde"], parcial: ["Parcial", "et-laranja"], intervencao: ["Sem referência", "et-vermelha"],
};
export const ROTULO_CONFERENCIA: Record<ConferenciaRegra["situacao"], [string, string]> = {
  ok: ["Conferida", "et-verde"], nao_encontrada: ["Não encontrada", "et-vermelha"], sem_preco: ["Sem preço", "et-vermelha"],
  unidade: ["Unidade diferente", "et-laranja"], aplicacao: ["Confirmar aplicação", "et-laranja"],
};
export const ROTULO_FONTE_CURTO: Record<string, string> = { sinapi: "SINAPI", sicro: "SICRO", sco: "SCO-Rio" };
export const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—");
