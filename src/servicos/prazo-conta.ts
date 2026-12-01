/** Contas de prazo sem banco, usadas no orçamento e no modo construção. */
export const JORNADA = 8;

/**
 * Dias de um serviço a partir das horas do ofício que mais trabalha nele:
 * horas ÷ (pessoas × jornada), arredondado para cima, mais a espera técnica.
 * A duração informada à mão vale no lugar da conta.
 */
export function estimarDias(p: { horas: number; equipe: number; esperaDias?: number; informada?: number | null; jornada?: number }): number | null {
  if (p.informada != null) return p.informada;
  if (!(p.horas > 0)) return null;
  return Math.max(1, Math.ceil(p.horas / (Math.max(1, p.equipe) * (p.jornada ?? JORNADA)) - 1e-9)) + (p.esperaDias ?? 0);
}

/** Equipe sugerida: a menor que termina o serviço em até dez dias de trabalho, entre 1 e 8 pessoas. */
export function equipeSugerida(horas: number, jornada = JORNADA): number {
  return Math.min(8, Math.max(1, Math.ceil(horas / (10 * jornada) - 1e-9)));
}
