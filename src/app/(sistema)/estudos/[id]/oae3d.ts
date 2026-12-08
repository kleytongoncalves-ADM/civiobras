/**
 * Obras de arte especiais e recuperação estrutural no 3D: tabuleiro de ponte em vigas pré-moldadas,
 * passarela metálica treliçada, apoios (pilares) e as marcas de reparo e de fissura.
 * Medidas tiradas das mesmas propriedades que geram o orçamento (oae.ts).
 */
import * as THREE from "three";
import type { Ponto } from "@/servicos/planta/geometria";
import { secaoDoTabuleiro } from "@/servicos/planta/oae";

const M = (color: number, roughness = 0.85, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
let cache: ReturnType<typeof criar> | null = null;
function criar() {
  return {
    concreto: M(0xb7b5ae, 0.9),
    concretoNovo: M(0xc9c7c0, 0.85),
    barreira: M(0xd3d1ca, 0.8),
    aco: M(0x6f7d88, 0.45, 0.6),
    acoClaro: M(0x9aa6ae, 0.4, 0.7),
    neoprene: M(0x1d1d1d, 0.9),
    reparo: new THREE.MeshStandardMaterial({ color: 0xa9adb0, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }),
    selagem: new THREE.MeshStandardMaterial({ color: 0x6b6256, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }),
  };
}
const mats = () => (cache ??= criar());

/** Caixa alinhada ao trecho a→b (planta), com centro transversal deslocado de "lado" e base em y0. */
function aoLongo(a: Ponto, b: Ponto, larg: number, alt: number, y0: number, lado: number, mat: THREE.Material, id: string, estende = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  const m = new THREE.Mesh(new THREE.BoxGeometry(L + 2 * estende, alt, larg), mat);
  const ux = dx / L, uy = dy / L; // direção; normal à esquerda = (-uy, ux)
  m.position.set((a[0] + b[0]) / 2 - uy * lado, y0 + alt / 2, (a[1] + b[1]) / 2 + ux * lado);
  m.rotation.y = -Math.atan2(dy, dx);
  m.castShadow = true; m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

/** Tabuleiro: laje no topo (cota), vigas embaixo, aparelhos de apoio sobre os pilares e proteção nas bordas. */
export function tabuleiro3d(pts: Ponto[], p: Record<string, unknown>, id: string) {
  const g = new THREE.Group();
  const k = mats();
  const s = secaoDoTabuleiro(p);
  const topo = s.cota, baseLaje = topo - s.espLaje, baseViga = baseLaje - s.alturaViga;
  const passo = s.vigas > 1 ? (s.largura - 2 * 0.6) / (s.vigas - 1) : 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01) continue;
    // A laje é a faixa contínua (placa) montada na Vista3D: em curva, pedaços retos se sobreporiam no mesmo plano.
    for (let v = 0; v < s.vigas; v++) {
      const lado = -s.largura / 2 + 0.6 + v * passo;
      g.add(aoLongo(a, b, s.larguraViga, s.alturaViga - 0.002, baseViga, lado, k.concretoNovo, id));
    }
    // Proteção lateral: barreira New Jersey (81 cm) ou guarda-corpo metálico (1,10 m).
    for (const sinal of [-1, 1]) {
      const lado = sinal * (s.largura / 2 - 0.2);
      if (p.borda === "guardacorpo") {
        g.add(aoLongo(a, b, 0.05, 0.05, topo + 1.05, sinal * (s.largura / 2 - 0.08), k.acoClaro, id));
        g.add(aoLongo(a, b, 0.04, 0.04, topo + 0.5, sinal * (s.largura / 2 - 0.08), k.acoClaro, id));
      } else {
        g.add(aoLongo(a, b, 0.4, 0.25, topo, lado, k.barreira, id));
        g.add(aoLongo(a, b, 0.22, 0.56, topo + 0.25, lado + sinal * 0.04, k.barreira, id));
      }
    }
  }
  if (p.borda === "guardacorpo") {
    // Montantes a cada 2 m ao longo do eixo.
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0; t <= L; t += 2) {
        const x = a[0] + ((b[0] - a[0]) * t) / L, y = a[1] + ((b[1] - a[1]) * t) / L;
        const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
        for (const sinal of [-1, 1]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), k.aco);
          const o = sinal * (s.largura / 2 - 0.08);
          m.position.set(x - nx * o, topo + 0.55, y + ny * o);
          m.castShadow = true; m.userData.id = id;
          g.add(m);
        }
      }
    }
  }
  return g;
}

/** Passarela: duas treliças Warren laterais de 2 m, piso de concreto e guarda-corpo. */
export function passarela3d(pts: Ponto[], p: Record<string, unknown>, id: string) {
  const g = new THREE.Group();
  const k = mats();
  const larg = Number(p.largura ?? 2) || 2, esp = Number(p.espPiso ?? 0.1) || 0.1, cota = Number(p.cota ?? 5.5) || 5.5;
  const H = 2, banzo = 0.2, meia = larg / 2 + 0.15;
  void esp;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.01) continue;
    // Tabuleiro metálico e piso de concreto são faixas contínuas montadas na Vista3D.
    for (const sinal of [-1, 1]) {
      g.add(aoLongo(a, b, banzo, banzo, cota + H - banzo, sinal * meia, k.aco, id)); // banzo superior
      g.add(aoLongo(a, b, banzo, banzo, cota + 0.25, sinal * meia, k.aco, id, 0)); // banzo inferior lateral
      // Diagonais e montantes a cada 2,5 m.
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = -uy, ny = ux;
      const n = Math.max(1, Math.round(L / 2.5)), d = L / n;
      for (let j = 0; j <= n; j++) {
        const x = a[0] + ux * d * j - nx * sinal * meia, y = a[1] + uy * d * j + ny * sinal * meia;
        const mont = new THREE.Mesh(new THREE.BoxGeometry(0.14, H - 0.45, 0.14), k.aco);
        mont.position.set(x, cota + 0.45 + (H - 0.65) / 2, y); mont.castShadow = true; mont.userData.id = id;
        g.add(mont);
        if (j < n) {
          const comp = Math.hypot(d, H - 0.45);
          const diag = new THREE.Mesh(new THREE.BoxGeometry(comp, 0.1, 0.1), k.acoClaro);
          diag.position.set(x + (ux * d) / 2, cota + 0.45 + (H - 0.65) / 2, y + (uy * d) / 2);
          diag.rotation.order = "YZX";
          diag.rotation.y = -Math.atan2(uy, ux);
          diag.rotation.z = (j % 2 ? 1 : -1) * Math.atan2(H - 0.65, d);
          diag.castShadow = true; diag.userData.id = id;
          g.add(diag);
        }
      }
      // Corrimão a 0,92 m e guarda-corpo a 1,10 m do piso, por dentro da treliça.
      g.add(aoLongo(a, b, 0.05, 0.05, cota + 0.35 + 0.92, sinal * (larg / 2 - 0.05), k.acoClaro, id));
      g.add(aoLongo(a, b, 0.05, 0.05, cota + 0.35 + 1.1, sinal * (larg / 2 - 0.02), k.acoClaro, id));
    }
  }
  return g;
}

/** Apoio: pilares circulares alinhados no eixo local x (girado com o elemento), cada um até a altura informada. */
export function apoio3d(p: Record<string, unknown>, id: string) {
  const g = new THREE.Group();
  const k = mats();
  const n = Math.max(1, Math.round(Number(p.quantidade ?? 2) || 2)), d = Number(p.diametro ?? 1) || 1;
  const h = Number(p.altura ?? 6) || 6, af = Number(p.afastamento ?? 5) || 5;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * af;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, h, 28), k.concreto);
    m.position.set(x, h / 2, 0);
    m.castShadow = true; m.receiveShadow = true; m.userData.id = id;
    g.add(m);
    // Aparelho de apoio de neoprene sobre o pilar (5 cm), logo abaixo da viga.
    const ap = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.3), k.neoprene);
    ap.position.set(x, h + 0.025, 0); ap.userData.id = id;
    g.add(ap);
  }
  return g;
}

/** Faixa fina (selagem de fissura) ao longo do percurso, no piso ou no fundo da laje. */
export function fissura3d(pts: Ponto[], y: number, id: string) {
  const g = new THREE.Group();
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.005) continue;
    const m = aoLongo(a, b, 0.05, 0.003, y, 0, mats().selagem, id);
    m.castShadow = false;
    g.add(m);
  }
  return g;
}

export const materialDoReparo = () => mats().reparo;
export const materialDoConcreto = () => mats().concreto;
export const materialDoAco = () => mats().aco;
