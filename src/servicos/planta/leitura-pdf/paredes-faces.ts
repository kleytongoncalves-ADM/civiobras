/**
 * Paredes desenhadas pelas faces (padrão do Revit, ArchiCAD e de muito CAD): cada face cortada é uma linha na pena
 * de corte (a mais grossa usada em quantidade), com ou sem hachura entre as duas. A parede é a faixa entre duas
 * faces paralelas a 3–50 cm uma da outra; cada trecho de face procura a face oposta mais próxima, então
 * paredes que se cruzam, faces quebradas por pilares e faces de comprimentos diferentes se resolvem sozinhas.
 * Devolve o eixo de cada trecho com a espessura (distância entre as faces), no mesmo formato das outras paredes.
 */
import type { P, Traco } from "./extrair";

export type TrechoFace = { a: P; b: P; w: number; traco: number; par: number };
type Face = { a: P; b: P; u: P; n: P; t0: number; t1: number; c: number; traco: number; ang: number };

const luz = (hex?: string) => {
  if (!hex) return 1;
  const v = parseInt(hex.slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
};

/** Pena de corte: a mais grossa entre as usadas em muitos trechos retos, bem acima da pena comum. */
export function penaDeCorte(tracos: Traco[]): number | null {
  const comp = new Map<number, number>();
  let total = 0;
  for (const t of tracos) {
    if (!t.contorno || t.curvo || t.tracejado || luz(t.contorno) >= 0.55 || t.espessura <= 0) continue;
    const k = Math.round(t.espessura * 100) / 100;
    let L = 0;
    for (let i = 0; i + 1 < t.pontos.length; i++) L += Math.hypot(t.pontos[i + 1][0] - t.pontos[i][0], t.pontos[i + 1][1] - t.pontos[i][1]);
    comp.set(k, (comp.get(k) ?? 0) + L);
    total += L;
  }
  if (!total) return null;
  // Pena comum: a que mais aparece em comprimento.
  const comum = [...comp].sort((a, b) => b[1] - a[1])[0][0];
  const grossas = [...comp].filter(([p, L]) => p >= comum * 1.5 && p >= 0.6 && L >= total * 0.02).sort((a, b) => a[0] - b[0]);
  return grossas.length ? grossas[0][0] : null;
}

export function paredesPorFaces(tracos: Traco[], pena: number, gMin: number, gMax: number): TrechoFace[] {
  const faces: Face[] = [];
  for (const t of tracos) {
    if (!t.contorno || t.curvo || t.tracejado || luz(t.contorno) >= 0.55 || t.espessura < pena * 0.95) continue;
    const ps = t.pontos;
    const n = t.fechado ? ps.length : ps.length - 1;
    for (let i = 0; i < n; i++) {
      const a = ps[i], b = ps[(i + 1) % ps.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < gMin * 1.5) continue;
      let u: P = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      if (u[0] < -1e-9 || (Math.abs(u[0]) < 1e-9 && u[1] < 0)) u = [-u[0], -u[1]];
      const nn: P = [-u[1], u[0]];
      const ta = u[0] * a[0] + u[1] * a[1], tb = u[0] * b[0] + u[1] * b[1];
      faces.push({ a, b, u, n: nn, t0: Math.min(ta, tb), t1: Math.max(ta, tb), c: nn[0] * a[0] + nn[1] * a[1], traco: t.id, ang: Math.atan2(u[1], u[0]) });
    }
  }
  // Índice por direção (graus) para achar as paralelas.
  const porAng = new Map<number, number[]>();
  faces.forEach((f, i) => {
    const k = Math.round(((f.ang * 180) / Math.PI + 180) % 180);
    for (const kk of [k - 1, k, k + 1]) { const q = (kk + 180) % 180; if (!porAng.has(q)) porAng.set(q, []); porAng.get(q)!.push(i); }
  });
  const r: TrechoFace[] = [];
  faces.forEach((f, i) => {
    const k = Math.round(((f.ang * 180) / Math.PI + 180) % 180);
    const cands: { j: number; d: number }[] = [];
    for (const j of new Set(porAng.get(k) ?? [])) {
      if (j === i) continue;
      const g = faces[j];
      if (Math.abs(f.u[0] * g.u[1] - f.u[1] * g.u[0]) > 0.02) continue;
      const d = f.n[0] * g.a[0] + f.n[1] * g.a[1] - f.c;
      if (Math.abs(d) < gMin * 0.5 || Math.abs(d) > gMax) continue;
      const g0 = Math.min(f.u[0] * g.a[0] + f.u[1] * g.a[1], f.u[0] * g.b[0] + f.u[1] * g.b[1]), g1 = Math.max(f.u[0] * g.a[0] + f.u[1] * g.a[1], f.u[0] * g.b[0] + f.u[1] * g.b[1]);
      if (Math.min(f.t1, g1) - Math.max(f.t0, g0) < gMin) continue;
      cands.push({ j, d });
    }
    // Cada lado da face: as faces opostas, da mais próxima para a mais distante, ocupam o trecho que ainda está livre.
    for (const lado of [1, -1]) {
      let livres: [number, number][] = [[f.t0, f.t1]];
      for (const { j, d } of cands.filter((x) => Math.sign(x.d) === lado).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))) {
        const g = faces[j];
        const g0 = Math.min(f.u[0] * g.a[0] + f.u[1] * g.a[1], f.u[0] * g.b[0] + f.u[1] * g.b[1]), g1 = Math.max(f.u[0] * g.a[0] + f.u[1] * g.a[1], f.u[0] * g.b[0] + f.u[1] * g.b[1]);
        // Linha muito próxima (menos de 3 cm) é a outra borda da mesma face (contorno duplo): não é parede.
        if (Math.abs(d) < gMin) { livres = livres.flatMap(([a, b]) => (b <= g0 || a >= g1 ? [[a, b]] : [...(a < g0 ? [[a, g0]] : []), ...(b > g1 ? [[g1, b]] : [])]) as [number, number][]); continue; }
        const novos: [number, number][] = [];
        for (const [a, b] of livres) {
          const o0 = Math.max(a, g0), o1 = Math.min(b, g1);
          if (o1 - o0 >= Math.max(gMin, Math.abs(d) * 0.8)) {
            const c = f.c + d / 2;
            const pt = (t: number): P => [f.u[0] * t + f.n[0] * c, f.u[1] * t + f.n[1] * c];
            r.push({ a: pt(o0), b: pt(o1), w: Math.abs(d), traco: f.traco, par: g.traco });
          }
          if (o1 > o0) { if (a < o0) novos.push([a, o0]); if (b > o1) novos.push([o1, b]); } else novos.push([a, b]);
        }
        livres = novos;
        if (!livres.length) break;
      }
    }
  });
  // Trecho curto e mais largo que a parede ao lado (pilar embutido, ressalto): vira continuação da parede,
  // com a espessura dela, para não engrossar a parede inteira nem abrir um vão no lugar do pilar.
  const comp = (x: TrechoFace) => Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]);
  const longos = r.filter((x) => comp(x) >= x.w * 1.5);
  return r.flatMap((x) => {
    if (comp(x) >= x.w * 1.5) return [x];
    const L = comp(x) || 1;
    const u: P = [(x.b[0] - x.a[0]) / L, (x.b[1] - x.a[1]) / L];
    const m: P = [(x.a[0] + x.b[0]) / 2, (x.a[1] + x.b[1]) / 2];
    const host = longos.map((h) => {
      const Lh = comp(h);
      const uh: P = [(h.b[0] - h.a[0]) / Lh, (h.b[1] - h.a[1]) / Lh];
      if (Math.abs(u[0] * uh[1] - u[1] * uh[0]) > 0.02) return null;
      const off = Math.abs(-uh[1] * (m[0] - h.a[0]) + uh[0] * (m[1] - h.a[1]));
      if (off > (x.w + h.w) / 2 || x.w <= h.w * 1.15) return null;
      const t = uh[0] * (m[0] - h.a[0]) + uh[1] * (m[1] - h.a[1]);
      if (t < -L - h.w || t > Lh + L + h.w) return null;
      return { h, uh, off };
    }).filter(Boolean).sort((a, b) => a!.off - b!.off)[0];
    // Curto e sozinho (pilar isolado, ressalto, batente): não é parede.
    if (!host) return [];
    const { h, uh } = host;
    const pr = (q: P): P => { const t = uh[0] * (q[0] - h.a[0]) + uh[1] * (q[1] - h.a[1]); return [h.a[0] + uh[0] * t, h.a[1] + uh[1] * t]; };
    return [{ a: pr(x.a), b: pr(x.b), w: h.w, traco: x.traco, par: x.par }];
  });
}
