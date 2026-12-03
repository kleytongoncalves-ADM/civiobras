/**
 * Louças encostadas na parede: a bacia e o lavatório ficam com o fundo na face da parede mais próxima
 * e a frente virada para o cômodo, como são instalados (esgoto e água saem da parede).
 */
import type { Ponto } from "./geometria";
import type { Elemento } from "./quantitativos";

/** Distância do ponto de inserção (centro da peça) até o fundo da peça, em metros. */
export const FUNDO_DA_LOUCA: Record<string, number> = { bacia: 0.36, lavatorio: 0.22 };
export const ehLouca = (item: string) => item in FUNDO_DA_LOUCA;

/**
 * Rotação da planta (graus, sentido horário na tela) com a frente da peça em +y quando 0.
 * `fundo` é o vetor unitário que aponta da peça para a parede.
 */
export const rotacaoComFundoPara = (fundo: Ponto) => {
  const g = (Math.atan2(fundo[0], -fundo[1]) * 180) / Math.PI;
  return Math.round(((g % 360) + 360) % 360);
};

/** Encosta a louça na face da parede reta mais próxima (até `alcance` metros); null se não houver parede perto. */
export function encostarNaParede(elementos: Elemento[], item: string, p: Ponto, alcance = 1.2): { ponto: Ponto; rotacao: number } | null {
  const fundo = FUNDO_DA_LOUCA[item];
  if (fundo == null) return null;
  let melhor: { ponto: Ponto; rotacao: number; d: number } | null = null;
  for (const e of elementos) {
    if (e.item !== "parede" || (e.flechas ?? []).some((f) => Math.abs(f) > 1e-6)) continue;
    const pts = e.pontos ?? [];
    const esp = Number(e.props?.espessura);
    const meia = (Number.isFinite(esp) && esp > 0 ? esp : 0.15) / 2;
    for (let i = 0; i + 1 < pts.length + (e.fechado ? 1 : 0); i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.3) continue;
      const u: Ponto = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      const t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
      if (t < 0.2 || t > L - 0.2) continue;
      const n: Ponto = [-u[1], u[0]];
      const s = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
      const lado = s >= 0 ? 1 : -1;
      const d = Math.abs(s) - meia;
      if (d < -0.05 || d > alcance) continue;
      if (melhor && d >= melhor.d) continue;
      const c = lado * (meia + fundo);
      melhor = { ponto: [a[0] + u[0] * t + n[0] * c, a[1] + u[1] * t + n[1] * c], rotacao: rotacaoComFundoPara([-n[0] * lado, -n[1] * lado]), d };
    }
  }
  return melhor ? { ponto: [Math.round(melhor.ponto[0] * 1000) / 1000, Math.round(melhor.ponto[1] * 1000) / 1000], rotacao: melhor.rotacao } : null;
}
