"use client";

/**
 * Vista 3D do mesmo desenho da planta: paredes levantadas com os vãos, pisos, calçadas e redes,
 * e as peças da biblioteca 3D do CiviObras (portas, janelas, portões, louças e caixas).
 * Clique numa peça para selecioná-la; o painel lateral mostra medidas e serviços como na planta.
 */
import { comprimentoLinha, deslocarLinha, faixaEmVolta, faixasDaVia, pistaDaVia, simplificarLinha, trechoDaLinha, trechosTracejados } from "@/servicos/planta/rua-mapa";
import { useEffect, useRef, useState } from "react";
import { Box, SlidersHorizontal } from "lucide-react";
import * as THREE from "three";
import * as M3 from "./moveis3d";
import { arranjarComodo, transformacao, type Colocacao } from "@/servicos/planta/moveis-layout";
import { apoio3d, fissura3d, materialDoAco, materialDoConcreto, materialDoReparo, passarela3d, tabuleiro3d } from "./oae3d";
import { secaoDoTabuleiro } from "@/servicos/planta/oae";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { amostrarPercurso, arcoDoTrecho, faixasLivres, comprimentoTrecho, maisProximo, pontoNaPosicao, type Ponto, type Trecho } from "@/servicos/planta/geometria";
import { ALTURA_DO_CORTE, alturaDe, ehFechado, encontrosDasPontas, espessuraDe, linhaDaFace } from "@/servicos/planta/desenho";
import { geometriaDoTelhado } from "@/servicos/planta/telhado";
import { acabamentosDasFaces, propsDe, trechosDe, vaosDe, type Elemento, type Geometria } from "@/servicos/planta/quantitativos";
import { corDaPintura, itemDoCatalogo } from "@/servicos/planta/catalogo";
import { geometriaDaEscada } from "@/servicos/planta/escada";
import { geometriaDaRampa } from "@/servicos/planta/rampa";
import { ANGULO_DA_VISTA, anguloDaCamera, distanciaDoGiro, ELEVACAO_GIRO, enquadrar, normalizarAngulo, ROTULO_DA_VISTA, vistaFixa, type Caixa, type Enquadramento, type VistaFixa } from "@/servicos/planta/vistas-3d";

/** Outro pavimento mostrado junto: desenho (já com o que o sistema gera) e cota. */
export type Andar = { id: string; geo: Geometria; cota: number };
type Props = {
  geo: Geometria; selecionado: string | null; destacados: string[]; reforma: boolean; aoSelecionar: (id: string | null) => void; compacto?: boolean;
  /** Pavimentos empilhados (todos, inclusive o atual) e a cota do atual. */
  andares?: Andar[]; cotaAtual?: number;
  /** Altura do piso do térreo acima do terreno: a edificação sobe sobre um embasamento; o terreno e o que é externo ficam no chão. */
  soleira?: number;
  /** Andares visíveis: só o atual, o atual com o de baixo, ou o edifício completo. Controlado pelo modo construção quando informado. */
  vistaAndares?: VistaAndares; aoMudarVistaAndares?: (v: VistaAndares) => void;
  /** Conteúdo por cima da cena (cartão de custo do elemento clicado). */
  sobreposto?: React.ReactNode;
};
export type VistaAndares = "andar" | "inferior" | "edificio";
type Visibilidade = { semTelhado: boolean; andares: VistaAndares; verEstrutura: boolean; moveis: boolean };

// ------------------------------------------------------------------ biblioteca 3D
/** Peça da biblioteca para cada item, com a medida nominal que o modelo representa (para escalar à medida desenhada). */
/**
 * folga: quanto o marco/batente passa da medida nominal da folha, de cada lado e no topo.
 * O vão na parede é aberto com essa folga, para o batente caber justo, sem fresta nem parede por cima.
 * prof: profundidade do batente no modelo; é esticado até a espessura da parede (guarnições assentam nas faces).
 */
type Modelo = { codigo: string; largura: number; altura: number; folga?: [number, number]; prof?: number; escala?: number };
const MODELOS: Record<string, Modelo> = {
  "porta:madeira:abrir": { codigo: "ESQ-PMD-002", largura: 0.8, altura: 2.1, folga: [0.035, 0.035], prof: 0.14 },
  "porta:madeira:correr": { codigo: "ESQ-PMD-005", largura: 1.6, altura: 2.1, folga: [0.04, 0.04] },
  "porta:aluminio:abrir": { codigo: "ESQ-PAL-001", largura: 0.8, altura: 2.1, folga: [0.04, 0.04] },
  "porta:aluminio:correr": { codigo: "ESQ-PAL-002", largura: 1.6, altura: 2.1, folga: [0.04, 0.04] },
  "janela:aluminio:correr": { codigo: "ESQ-JAN-001", largura: 1.2, altura: 1.0 },
  "janela:aluminio:maximar": { codigo: "ESQ-JAN-002", largura: 0.6, altura: 0.6 },
  "janela:aluminio:basculante": { codigo: "ESQ-JAN-003", largura: 0.6, altura: 0.4 },
  "janela:aluminio:abrir": { codigo: "ESQ-JAN-010", largura: 1.0, altura: 1.0 },
  "janela:madeira:correr": { codigo: "ESQ-JAN-006", largura: 1.2, altura: 1.0 },
  "janela:madeira:abrir": { codigo: "ESQ-JAN-007", largura: 1.0, altura: 1.0 },
  "janela:madeira:basculante": { codigo: "ESQ-JAN-008", largura: 0.6, altura: 0.4 },
  "janela:madeira:maximar": { codigo: "ESQ-JAN-009", largura: 0.6, altura: 0.6 },
  "portao:ferro:abrir": { codigo: "ESQ-PFE-002", largura: 3.0, altura: 1.97 },
  "portao:ferro:correr": { codigo: "ESQ-PFE-005", largura: 3.0, altura: 2.0 },
  "portao:aluminio:abrir": { codigo: "ESQ-PAL-004", largura: 3.0, altura: 2.0 },
  "portao:aluminio:correr": { codigo: "ESQ-PAL-005", largura: 3.0, altura: 2.0 },
  "bacia": { codigo: "HID-LOU-001", largura: 0, altura: 0 },
  "lavatorio:louca": { codigo: "HID-LOU-003", largura: 0, altura: 0 },
  "lavatorio:inox": { codigo: "HID-LOU-007", largura: 0, altura: 0 },
};
const MATERIAL_PADRAO: Record<string, string> = { porta: "madeira", janela: "aluminio", portao: "ferro", lavatorio: "louca" };

/** Peça da biblioteca para o item com o material e a abertura escolhidos. */
function modeloDe(el: Elemento): Modelo | undefined {
  const p = propsDe(el);
  const material = String(p.material ?? MATERIAL_PADRAO[el.item] ?? "");
  if (el.item === "porta" || el.item === "janela" || el.item === "portao") {
    const abertura = String(p.abertura ?? (el.item === "janela" ? "correr" : "abrir"));
    return MODELOS[`${el.item}:${material}:${abertura}`] ?? MODELOS[`${el.item}:${MATERIAL_PADRAO[el.item]}:${abertura}`];
  }
  if (el.item === "caixa") {
    const t = String(p.tamanho ?? "0.6");
    const codigo = (material === "concreto" ? CAIXA_BLOCO : CAIXA_TIJOLO)[t] ?? CAIXA_TIJOLO[t] ?? "HID-DRN-012";
    return { codigo, largura: 0, altura: 0 };
  }
  if (el.item === "bocaDeLobo") return { codigo: BOCA_DE_LOBO[`${material || "premoldado"}:${p.tipo === "dupla" ? "dupla" : "simples"}`] ?? "HID-DRN-005", largura: 0, altura: 0 };
  // Poço de visita de esgoto: anéis pré-moldados Ø 1,00 m (98410) ou tijolo maciço Ø 0,80 m (97980) e Ø 1,20 m (97988).
  if (el.item === "pvEsgoto") return { codigo: ({ premoldado: "HID-DRN-030", tijolo08: "HID-DRN-031", tijolo12: "HID-DRN-032" } as Record<string, string>)[String(p.tipo ?? "premoldado")] ?? "HID-DRN-030", largura: 0, altura: 0 };
  if (el.item === "reservatorio") return reservatorioDe(String(p.modelo ?? "pe1000"));
  // Motobomba de 1 cv da biblioteca, no porte da potência escolhida (de ~0,38 m a 0,5 cv até ~0,76 m a 10 cv).
  if (el.item === "bomba") return { codigo: "HID-BOM-001", largura: 0, altura: 0, escala: Math.pow(Math.max(0.5, Number(p.potencia ?? 1) || 1), 0.25) };
  if (el.item === "pocoVisita") return { codigo: Number(p.diametro ?? 1.2) > 1.3 ? "HID-DRN-029" : "HID-DRN-006", largura: 0, altura: 0 };
  return MODELOS[`${el.item}:${material}`] ?? MODELOS[el.item];
}
/** Caixa d'água da biblioteca mais próxima do modelo escolhido, escalada pelo volume (raiz cúbica da razão de capacidades). */
function reservatorioDe(modelo: string) {
  const litros = Number(modelo.replace(/\D/g, "")) || 1000;
  const fibra = modelo.startsWith("fv");
  const [codigo, base] = fibra ? (litros >= 5000 ? ["HID-RES-004", 5000] : ["HID-RES-005", 1000]) : litros <= 750 ? ["HID-RES-001", 500] : litros <= 1000 ? ["HID-RES-002", 1000] : ["HID-RES-003", 2000];
  return { codigo: String(codigo), largura: 0, altura: 0, escala: Math.cbrt(litros / Number(base)) };
}
/** Bocas de lobo modeladas pelas composições SINAPI 97935 a 97957 (caixa de 0,60 × 1,00 ou 2,20 × 1,20 m). */
const BOCA_DE_LOBO: Record<string, string> = {
  "premoldado:simples": "HID-DRN-005", "premoldado:dupla": "HID-DRN-024", "tijolo:simples": "HID-DRN-025",
  "tijolo:dupla": "HID-DRN-026", "bloco:simples": "HID-DRN-027", "bloco:dupla": "HID-DRN-028",
};
/** Meio comprimento da guia chapéu que vem com a boca de lobo (1,70 m na simples e 2,90 m na dupla). */
const meiaGuiaChapeu = (el: Elemento) => (propsDe(el).tipo === "dupla" ? 1.45 : 0.85);
/** Caixas de drenagem modeladas no Blender pelas composições SINAPI 99250 a 99264 (dimensões internas). */
const CAIXA_TIJOLO: Record<string, string> = { "0.3": "HID-DRN-010", "0.4": "HID-DRN-011", "0.6": "HID-DRN-012", "0.8": "HID-DRN-013", "1": "HID-DRN-014" };
const CAIXA_BLOCO: Record<string, string> = { "0.4": "HID-DRN-015", "0.6": "HID-DRN-016", "0.8": "HID-DRN-017", "1": "HID-DRN-018" };
/** Tubo de concreto ponta e bolsa da biblioteca para cada diâmetro nominal (mm). */
const TUBO_CONCRETO: Record<number, string> = { 300: "HID-DRN-019", 400: "HID-DRN-001", 500: "HID-DRN-020", 600: "HID-DRN-002", 700: "HID-DRN-021", 800: "HID-DRN-022", 900: "HID-DRN-023", 1000: "HID-DRN-003" };
/** Peças enterradas: a tampa fica no nível do chão e a cava mostra as paredes. */
const ENTERRADOS = new Set(["caixa", "bocaDeLobo", "pocoVisita", "pvEsgoto"]);
/** Peças da biblioteca para itens de ponto que não dependem de material. */
const PECAS_NO_CHAO: Record<string, string> = { bocaDeLobo: "HID-DRN-005", pocoVisita: "HID-DRN-006", lixeira: "PAV-MOB-007", arvore: "PAV-PAI-004", placa: "PAV-SIN-001" };

/** Ponto na face da parede do mesmo pavimento mais próxima de q, com a normal apontando para q. */
function paredeMaisProxima(els: Elemento[], el: Elemento, q: Ponto): { ponto: Ponto; normal: Ponto } | null {
  let melhor: { ponto: Ponto; normal: Ponto; d: number } | null = null;
  for (const w of els) {
    if (w.item !== "parede" || !w.pontos?.length || (w.pavimentoId ?? null) !== (el.pavimentoId ?? null) || w.situacao === "remover") continue;
    const r = maisProximo(trechosDe(w), q);
    if (!r) continue;
    const d = Math.hypot(q[0] - r.ponto[0], q[1] - r.ponto[1]);
    if (d < 1e-6 || (melhor && d >= melhor.d)) continue;
    const nrm: Ponto = [(q[0] - r.ponto[0]) / d, (q[1] - r.ponto[1]) / d];
    const e = espessuraDe(w) / 2;
    melhor = { ponto: [r.ponto[0] + nrm[0] * e, r.ponto[1] + nrm[1] * e], normal: nrm, d };
  }
  return melhor ? { ponto: melhor.ponto, normal: melhor.normal } : null;
}

/** Placa de sinalização: a peça da biblioteca é a R-1 octogonal; as outras trocam só a chapa, no mesmo poste. */
function trocarPlaca(o: THREE.Object3D, modelo: string) {
  if (modelo === "r1") return;
  let chapa: THREE.Object3D | null = null;
  o.traverse((n) => { if (/_placa$/.test(n.name)) chapa = n; });
  if (!chapa) return;
  o.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(chapa);
  (chapa as THREE.Object3D).visible = false;
  // Frente refletiva voltada para a pista (+y da planta); o verso é a chapa de alumínio sem pintura.
  const cor = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.3 });
  const verso = new THREE.MeshStandardMaterial({ color: 0x9a9fa3, roughness: 0.6, metalness: 0.6, side: THREE.BackSide });
  const g = new THREE.Group();
  if (modelo === "circular") {
    g.add(new THREE.Mesh(new THREE.CircleGeometry(0.3, 48), cor(0xb8322a)));
    const miolo = new THREE.Mesh(new THREE.CircleGeometry(0.24, 48), cor(0xf4f4f2)); miolo.position.z = 0.002; g.add(miolo);
  } else if (modelo === "advertencia") {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), cor(0xf2b705)); q.rotation.z = Math.PI / 4; g.add(q);
  } else {
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), cor(0x1f6b3a)));
  }
  for (const m of [...g.children] as THREE.Mesh[]) { const v = new THREE.Mesh(m.geometry, verso); v.rotation.copy(m.rotation); v.position.copy(m.position); g.add(v); }
  const alt = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).y;
  const c = bb.getCenter(new THREE.Vector3());
  g.position.set(c.x, bb.max.y - alt / 2, bb.max.z + 0.002);
  g.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  o.add(g);
}
function modeloDoVao(el: Elemento) {
  return modeloDe(el);
}

/** Vãos da parede como abertos na obra (vão bruto = folha + batente). */
function vaos3D(geo: Geometria, id: string, cortar = false) {
  // Paredes baixas: a janela que fica inteira acima do corte não abre a parede (some, como na planta).
  return vaosDe(geo, id).filter((v) => !(cortar && v.el.item === "janela" && acimaDoCorte(v.base))).map((v) => {
    const [lat, topo] = modeloDoVao(v.el)?.folga ?? [0, 0];
    // Janela: o peitoril de granito assenta sobre a alvenaria e o caixilho sobre o peitoril. A alvenaria para
    // 2 cm abaixo do peitoril; se parasse na mesma cota, o topo da parede e o granito disputariam o mesmo plano.
    const pe = v.el.item === "janela" ? ESPESSURA_DO_PEITORIL : 0;
    return { ...v, base: v.base - pe, largura: v.largura + 2 * lat, altura: v.altura + topo + pe };
  });
}

/** Poste de aço cônico contínuo: fuste afunilado de 0,06 + 0,004·H m de raio na base a 30 mm no topo; curvo com o braço saindo do próprio fuste (raio de 1 m, avanço de 1,5 m), reto com braço de 1,20 m. Luminária LED com relé no fim de cada braço. */
function posteDeIluminacao(el: Elemento, p: Record<string, number | string>, aoCarregar: () => void) {
  const g = new THREE.Group();
  const tipo = String(p.tipo ?? "simples"), flange = p.fixacao === "flangeado";
  // Curvo duplo começa em 6 m na SINAPI (o orçamento usa a mesma altura).
  const H = Math.max(6, Number(p.altura ?? 7) || 7);
  const aco = ACO_ESCADA(), concreto = superficie("mat-concreto", { relevo: 0.6 });
  const r0 = 0.06 + 0.004 * H, r1 = 0.03;
  const reto = tipo === "reto", curva = 1.0;
  const hFuste = reto ? H : H - curva;
  const add = (m: THREE.Mesh) => { m.castShadow = true; m.receiveShadow = true; m.userData.id = el.id; g.add(m); return m; };
  const base = flange ? 0.116 : 0;
  const rTopo = reto ? r1 : r0 + (r1 - r0) * (hFuste / H);
  add(new THREE.Mesh(new THREE.CylinderGeometry(rTopo, r0, hFuste, 28), aco)).position.y = base + hFuste / 2;
  if (flange) {
    // Base de concreto com 10 cm aparentes, chapa de flange 350 x 350 x 16 mm e 4 chumbadores com porca.
    add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.6), concreto)).position.y = 0.05;
    add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.016, 0.35), aco)).position.y = 0.108;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), aco)).position.set(sx * 0.13, 0.131, sz * 0.13);
  } else {
    // Engastado: colar de concreto no pé do poste, rente ao chão.
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.05, 28), concreto)).position.y = 0.025;
  }
  // Braços: curvos saem do fuste em arco; o reto leva braço de 1,50 m preso a 0,3 m do topo.
  const pontas: { pos: THREE.Vector3; dir: number }[] = [];
  const lados = tipo === "duplo" ? [0, Math.PI] : [0];
  for (const ang of lados) {
    const d = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
    let pts: THREE.Vector3[];
    if (reto) {
      const y = base + H - 0.3;
      pts = [new THREE.Vector3(0, y, 0), d.clone().multiplyScalar(0.75).setY(y + 0.12), d.clone().multiplyScalar(1.5).setY(y + 0.18)];
    } else {
      const y0 = base + hFuste;
      pts = [new THREE.Vector3(0, y0, 0), new THREE.Vector3(0, y0 + 0.7, 0), d.clone().multiplyScalar(0.45).setY(y0 + 0.98), d.clone().multiplyScalar(1.5).setY(y0 + curva + 0.08)];
    }
    const curvaBraco = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    add(new THREE.Mesh(new THREE.TubeGeometry(curvaBraco, 48, reto ? 0.024 : r1, 16, false), aco));
    pontas.push({ pos: pts[pts.length - 1], dir: ang });
  }
  if (reto) add(new THREE.Mesh(new THREE.SphereGeometry(r1 * 1.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), aco)).position.y = base + H;
  carregar("ELE-IPU-004").then((gltf) => {
    for (const pt of pontas) {
      const o = gltf.scene.clone(true);
      o.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.userData.biblioteca = true; } n.userData = { ...n.userData, id: el.id }; });
      // Bocal da luminária no fim do braço, inclinada 5° para cima como na instalação usual.
      o.position.copy(pt.pos); o.rotation.set(0, pt.dir, THREE.MathUtils.degToRad(5));
      g.add(o);
    }
    aoCarregar();
  }).catch(() => {});
  return g;
}

/**
 * Peças da biblioteca com faces de duas partes no mesmo plano (fundo do puxador concha e a concha, fecho e
 * caixilho, testa da fechadura e folha da porta): a parte que está à frente ganha um deslocamento de profundidade,
 * senão as duas disputam o mesmo pixel e piscam ao girar a câmera. Feito uma vez por peça, ao carregar.
 * Esquadrias (ESQ-) ficam todas um passo à frente da parede: batente e guarnição rentes à face não piscam com ela.
 */
function separarFacesSobrepostas(raiz: THREE.Object3D, esquadria = false) {
  raiz.updateMatrixWorld(true);
  type Tri = { m: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; d: number };
  const grupos = new Map<string, Tri[]>();
  const area = new Map<THREE.Mesh, number>();
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
    const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const idx = m.geometry.index, cnt = idx ? idx.count : pos.count;
    if (cnt > 30000) return;
    let total = 0;
    for (let i = 0; i + 2 < cnt; i += 3) {
      const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(m.matrixWorld));
      e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]); n.crossVectors(e1, e2);
      const ar = n.length() / 2;
      if (ar < 1e-7) continue;
      total += ar;
      n.normalize();
      // Planos a menos de 4 mm contam como o mesmo (a peça ainda é escalada para a espessura da parede e, de longe,
      // a profundidade não separa): cada face entra nas duas faixas vizinhas.
      const dn = n.dot(v[0]) * 250;
      for (const k of new Set([Math.floor(dn), Math.ceil(dn)])) {
        const chave = `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)},${k}`;
        let l = grupos.get(chave);
        if (!l) grupos.set(chave, (l = []));
        l.push({ m, a: v[0], b: v[1], c: v[2], d: n.dot(v[0]) });
      }
    }
    area.set(m, total);
  });
  const dentro = (p: THREE.Vector3, t: Tri) => {
    const v0 = new THREE.Vector3().subVectors(t.c, t.a), v1 = new THREE.Vector3().subVectors(t.b, t.a), v2 = new THREE.Vector3().subVectors(p, t.a);
    const d00 = v0.dot(v0), d01 = v0.dot(v1), d02 = v0.dot(v2), d11 = v1.dot(v1), d12 = v1.dot(v2);
    const inv = 1 / (d00 * d11 - d01 * d01 || 1);
    const u = (d11 * d02 - d01 * d12) * inv, w = (d00 * d12 - d01 * d02) * inv;
    return u > 0.01 && w > 0.01 && u + w < 0.99;
  };
  // Pares "esta na frente daquela"; cada peça ganha um nível (fundo do puxador > concha > caixilho).
  const pares: [THREE.Mesh, THREE.Mesh][] = [];
  const caixaDoTri = (t: Tri) => new THREE.Box3().setFromPoints([t.a, t.b, t.c]).expandByScalar(0.004);
  for (const l of grupos.values()) {
    if (l.length < 2 || l.length > 20000) continue;
    const porPeca = new Map<THREE.Mesh, { tris: Tri[]; caixas: THREE.Box3[]; tudo: THREE.Box3 }>();
    for (const t of l) {
      let x = porPeca.get(t.m);
      if (!x) porPeca.set(t.m, (x = { tris: [], caixas: [], tudo: new THREE.Box3() }));
      const c = caixaDoTri(t);
      x.tris.push(t); x.caixas.push(c); x.tudo.union(c);
    }
    const pecas = [...porPeca];
    for (let i = 0; i < pecas.length; i++) for (let j = i + 1; j < pecas.length; j++) {
      const [ma, A] = pecas[i], [mb, B] = pecas[j];
      if (!A.tudo.intersectsBox(B.tudo)) continue;
      // Votos face a face: a que está à frente em cada par de faces. Faces de trás (encostadas no caixilho)
      // votam ao contrário das da frente; no empate vai para a frente a peça menor (o detalhe).
      let votoA = 0, votoB = 0;
      for (let x = 0; x < A.tris.length; x++) {
        if (!A.caixas[x].intersectsBox(B.tudo)) continue;
        const s = A.tris[x];
        const g = new THREE.Vector3().add(s.a).add(s.b).add(s.c).divideScalar(3);
        const amostras = [g, ...[s.a, s.b, s.c].map((v) => v.clone().lerp(g, 0.5))];
        for (let y = 0; y < B.tris.length; y++) {
          if (!A.caixas[x].intersectsBox(B.caixas[y])) continue;
          const t = B.tris[y];
          const gt = new THREE.Vector3().add(t.a).add(t.b).add(t.c).divideScalar(3);
          if (amostras.some((p) => dentro(p, t)) || [gt, ...[t.a, t.b, t.c].map((v) => v.clone().lerp(gt, 0.5))].some((p) => dentro(p, s))) {
            const dif = s.d - t.d;
            if (dif > 1e-5) votoA++; else if (dif < -1e-5) votoB++;
            else if ((area.get(ma) ?? 0) <= (area.get(mb) ?? 0)) votoA++; else votoB++;
          }
        }
      }
      if (!votoA && !votoB) continue;
      const naFrenteA = votoA !== votoB ? votoA > votoB : (area.get(ma) ?? 0) <= (area.get(mb) ?? 0);
      pares.push(naFrenteA ? [ma, mb] : [mb, ma]);
    }
  }
  // Nível = maior cadeia de peças atrás desta; um ciclo (peças encostadas que votam uma contra a outra) é cortado.
  const atras = new Map<THREE.Mesh, THREE.Mesh[]>();
  for (const [f, t] of pares) { const l = atras.get(f) ?? []; l.push(t); atras.set(f, l); }
  const nivel = new Map<THREE.Mesh, number>();
  const visitando = new Set<THREE.Mesh>();
  const calcular = (m: THREE.Mesh): number => {
    const ja = nivel.get(m);
    if (ja != null) return ja;
    if (visitando.has(m)) return -1;
    visitando.add(m);
    let k = 0;
    for (const t of atras.get(m) ?? []) k = Math.max(k, calcular(t) + 1);
    visitando.delete(m);
    nivel.set(m, k);
    return k;
  };
  for (const [f] of pares) calcular(f);
  if (esquadria) area.forEach((_, m) => { if (!nivel.has(m)) nivel.set(m, 0); });
  const base = esquadria ? 1 : 0;
  for (const [m, k] of nivel) {
    const u = base + 2 * Math.min(k, 4);
    if (!u) continue;
    const puxar = (mat: THREE.Material) => { const c = mat.clone(); c.polygonOffset = true; c.polygonOffsetFactor = 0; c.polygonOffsetUnits = -u; return c; };
    m.material = Array.isArray(m.material) ? m.material.map(puxar) : puxar(m.material);
  }
}

let carregador: GLTFLoader | null = null;
const cache = new Map<string, Promise<GLTF>>();
function carregar(codigo: string): Promise<GLTF> {
  if (!carregador) {
    const draco = new DRACOLoader();
    draco.setDecoderPath("/biblioteca-3d/draco/");
    carregador = new GLTFLoader();
    carregador.setDRACOLoader(draco);
  }
  let p = cache.get(codigo);
  if (!p) {
    p = carregador.loadAsync(`/biblioteca-3d/modelos/${codigo}.glb`).then((g) => { separarFacesSobrepostas(g.scene, codigo.startsWith("ESQ-")); return g; });
    p.catch(() => cache.delete(codigo));
    cache.set(codigo, p);
  }
  return p;
}

// ------------------------------------------------------------------ superfícies em escala real
/**
 * Mapas cor/normal/rugosidade em public/biblioteca-3d/materiais. Alvenarias, placas, pisos e calçadas
 * foram montados no Blender com as peças da biblioteca (tijolo, blocos, bloquete, placas) e fotografados
 * de frente; os "mat-" são os materiais escaneados da biblioteca. Toda geometria usa UV em metros, então
 * cada textura repete na medida real que representa (largura × altura, em metros).
 */
const SUPERFICIES: Record<string, [number, number]> = {
  "tijolo-meia-vez": [1.26, 0.6], "tijolo-uma-vez": [1.26, 0.6],
  "bloco-ceramico-9": [1.2, 1.2], "bloco-ceramico-14": [1.2, 1.2], "bloco-concreto": [1.2, 1.2], drywall: [2.4, 1.2],
  "bloco-ceramico-estrutural": [1.2, 1.2], "bloco-segmental": [1.8, 1.2],
  "azulejo-20x20": [1.212, 1.212], "azulejo-25x35": [1.008, 1.056], "azulejo-33x45": [0.996, 0.904], "azulejo-60x60": [1.204, 1.204],
  "piso-ceramico-45": [1.362, 1.362], "porcelanato-60": [1.204, 1.204], "calcada-concreto": [3.012, 3.012], intertravado: [0.9, 0.888],
  "mat-argamassa": [0.5, 0.5], "mat-reboco": [0.5, 0.5], "mat-concreto": [1, 1], "mat-granito": [0.6, 0.6], "mat-grama": [1.2, 1.2], "mat-terra-vegetal": [0.8, 0.8],
  "mat-solo-compactado": [2, 2], "mat-brita-graduada": [0.5, 0.5], "mat-manta-asfaltica": [0.5, 0.5], "mat-asfalto-liquido": [1, 1],
  "mat-cimentado": [1, 1], "mat-madeira-de-lei": [1, 1], "mat-aco-galvanizado": [0.5, 0.5], "mat-textura-acrilica": [0.4, 0.4],
};
/** Avisa a vista quando uma textura termina de carregar (a cena só redesenha quando pedida). */
let avisarTextura: (() => void) | null = null;
const mapas = new Map<string, THREE.Texture>();
function mapa(nome: string, tipo: "cor" | "normal" | "rug") {
  const chave = `${nome}_${tipo}`;
  let t = mapas.get(chave);
  if (!t) {
    const [w, h] = SUPERFICIES[nome] ?? [1, 1];
    t = new THREE.TextureLoader().load(`/biblioteca-3d/materiais/${chave}.webp`, () => avisarTextura?.());
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / w, 1 / h);
    if (tipo === "cor") t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    mapas.set(chave, t);
  }
  return t;
}
type OpcoesSuperficie = { cor?: number; rug?: number; relevo?: number; metal?: number; opacidade?: number };
const superficies = new Map<string, THREE.MeshStandardMaterial>();
function superficie(nome: string, o: OpcoesSuperficie = {}) {
  const chave = `${nome}|${o.cor ?? ""}|${o.rug ?? ""}|${o.relevo ?? ""}|${o.metal ?? ""}|${o.opacidade ?? ""}`;
  let m = superficies.get(chave);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: mapa(nome, "cor"), normalMap: mapa(nome, "normal"), roughnessMap: mapa(nome, "rug"), roughness: o.rug ?? 1, metalness: o.metal ?? 0, color: o.cor ?? 0xffffff });
    m.normalScale.set(o.relevo ?? 1, o.relevo ?? 1);
    if (o.opacidade != null) { m.transparent = true; m.opacity = o.opacidade; m.depthWrite = false; }
    superficies.set(chave, m);
  }
  return m;
}
/** Tinta sobre a superfície de baixo: a cor é a da tinta; o relevo é o do reboco ou o da alvenaria pintada direto. */
function tinta(relevoDe: string, acetinado: boolean, cor: string) {
  const chave = `tinta|${relevoDe}|${acetinado}|${cor}`;
  let m = superficies.get(chave);
  if (!m) {
    // Látex fosco: superfície opaca e lisa, só o leve desempeno do reboco por baixo. Acetinado: um pouco de brilho.
    // Textura acrílica: grão miúdo e uniforme, sem reflexo (o relevo é dado pelo mapa, não pelo brilho).
    const textura = relevoDe === "mat-textura-acrilica";
    m = new THREE.MeshStandardMaterial({ color: cor, roughness: acetinado ? 0.55 : textura ? 1 : 0.95, metalness: 0, envMapIntensity: acetinado ? 0.6 : 0.35, normalMap: mapa(relevoDe, "normal") });
    const r = textura ? 0.6 : relevoDe === "mat-reboco" ? 0.3 : 0.45;
    m.normalScale.set(r, r);
    superficies.set(chave, m);
  }
  return m;
}
/** Massa única (chapisco e massa) sem pintura: argamassa desempenada, cinza claro. */
const reboco = () => superficie("mat-reboco", { relevo: 0.8 });

/** Alvenaria aparente de cada material e espessura escolhidos. */
function alvenariaDe(el: Elemento) {
  const p = propsDe(el);
  const esp = espessuraDe(el);
  if (el.item === "parede") return p.material === "drywall" ? "drywall" : "bloco-ceramico-9";
  if (p.material === "tijolo") return esp >= 0.19 ? "tijolo-uma-vez" : "tijolo-meia-vez";
  // Bloco de concreto de vedação e estrutural: mesma face de 39 × 19 cm.
  if (p.material === "concreto" || p.material === "estrutural") return "bloco-concreto";
  // Bloco segmental pré-moldado (SICRO): face rachada de 45 × 20 cm, assentado a seco.
  if (p.material === "premoldado") return "bloco-segmental";
  // Bloco cerâmico estrutural 14 × 19 × 29: face lisa, sem as ranhuras do bloco de vedação.
  if (p.material === "estruturalCeramico") return "bloco-ceramico-estrutural";
  return esp >= 0.14 ? "bloco-ceramico-14" : "bloco-ceramico-9";
}
/** Faces com chapisco e massa [face A, face B]. Drywall não leva massa única. */
function facesRebocadas(el: Elemento): [boolean, boolean] {
  const p = propsDe(el);
  if (el.item === "parede" && p.material === "drywall") return [false, false];
  const [a, b] = acabamentosDasFaces(el);
  return [a !== "bruto", b !== "bruto"];
}
function dentro(q: Ponto, poli: Ponto[]) {
  let d = false;
  for (let i = 0, j = poli.length - 1; i < poli.length; j = i++) {
    const [xi, yi] = poli[i], [xj, yj] = poli[j];
    if ((yi > q[1]) !== (yj > q[1]) && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

/** Fundo de estúdio: cinza claro, mais claro no horizonte, como nas maquetes eletrônicas. */
function texturaDeFundo(escuro: boolean) {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 256;
  const g = c.getContext("2d")!;
  const d = g.createLinearGradient(0, 0, 0, 256);
  if (escuro) { d.addColorStop(0, "#1b1f22"); d.addColorStop(0.65, "#2c3236"); d.addColorStop(1, "#3a4044"); }
  else { d.addColorStop(0, "#d9dcdf"); d.addColorStop(0.6, "#eceef0"); d.addColorStop(1, "#f6f7f8"); }
  g.fillStyle = d; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ montagem
const OCULTO = new THREE.MeshBasicMaterial({ visible: false });
const P = (p: Ponto, y = 0) => new THREE.Vector3(p[0], y, p[1]);

/** Topo da parede cortada: mesmo preenchimento escuro da planta (NBR 6492). */
const TOPO_CORTADO = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.9 });

function materialParede(el: Elemento, reforma: boolean) {
  if (el.situacao === "remover") return new THREE.MeshStandardMaterial({ color: 0xe0b23a, transparent: true, opacity: 0.35, roughness: 0.9 });
  if (el.situacao === "existente") return new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.95 });
  if (reforma) return new THREE.MeshStandardMaterial({ color: el.situacao === "substituir" ? 0xf1cfa5 : 0xf2dcd6, roughness: 0.9 });
  return reboco();
}

function caixa(comp: number, alt: number, esp: number, mat: THREE.Material | THREE.Material[], a: THREE.Vector3, b: THREE.Vector3, base: number, id: string, inicio = 0) {
  const g = new THREE.BoxGeometry(comp, alt, esp);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    // Face de trás (-z): u invertido para a textura seguir contínua ao longo da parede, de um pedaço ao outro.
    const u = face === 5 ? 1 - uv.getX(i) : uv.getX(i);
    uv.setXY(i, u * (face < 2 ? esp : comp) + (face < 2 ? 0 : inicio),
      uv.getY(i) * (face === 2 || face === 3 ? esp : alt) + (face === 2 || face === 3 ? 0 : base));
  }
  const m = new THREE.Mesh(g, mat);
  const meio = a.clone().add(b).multiplyScalar(0.5);
  m.position.set(meio.x, base + alt / 2, meio.z);
  m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
  m.castShadow = true; m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

/** Parede levantada em pedaços: cheios entre os vãos, peitoril abaixo e verga acima de cada vão. */
function parede(geo: Geometria, el: Elemento, pontas: [number, number], reforma: boolean, cortar: boolean) {
  const grupo = new THREE.Group();
  const ts = trechosDe(el);
  const esp = espessuraDe(el);
  const H = cortar ? Math.min(alturaDe(el), ALTURA_DO_CORTE) : alturaDe(el);
  const corpo = materialParede(el, reforma);
  // Faces da caixa: +x, -x, topo, base, +z (face A), -z (face B). Com as paredes baixas, o topo mostra o corte.
  // Cada face mostra exatamente o que foi escolhido: massa única onde tem chapisco e massa, e a alvenaria
  // do material e da espessura escolhidos (tijolo, bloco cerâmico, bloco de concreto, drywall) onde não tem.
  const especial = reforma || el.situacao === "remover" || el.situacao === "existente";
  const bruto = especial ? corpo : superficie(alvenariaDe(el));
  const [fa, fb] = facesRebocadas(el);
  const ponta = fa || fb ? corpo : bruto;
  // Muro com pintura escolhida na face: látex ou textura acrílica sobre a massa daquela face.
  const acab = acabamentosDasFaces(el);
  const pintada = (i: 0 | 1) => (especial || el.item !== "muro" ? null : acab[i] === "latex" ? tinta("mat-reboco", false, "#f1ece2") : acab[i] === "textura" ? tinta("mat-textura-acrilica", false, "#e9e2d4") : null);
  const mat = [ponta, ponta, cortar ? TOPO_CORTADO : ponta, bruto, pintada(0) ?? (fa ? corpo : bruto), pintada(1) ?? (fb ? corpo : bruto)];
  // Nas emendas internas da parede curva, as pontas das peças ficam ocultas (senão aparecem como frestas).
  const matEmenda = (ini: boolean, fim: boolean) => (ini || fim ? [fim ? OCULTO : ponta, ini ? OCULTO : ponta, ...mat.slice(2)] : mat);
  // Rodapé só onde há piso com rodapé encostado na face, no material do piso.
  const pisos = el.situacao === "remover" ? [] : geo.elementos.filter((x) => x.item === "piso" && x.situacao !== "remover" && propsDe(x).rodape !== "nao" && (x.pontos?.length ?? 0) > 2)
    .map((x) => ({ poli: amostrarPercurso(trechosDe(x)), p: propsDe(x) }));
  const rodape = (pa0: THREE.Vector3, pb0: THREE.Vector3, comp0: number, inicio: number, recuaIni = false, recuaFim = false) => {
    const L0 = Math.hypot(pb0.x - pa0.x, pb0.z - pa0.z);
    if (L0 < 1e-4) return;
    // Na ponta que encosta em outra parede, o rodapé para na frente do rodapé dela (1,2 cm), sem entrar nele.
    const u = pb0.clone().sub(pa0).setY(0).normalize();
    const pa = recuaIni ? pa0.clone().addScaledVector(u, 0.012) : pa0, pb = recuaFim ? pb0.clone().addScaledVector(u, -0.012) : pb0;
    const comp = comp0 - (recuaIni ? 0.012 : 0) - (recuaFim ? 0.012 : 0);
    const L = Math.hypot(pb.x - pa.x, pb.z - pa.z);
    if (L < 1e-4 || comp < 1e-3) return;
    const nx = -(pb.z - pa.z) / L, nz = (pb.x - pa.x) / L;
    for (const lado of [1, -1]) {
      const q: Ponto = [(pa.x + pb.x) / 2 + nx * lado * (esp / 2 + 0.12), (pa.z + pb.z) / 2 + nz * lado * (esp / 2 + 0.12)];
      const piso = pisos.find((x) => dentro(q, x.poli));
      if (!piso) continue;
      const d = lado * (esp / 2 + 0.006);
      const base = piso.p.contrapiso === "nao" ? 0.01 : 0.04;
      const m = superficie(piso.p.acabamento === "porcelanato" ? "porcelanato-60" : "piso-ceramico-45");
      grupo.add(caixa(comp, 0.07, 0.012, m, pa.clone().add(new THREE.Vector3(nx * d, 0, nz * d)), pb.clone().add(new THREE.Vector3(nx * d, 0, nz * d)), base, el.id, inicio));
    }
  };
  const vaos = el.situacao === "remover" ? [] : vaos3D(geo, el.id, cortar);
  // Junção entre trechos sem quina (curva que continua): a emenda também fica oculta.
  const direcao = (t: Trecho, fim: boolean) => { const r = pontoNaPosicao([t], fim ? comprimentoTrecho(t) : 0); return r ? r.tangente : [1, 0] as Ponto; };
  const lisa = (k: number) => {
    const t0 = ts[k], t1 = ts[(k + 1) % ts.length];
    if (!t0 || !t1 || (k === ts.length - 1 && !el.fechado)) return false;
    const a = direcao(t0, true), b = direcao(t1, false);
    return a[0] * b[0] + a[1] * b[1] > Math.cos((10 * Math.PI) / 180);
  };
  let s = 0;
  ts.forEach((t, iT) => {
    const L = comprimentoTrecho(t);
    const arco = arcoDoTrecho(t);
    const n = arco ? Math.max(4, Math.ceil(L / 0.1)) : 1;
    for (let i = 0; i < n; i++) {
      let s0 = s + (L * i) / n, s1 = s + (L * (i + 1)) / n;
      // Encontro com outra parede: avança até a face externa (canto) ou encosta na face (junta de topo).
      const ext0 = iT === 0 && i === 0 && !el.fechado ? pontas[0] : 0;
      const ext1 = iT === ts.length - 1 && i === n - 1 && !el.fechado ? pontas[1] : 0;
      s0 -= ext0; s1 += ext1;
      const cortes = [s0, s1, ...vaos.flatMap((v) => [v.posicao - v.largura / 2, v.posicao + v.largura / 2]).filter((x) => x > s0 && x < s1)].sort((a, b) => a - b);
      for (let j = 0; j < cortes.length - 1; j++) {
        const a = cortes[j], b = cortes[j + 1];
        if (b - a < 0.002) continue;
        const pa = pontoEm(ts, a), pb = pontoEm(ts, b);
        // Quina entre trechos da mesma parede: o trecho que chega passa até a face externa e o que sai começa
        // na face interna dele. Sem isso a quina ficava com um dente por fora e as duas peças sobrepostas por dentro,
        // com faces no mesmo plano piscando no canto.
        const quinaIni = j === 0 && i === 0 && (iT > 0 || !!el.fechado) && !lisa((iT - 1 + ts.length) % ts.length);
        const quinaFim = j === cortes.length - 2 && i === n - 1 && (iT < ts.length - 1 || !!el.fechado) && !lisa(iT);
        if (quinaIni || quinaFim) {
          const d = pb.clone().sub(pa).setY(0).normalize().multiplyScalar(esp / 2);
          if (quinaIni) pa.add(d);
          if (quinaFim) pb.add(d);
        }
        const meio = (a + b) / 2;
        const recortes = vaos.filter((v) => Math.abs(meio - v.posicao) < v.largura / 2)
          .map((v): [number, number] => [v.base, v.base + v.altura]);
        const comp = Math.hypot(pb.x - pa.x, pb.z - pa.z) + (arco ? 0.004 : 0);
        if (pisos.length && !recortes.some(([base, topo]) => base <= 0.001 && topo > 0)) rodape(pa, pb, comp, a,
          quinaIni || (j === 0 && i === 0 && iT === 0 && !el.fechado && pontas[0] < 0),
          j === cortes.length - 2 && i === n - 1 && iT === ts.length - 1 && !el.fechado && pontas[1] < 0);
        // Ponta de cada peça: visível só onde é ponta de verdade (fim da parede, quina) ou a lateral do vão
        // (entre peitoril e verga). No resto, a ponta encosta na peça vizinha e fica oculta; senão aparece como fresta.
        const borda = (x: number) => vaos.filter((v) => Math.abs(x - (v.posicao - v.largura / 2)) < 1e-6 || Math.abs(x - (v.posicao + v.largura / 2)) < 1e-6);
        const bIni = borda(a), bFim = borda(b);
        const pontaIni = j === 0 && !(arco && i > 0) && !(i === 0 && lisa((iT - 1 + ts.length) % ts.length));
        const pontaFim = j === cortes.length - 2 && !(arco && i < n - 1) && !(i === n - 1 && lisa(iT));
        const alturas = [...bIni, ...bFim].flatMap((v) => [v.base, v.base + v.altura]);
        for (const [base, topo] of faixasLivres(0, H, recortes)) {
          const quebras = [base, ...alturas.filter((y) => y > base + 1e-4 && y < topo - 1e-4), topo].sort((x, y) => x - y);
          for (let q = 0; q < quebras.length - 1; q++) {
            const y0 = quebras[q], y1 = quebras[q + 1];
            const lateral = (lista: typeof vaos) => lista.some((v) => y0 >= v.base - 1e-4 && y1 <= v.base + v.altura + 1e-4);
            const verIni = pontaIni || lateral(bIni), verFim = pontaFim || lateral(bFim);
            // Tampas internas (entre peças empilhadas) ficam ocultas: não aparecem através da pintura.
            const m0 = matEmenda(!verIni, !verFim);
            const mats = q > 0 || q < quebras.length - 2 ? [...m0] : m0;
            if (q < quebras.length - 2) mats[2] = OCULTO;
            if (q > 0) mats[3] = OCULTO;
            grupo.add(caixa(comp, y1 - y0, esp, mats, pa, pb, y0, el.id, a));
          }
        }
      }
    }
    s += L;
  });
  return grupo;
}

/** Ponto ao longo do percurso, aceitando posições antes do início e depois do fim (prolongamento das pontas). */
function pontoEm(ts: Trecho[], s: number): THREE.Vector3 {
  const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
  const r = pontoNaPosicao(ts, Math.max(0, Math.min(L, s)))!;
  const extra = s < 0 ? s : s > L ? s - L : 0;
  return new THREE.Vector3(r.ponto[0] + r.tangente[0] * extra, 0, r.ponto[1] + r.tangente[1] * extra);
}

function forma(el: Elemento): THREE.Shape | null {
  const pts = amostrarPercurso(trechosDe(el));
  if (pts.length < 3) return null;
  const f = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  for (const furo of el.furos ?? []) if (furo.length >= 3) f.holes.push(new THREE.Path(furo.map((p) => new THREE.Vector2(p[0], p[1]))));
  return f;
}

/** Placa horizontal a partir do contorno: espessura para cima a partir de "base". */
function placa(el: Elemento, base: number, esp: number, mat: THREE.Material) {
  const f = forma(el);
  if (!f) return null;
  const g = esp > 0 ? new THREE.ExtrudeGeometry(f, { depth: esp, bevelEnabled: false }) : new THREE.ShapeGeometry(f);
  g.rotateX(Math.PI / 2); // (x, y) da planta → (x, z) da cena; a extrusão desce
  const m = new THREE.Mesh(g, mat);
  m.position.y = base + esp;
  m.receiveShadow = true; m.castShadow = esp > 0.03;
  m.userData.id = el.id;
  return m;
}

/** Pastilha de vidro 5×5 cm com rejunte claro: textura em metros (as UVs de caixa e placa já estão em metros). */
let texPastilha: THREE.CanvasTexture | null = null;
function pastilha() {
  if (texPastilha) return texPastilha;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e8eef0"; g.fillRect(0, 0, 256, 256);
  // 0,5 m por textura: 10 × 10 pastilhas de 5 cm, rejunte de 2 mm.
  const passo = 25.6, rej = 1.1;
  let semente = 7;
  const acaso = () => ((semente = (semente * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    const l = 46 + acaso() * 14, s = 55 + acaso() * 20;
    g.fillStyle = `hsl(${192 + acaso() * 10}, ${s}%, ${l}%)`;
    g.fillRect(i * passo + rej, j * passo + rej, passo - 2 * rej, passo - 2 * rej);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texPastilha = t;
  return t;
}

/** Trechos de uma reta (na direção "u") que ficam dentro do polígono: pares de entrada e saída. */
function cortesNaReta(pts: Ponto[], v: number, eixo: 0 | 1): [number, number][] {
  const u = eixo === 0 ? 1 : 0;
  const xs: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((a[eixo] <= v && b[eixo] > v) || (b[eixo] <= v && a[eixo] > v)) xs.push(a[u] + ((v - a[eixo]) / (b[eixo] - a[eixo])) * (b[u] - a[u]));
  }
  xs.sort((p, q) => p - q);
  const r: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) r.push([xs[i], xs[i + 1]]);
  return r;
}

/** Deck em tábuas reais (cor = tom sobre a textura da madeira): 14 cm de largura, 6 mm de junta, sobre barrotes a cada 50 cm. */
function deckEmTabuas(el: Elemento, cor: number) {
  const g = new THREE.Group();
  const pts = amostrarPercurso(trechosDe(el));
  if (pts.length < 3) return g;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Tábuas no sentido do lado maior; barrotes no sentido contrário.
  const aoLongoX = x1 - x0 >= y1 - y0;
  const eixo: 0 | 1 = aoLongoX ? 1 : 0;
  const [v0, v1] = aoLongoX ? [y0, y1] : [x0, x1];
  const larg = 0.14, junta = 0.006, alt = 0.025, apoio = 0.03;
  const tons = [0, 1, 2, 3].map((i) => superficie("mat-madeira-de-lei", { cor: new THREE.Color(cor).offsetHSL(0, 0, -i * 0.035).getHex(), rug: 0.75 }));
  const barrote = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 0.95 });
  const ponto = (u: number, v: number) => (aoLongoX ? P([u, v]) : P([v, u]));
  let n = 0;
  for (let v = v0 + junta / 2; v + 0.02 < v1; v += larg + junta, n++) {
    const meio = Math.min(v + larg / 2, (v + Math.min(v1, v + larg)) / 2);
    const w = Math.min(larg, v1 - v);
    for (const [a, b] of cortesNaReta(pts, meio, eixo)) {
      if (b - a < 0.02) continue;
      const t = caixa(b - a, alt, w, tons[(n * 7) % 4], ponto(a, meio), ponto(b, meio), apoio, el.id);
      g.add(t);
    }
  }
  // Barrotes (sarrafos de apoio) aparecem nas pontas e pelas juntas.
  const [u0, u1] = aoLongoX ? [x0, x1] : [y0, y1];
  for (let u = u0 + 0.05; u < u1 - 0.02; u += 0.5) {
    for (const [a, b] of cortesNaReta(pts, u, eixo === 0 ? 1 : 0)) {
      if (b - a < 0.05) continue;
      const pa = aoLongoX ? P([u, a]) : P([a, u]), pb = aoLongoX ? P([u, b]) : P([b, u]);
      const m = caixa(b - a, apoio, 0.05, barrote, pa, pb, 0, el.id);
      m.castShadow = false;
      g.add(m);
    }
  }
  return g;
}

/** Móveis de referência por uso do cômodo: só para dar escala, não entram no orçamento. */
/**
 * Troca a peça montada no código pelo modelo do Blender (MOB-REF-*), na mesma pegada: origem do modelo no centro
 * da base, frente para +z. Peças de largura variável (guarda-roupa, bancada) esticam só em x, até 15%;
 * passando disso fica a peça montada no código, que acompanha qualquer largura.
 */
function modeloDoMovel(p: THREE.Group, aoCarregar?: () => void) {
  const codigo = p.userData.modelo as string | undefined;
  if (!codigo) return;
  const [w, d] = p.userData.pegada as [number, number];
  const sx = w / (p.userData.modeloLargura as number);
  if (sx < 0.85 || sx > 1.15) return;
  carregar(codigo).then((gltf) => {
    const o = gltf.scene.clone(true);
    o.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    o.position.set(w / 2, 0, d / 2);
    o.scale.x = sx;
    for (const c of [...p.children]) p.remove(c);
    p.add(o);
    aoCarregar?.();
  }).catch(() => {});
}

/** Peça montada no código para cada tipo do arranjo (o modelo do Blender a substitui quando carrega). */
function montarMovel(col: Colocacao): THREE.Group {
  switch (col.tipo) {
    case "camaCasal": return M3.camaCasal();
    case "camaSolteiro": return M3.camaSolteiro();
    case "criadoMudo": return M3.criadoMudo();
    case "guardaRoupa": return M3.guardaRoupa(col.largura);
    case "sofa3": return M3.sofa3();
    case "mesaCentro": return M3.mesaCentro();
    case "rackComTv": return M3.rackComTv();
    case "mesaJantar": return M3.mesaJantar();
    case "bancadaComCuba": return M3.bancadaComCuba(col.largura);
    case "fogao4Bocas": return M3.fogao4Bocas();
    case "geladeira": return M3.geladeira();
    case "tanque": return M3.tanque();
    case "maquinaDeLavar": return M3.maquinaDeLavar();
    case "boxDeVidro": return M3.boxDeVidro(col.largura, col.profundidade);
    case "carro": return M3.carro();
  }
}
const SOLTOS = new Set(["mesaCentro", "mesaJantar", "carro"]);

/**
 * Móveis de referência do cômodo, no arranjo de arranjarComodo: encostados nas paredes reais (folga do rodapé),
 * fora do giro das portas, das janelas (peças altas) e das louças, com a área de uso livre. Só dão escala.
 */
function moveisDeReferencia(geo: Geometria, el: Elemento, uso: string, base: number, aoCarregar?: () => void) {
  const g = new THREE.Group();
  g.userData.movel = true;
  g.visible = false;
  for (const col of arranjarComodo(geo, el, uso)) {
    const p = montarMovel(col);
    const [pw, pd] = p.userData.pegada as [number, number];
    // A peça nasce com o canto de trás na origem; centraliza na largura do arranjo (e na profundidade, se solta).
    const ajuste = new THREE.Group();
    ajuste.add(p);
    p.position.set((col.largura - pw) / 2, 0, SOLTOS.has(col.tipo) ? (col.profundidade - pd) / 2 : 0);
    const t = transformacao(col);
    ajuste.position.set(t.x, base, t.y);
    ajuste.rotation.y = t.giro;
    g.add(ajuste);
    modeloDoMovel(p, aoCarregar);
  }
  return g;
}

function tuboAoLongo(pts: Ponto[], raio: number, y: number, mat: THREE.Material, id: string) {
  const curva = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < pts.length - 1; i++) curva.add(new THREE.LineCurve3(P(pts[i], y), P(pts[i + 1], y)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(8, Math.ceil(curva.getLength() / 0.05)), raio, 12, false), mat);
  m.castShadow = true; m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

/** Coloca a peça da biblioteca: centrada, apoiada na base e escalada para a medida desenhada. */
function encaixarModelo(gltf: GLTF, alvo: { largura?: number; altura?: number; profundidade?: number; escala?: [number, number]; prof?: number }) {
  const o = gltf.scene.clone(true);
  o.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.biblioteca = true; } });
  const bb = new THREE.Box3().setFromObject(o);
  const tam = bb.getSize(new THREE.Vector3());
  const centro = bb.getCenter(new THREE.Vector3());
  o.position.set(-centro.x, -bb.min.y, -centro.z);
  const pivo = new THREE.Group();
  pivo.add(o);
  const sx = alvo.largura && alvo.escala ? (alvo.largura * (tam.x / alvo.escala[0])) / tam.x : 1;
  const sy = alvo.altura && alvo.escala ? (alvo.altura * (tam.y / alvo.escala[1])) / tam.y : 1;
  const sz = alvo.prof ?? (alvo.profundidade && tam.z > alvo.profundidade ? alvo.profundidade / tam.z : 1);
  pivo.scale.set(sx, sy, sz);
  return pivo;
}

const GRANITO = () => superficie("mat-granito", { rug: 0.4 });
const ESPESSURA_DO_PEITORIL = 0.02;
const acimaDoCorte = (peitoril: number) => peitoril >= ALTURA_DO_CORTE - ESPESSURA_DO_PEITORIL - 0.005;

/** Peitoril de granito sob a janela, 3 cm além do vão nas laterais e 2,5 cm além das faces da parede. */
function peitoril(w: number, esp: number, id: string) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, ESPESSURA_DO_PEITORIL, esp + 0.05), GRANITO());
  m.position.set(0, -ESPESSURA_DO_PEITORIL / 2, 0); m.castShadow = true; m.receiveShadow = true; m.userData.id = id;
  return m;
}

// ------------------------------------------------------------------ telhado
/** Telha desenhada na hora: 1 repetição = 1 módulo da telha (largura × fiada). */
const telhas = new Map<string, { map: THREE.CanvasTexture; tw: number; th: number }>();
function texturaDeTelha(tipo: string) {
  const ja = telhas.get(tipo);
  if (ja) return ja;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  let tw = 0.21, th = 0.36;
  const faixa = (y: number, h: number, cor: string) => { g.fillStyle = cor; g.fillRect(0, y, 128, h); };
  if (tipo === "fibrocimento" || tipo === "metalica") {
    // Ondas (fibrocimento) ou nervuras trapezoidais (aço) no sentido da água.
    tw = tipo === "metalica" ? 0.25 : 0.177; th = 1;
    const base = tipo === "metalica" ? [168, 176, 181] : [196, 198, 196];
    for (let x = 0; x < 128; x++) {
      const k = tipo === "metalica" ? (x < 22 || x > 106 ? 1.1 : x < 30 || x > 98 ? 0.86 : 1) : 0.88 + 0.16 * Math.cos((x / 128) * Math.PI * 2);
      g.fillStyle = `rgb(${base.map((v) => Math.min(255, Math.round(v * k))).join(",")})`;
      g.fillRect(x, 0, 1, 128);
    }
  } else {
    const [clara, escura, sombra] = tipo === "concreto" ? ["#8b8e90", "#797c7e", "#55585a"] : ["#b9603a", "#a8532f", "#6e3018"];
    faixa(0, 128, clara);
    if (tipo === "colonial") {
      // Capa e canal: meia-cana no sentido da água.
      for (let x = 0; x < 128; x++) { const k = 0.82 + 0.25 * Math.sin((x / 128) * Math.PI); g.fillStyle = `rgba(255,255,255,${Math.max(0, k - 1) * 0.6})`; g.fillRect(x, 0, 1, 128); g.fillStyle = `rgba(0,0,0,${Math.max(0, 1 - k) * 0.9})`; g.fillRect(x, 0, 1, 128); }
      tw = 0.16; th = 0.4;
    } else {
      // Encaixe (portuguesa, concreto): onda suave e sombra da fiada de cima.
      for (let x = 0; x < 128; x++) { const k = Math.sin((x / 128) * Math.PI * 2); g.fillStyle = k > 0 ? `rgba(255,255,255,${k * 0.12})` : `rgba(0,0,0,${-k * 0.18})`; g.fillRect(x, 0, 1, 128); }
      faixa(0, 10, escura);
    }
    faixa(0, 4, sombra);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const r = { map, tw, th };
  telhas.set(tipo, r);
  return r;
}

/** Água do telhado: polígono convexo em planta, com a altura de cada vértice; UV alinhado ao beiral (fiadas paralelas a ele). */
function agua(pts: Ponto[], alturas: number[], beiral: [Ponto, Ponto], fator: number, mat: THREE.Material, tw: number, th: number, id: string) {
  const [o, b] = beiral;
  const L = Math.hypot(b[0] - o[0], b[1] - o[1]);
  const d: Ponto = [(b[0] - o[0]) / L, (b[1] - o[1]) / L];
  const pos: number[] = [], uv: number[] = [];
  for (let k = 1; k < pts.length - 1; k++) {
    for (const j of [0, k, k + 1]) {
      const p = pts[j];
      pos.push(p[0], alturas[j], p[1]);
      const rx = p[0] - o[0], rz = p[1] - o[1];
      uv.push((rx * d[0] + rz * d[1]) / tw, (Math.abs(rx * d[1] - rz * d[0]) * fator) / th);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true; m.userData.id = id;
  return m;
}

/** Peça reta entre dois pontos 3D (cumeeira, espigão, testeira). */
function pecaEntre(a: THREE.Vector3, b: THREE.Vector3, larg: number, alt: number, mat: THREE.Material, id: string) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(larg, alt, a.distanceTo(b)), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.lookAt(b);
  m.castShadow = true; m.userData.id = id;
  return m;
}

/** Oitão: triângulo de alvenaria rebocada sobre a parede, até a água do telhado. */
function oitao(pts: THREE.Vector3[], esp: number, mat: THREE.Material, id: string) {
  const [a, b, c] = pts;
  const eixo = new THREE.Vector3().subVectors(b, a).normalize();
  const forma = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(a.distanceTo(b), 0), new THREE.Vector2(new THREE.Vector3().subVectors(c, a).dot(eixo), c.y - a.y)]);
  const geo = new THREE.ExtrudeGeometry(forma, { depth: esp, bevelEnabled: false });
  geo.translate(0, 0, -esp / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a);
  m.rotation.y = -Math.atan2(eixo.z, eixo.x);
  m.castShadow = true; m.receiveShadow = true; m.userData.id = id; m.userData.oitao = true;
  return m;
}

/** Caibros e ripas entre o respaldo da parede e as telhas: a cobertura inteira fica acima do topo das paredes. */
const FOLGA_ESTRUTURA = 0.06;

const TESTEIRA = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.7 });
/** Calha de rincão em chapa galvanizada. */
const RINCAO = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.45, metalness: 0.6 });
/** Forro do beiral, visto por baixo depois que as telhas assentam. */
const FORRO = new THREE.MeshStandardMaterial({ color: 0xd8c6a8, roughness: 0.85, side: THREE.DoubleSide });

/**
 * Peças da biblioteca para cada telha: o modelo, a cumeeira e o espigão, e como assentam
 * (galga = avanço de uma fiada ao longo da água; útil = largura que cada peça cobre na fiada).
 */
const COBERTURA: Record<string, { telha: string; galga: number; util: number; cumeeira: string; espigao: string; sobreposicao: number; corCumeeira?: number }> = {
  ceramica: { telha: "COB-CER-002", galga: 0.33, util: 0.205, cumeeira: "COB-CUM-001", espigao: "COB-CUM-004", sobreposicao: 0.06 },
  colonial: { telha: "COB-CER-001", galga: 0.37, util: 0.16, cumeeira: "COB-CUM-001", espigao: "COB-CUM-004", sobreposicao: 0.06 },
  concreto: { telha: "COB-CER-005", galga: 0.32, util: 0.30, cumeeira: "COB-CUM-001", espigao: "COB-CUM-004", sobreposicao: 0.06, corCumeeira: 0x77736e },
  fibrocimento: { telha: "COB-FIB-002", galga: 2.30, util: 1.05, cumeeira: "COB-CUM-002", espigao: "COB-CUM-002", sobreposicao: 0.15 },
  metalica: { telha: "COB-MTL-001", galga: 2.85, util: 0.98, cumeeira: "COB-CUM-003", espigao: "COB-CUM-003", sobreposicao: 0.2 },
  termoacustica: { telha: "COB-MTL-001", galga: 2.85, util: 0.98, cumeeira: "COB-CUM-003", espigao: "COB-CUM-003", sobreposicao: 0.2 },
};
const LIMITE_DE_PECAS = 9000;

/** Peça da biblioteca normalizada: comprimento em x, largura em z, apoiada em y = 0 e centrada. */
type Parte = { geometria: THREE.BufferGeometry; material: THREE.Material };
type Peca = Parte & { partes: Parte[]; c: number; l: number; h: number };
const pecas = new Map<string, Promise<Peca>>();
function peca(codigo: string): Promise<Peca> {
  let p = pecas.get(codigo);
  if (!p) {
    p = carregar(codigo).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const partes: Parte[] = [];
      gltf.scene.traverse((n) => {
        const m = n as THREE.Mesh;
        if (!m.isMesh) return;
        const material = Array.isArray(m.material) ? m.material[0] : m.material;
        const im = m as THREE.InstancedMesh;
        if (im.isInstancedMesh) {
          // Peças com instâncias no próprio arquivo (pedras do gabião, telhas): junta todas numa geometria só.
          const mi = new THREE.Matrix4();
          const geos: THREE.BufferGeometry[] = [];
          for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, mi); geos.push(im.geometry.clone().applyMatrix4(mi.clone().premultiply(im.matrixWorld))); }
          const junta = geos.length ? mergeGeometries(geos) : null;
          if (junta) partes.push({ geometria: junta, material });
          return;
        }
        partes.push({ geometria: m.geometry.clone().applyMatrix4(m.matrixWorld), material });
      });
      if (!partes.length) throw new Error(codigo);
      const caixaDe = () => { const bb = new THREE.Box3(); for (const q of partes) { q.geometria.computeBoundingBox(); bb.union(q.geometria.boundingBox!); } return bb; };
      let bb = caixaDe();
      let t = bb.getSize(new THREE.Vector3());
      if (t.z > t.x) { for (const q of partes) q.geometria.rotateY(Math.PI / 2); bb = caixaDe(); t = bb.getSize(new THREE.Vector3()); }
      const dx = -(bb.min.x + bb.max.x) / 2, dy = -bb.min.y, dz = -(bb.min.z + bb.max.z) / 2;
      for (const q of partes) { q.geometria.translate(dx, dy, dz); q.geometria.computeBoundingBox(); q.geometria.computeBoundingSphere(); }
      return { ...partes[0], partes, c: t.x, l: t.z, h: t.y };
    });
    p.catch(() => pecas.delete(codigo));
    pecas.set(codigo, p);
  }
  return p;
}

/** Todas as partes da peça instanciadas nas mesmas posições (tubo e bolsa, banzos e sinusoides da vigota...). */
function instanciasDaPeca(pc: Peca, matrizes: THREE.Matrix4[], id: string) {
  const g = new THREE.Group();
  for (const q of pc.partes) g.add(instancias({ ...pc, ...q }, matrizes, id, undefined, undefined, false));
  return g;
}

/** Base ortonormal (x ao longo da peça, y "para cima" da peça) já posicionada. */
function matrizDaPeca(origem: THREE.Vector3, eixoX: THREE.Vector3, cima: THREE.Vector3, escalaX = 1) {
  const x = eixoX.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, cima).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new THREE.Matrix4().makeBasis(x.multiplyScalar(escalaX), y, z).setPosition(origem);
}

function instancias(pc: Peca, matrizes: THREE.Matrix4[], id: string, planos?: THREE.Plane[], cor?: number, telhado = true) {
  let material = pc.material;
  if (cor != null) { const m = pc.material.clone() as THREE.MeshStandardMaterial; m.map = null; m.color = new THREE.Color(cor); material = m; }
  if (planos?.length) { material = material.clone(); material.clippingPlanes = planos; material.clipShadows = true; }
  const im = new THREE.InstancedMesh(pc.geometria, material, matrizes.length);
  matrizes.forEach((m, k) => im.setMatrixAt(k, m));
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = true; im.receiveShadow = true;
  im.userData = telhado ? { id, telhado: true, biblioteca: true } : { id, biblioteca: true };
  return im;
}

/**
 * Uma água para receber as telhas: polígono em planta, beiral (origem e direção) e o sentido de subida.
 * As telhas vão em fiadas paralelas ao beiral; o que passa dos espigões, da cumeeira e das empenas é
 * recortado por planos verticais nessas arestas, como o corte da telha na obra.
 */
type Agua = { pts: Ponto[]; o: Ponto; u: Ponto; w: Ponto; recortar: boolean[] };

function telhasNaAgua(a: Agua, hb: number, i: number, fator: number, pc: Peca, ref: { galga: number; util: number }) {
  const loc = a.pts.map((q) => [(q[0] - a.o[0]) * a.u[0] + (q[1] - a.o[1]) * a.u[1], (q[0] - a.o[0]) * a.w[0] + (q[1] - a.o[1]) * a.w[1]] as Ponto);
  const tMax = Math.max(...loc.map((q) => q[1]));
  const subida = new THREE.Vector3(a.w[0], i, a.w[1]).normalize();
  const ao = new THREE.Vector3(a.u[0], 0, a.u[1]);
  const normal = new THREE.Vector3().crossVectors(ao, subida);
  if (normal.y < 0) normal.negate();
  // Inclinação extra de cada telha: a ponta de baixo apoia na telha da fiada de baixo.
  const giro = Math.atan2(Math.min(pc.h, 0.05) * 0.5, ref.galga);
  const eixo = subida.clone().applyAxisAngle(new THREE.Vector3().crossVectors(subida, normal).normalize(), -giro);
  const matrizes: THREE.Matrix4[] = [];
  const escala = Math.max(0.5, Math.min(1.5, (ref.galga + Math.min(0.09, pc.c * 0.2)) / pc.c)) ;
  const comp = pc.c * escala;
  // Primeira fiada passa 4 cm do beiral; a última encosta na cumeeira.
  for (let r = comp / 2 - 0.04; r - comp / 2 < tMax * fator; r += ref.galga) {
    const t = Math.min(r, tMax * fator - comp / 2) / fator;
    // Trecho da fiada dentro da água (interseção da linha t com o polígono).
    const xs: number[] = [];
    for (let k = 0; k < loc.length; k++) {
      const p = loc[k], q = loc[(k + 1) % loc.length];
      if ((p[1] - t) * (q[1] - t) <= 0 && Math.abs(q[1] - p[1]) > 1e-9) xs.push(p[0] + ((t - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      else if (Math.abs(q[1] - p[1]) <= 1e-9 && Math.abs(p[1] - t) < 1e-6) xs.push(p[0], q[0]);
    }
    if (xs.length < 2) continue;
    // Abre meia peça para cada lado: o recorte dos espigões acerta a borda.
    const a0 = Math.min(...xs) - ref.util * 0.5, a1 = Math.max(...xs) + ref.util * 0.5;
    const n = Math.max(1, Math.ceil((a1 - a0) / ref.util));
    for (let j = 0; j < n; j++) {
      const s = a0 + (j + 0.5) * ref.util;
      const ptPlano: Ponto = [a.o[0] + a.u[0] * s + a.w[0] * t, a.o[1] + a.u[1] * s + a.w[1] * t];
      const origem = new THREE.Vector3(ptPlano[0], hb + i * t, ptPlano[1]).addScaledVector(normal, 0.012);
      matrizes.push(matrizDaPeca(origem, eixo, normal, escala));
    }
    if (matrizes.length > LIMITE_DE_PECAS) return null;
  }
  // Planos de recorte: verticais, pelas arestas marcadas, com a normal para dentro da água.
  const cx = a.pts.reduce((s, q) => s + q[0], 0) / a.pts.length, cy = a.pts.reduce((s, q) => s + q[1], 0) / a.pts.length;
  const planos: THREE.Plane[] = [];
  a.pts.forEach((p, k) => {
    if (!a.recortar[k]) return;
    const q = a.pts[(k + 1) % a.pts.length];
    let nx = -(q[1] - p[1]), nz = q[0] - p[0];
    const L = Math.hypot(nx, nz);
    if (L < 1e-6) return; // aresta de comprimento zero não define plano
    nx /= L; nz /= L;
    if ((cx - p[0]) * nx + (cy - p[1]) * nz < 0) { nx = -nx; nz = -nz; }
    planos.push(new THREE.Plane(new THREE.Vector3(nx, 0, nz), -(nx * p[0] + nz * p[1])));
  });
  return { matrizes, planos };
}

/** Peças em fila ao longo de uma aresta (cumeeira, espigão, calha), espaçadas por igual, de ponta a ponta. */
function fila(pc: Peca, a: THREE.Vector3, b: THREE.Vector3, cima: THREE.Vector3, sobreposicao: number, levantar = 0) {
  const L = a.distanceTo(b);
  const passo = Math.max(0.05, pc.c - sobreposicao);
  const n = Math.max(1, Math.ceil((L - sobreposicao) / passo));
  const escala = (L + (n - 1) * sobreposicao) / (n * pc.c);
  const dir = new THREE.Vector3().subVectors(b, a).normalize();
  const out: THREE.Matrix4[] = [];
  for (let k = 0; k < n; k++) {
    const c = a.clone().addScaledVector(dir, (pc.c * escala) / 2 + k * (pc.c * escala - sobreposicao)).addScaledVector(cima, levantar);
    out.push(matrizDaPeca(c, dir, cima, escala));
  }
  return out;
}

function telhado(el: Elemento, aoCarregar: () => void) {
  const g = new THREE.Group();
  const p = propsDe(el);
  const t = geometriaDoTelhado(el.pontos ?? [], p);
  if (!t) return g;
  const tipo = String(p.telha ?? "ceramica");
  const ref = COBERTURA[tipo] ?? COBERTURA.ceramica;
  const chapa = tipo === "metalica" || tipo === "termoacustica";
  const tx = texturaDeTelha(chapa ? "metalica" : tipo);
  // Telha de chapa sai pintada de fábrica: a cor escolhida tinge a textura das nervuras.
  const corChapa = chapa && typeof p.corTelha === "string" && /^#[0-9a-f]{6}$/i.test(p.corTelha) ? new THREE.Color(p.corTelha) : null;
  const mat = new THREE.MeshStandardMaterial({ map: tx.map, color: corChapa ? corChapa.clone().multiplyScalar(1.45) : 0xffffff, roughness: chapa ? 0.5 : 0.85, metalness: chapa ? 0.25 : 0, side: THREE.DoubleSide });
  const { L, V, i, fator, beiral: bei, beiralAltura: hb, topo } = t;
  const P = (s: number, v: number): Ponto => (t.aoLongoDeX ? [t.x0 + s, t.y0 + v] : [t.x0 + v, t.y0 + s]);
  const V3 = (s: number, v: number, h: number) => { const q = P(s, v); return new THREE.Vector3(q[0], h, q[1]); };
  const dirS = P(1, 0), o0 = P(0, 0);
  const uS: Ponto = [dirS[0] - o0[0], dirS[1] - o0[1]];
  const uV: Ponto = [uS[1], uS[0]];
  const neg = (q: Ponto): Ponto => [-q[0], -q[1]];
  const esp = 0.15;
  // Empenas fechadas por oitão de alvenaria: telhado que acompanha as paredes e o telhado automático.
  const comParedes = p.ajuste !== "livre" || p.oitoes === "sim";
  // Ponta da cumeeira que morre dentro de outro telhado: sem oitão nem testeira (ficariam por cima do outro telhado).
  const empenaAberta = (s: number) => p.semEmpena === "ambas" || (s === 0 ? p.semEmpena === "inicio" : p.semEmpena === "fim");
  // Oitões e paredes que sobem até o telhado: com a cor da fachada quando ela é automática.
  const parede = typeof p.corOitao === "string" ? tinta("mat-reboco", false, corDaPintura(p.corOitao)) : materialParede({ id: "", item: "parede", situacao: "executar" } as Elemento, false);
  const planosAgua: THREE.Mesh[] = [];
  // As telhas ficam sobre ripas e caibros: um pouco acima do topo da parede, que assim não risca o telhado.
  const addAgua = (m: THREE.Mesh) => { m.position.y += 0.03; planosAgua.push(m); g.add(m); };
  const testeira = (a: THREE.Vector3, b: THREE.Vector3) => g.add(pecaEntre(a.clone().add(new THREE.Vector3(0, -0.09, 0)), b.clone().add(new THREE.Vector3(0, -0.09, 0)), 0.025, 0.2, TESTEIRA, el.id));
  const aguas: Agua[] = [];
  const cumeeiras: [THREE.Vector3, THREE.Vector3][] = [];
  const espigoes: [THREE.Vector3, THREE.Vector3][] = [];
  const beirais: [THREE.Vector3, THREE.Vector3, Ponto][] = []; // pontas do beiral e direção para fora
  if (t.forma === "duas") {
    // Ponta que morre em outro telhado: a água termina no rincão (diagonal que sai do beiral do outro telhado),
    // e não passa por baixo dele até a cumeeira, o que deixava o beiral aparecendo na frente do oitão vizinho.
    const rec = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > V / 2 && n < L ? n : 0; };
    const e0 = empenaAberta(0) ? rec(p.recuoInicio) : 0, e1 = empenaAberta(L) ? rec(p.recuoFim) : 0;
    const b0 = e0, b1 = L - e1; // beiral
    const c0 = e0 ? e0 - V / 2 : 0, c1 = e1 ? L - e1 + V / 2 : L; // cumeeira
    addAgua(agua([P(b0, 0), P(b1, 0), P(c1, V / 2), P(c0, V / 2)], [hb, hb, topo, topo], [P(b0, 0), P(b1, 0)], fator, mat, tx.tw, tx.th, el.id));
    addAgua(agua([P(b0, V), P(c0, V / 2), P(c1, V / 2), P(b1, V)], [hb, topo, topo, hb], [P(b0, V), P(b1, V)], fator, mat, tx.tw, tx.th, el.id));
    aguas.push({ pts: [P(b0, 0), P(b1, 0), P(c1, V / 2), P(c0, V / 2)], o: P(0, 0), u: uS, w: uV, recortar: [false, true, true, true] });
    aguas.push({ pts: [P(b0, V), P(b1, V), P(c1, V / 2), P(c0, V / 2)], o: P(0, V), u: uS, w: neg(uV), recortar: [false, true, true, true] });
    cumeeiras.push([V3(c0, V / 2, topo), V3(c1, V / 2, topo)]);
    beirais.push([V3(b0, 0, hb), V3(b1, 0, hb), neg(uV)], [V3(b0, V, hb), V3(b1, V, hb), uV]);
    testeira(V3(b0, 0, hb), V3(b1, 0, hb)); testeira(V3(b0, V, hb), V3(b1, V, hb));
    // Calha de rincão: chapa no encontro das duas águas, do beiral até a cumeeira.
    const rincao = (a: THREE.Vector3, b: THREE.Vector3) => g.add(pecaEntre(a.add(new THREE.Vector3(0, 0.035, 0)), b.add(new THREE.Vector3(0, 0.035, 0)), 0.3, 0.004, RINCAO, el.id));
    if (e0) { rincao(V3(b0, 0, hb), V3(c0, V / 2, topo)); rincao(V3(b0, V, hb), V3(c0, V / 2, topo)); }
    if (e1) { rincao(V3(b1, 0, hb), V3(c1, V / 2, topo)); rincao(V3(b1, V, hb), V3(c1, V / 2, topo)); }
    // Testeiras das empenas, do beiral à cumeeira.
    for (const s of [0, L]) { if (empenaAberta(s)) continue; testeira(V3(s, 0, hb), V3(s, V / 2, topo)); testeira(V3(s, V, hb), V3(s, V / 2, topo)); }
    if (comParedes) for (const [s, sg] of [[0, bei + esp / 2], [L, L - bei - esp / 2]]) {
      if (empenaAberta(s)) continue;
      g.add(oitao([V3(sg, bei, t.base), V3(sg, V - bei, t.base), V3(sg, V / 2, topo - 0.02 + FOLGA_ESTRUTURA)], esp + 0.012, parede, el.id));
    }
  } else if (t.forma === "quatro") {
    const m = Math.min(V / 2, L / 2);
    const A = P(m, V / 2), B = P(L - m, V / 2);
    addAgua(agua([P(0, 0), P(L, 0), B, A], [hb, hb, topo, topo], [P(0, 0), P(L, 0)], fator, mat, tx.tw, tx.th, el.id));
    addAgua(agua([P(L, V), P(0, V), A, B], [hb, hb, topo, topo], [P(L, V), P(0, V)], fator, mat, tx.tw, tx.th, el.id));
    addAgua(agua([P(0, V), P(0, 0), A], [hb, hb, topo], [P(0, V), P(0, 0)], fator, mat, tx.tw, tx.th, el.id));
    addAgua(agua([P(L, 0), P(L, V), B], [hb, hb, topo], [P(L, 0), P(L, V)], fator, mat, tx.tw, tx.th, el.id));
    aguas.push({ pts: [P(0, 0), P(L, 0), B, A], o: P(0, 0), u: uS, w: uV, recortar: [false, true, true, true] });
    aguas.push({ pts: [P(0, V), P(L, V), B, A], o: P(0, V), u: uS, w: neg(uV), recortar: [false, true, true, true] });
    aguas.push({ pts: [P(0, 0), P(0, V), A], o: P(0, 0), u: uV, w: uS, recortar: [false, true, true] });
    aguas.push({ pts: [P(L, 0), P(L, V), B], o: P(L, 0), u: uV, w: neg(uS), recortar: [false, true, true] });
    const a3 = V3(m, V / 2, topo), b3 = V3(L - m, V / 2, topo);
    if (L - 2 * m > 0.01) cumeeiras.push([a3, b3]);
    espigoes.push([V3(0, 0, hb), a3], [V3(0, V, hb), a3], [V3(L, 0, hb), b3], [V3(L, V, hb), b3]);
    beirais.push([V3(0, 0, hb), V3(L, 0, hb), neg(uV)], [V3(0, V, hb), V3(L, V, hb), uV], [V3(0, 0, hb), V3(0, V, hb), neg(uS)], [V3(L, 0, hb), V3(L, V, hb), uS]);
    testeira(V3(0, 0, hb), V3(L, 0, hb)); testeira(V3(L, 0, hb), V3(L, V, hb)); testeira(V3(L, V, hb), V3(0, V, hb)); testeira(V3(0, V, hb), V3(0, 0, hb));
  } else {
    // 1 água: baixa em v = 0 e alta em v = V; com o lado alto no início, o vão é espelhado.
    const Pm = (s: number, v: number): Ponto => P(s, t.altoNoFim ? v : V - v);
    const V3m = (s: number, v: number, h: number) => { const q = Pm(s, v); return new THREE.Vector3(q[0], h, q[1]); };
    const sobe: Ponto = t.altoNoFim ? uV : neg(uV);
    const quad = [Pm(0, 0), Pm(L, 0), Pm(L, V), Pm(0, V)];
    const ordem = t.altoNoFim ? quad : [quad[1], quad[0], quad[3], quad[2]];
    addAgua(agua(ordem, [hb, hb, topo, topo], [ordem[0], ordem[1]], fator, mat, tx.tw, tx.th, el.id));
    aguas.push({ pts: ordem, o: ordem[0], u: t.altoNoFim ? uS : neg(uS), w: sobe, recortar: [false, true, true, true] });
    beirais.push([V3m(0, 0, hb), V3m(L, 0, hb), neg(sobe)]);
    testeira(V3m(0, 0, hb), V3m(L, 0, hb));
    if (p.encostado !== "sim") testeira(V3m(0, V, topo), V3m(L, V, topo));
    for (const s of [0, L]) testeira(V3m(s, 0, hb), V3m(s, V, topo));
    // Lado alto: a parede sobe até a água; nas laterais, oitões triangulares.
    const alto = t.base + i * (V - 2 * bei);
    if (p.encostado === "sim") {
      // Telhado encostado no andar de cima: o lado alto não tem beiral; as paredes laterais sobem em oitão até a água.
      const altoNaParede = t.base + i * (V - bei);
      for (const sg of [bei + esp / 2, L - bei - esp / 2]) g.add(oitao([V3m(sg, bei, t.base), V3m(sg, V, t.base), V3m(sg, V, altoNaParede - 0.02 + FOLGA_ESTRUTURA)], esp + 0.012, parede, el.id));
    } else if (comParedes) {
      for (const sg of [bei + esp / 2, L - bei - esp / 2]) g.add(oitao([V3m(sg, bei, t.base), V3m(sg, V - bei, t.base), V3m(sg, V - bei, alto - 0.02 + FOLGA_ESTRUTURA)], esp + 0.012, parede, el.id));
      if (alto - t.base > 0.02) { const muro = caixa(L - 2 * bei, alto - t.base - 0.02 + FOLGA_ESTRUTURA, esp, parede, V3m(bei, V - bei - esp / 2, 0), V3m(L - bei, V - bei - esp / 2, 0), t.base, el.id); muro.userData.oitao = true; g.add(muro); }
    }
  }

  // Peças da biblioteca: telhas, cumeeira, espigões e, se houver, calhas e condutores.
  const pedidos: Promise<unknown>[] = [];
  const pronto = new THREE.Group();
  pronto.position.y = 0.03; // mesma folga das ripas e caibros
  pedidos.push(peca(ref.telha).then((pc) => {
    const lotes = aguas.map((a) => telhasNaAgua(a, hb, i, fator, pc, ref));
    if (lotes.some((x) => !x)) return;
    for (const l of lotes) if (l && l.matrizes.length) pronto.add(instancias(pc, l.matrizes, el.id, l.planos, corChapa?.getHex()));
    // Com as telhas no lugar, o plano da água vira o forro visto por baixo do beiral.
    for (const m of planosAgua) { m.material = FORRO; m.userData.original = undefined; m.position.y -= 0.005; }
  }));
  const cima = new THREE.Vector3(0, 1, 0);
  if (cumeeiras.length) pedidos.push(peca(ref.cumeeira).then((pc) => {
    const ms = cumeeiras.flatMap(([a, b]) => fila(pc, a, b, cima, ref.sobreposicao, -Math.min(pc.h * 0.35, i * pc.l * 0.3)));
    pronto.add(instancias(pc, ms, el.id, undefined, corChapa?.getHex() ?? ref.corCumeeira));
  }));
  if (espigoes.length) pedidos.push(peca(ref.espigao).then((pc) => {
    const ms = espigoes.flatMap(([a, b]) => {
      const dir = new THREE.Vector3().subVectors(b, a).normalize();
      const lado = new THREE.Vector3().crossVectors(dir, cima).normalize();
      const up = new THREE.Vector3().crossVectors(lado, dir).normalize();
      return fila(pc, a, b, up, ref.sobreposicao, 0.01);
    });
    pronto.add(instancias(pc, ms, el.id, undefined, corChapa?.getHex() ?? ref.corCumeeira));
  }));
  if (p.calha === "sim") {
    pedidos.push(peca("COB-CAL-001").then((pc) => {
      const ms = beirais.flatMap(([a, b, fora]) => {
        const f = new THREE.Vector3(fora[0], 0, fora[1]).multiplyScalar(pc.l / 2 + 0.01);
        return fila(pc, a.clone().add(f).setY(hb - pc.h - 0.03), b.clone().add(f).setY(hb - pc.h - 0.03), cima, 0);
      });
      pronto.add(instancias(pc, ms, el.id));
    }));
    if (comParedes) pedidos.push(peca("COB-CAL-005").then((pc) => {
      // Um condutor em cada ponta do beiral, descendo junto à parede, com a ligação até a calha.
      const ms: THREE.Matrix4[] = [];
      const vistos: THREE.Vector3[] = [];
      for (const [a, b, fora] of beirais) {
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const out = new THREE.Vector3(fora[0], 0, fora[1]);
        for (const [ponta, sentido] of [[a, 1], [b, -1]] as const) {
          const base = ponta.clone().addScaledVector(dir, sentido * (bei + 0.25)).addScaledVector(out, -(bei - pc.l / 2 - 0.02)).setY(0);
          if (vistos.some((v) => v.distanceTo(base) < 0.4)) continue;
          vistos.push(base);
          const topoTubo = hb - 0.12;
          ms.push(matrizDaPeca(base.clone().setY(topoTubo / 2).addScaledVector(out, -pc.l / 2), cima, out, topoTubo / pc.c));
          const alto = base.clone().setY(topoTubo - pc.l / 2);
          const boca = alto.clone().addScaledVector(out, bei - pc.l / 2 + 0.06);
          ms.push(matrizDaPeca(alto.clone().add(boca).multiplyScalar(0.5), out, cima, (alto.distanceTo(boca) + pc.l) / pc.c));
        }
      }
      pronto.add(instancias(pc, ms, el.id));
    }));
  }
  // Tudo o que é cobertura sobe a altura do madeiramento; os oitões ficam apoiados na parede e só crescem até a água.
  for (const c of g.children) if (!c.userData.oitao) c.position.y += FOLGA_ESTRUTURA;
  pronto.position.y += FOLGA_ESTRUTURA;
  Promise.allSettled(pedidos).then(() => {
    pronto.traverse((n) => { n.userData.telhado = true; });
    g.add(pronto);
    aoCarregar();
  });
  g.traverse((n) => { n.userData.telhado = true; });
  return g;
}

/** Tela de alambrado: arame galvanizado em losango de 5 cm (recorte por transparência). */
let tela: THREE.MeshStandardMaterial | null = null;
function TELA() {
  if (tela) return tela;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#fff"; g.lineWidth = 5; g.lineCap = "round";
  // Dois losangos por repetição (repetição = 10 cm): fios nas duas diagonais, com a dobra do arame.
  for (let k = -2; k <= 2; k++) {
    g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + 128, 128); g.stroke();
    g.beginPath(); g.moveTo(k * 64 + 128, 0); g.lineTo(k * 64, 128); g.stroke();
  }
  const alpha = new THREE.CanvasTexture(c);
  alpha.wrapS = alpha.wrapT = THREE.RepeatWrapping;
  alpha.repeat.set(10, 10);
  alpha.anisotropy = 8;
  tela = new THREE.MeshStandardMaterial({ color: 0xaab2b6, metalness: 0.7, roughness: 0.45, alphaMap: alpha, alphaTest: 0.35, side: THREE.DoubleSide });
  return tela;
}

/** Impermeabilização de cada sistema, com a cor e o acabamento do produto aplicado. */
function IMPERMEABILIZACAO(sistema: string) {
  switch (sistema) {
    case "manta": return superficie("mat-manta-asfaltica", { relevo: 1.2 });
    case "emulsao": return superficie("mat-asfalto-liquido", { rug: 0.7 });
    case "poliuretano": return superficie("mat-textura-acrilica", { cor: 0x8c918e, rug: 0.55, relevo: 0.4 });
    case "aditivo": return superficie("mat-cimentado", { cor: 0xbdb8ae });
    default: return superficie("mat-argamassa", { cor: 0xa9a9a3, relevo: 0.6 });
  }
}

/** Matriz com escala nos três eixos da peça (x ao longo, y para cima, z de lado). */
function matrizEscalada(origem: THREE.Vector3, eixoX: THREE.Vector3, sx: number, sy: number, sz: number) {
  return matrizDaPeca(origem, eixoX, new THREE.Vector3(0, 1, 0)).multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
}

/** Trechos de uma reta (origem o, direção u) dentro do polígono, em distâncias ao longo de u. */
function trechosDentro(poli: Ponto[], o: Ponto, u: Ponto): [number, number][] {
  const w: Ponto = [-u[1], u[0]];
  const loc = poli.map((q) => [(q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1], (q[0] - o[0]) * w[0] + (q[1] - o[1]) * w[1]] as Ponto);
  const xs: number[] = [];
  for (let k = 0; k < loc.length; k++) {
    const p = loc[k], q = loc[(k + 1) % loc.length];
    if ((p[1] > 0) !== (q[1] > 0)) xs.push(p[0] + ((0 - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < xs.length; k += 2) if (xs[k + 1] - xs[k] > 0.05) out.push([xs[k], xs[k + 1]]);
  return out;
}

/**
 * Laje treliçada como na obra: vigotas da biblioteca no sentido do menor vão a cada 42 cm, enchimento
 * escolhido (lajota cerâmica ou EPS) entre elas, e a capa de concreto por cima, translúcida para mostrar a estrutura.
 */
function laje(el: Elemento, aoCarregar: () => void) {
  const g = new THREE.Group();
  const p = propsDe(el);
  const nivel = Number(p.nivel ?? 2.8), lt = Number(p.lt ?? 12) / 100;
  if (el.id.startsWith("auto:")) {
    // Laje entre pavimentos gerada pelo sistema: placa pronta, maciça e com o vão da escada aberto.
    const pronta = placa(el, nivel, lt, superficie("mat-concreto", { cor: 0xdedbd5 }));
    if (pronta) {
      pronta.castShadow = true;
      // Borda da laje na fachada: recebe o mesmo acabamento das paredes.
      g.add(pronta);
      if (typeof p.corBorda === "string") {
        // Borda da laje na fachada: faixa rebocada e pintada, rente à pintura das paredes (5 mm para fora).
        const mt = tinta("mat-reboco", false, corDaPintura(p.corBorda));
        const pts = el.pontos ?? [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 0.01) continue;
          // A região fica à esquerda do contorno: para fora é a direita.
          const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, d = 0.003;
          const A: Ponto = [a[0] + nx * d, a[1] + ny * d], B: Ponto = [b[0] + nx * d, b[1] + ny * d];
          g.add(caixa(L + 0.012, lt + 0.02, 0.006, mt, P(A), P(B), nivel - 0.01, el.id));
        }
      }
    }
    return g;
  }
  const capa = lt >= 0.25 ? 0.05 : 0.04, he = lt - capa;
  const m = placa(el, nivel + he, capa, superficie("mat-concreto", { opacidade: 0.6 }));
  if (m) g.add(m);
  const poli = amostrarPercurso(trechosDe(el));
  if (poli.length < 3) return g;
  const xs = poli.map((q) => q[0]), ys = poli.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const aoLongoDeX = x1 - x0 <= y1 - y0;
  const u: Ponto = aoLongoDeX ? [1, 0] : [0, 1];
  const linha = (t: number): Ponto => (aoLongoDeX ? [x0 - 1, t] : [t, y0 - 1]);
  const [t0, t1] = aoLongoDeX ? [y0, y1] : [x0, x1];
  const eps = p.enchimento === "eps";
  Promise.all([peca("EST-LAJ-001"), peca(eps ? "EST-LAJ-003" : "EST-LAJ-004")]).then(([vig, ench]) => {
    const mv: THREE.Matrix4[] = [], me: THREE.Matrix4[] = [];
    const dir = new THREE.Vector3(u[0], 0, u[1]);
    const lado = new THREE.Vector3(-u[1], 0, u[0]);
    for (let t = t0 + 0.06; t < t1 - 0.03; t += 0.42) {
      const o = linha(t);
      for (const [a, b] of trechosDentro(poli, o, u)) {
        const n = Math.max(1, Math.ceil((b - a) / vig.c));
        const c = (b - a) / n;
        for (let i = 0; i < n; i++) {
          const s0 = a + (i + 0.5) * c;
          mv.push(matrizEscalada(new THREE.Vector3(o[0] + u[0] * s0, nivel, o[1] + u[1] * s0), dir, c / vig.c, he / vig.h, 1));
        }
      }
      const te = t + 0.21;
      if (te > t1 - 0.06) continue;
      const oe = linha(te);
      for (const [a, b] of trechosDentro(poli, oe, u)) {
        // Lajota: 30 cm de um lado ao outro entre as vigotas, 20 cm ao longo. EPS: 1 m ao longo.
        const passo = eps ? ench.c : ench.l;
        const n = Math.max(1, Math.round((b - a) / passo));
        const c = (b - a) / n;
        for (let i = 0; i < n; i++) {
          const s0 = a + (i + 0.5) * c;
          const pos = new THREE.Vector3(oe[0] + u[0] * s0, nivel, oe[1] + u[1] * s0);
          me.push(eps ? matrizEscalada(pos, dir, (c - 0.004) / ench.c, he / ench.h, 1) : matrizEscalada(pos, lado, 1, he / ench.h, (c - 0.004) / ench.l));
        }
        if (me.length > LIMITE_DE_PECAS) break;
      }
    }
    if (mv.length) g.add(instanciasDaPeca(vig, mv, el.id));
    if (me.length) g.add(instanciasDaPeca(ench, me, el.id));
    aoCarregar();
  }).catch(() => {});
  return g;
}

/**
 * Camada fina sobre a face da parede (pintura, cerâmica, impermeabilização) como uma fita contínua:
 * acompanha a curva da parede ponto a ponto (sem cordas que entram na alvenaria) e é recortada
 * exatamente na borda de cada vão.
 */
/** Guias da biblioteca ao longo dos trechos, enterradas até ficar 15 cm acima do chão. */
function guiasAoLongo(ts: Trecho[], codigo: string, g: THREE.Group, id: string, aoCarregar: () => void, recortes: [number, number][] = []) {
  peca(codigo).then((pc) => {
    const matrizes: THREE.Matrix4[] = [];
    let inicio = 0;
    for (const t of ts) {
      const L = comprimentoTrecho(t);
      if (L < 0.01) continue;
      // Onde há boca de lobo a guia comum para: ali entra a guia chapéu da própria boca.
      for (const [de, ate] of faixasLivres(inicio, inicio + L, recortes)) {
        if (ate - de < 0.02) continue;
        const n = Math.max(1, Math.round((ate - de) / pc.c));
        for (let i = 0; i < n; i++) {
          const a = pontoNaPosicao(ts, de + ((ate - de) * i) / n)!, b = pontoNaPosicao(ts, de + ((ate - de) * (i + 1)) / n)!;
          const A = P(a.ponto), B = P(b.ponto);
          const meio = A.clone().add(B).multiplyScalar(0.5).setY(0.15 - pc.h);
          matrizes.push(matrizDaPeca(meio, B.clone().sub(A), new THREE.Vector3(0, 1, 0), Math.max(0.01, A.distanceTo(B) - 0.004) / pc.c));
        }
      }
      inicio += L;
    }
    if (matrizes.length) { g.add(instanciasDaPeca(pc, matrizes, id)); aoCarregar(); }
  }).catch(() => {});
}

/** Sarjeta de concreto moldada no local ao lado da guia, na seção escolhida, com a face 5 mm acima do revestimento da pista. */
function sarjetaAoLongo(ts: Trecho[], w: number, h: number, lado: 1 | -1, g: THREE.Group, id: string) {
  const mat = furarRebaixo(superficie("mat-concreto", { cor: 0xd6d2ca }).clone());
  const afast = 0.075 + w / 2;
  let inicio = 0;
  for (const t of ts) {
    const L = comprimentoTrecho(t);
    if (L < 0.01) continue;
    const n = Math.max(1, Math.round(L / 1));
    for (let i = 0; i < n; i++) {
      const a = pontoNaPosicao([t], (L * i) / n)!, b = pontoNaPosicao([t], (L * (i + 1)) / n)!;
      const A = P(a.ponto), B = P(b.ponto);
      const dir = B.clone().sub(A);
      const nrm = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(afast * lado);
      // Juntas de dilatação a cada metro, como na execução: 5 mm entre os panos.
      g.add(caixa(Math.max(0.01, A.distanceTo(B) - 0.005), h, w, mat, A.clone().add(nrm), B.clone().add(nrm), 0.055 - h, id, inicio));
      inicio += A.distanceTo(B);
    }
  }
}

/** Lado da guia onde está a pista (+1 à esquerda do sentido do desenho, -1 à direita); sem pista por perto, +1. */
function ladoDaPista(els: Elemento[], guia: Elemento): 1 | -1 {
  const ts = trechosDe(guia);
  const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
  const r = pontoNaPosicao(ts, L / 2);
  if (!r) return 1;
  const [tx, ty] = r.tangente;
  const nl = Math.hypot(tx, ty) || 1;
  const teste = (s: number): Ponto => [r.ponto[0] - (ty / nl) * 0.5 * s, r.ponto[1] + (tx / nl) * 0.5 * s];
  const pistas = els.filter((e) => e.item === "pista" && (e.pontos?.length ?? 0) > 2);
  if (pistas.some((e) => dentro(teste(1), e.pontos!))) return 1;
  if (pistas.some((e) => dentro(teste(-1), e.pontos!))) return -1;
  return 1;
}

/** Guia mais próxima da boca de lobo (até 1 m): a boca se encaixa nela, com a grelha do lado da pista. */
function guiaDaBoca(els: Elemento[], q: Ponto) {
  let melhor: { guia: Elemento; posicao: number; ponto: Ponto; pista: Ponto; distancia: number } | null = null;
  for (const e of els) {
    if (e.item !== "guia" || (e.pontos?.length ?? 0) < 2) continue;
    const r = maisProximo(trechosDe(e), q);
    if (!r || r.distancia > 1 || (melhor && r.distancia >= melhor.distancia)) continue;
    const lado = ladoDaPista(els, e), nl = Math.hypot(r.tangente[0], r.tangente[1]) || 1;
    melhor = { guia: e, posicao: r.posicao, ponto: r.ponto, pista: [(-r.tangente[1] / nl) * lado, (r.tangente[0] / nl) * lado], distancia: r.distancia };
  }
  return melhor;
}
/** Trechos da guia ocupados pela guia chapéu das bocas de lobo encaixadas nela. */
function recortesDasBocas(els: Elemento[], guia: Elemento): [number, number][] {
  const r: [number, number][] = [];
  for (const e of els) {
    if (e.item !== "bocaDeLobo" || !e.pontos?.[0]) continue;
    const g = guiaDaBoca(els, e.pontos[0]);
    if (g && g.guia.id === guia.id) r.push([g.posicao - meiaGuiaChapeu(e), g.posicao + meiaGuiaChapeu(e)]);
  }
  return r;
}

/** Muro de gabião: caixas de 2 × 1 × 1 m (FUN-GAB-001) em fiadas até a altura, na espessura do muro. */
function gabiaoAoLongo(ts: Trecho[], h: number, esp: number, g: THREE.Group, id: string, aoCarregar: () => void) {
  peca("FUN-GAB-001").then((pc) => {
    const matrizes: THREE.Matrix4[] = [];
    const fiadas = Math.max(1, Math.round(h));
    const hf = h / fiadas;
    for (const t of ts) {
      const L = comprimentoTrecho(t);
      if (L < 0.01) continue;
      const n = Math.max(1, Math.round(L / 2));
      for (let i = 0; i < n; i++) {
        const a = pontoNaPosicao([t], (L * i) / n)!, b = pontoNaPosicao([t], (L * (i + 1)) / n)!;
        const A = P(a.ponto), B = P(b.ponto);
        for (let k = 0; k < fiadas; k++) {
          const meio = A.clone().add(B).multiplyScalar(0.5).setY(k * hf);
          matrizes.push(matrizDaPeca(meio, B.clone().sub(A), new THREE.Vector3(0, 1, 0), Math.max(0.01, A.distanceTo(B) - 0.01) / pc.c).multiply(new THREE.Matrix4().makeScale(1, hf / pc.h, esp / pc.l)));
        }
      }
    }
    if (matrizes.length) { g.add(instanciasDaPeca(pc, matrizes, id)); aoCarregar(); }
  }).catch(() => {});
}

function camadaNaFace(linha: Ponto[], ts: Trecho[], afastamento: number, de: number, ate: number,
  vaos: { posicao: number; largura: number; base: number; altura: number }[], mat: THREE.Material, id: string, unidades = -4) {
  if (linha.length < 2 || ate - de <= 0.005) return null;
  const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
  type Amostra = { q: Ponto; s: number; fora: Ponto };
  const amostra = (q: Ponto): Amostra => {
    const m = maisProximo(ts, q);
    if (!m) return { q, s: 0, fora: [0, 0] };
    const d = Math.hypot(q[0] - m.ponto[0], q[1] - m.ponto[1]);
    const fora: Ponto = d > 1e-6 ? [(q[0] - m.ponto[0]) / d, (q[1] - m.ponto[1]) / d] : [0, 0];
    // No meio da parede, a camada fica exatamente afastada da face; nas pontas (cantos em esquadria) segue a linha.
    // Perto de uma quina o ponto mais próximo do eixo é o vértice e a direção sai em diagonal: aí a camada segue
    // a linha em esquadria (senão a pintura cortava o canto em chanfro, por dentro da parede, e a quina piscava).
    const perpendicular = Math.abs(fora[0] * m.tangente[0] + fora[1] * m.tangente[1]) < 0.05;
    if (m.posicao > 1e-4 && m.posicao < L - 1e-4 && d > 1e-6 && perpendicular) return { q: [m.ponto[0] + fora[0] * afastamento, m.ponto[1] + fora[1] * afastamento], s: m.posicao, fora };
    return { q, s: m.posicao, fora };
  };
  const pts: Amostra[] = [];
  for (let k = 0; k < linha.length - 1; k++) {
    const A = linha[k], B = linha[k + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.1));
    for (let i = k === 0 ? 0 : 1; i <= n; i++) {
      const t = i / n;
      const q: Ponto = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      // Pontas esticadas da linha (esquadria) mantêm o ponto como está.
      pts.push(i === 0 && k === 0 || i === n && k === linha.length - 2 ? { ...amostra(q), q } : amostra(q));
    }
  }
  // Bordas dos vãos entram como pontos próprios, para o recorte cair exatamente no vão.
  const bordas = vaos.flatMap((v) => [v.posicao - v.largura / 2, v.posicao + v.largura / 2]);
  const lista: Amostra[] = [];
  for (let i = 0; i < pts.length; i++) {
    lista.push(pts[i]);
    if (i === pts.length - 1) break;
    const a = pts[i], b = pts[i + 1];
    if (Math.abs(b.s - a.s) > 0.5) continue; // emenda do contorno fechado
    const meio = bordas.filter((e) => (e - a.s) * (e - b.s) < 0).sort((x, y) => (x - y) * Math.sign(b.s - a.s));
    for (const e of meio) {
      const t = (e - a.s) / (b.s - a.s);
      const x = amostra([a.q[0] + (b.q[0] - a.q[0]) * t, a.q[1] + (b.q[1] - a.q[1]) * t]);
      lista.push({ ...x, s: e });
    }
  }
  const cortesY = [...new Set([de, ate, ...vaos.flatMap((v) => [v.base, v.base + v.altura])].filter((y) => y >= de && y <= ate).map((y) => Math.round(y * 1e4) / 1e4))].sort((a, b) => a - b);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  let u = 0;
  for (let i = 0; i < lista.length - 1; i++) {
    const a = lista[i], b = lista[i + 1];
    const dx = b.q[0] - a.q[0], dz = b.q[1] - a.q[1];
    const l = Math.hypot(dx, dz);
    if (l < 1e-5) continue;
    const sm = Math.abs(b.s - a.s) > 0.5 ? a.s : (a.s + b.s) / 2;
    const recortes = vaos.filter((v) => Math.abs(sm - v.posicao) < v.largura / 2 - 1e-4).map((v): [number, number] => [v.base, v.base + v.altura]);
    // Normal da fita: perpendicular ao trecho, virada para fora da parede.
    let nx = -dz / l, nz = dx / l;
    const fx = a.fora[0] + b.fora[0], fz = a.fora[1] + b.fora[1];
    const inverte = nx * fx + nz * fz < 0;
    if (inverte) { nx = -nx; nz = -nz; }
    const [p0, p1, u0, u1] = inverte ? [b.q, a.q, u + l, u] : [a.q, b.q, u, u + l];
    // Todas as colunas usam os mesmos cortes de altura: sem vértices soltos no meio de arestas (frestas finas).
    for (let c = 0; c < cortesY.length - 1; c++) {
      const y0 = cortesY[c], y1 = cortesY[c + 1];
      if (y1 - y0 < 0.003 || recortes.some(([r0, r1]) => (y0 + y1) / 2 > r0 && (y0 + y1) / 2 < r1)) continue;
      const v = [[p0[0], y0, p0[1], u0], [p1[0], y0, p1[1], u1], [p1[0], y1, p1[1], u1], [p0[0], y1, p0[1], u0]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(v[k][0], v[k][1], v[k][2]); nor.push(nx, 0, nz); uv.push(v[k][3], v[k][1]); }
    }
    u += l;
  }
  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(geo, naFrente(mat, unidades));
  m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

/**
 * Camadas finas (pintura, revestimento) puxadas para a frente no teste de profundidade: a parede não vaza por elas.
 * Só deslocamento constante: o fator de inclinação crescia com a parede vista de quina (de cima) e a pintura
 * da fachada atravessava o telhado como uma linha na beira do beiral.
 */
const FRENTE = new Map<number, WeakMap<THREE.Material, THREE.Material>>();
function naFrente(mat: THREE.Material, unidades = -4) {
  let mapa = FRENTE.get(unidades);
  if (!mapa) FRENTE.set(unidades, (mapa = new WeakMap()));
  let m = mapa.get(mat);
  if (!m) { m = mat.clone(); m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = unidades; mapa.set(mat, m); }
  return m;
}

/**
 * Buraco de verdade no chão: o contorno marca o stencil e o chão (e a malha) deixam de ser desenhados ali;
 * por baixo ficam as paredes de terra e o fundo, na profundidade escolhida.
 */
const MASCARA_DO_CHAO = new THREE.MeshBasicMaterial({
  colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilWriteMask: 1, side: THREE.DoubleSide,
  stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
});
/** Segunda máscara (outro bit): abre o asfalto, a base e a sarjeta no rebaixo da boca de lobo, sem mexer no chão. */
const MASCARA_DO_REBAIXO = new THREE.MeshBasicMaterial({
  colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 2, stencilWriteMask: 2, side: THREE.DoubleSide,
  stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
});
function furarRebaixo<M extends THREE.Material>(m: M) {
  m.stencilWrite = true; m.stencilRef = 2; m.stencilFuncMask = 2; m.stencilWriteMask = 0; m.stencilFunc = THREE.NotEqualStencilFunc;
  m.stencilFail = THREE.KeepStencilOp; m.stencilZFail = THREE.KeepStencilOp; m.stencilZPass = THREE.KeepStencilOp;
  return m;
}
function furarChao(m: THREE.Material) {
  m.stencilWrite = true; m.stencilRef = 1; m.stencilFuncMask = 1; m.stencilFunc = THREE.NotEqualStencilFunc;
  m.stencilFail = THREE.KeepStencilOp; m.stencilZFail = THREE.KeepStencilOp; m.stencilZPass = THREE.KeepStencilOp;
  return m;
}
function cava(contorno: Ponto[], prof: number, matParede: THREE.Material, matFundo: THREE.Material, id: string) {
  const g = new THREE.Group();
  const pts = contorno.length > 2 && Math.hypot(contorno[0][0] - contorno[contorno.length - 1][0], contorno[0][1] - contorno[contorno.length - 1][1]) < 1e-6 ? contorno.slice(0, -1) : contorno;
  if (pts.length < 3 || prof <= 0) return g;
  const forma = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1])));
  // Máscara rente ao chão (desenhada antes de tudo) e fundo da cava.
  const tampa = new THREE.ShapeGeometry(forma); tampa.rotateX(Math.PI / 2);
  const mascara = new THREE.Mesh(tampa, MASCARA_DO_CHAO);
  mascara.position.y = 0.004; mascara.renderOrder = -10; mascara.userData.id = id;
  // Fundo virado para cima: forma com y invertido e giro de -90° leva (x, y) a (x, 0, y) com a face para cima.
  const fundoG = new THREE.ShapeGeometry(new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], -q[1])))); fundoG.rotateX(-Math.PI / 2);
  const uvF = fundoG.attributes.uv; const posF = fundoG.attributes.position;
  for (let i = 0; i < uvF.count; i++) uvF.setXY(i, posF.getX(i), posF.getZ(i));
  const fundo = new THREE.Mesh(fundoG, matFundo);
  fundo.position.y = -prof; fundo.receiveShadow = true; fundo.userData.id = id;
  // Paredes da cava, viradas para dentro.
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  area = -area; // na cena, z = y da planta: o sentido do contorno se inverte visto de cima
  const pos: number[] = [], uv: number[] = [];
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-5) continue;
    const [p0, p1, u0, u1] = area > 0 ? [b, a, u + l, u] : [a, b, u, u + l];
    const v = [[p0[0], -prof, p0[1], u0], [p1[0], -prof, p1[1], u1], [p1[0], 0, p1[1], u1], [p0[0], 0, p0[1], u0]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(v[k][0], v[k][1], v[k][2]); uv.push(v[k][3], v[k][1]); }
    u += l;
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  pg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  pg.computeVertexNormals();
  const paredes = new THREE.Mesh(pg, matParede);
  paredes.receiveShadow = true; paredes.userData.id = id;
  g.add(mascara, fundo, paredes);
  return g;
}

/** Contorno de uma faixa de largura constante ao longo de um percurso (cantos em esquadria). */
function contornoDaFaixa(pts: Ponto[], largura: number): Ponto[] {
  const n = pts.length;
  if (n < 2) return [];
  const esq: Ponto[] = [], dir: Ponto[] = [];
  const nrm = (a: Ponto, b: Ponto): Ponto => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  for (let i = 0; i < n; i++) {
    const n0 = i > 0 ? nrm(pts[i - 1], pts[i]) : nrm(pts[0], pts[1]);
    const n1 = i < n - 1 ? nrm(pts[i], pts[i + 1]) : n0;
    let mx = n0[0] + n1[0], my = n0[1] + n1[1];
    const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    const k = (largura / 2) / Math.max(0.3, mx * n1[0] + my * n1[1]);
    esq.push([pts[i][0] + mx * k, pts[i][1] + my * k]);
    dir.push([pts[i][0] - mx * k, pts[i][1] - my * k]);
  }
  return [...esq, ...dir.reverse()];
}

// ------------------------------------------------------------------ escadas, rampas, forro e estrutura
const CONCRETO_ESTRUTURA = new THREE.MeshStandardMaterial({ color: 0x8d969c, roughness: 0.85 });
const ACO_ESCADA = () => superficie("mat-aco-galvanizado", { metal: 0.85, rug: 0.45 });

/** Prisma vertical a partir de um polígono da planta, de y0 a y1. */
function prisma(pts: Ponto[], y0: number, y1: number, mat: THREE.Material, id: string) {
  const f = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(f, { depth: Math.max(0.005, y1 - y0), bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.position.y = y1;
  m.castShadow = true; m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

function escada3D(el: Elemento) {
  const g = new THREE.Group();
  const p = propsDe(el);
  const e = geometriaDaEscada(el.pontos![0], el.rotacao ?? 0, p);
  const helicoidal = e.forma === "helicoidal";
  const pedra = p.acabamento === "granito" ? GRANITO() : superficie("mat-concreto");
  for (const d of e.degraus) {
    if (helicoidal) g.add(prisma(d.pontos, d.topo - 0.04, d.topo, ACO_ESCADA(), el.id));
    else g.add(prisma(d.pontos, Math.max(0, d.topo - e.espelho - (d.patamar ? 0.12 : 0.14)), d.topo, d.patamar ? superficie("mat-concreto") : pedra, el.id));
  }
  if (helicoidal) {
    const c = el.pontos![0];
    const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, e.altura + 0.9, 16), ACO_ESCADA());
    poste.position.set(c[0], (e.altura + 0.9) / 2, c[1]); poste.userData.id = el.id; g.add(poste);
  }
  // Corrimão ao lado da subida, a 90 cm dos degraus.
  const prot = String(p.protecao ?? "corrimao");
  if (prot !== "nenhum" && e.seta.length >= 2) {
    const lados = helicoidal ? [1] : String(p.lados) === "2" ? [1, -1] : [1];
    const L = e.seta.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - e.seta[i - 1][0], q[1] - e.seta[i - 1][1]) : 0), 0) || 1;
    for (const lado of lados) {
      const pts: THREE.Vector3[] = [];
      let acum = 0;
      e.seta.forEach((q, i) => {
        if (i) acum += Math.hypot(q[0] - e.seta[i - 1][0], q[1] - e.seta[i - 1][1]);
        const a = e.seta[Math.max(0, i - 1)], b = e.seta[Math.min(e.seta.length - 1, i + 1)];
        const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const n: Ponto = [-(b[1] - a[1]) / dl, (b[0] - a[0]) / dl];
        const off = helicoidal ? 0 : lado * (e.largura / 2 - 0.05);
        const r: Ponto = helicoidal ? [el.pontos![0][0] + (q[0] - el.pontos![0][0]) * 1.55, el.pontos![0][1] + (q[1] - el.pontos![0][1]) * 1.55] : [q[0] + n[0] * off, q[1] + n[1] * off];
        pts.push(new THREE.Vector3(r[0], (acum / L) * e.altura + 0.9, r[1]));
      });
      const mat = prot === "vidro" ? new THREE.MeshStandardMaterial({ color: 0xbcd6e0, transparent: true, opacity: 0.35, roughness: 0.1 }) : ACO_ESCADA();
      const curva = new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.05);
      const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(8, pts.length * 8), 0.022, 8, false), ACO_ESCADA());
      tubo.userData.id = el.id; g.add(tubo);
      if (prot !== "corrimao") {
        // Guarda-corpo: painel do degrau ao corrimão.
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const geo = new THREE.BufferGeometry().setFromPoints([a.clone().setY(a.y - 0.9), b.clone().setY(b.y - 0.9), b, a.clone().setY(a.y - 0.9), b, a]);
          geo.computeVertexNormals();
          const m = new THREE.Mesh(geo, prot === "vidro" ? mat : TELA());
          (m.material as THREE.Material).side = THREE.DoubleSide;
          m.userData.id = el.id; g.add(m);
        }
      }
    }
  }
  return g;
}

/** Peça reta entre dois pontos (caixa alinhada ao segmento, com a face de cima para cima). */
function barraEntre(a: THREE.Vector3, b: THREE.Vector3, larg: number, alt: number, mat: THREE.Material, id: string) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(L, alt, larg), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const x = d.clone().normalize(), z = new THREE.Vector3(-x.z, 0, x.x).normalize(), y = new THREE.Vector3().crossVectors(z, x).normalize();
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  m.castShadow = true; m.receiveShadow = true; m.userData.id = id;
  return m;
}

/**
 * Rampa (NBR 9050): sobe do pé (no chão ou sobre a calçada) até a soleira da porta, com guia de balizamento
 * de 5 cm nas laterais e corrimão a 0,92 m prolongado 0,30 m no pé, com a ponta voltada para baixo.
 */
function rampa3D(el: Elemento) {
  const grupo = new THREE.Group();
  const r = geometriaDaRampa(el.pontos ?? [], propsDe(el));
  if (!r) return grupo;
  const { x0, y0, L, W, aoLongoDeX } = r;
  const b0 = r.base, h = Math.max(b0 + 0.02, r.h);
  const baixoNoInicio = r.sobe === "x1" || r.sobe === "y1";
  const V = (sx: number, z: number, lat: number) => {
    const d = baixoNoInicio ? sx : L - sx;
    return aoLongoDeX ? new THREE.Vector3(x0 + d, z, y0 + lat) : new THREE.Vector3(x0 + lat, z, y0 + d);
  };
  const A0 = V(0, b0, 0), A1 = V(0, b0, W), B0 = V(L, h, 0), B1 = V(L, h, W);
  const a0 = V(0, 0, 0), a1 = V(0, 0, W), C0 = V(L, 0, 0), C1 = V(L, 0, W);
  // Rampa maciça: tampo inclinado, laterais, frente do pé e fundo.
  const quads = [[A0, A1, B1, B0], [a0, A0, B0, C0], [a1, C1, B1, A1], [a0, a1, A1, A0], [C0, B0, B1, C1], [a0, C0, C1, a1]];
  const tri: THREE.Vector3[] = [];
  for (const [p, q, s2, t] of quads) tri.push(p, q, s2, p, s2, t);
  const geo = new THREE.BufferGeometry().setFromPoints(tri);
  geo.computeVertexNormals();
  const uv: number[] = [];
  for (const v of tri) uv.push(v.x + v.y, v.z + v.y);
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const mat = superficie("calcada-concreto", { cor: 0xc9c2b4 }).clone();
  mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true; m.userData.id = el.id;
  grupo.add(m);
  const concreto = superficie("mat-concreto", { cor: 0xd6d2ca });
  for (const lat of [0.025, W - 0.025]) grupo.add(barraEntre(V(0, b0 + 0.025, lat), V(L, h + 0.025, lat), 0.05, 0.05, concreto, el.id));
  if (propsDe(el).corrimao !== "nao") {
    for (const lat of [0.06, W - 0.06]) {
      const curva = new THREE.CurvePath<THREE.Vector3>();
      const pts = [V(-0.3, b0 + 0.8, lat), V(-0.3, b0 + 0.92, lat), V(0, b0 + 0.92, lat), V(L - 0.02, h + 0.92, lat)];
      for (let k = 0; k < pts.length - 1; k++) curva.add(new THREE.LineCurve3(pts[k], pts[k + 1]));
      const t = new THREE.Mesh(new THREE.TubeGeometry(curva, 64, 0.02, 10, false), ACO_ESCADA());
      t.userData.id = el.id; grupo.add(t);
      const n = Math.max(1, Math.ceil(L / 1.5));
      for (let k = 0; k <= n; k++) {
        const sx = Math.min(L - 0.05, Math.max(0.05, (L * k) / n)), z = b0 + ((h - b0) * sx) / L;
        const mm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(V(sx, z + 0.05, lat), V(sx, z + 0.92, lat)), 1, 0.017, 8, false), ACO_ESCADA());
        mm.userData.id = el.id; grupo.add(mm);
      }
    }
  }
  return grupo;
}

/** Estrutura: só aparece com o botão Estrutura (fica dentro das paredes). */
function estrutura(geo: Geometria, el: Elemento) {
  const g = new THREE.Group();
  g.userData.estrutura = true;
  const p = propsDe(el);
  const paredes = String(p.paredes ?? "").split(";").map((id) => geo.elementos.find((x) => x.id === id)).filter((x): x is Elemento => !!x);
  const aoLongo = (y0: number, y1: number, largura: (e: Elemento) => number) => {
    for (const w of paredes) {
      const pts = amostrarPercurso(trechosDe(w));
      for (let i = 0; i < pts.length - 1; i++) {
        const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (L < 0.01) continue;
        g.add(caixa(L + largura(w), y1 - y0, largura(w) + 0.01, CONCRETO_ESTRUTURA, P(pts[i]), P(pts[i + 1]), y0, el.id));
      }
    }
  };
  if (el.item === "pilar") {
    const giros = String(p.giros ?? "").split(";").map(Number), larg = String(p.larguras ?? "").split(";").map(Number);
    const H = Number(p.altura ?? 2.8);
    (el.pontos ?? []).forEach((q, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, H, (larg[i] || 0.15) + 0.012), CONCRETO_ESTRUTURA);
      m.position.set(q[0], H / 2, q[1]); m.rotation.y = -((giros[i] || 0) * Math.PI) / 180; m.userData.id = el.id; m.castShadow = true;
      g.add(m);
    });
  } else if (el.item === "viga") {
    const H = Number(p.altura ?? 2.8);
    aoLongo(H - 0.3, H + 0.002, (w) => Number(propsDe(w).espessura ?? 0.15));
  } else if (el.item === "baldrame") {
    aoLongo(-0.3, 0, (w) => Number(propsDe(w).espessura ?? 0.15));
  } else if (el.item === "sapata") {
    aoLongo(-0.5, -0.3, () => 0.4);
  } else if (el.item === "estaca") {
    const prof = Number(p.profundidade ?? 3);
    for (const q of el.pontos ?? []) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, prof, 14), CONCRETO_ESTRUTURA);
      m.position.set(q[0], -0.3 - prof / 2, q[1]); m.userData.id = el.id; g.add(m);
    }
  }
  return g;
}

/** Segmento a-b com as pontas deslocadas ao longo dele: positivo alonga (antes do início / depois do fim). */
function estendido(a: Ponto, b: Ponto, ini: number, fim: number): [Ponto, Ponto] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const t: Ponto = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return [[a[0] - t[0] * ini, a[1] - t[1] * ini], [b[0] + t[0] * fim, b[1] + t[1] * fim]];
}

function platibanda3D(el: Elemento) {
  const g = new THREE.Group();
  const p = propsDe(el);
  const base = Number(p.base ?? 2.8), h = Number(p.altura ?? 1), esp = Number(p.espessura ?? 0.15);
  const pts = el.pontos ?? [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Cada lado recua no início e avança no fim: o canto é de um lado só, sem dois blocos no mesmo lugar
    // (topo e faces do canto no mesmo plano piscavam). Vale para o pano e para o chapim.
    const [pa, pb] = estendido(a, b, -esp / 2, esp / 2);
    g.add(caixa(L, h, esp, reboco(), P(pa), P(pb), base, el.id));
    const ec = esp + 0.06;
    const [ca, cb] = estendido(a, b, -ec / 2, ec / 2);
    g.add(caixa(L, 0.03, ec, superficie("mat-concreto"), P(ca), P(cb), base + h, el.id));
  }
  return g;
}

/** Espessura que o piso ocupa (contrapiso + placa). */
const espessuraDoPiso = (el: Elemento) => (propsDe(el).contrapiso !== "nao" ? 0.03 : 0) + 0.01;
const caixaDe = (el: Elemento) => {
  const xs = (el.pontos ?? []).map((q) => q[0]), ys = (el.pontos ?? []).map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const sobrepoe = (a: number[], b: number[]) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.05 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.05;

/**
 * Pisos que ocupam o mesmo lugar (piso existente e o novo por cima, ou dois desenhados no mesmo cômodo):
 * o existente fica embaixo e cada um assenta sobre o anterior, com deslocamento de profundidade crescente.
 * `topo` diz se nenhum outro piso cobre este (só ele recebe os móveis de referência).
 */
type CamadaPiso = { base: number; nivel: number; topo: boolean; esp: number };
/** Altura do piso acabado no ponto (o mais alto que o cobre no mesmo pavimento), ou null se não há piso. */
function topoDoPiso(els: Elemento[], camadas: Map<string, CamadaPiso>, el: Elemento, q: Ponto): number | null {
  let topo: number | null = null;
  for (const e of els) {
    if (e.item !== "piso" || e.situacao === "remover" || (e.pavimentoId ?? null) !== (el.pavimentoId ?? null) || (e.pontos?.length ?? 0) < 3) continue;
    if (!dentro(q, amostrarPercurso(trechosDe(e)))) continue;
    const c = camadas.get(e.id) ?? { base: 0, nivel: 0, topo: true };
    const t = c.base + (propsDe(e).contrapiso !== "nao" ? 0.04 : 0.01);
    if (topo === null || t > topo) topo = t;
  }
  return topo;
}

export function empilharPisos(els: Elemento[]): Map<string, CamadaPiso> {
  const ordem = (e: Elemento) => (e.situacao === "existente" ? 0 : e.situacao === "remover" ? 1 : 2);
  const pisos = els.map((e, i) => ({ e, i })).filter(({ e }) => e.item === "piso" && (e.pontos?.length ?? 0) > 2)
    .sort((a, b) => ordem(a.e) - ordem(b.e) || a.i - b.i).map(({ e }) => ({ e, caixa: caixaDe(e) }));
  const out = new Map<string, CamadaPiso>();
  pisos.forEach((p, k) => {
    const abaixo = pisos.slice(0, k).filter((q) => sobrepoe(p.caixa, q.caixa)).map((q) => out.get(q.e.id)!);
    const base = abaixo.reduce((m, q) => Math.max(m, q.base + q.esp), 0);
    const nivel = abaixo.reduce((m, q) => Math.max(m, q.nivel + 1), 0);
    out.set(p.e.id, { base, nivel, topo: true, esp: espessuraDoPiso(p.e) });
    for (const q of pisos.slice(0, k)) if (sobrepoe(p.caixa, q.caixa) && p.e.situacao !== "remover") out.get(q.e.id)!.topo = false;
  });
  return out;
}

/** Material de piso empilhado: cópia com deslocamento de profundidade pelo nível (nível 0 fica como está). */
function emCamada(mat: THREE.Material, nivel: number) {
  if (!nivel) return mat;
  const m = mat.clone();
  m.polygonOffset = true; m.polygonOffsetFactor = -nivel; m.polygonOffsetUnits = -nivel * 4;
  return m;
}

/** Camadas do chão vistas de longe (rua de centenas de metros): desloca na profundidade para não piscarem. */
/** Placa de texto com o nome da rua (sprite): fundo claro, letra escura, altura em metros. */
function rotuloDaRua(nome: string, altura: number) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const fonte = "600 44px system-ui, sans-serif";
  ctx.font = fonte;
  const w = Math.ceil(ctx.measureText(nome).width) + 36;
  c.width = w; c.height = 64;
  ctx.font = fonte;
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.beginPath(); ctx.roundRect(0, 0, w, 64, 14); ctx.fill();
  ctx.fillStyle = "#1d3a42"; ctx.textBaseline = "middle"; ctx.fillText(nome, 18, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(altura * (w / 64), altura, 1);
  sp.renderOrder = 10;
  sp.userData.rotulo = true;
  return sp;
}
function naoEscondeAObra(m: THREE.Mesh, ordem: number) {
  (m.material as THREE.Material).depthWrite = false;
  m.renderOrder = ordem;
}
function acimaDoChao(m: THREE.Mesh, nivel: number) {
  const mat = m.material as THREE.Material;
  mat.polygonOffset = true; mat.polygonOffsetFactor = -nivel; mat.polygonOffsetUnits = -nivel * 2;
}

/** Caixa das ruas escolhidas do mapa (as outras, se nenhuma foi escolhida): o que enquadrar num estudo de rua ainda vazio. */
function caixaDasRuas(geo: Geometria): THREE.Box3 | null {
  const bb = new THREE.Box3();
  for (const r of ruasUsadas(geo)) for (const q of pistaDaVia(r)) bb.expandByPoint(new THREE.Vector3(q[0], 0, q[1]));
  return bb.isEmpty() ? null : bb;
}

function ruasUsadas(geo: Geometria) {
  const ruas = geo.referencia?.ruas ?? [];
  return ruas.some((r) => r.selecionada) ? ruas.filter((r) => r.selecionada) : ruas;
}
function pontosDasRuas(geo: Geometria) {
  return ruasUsadas(geo).flatMap((r) => pistaDaVia(r).map((q) => new THREE.Vector3(q[0], 0, q[1])));
}
/** Direção da câmera para a rua: perpendicular à rua mais longa, vinda do lado sul da tela, 50° acima do chão. */
function eixoDasRuas(geo: Geometria) {
  let melhor: { L: number; d: [number, number] } | null = null;
  for (const r of ruasUsadas(geo)) {
    const e = r.eixo, L = comprimentoLinha(e as [number, number][]);
    if (e.length >= 2 && (!melhor || L > melhor.L)) melhor = { L, d: [e[e.length - 1][0] - e[0][0], e[e.length - 1][1] - e[0][1]] };
  }
  const el = THREE.MathUtils.degToRad(50);
  if (!melhor) return new THREE.Vector3(0.55, 1.5, 0.85).normalize();
  const n = Math.hypot(melhor.d[0], melhor.d[1]) || 1;
  let px = -melhor.d[1] / n, pz = melhor.d[0] / n;
  if (pz < 0) { px = -px; pz = -pz; }
  return new THREE.Vector3(px * Math.cos(el), Math.sin(el), pz * Math.cos(el)).normalize();
}

function montar(geo: Geometria, reforma: boolean, cortar: boolean, aoCarregar: () => void, andares?: Andar[], cotaAtual = 0, soleira = 0) {
  avisarTextura = aoCarregar;
  const raiz = new THREE.Group();
  const { largura: TL, profundidade: TP } = geo.terreno;
  const piscinas = geo.elementos.filter((el) => el.item === "piscina" && el.situacao !== "remover");
  // Chão de estúdio: entorno claro, lote um tom abaixo com malha de 1 m e divisa em traço fino.
  const contorno = (x: number, y: number, w: number, h: number) => [
    new THREE.Vector2(x, y), new THREE.Vector2(x + w, y), new THREE.Vector2(x + w, y + h), new THREE.Vector2(x, y + h),
  ];
  const solo = (forma: THREE.Shape, cor: number, altura: number) => {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(forma), furarChao(new THREE.MeshStandardMaterial({ color: cor, roughness: 1, side: THREE.DoubleSide })));
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = altura;
    mesh.receiveShadow = true;
    return mesh;
  };
  // Lote com contorno ajustado: o polígono da divisa; sem contorno, o retângulo largura × profundidade.
  const divisaPts = geo.terreno.contorno && geo.terreno.contorno.length >= 3
    ? geo.terreno.contorno.map((q) => new THREE.Vector2(q[0], q[1])) : contorno(0, 0, TL, TP);
  const horario = THREE.ShapeUtils.isClockWise(divisaPts);
  // Rua importada do mapa: o retângulo do terreno é só a área de trabalho. Chão contínuo, sem lote nem divisa.
  const deRua = !!geo.referencia?.ruas.length;
  const folgaChao = deRua ? Math.max(160, Math.max(TL, TP) * 0.6) : 160;
  const externo = new THREE.Shape(contorno(-folgaChao, -folgaChao, TL + 2 * folgaChao, TP + 2 * folgaChao));
  if (!deRua) externo.holes.push(new THREE.Path(horario ? divisaPts : [...divisaPts].reverse()));
  const areaLote = new THREE.Shape(divisaPts);
  for (const el of piscinas) {
    const f = forma(el);
    if (f && f.getPoints().every((p) => p.x > 0 && p.y > 0 && p.x < TL && p.y < TP)) areaLote.holes.push(new THREE.Path(f.getPoints()));
  }
  const entorno = solo(externo, deRua ? 0xe4e6e1 : 0xf1f2f3, -0.02);
  entorno.renderOrder = -2;
  const lote = solo(areaLote, 0xe7e9eb, -0.005);
  lote.visible = !deRua;
  raiz.add(entorno, lote);
  const malha: THREE.Vector3[] = [];
  const comGrade = !deRua && !piscinas.length && !geo.terreno.contorno && Math.max(TL, TP) <= 150;
  for (let x = 1; comGrade && x < TL; x++) malha.push(P([x, 0], 0.002), P([x, TP], 0.002));
  for (let y = 1; comGrade && y < TP; y++) malha.push(P([0, y], 0.002), P([TL, y], 0.002));
  raiz.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(malha), furarChao(new THREE.LineBasicMaterial({ color: 0xd5d8db }))));
  const divisa = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(divisaPts.map((q) => P([q.x, q.y], 0.01))), new THREE.LineDashedMaterial({ color: 0x7d858c, dashSize: 0.6, gapSize: 0.25 }));
  divisa.computeLineDistances();
  divisa.visible = !deRua;
  raiz.add(divisa);
  // Ruas existentes importadas do mapa: pista asfaltada no chão, só como referência (sem custo).
  const ruas = new THREE.Group();
  ruas.userData.fundo = true;
  raiz.add(ruas);
  // Calçada de referência (2,00 m) e meio-fio nas ruas escolhidas: só para ler a rua no 3D; a pista passa por cima nos cruzamentos.
  for (const r of geo.referencia?.ruas ?? []) {
    if (!r.selecionada) continue;
    const eixoR = simplificarLinha(r.eixo as [number, number][]);
    for (const [meia, cor, ordem] of [[r.largura / 2 + 2, 0xd3cfc6, -1.9], [r.largura / 2 + 0.15, 0xeceae4, -1.8]] as const) {
      const f = faixaEmVolta(eixoR, meia);
      if (f.length < 4) continue;
      const m = solo(new THREE.Shape(f.map((q) => new THREE.Vector2(q[0], q[1]))), cor, -0.006);
      m.position.y -= cotaAtual;
      naoEscondeAObra(m, ordem);
      ruas.add(m);
    }
  }
  const caixaRuas = caixaDasRuas(geo);
  const alturaNome = caixaRuas ? Math.min(14, Math.max(3, Math.hypot(caixaRuas.max.x - caixaRuas.min.x, caixaRuas.max.z - caixaRuas.min.z) / 45)) : 4;
  for (const r of geo.referencia?.ruas ?? []) {
    const pista = pistaDaVia(r);
    if (pista.length < 4) continue;
    if (r.selecionada && r.nome) {
      // Nome da rua no meio do trecho, sempre legível de cima.
      const eixoR = simplificarLinha(r.eixo as [number, number][]);
      const L = comprimentoLinha(eixoR), meio = trechoDaLinha(eixoR, L / 2, L / 2 + 0.01)[0];
      if (meio) { const nome = rotuloDaRua(r.nome, alturaNome); nome.position.set(meio[0], 0.6 - cotaAtual, meio[1]); ruas.add(nome); }
    }
    const m = solo(new THREE.Shape(pista.map((q) => new THREE.Vector2(q[0], q[1]))), r.selecionada ? 0x5f6468 : 0x9ea3a7, -0.003);
    m.position.y -= cotaAtual;
    m.userData.referencia = r.id;
    acimaDoChao(m, 2);
    // A rua existente é fundo: pinta logo depois do chão e não grava profundidade, para a obra nova
    // (pista, recapeamento, faixa) sempre aparecer por cima, mesmo de longe.
    naoEscondeAObra(m, -1.5);
    ruas.add(m);
    if (!r.selecionada) continue;
    // Sinalização horizontal: bordos brancos contínuos, divisão de faixas branca tracejada e eixo amarelo.
    const eixo = simplificarLinha(r.eixo as [number, number][]);
    const { n, largura: wf } = faixasDaVia(r);
    const pintar = (d: number, cor: number, larg: number, tracejado: boolean) => {
      const linha = deslocarLinha(eixo, d);
      const pedacos = tracejado ? trechosTracejados(linha, cor === 0xf2c230 ? 3 : 2, cor === 0xf2c230 ? 3 : 4) : [linha];
      for (const pd of pedacos) {
        const f = faixaEmVolta(pd, larg / 2);
        if (f.length < 4) continue;
        const t = solo(new THREE.Shape(f.map((q) => new THREE.Vector2(q[0], q[1]))), cor, -0.001);
        t.position.y -= cotaAtual;
        acimaDoChao(t, 4);
        naoEscondeAObra(t, -1);
        ruas.add(t);
      }
    };
    if (r.largura > 4) { pintar(r.largura / 2 - 0.3, 0xf4f4f2, 0.1, false); pintar(-(r.largura / 2 - 0.3), 0xf4f4f2, 0.1, false); }
    for (let i = 1; i < n; i++) { const centro = r.sentidoUnico === false && n % 2 === 0 && i === n / 2; pintar(r.largura / 2 - wf * i, centro ? 0xf2c230 : 0xf4f4f2, centro ? 0.12 : 0.1, true); }
  }
  // Pavimentos empilhados: o atual fica no nível 0 da cena; o chão e os outros andares descem ou sobem pela cota.
  for (const c of [entorno, lote]) c.position.y -= cotaAtual;
  malha.forEach((v) => (v.y -= cotaAtual));
  (raiz.children[2] as THREE.LineSegments).geometry.setFromPoints(malha);
  divisa.position.y = -cotaAtual;
  if (!andares?.length) { raiz.add(montarElementos(geo, reforma, cortar, aoCarregar, soleira, true)); return raiz; }
  const cotaMin = Math.min(...andares.map((a) => a.cota));
  for (const a of andares) {
    const atual = Math.abs(a.cota - cotaAtual) < 1e-6;
    const grupo = montarElementos(atual ? geo : a.geo, reforma, atual && cortar, aoCarregar, soleira, Math.abs(a.cota - cotaMin) < 1e-6);
    grupo.position.y = a.cota - cotaAtual;
    grupo.userData.andar = a.cota > cotaAtual + 1e-6 ? "acima" : a.cota < cotaAtual - 1e-6 ? "abaixo" : "atual";
    // Só o pavimento em edição responde ao clique.
    if (!atual) grupo.traverse((n) => { n.userData.id = undefined; n.userData.teto = undefined; });
    raiz.add(grupo);
  }
  return raiz;
}

/** Itens do terreno: ficam no chão quando a edificação sobe pela soleira. */
const NO_TERRENO = new Set(["muro", "cerca", "guia", "portao", "calcada", "canteiro", "escavacao", "aterro", "base", "tubo", "redeAgua", "redeEsgoto", "caixa", "rampa", "piscina", "deck", "pista",
  "bocaDeLobo", "pocoVisita", "pvEsgoto", "lixeira", "arvore", "placa", "pisoTatil", "faixaPintada", "tacha", "recapeamento", "fresagem", "tapaBuraco", "selagemTrinca", "reparoBorda"]);

function montarElementos(geo: Geometria, reforma: boolean, cortar: boolean, aoCarregar: () => void, soleira = 0, terreo = true) {
  const raiz = new THREE.Group();
  const noTerreno = (el: Elemento) => {
    if (NO_TERRENO.has(el.item)) return true;
    const host = el.hospedeiro ? geo.elementos.find((x) => x.id === el.hospedeiro) : undefined;
    return !!host && NO_TERRENO.has(host.item);
  };
  if (terreo && soleira > 0.005) {
    // Embasamento: faixa de alvenaria rebocada do terreno ao piso, sob as paredes da casa.
    const emb = new THREE.Group();
    const encontros = encontrosDasPontas(geo);
    for (const w of geo.elementos) {
      if (w.item !== "parede" || w.situacao === "remover" || alturaDe(w) <= 1.5 || !w.pontos?.length) continue;
      const pts = amostrarPercurso(trechosDe(w));
      const esp = espessuraDe(w) + 0.03;
      // Mesmo encontro das paredes: cada trecho recua no início e avança no fim; nas pontas, o encontro com a vizinha.
      const [e0, e1] = encontros.get(w.id) ?? [0, 0];
      const lado = (e: number) => (e > 0 ? esp / 2 : e < 0 ? -esp / 2 : 0);
      for (let i = 0; i < pts.length - 1; i++) {
        const L = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (L < 0.01) continue;
        const fechada = ehFechado(w);
        const ini = i === 0 && !fechada ? lado(e0) : -esp / 2, fim = i === pts.length - 2 && !fechada ? lado(e1) : esp / 2;
        const [qa, qb] = estendido(pts[i], pts[i + 1], ini, fim);
        const c = caixa(L + ini + fim, soleira, esp, superficie("mat-reboco", { cor: 0xb9b4ab }), P(qa), P(qb), 0, w.id);
        c.userData.id = undefined;
        emb.add(c);
      }
    }
    raiz.add(emb);
  }
  const encontros = encontrosDasPontas(geo);
  const els = geo.elementos;
  const camadasDePiso = empilharPisos(els);
  for (const el of els) {
    const item = itemDoCatalogo(el.item);
    if (!item) continue;
    const p = propsDe(el);
    const g = new THREE.Group();
    g.userData.id = el.id;
    g.userData.item = el.item;
    if (el.item === "telhado" && el.pontos?.length) g.add(telhado(el, aoCarregar));
    else if (el.item === "muro" && p.material === "gabiao" && el.pontos?.length) gabiaoAoLongo(trechosDe(el), alturaDe(el), espessuraDe(el), g, el.id, aoCarregar);
    else if ((el.item === "parede" || el.item === "muro") && el.pontos?.length) g.add(parede(geo, el, encontros.get(el.id) ?? [0, 0], reforma, cortar));
    else if (el.item === "piso" && el.pontos?.length) {
      // Contrapiso (3 cm) quando escolhido e a placa por cima, na medida real da peça. Piso novo sobre o existente
      // assenta por cima dele (sem duas superfícies no mesmo plano, que piscam ao mover a câmera).
      const camada = camadasDePiso.get(el.id) ?? { base: 0, nivel: 0, topo: true };
      const contra = p.contrapiso !== "nao";
      if (contra) { const c = placa(el, camada.base, 0.03, emCamada(superficie("mat-cimentado", { cor: 0xd8d4cc }), camada.nivel)); if (c) g.add(c); }
      const nome = p.acabamento === "porcelanato" ? "porcelanato-60" : "piso-ceramico-45";
      const m = placa(el, camada.base + (contra ? 0.03 : 0), 0.01, emCamada(superficie(nome, el.situacao === "remover" ? { cor: 0xe8c96a } : {}), camada.nivel)); if (m) g.add(m);
      // Um jogo de móveis por ambiente: só o piso de cima recebe (antes cada piso sobreposto trazia o seu).
      if (el.situacao !== "remover" && camada.topo) g.add(moveisDeReferencia(geo, el, String(p.uso ?? "ambiente"), camada.base + (contra ? 0.04 : 0.01), aoCarregar));
    } else if (el.item === "piscina" && el.pontos?.length) {
      const profundidade = Number(p.profundidade ?? 1.4);
      const espessura = Number(p.espessura ?? 0.2);
      const fibra = p.sistema === "fibra";
      // Alvenaria/concreto revestido de pastilha; fibra é lisa. A água é rasa na cor e deixa ver o fundo.
      const acabamento = fibra
        ? new THREE.MeshStandardMaterial({ color: 0x75bdcf, roughness: 0.33, side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color: 0xffffff, map: pastilha(), roughness: 0.28, side: THREE.DoubleSide });
      const agua = new THREE.MeshPhysicalMaterial({ color: 0x2aa7c4, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
      const fundo = placa(el, -profundidade - espessura, espessura, acabamento);
      const superficie = placa(el, -0.08, 0, agua);
      if (fundo) g.add(fundo);
      if (superficie) { superficie.renderOrder = 1; g.add(superficie); }
      const pontos = amostrarPercurso(trechosDe(el));
      const borda = new THREE.MeshStandardMaterial({ color: fibra ? 0xf1f5ef : 0xd9cbb3, roughness: 0.82 });
      for (let i = 0; i < pontos.length; i++) {
        const a = P(pontos[i]), b = P(pontos[(i + 1) % pontos.length]), comp = a.distanceTo(b);
        if (comp < 0.001) continue;
        g.add(caixa(comp, profundidade, fibra ? 0.035 : espessura, acabamento, a, b, -profundidade, el.id));
        g.add(caixa(comp + 0.025, 0.045, 0.24, borda, a, b, 0, el.id));
      }
    } else if (el.item === "deck" && el.pontos?.length) {
      g.add(deckEmTabuas(el, p.material === "wpc" ? 0xc4bab0 : 0xffffff));
    } else if (el.item === "faixaPintada" && el.pontos?.length) {
      // Película de tinta sobre o pavimento (0,6 a 1,5 mm), branca; a faixa de pedestre em listras de 40 cm é desenhada como a área pintada.
      const m = placa(el, 0.052, 0.002, new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); if (m) g.add(m);
    } else if (el.item === "tacha" && el.pontos?.[0]) {
      // Tacha de plástico injetado 10 × 10 × 2 cm com faces refletivas amarelas.
      const [x, y] = el.pontos[0];
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.1), new THREE.MeshStandardMaterial({ color: 0xf0c000, roughness: 0.3, metalness: 0.1 }));
      m.position.set(x, 0.062, y); m.rotation.y = -((el.rotacao ?? 0) * Math.PI) / 180; m.castShadow = true; m.userData.id = el.id; g.add(m);
      // Peça do Blender: lentes refletivas nas duas faces (bidirecional) ou só na que olha o tráfego; pino cravado no asfalto.
      carregar(p.tipo === "mono" ? "PAV-SIN-006" : "PAV-SIN-005").then((gltf) => {
        const o = gltf.scene.clone(true);
        o.position.set(x, 0.052, y); o.rotation.y = m.rotation.y;
        o.traverse((n) => { n.userData = { ...n.userData, id: el.id }; if ((n as THREE.Mesh).isMesh) n.castShadow = true; });
        g.remove(m); g.add(o); aoCarregar();
      }).catch(() => {});
    } else if (el.item === "pisoTatil" && el.pontos?.length) {
      // Placas de concreto podotátil amarelas, 2 cm acima do passeio.
      const m = placa(el, 0.06, 0.025, superficie("intertravado", { cor: 0xf0b400, rug: 0.8 })); if (m) g.add(m);
    } else if ((el.item === "tabuleiro" || el.item === "passarela") && (el.pontos?.length ?? 0) >= 2) {
      // Obra de arte: laje (ou piso e tabuleiro metálico) como faixa contínua; vigas, treliças e bordas em oae3d.
      const eixo = amostrarPercurso(trechosDe(el));
      if (el.item === "tabuleiro") {
        const s = secaoDoTabuleiro(p);
        const faixa: Elemento = { ...el, pontos: contornoDaFaixa(eixo, s.largura), flechas: undefined, fechado: true, furos: undefined };
        const laje = placa(faixa, s.cota - s.espLaje, s.espLaje, materialDoConcreto()); if (laje) g.add(laje);
        g.add(tabuleiro3d(eixo, p, el.id));
      } else {
        const larg = Number(p.largura ?? 2) || 2, esp = Number(p.espPiso ?? 0.1) || 0.1, cota = Number(p.cota ?? 5.5) || 5.5;
        const mesa = placa({ ...el, pontos: contornoDaFaixa(eixo, larg + 0.3), flechas: undefined, fechado: true, furos: undefined }, cota, 0.25, materialDoAco()); if (mesa) g.add(mesa);
        const piso = placa({ ...el, pontos: contornoDaFaixa(eixo, larg), flechas: undefined, fechado: true, furos: undefined }, cota + 0.25, esp, materialDoConcreto()); if (piso) g.add(piso);
        g.add(passarela3d(eixo, p, el.id));
      }
    } else if (el.item === "pilarPonte" && el.pontos?.[0]) {
      g.position.set(el.pontos[0][0], 0, el.pontos[0][1]);
      g.rotation.y = -((el.rotacao ?? 0) * Math.PI) / 180;
      g.add(apoio3d(p, el.id));
    } else if (el.item === "reparoConcreto" && el.pontos?.length) {
      // Reparo no piso (rente, 3 mm acima) ou no fundo da laje (3 a 8 mm abaixo do pé-direito informado).
      const y = p.local === "piso" ? 0.003 : Number(p.pe ?? 2.8) - 0.008;
      const m = placa(el, y, 0.005, materialDoReparo()); if (m) { m.castShadow = false; g.add(m); }
    } else if (el.item === "fissura" && (el.pontos?.length ?? 0) >= 2) {
      const y = p.local === "piso" ? 0.004 : Number(p.pe ?? 2.8) - 0.012;
      g.add(fissura3d(amostrarPercurso(trechosDe(el)), y, el.id));
    } else if (el.item === "calcada" && el.pontos?.length) {
      const inter = p.material === "intertravado";
      const m = placa(el, 0, inter ? 0.08 : 0.06, superficie(inter ? "intertravado" : "calcada-concreto")); if (m) g.add(m);
      // Piso lançado pelo conjunto Garagem: carro de passeio de referência.
      if (/garagem/i.test(el.nome ?? "")) g.add(moveisDeReferencia(geo, el, "garagem", inter ? 0.08 : 0.06, aoCarregar));
    } else if (el.item === "pista" && el.pontos?.length) {
      // Pista asfáltica: revestimento rente ao chão e, abaixo dele, base e sub-base com as espessuras do orçamento.
      const er = Number(p.espRevestimento ?? 0.05), eb = p.base === "nenhuma" ? 0 : Number(p.espBase ?? 0.15), es = p.subbase === "nenhuma" ? 0 : Number(p.espSubbase ?? 0.2);
      // As três camadas se abrem no rebaixo das bocas de lobo (máscara própria).
      const rev = placa(el, 0, Math.max(0.01, er), furarRebaixo(superficie("mat-asfalto-liquido", { cor: p.revestimento === "pmf" ? 0x4a4a48 : 0x3a3a3a, rug: 0.95 }).clone())); if (rev) g.add(rev);
      if (eb > 0) { const m = placa(el, -eb, eb, furarRebaixo(superficie("mat-brita-graduada", { cor: p.base === "bgtc" ? 0xb8b4ac : undefined }).clone())); if (m) g.add(m); }
      if (es > 0) { const m = placa(el, -eb - es, es, furarRebaixo(superficie(p.subbase === "bgs" ? "mat-brita-graduada" : "mat-solo-compactado").clone())); if (m) g.add(m); }
    } else if ((el.item === "recapeamento" || el.item === "reparoBorda" || el.item === "selagemTrinca") && el.pontos?.length) {
      // Camada nova sobre a pista existente: faixa na largura do serviço (a selagem é o traço da trinca).
      const w = el.item === "selagemTrinca" ? 0.04 : Number(p.largura ?? (el.item === "reparoBorda" ? 0.6 : 3.2));
      const faixa: Elemento = { ...el, pontos: contornoDaFaixa(amostrarPercurso(trechosDe(el)), w), flechas: undefined, fechado: true };
      const esp = el.item === "recapeamento" ? Math.max(0.01, Number(p.espRevestimento ?? 0.04)) : 0.012;
      const m = placa(faixa, 0.002, esp, superficie("mat-asfalto-liquido", { cor: el.item === "selagemTrinca" ? 0x111111 : 0x1f2022, rug: 0.9 }).clone()); if (m) { m.traverse((x) => { if ((x as THREE.Mesh).isMesh) acimaDoChao(x as THREE.Mesh, 8); }); g.add(m); }
    } else if ((el.item === "fresagem" || el.item === "tapaBuraco") && el.pontos?.length) {
      const m = placa(el, el.item === "fresagem" ? -0.01 : 0.001, 0.012, superficie("mat-asfalto-liquido", { cor: el.item === "fresagem" ? 0x7a7a75 : 0x242424, rug: 1 }).clone()); if (m) { m.traverse((x) => { if ((x as THREE.Mesh).isMesh) acimaDoChao(x as THREE.Mesh, 8); }); g.add(m); }
    } else if (el.item === "canteiro" && el.pontos?.length) {
      const m = placa(el, 0, 0.1, superficie("mat-grama", { relevo: 1.5 })); if (m) g.add(m);
      // A guia do contorno entra no orçamento (reta e curva); aparece aqui com as mesmas peças.
      guiasAoLongo(trechosDe(el), "PAV-GUI-001", g, el.id, aoCarregar);
    } else if (el.item === "laje" && el.pontos?.length) {
      g.add(laje(el, aoCarregar));
      // Laje sobre o pavimento em edição: some junto com o andar de cima, para ver os cômodos por dentro.
      if (el.id.startsWith("auto:laje:")) g.userData.teto = true;
    } else if (el.item === "forro" && el.pontos?.length) {
      const m = placa(el, Number(p.altura ?? 2.6) - 0.012, 0.012, superficie(p.material === "madeira" ? "mat-madeira-de-lei" : "mat-reboco", { cor: p.material === "madeira" ? undefined : 0xf4f2ee })); if (m) g.add(m);
    } else if (el.item === "rampa" && el.pontos?.length) {
      g.add(rampa3D(el));
    } else if (el.item === "escada" && el.pontos?.[0]) {
      g.add(escada3D(el));
    } else if (el.item === "quadro") {
      // Quadro de distribuição: só no orçamento.
    } else if (el.item === "guardacorpo" && el.pontos?.length) {
      // Guarda-corpo de aço galvanizado: travessa a 1,10 m, travessa intermediária e montantes a cada 1,20 m.
      const pts = el.pontos;
      const aco = superficie("mat-aco-galvanizado", { metal: 0.85, rug: 0.5 });
      g.add(tuboAoLongo(pts, 0.024, 1.1, aco, el.id));
      g.add(tuboAoLongo(pts, 0.012, 0.55, aco, el.id));
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 1.2));
        for (let k = (i === 0 ? 0 : 1); k <= n; k++) {
          const q: Ponto = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.1, 8), aco);
          m.position.set(q[0], 0.55, q[1]); m.userData.id = el.id; m.castShadow = true; g.add(m);
        }
      }
    } else if (el.item === "platibanda" && el.pontos?.length) {
      g.add(platibanda3D(el));
    } else if (el.item === "pilar" || el.item === "viga" || el.item === "baldrame" || el.item === "sapata" || el.item === "estaca") {
      g.add(estrutura(geo, el));
    } else if ((el.item === "escavacao" || el.item === "aterro" || el.item === "base") && el.pontos?.length) {
      const prof = Number(p.profundidade ?? 0.3);
      const nome = el.item === "base" ? "mat-brita-graduada" : el.item === "aterro" ? "mat-solo-compactado" : "mat-terra-vegetal";
      if (el.item === "escavacao") g.add(cava(amostrarPercurso(trechosDe(el)), prof, superficie(nome, { relevo: 1.2 }), superficie(nome, { relevo: 1.2 }), el.id));
      // Aterro interno automático: fica 1 cm abaixo da soleira, sob o contrapiso; no mesmo nível do topo do
      // embasamento as duas faces disputavam o mesmo plano nos cômodos sem piso.
      else { const auto = el.id.startsWith("auto:aterro"); const m = placa(el, auto ? -0.01 : 0, Math.min(prof, 0.4), superficie(nome)); if (m) g.add(m); }
    } else if (el.item === "guia" && el.pontos?.length) {
      // Peças da biblioteca de 1 m (concreto) ou 0,80 m (granito), enterradas até a metade.
      const codigo = p.material === "granito" ? "PAV-GUI-002" : "PAV-GUI-001";
      guiasAoLongo(trechosDe(el), codigo, g, el.id, aoCarregar, recortesDasBocas(els, el));
      const sj = String(p.sarjeta ?? "nenhuma").match(/^(\d+)x(\d+)$/);
      if (sj) sarjetaAoLongo(trechosDe(el), Number(sj[1]) / 100, Number(sj[2]) / 100, p.ladoSarjeta === "B" ? -1 : p.ladoSarjeta === "A" ? 1 : ladoDaPista(els, el), g, el.id);
    } else if (el.item === "cerca" && el.pontos?.length) {
      // Alambrado: tela de arame em losango, tubo no topo e mourões da biblioteca a cada 2,5 m.
      const pts = amostrarPercurso(trechosDe(el));
      const h = Number(p.altura ?? 2);
      for (let i = 0; i < pts.length - 1; i++) g.add(caixa(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), h - 0.05, 0.004, TELA(), P(pts[i]), P(pts[i + 1]), 0.03, el.id));
      g.add(tuboAoLongo(pts, 0.021, h - 0.03, superficie("mat-aco-galvanizado", { metal: 0.85, rug: 0.5 }), el.id));
      const ts = trechosDe(el);
      const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
      const n = Math.max(1, Math.round(L / 2.5));
      peca(p.material === "aco" ? "ESQ-SER-007" : "ESQ-SER-006").then((pc) => {
        const matrizes: THREE.Matrix4[] = [];
        for (let i = 0; i <= n; i++) {
          const r = pontoNaPosicao(ts, (L * i) / n); if (!r) continue;
          const m = matrizDaPeca(new THREE.Vector3(r.ponto[0], 0, r.ponto[1]), new THREE.Vector3(r.tangente[0], 0, r.tangente[1]), new THREE.Vector3(0, 1, 0));
          matrizes.push(m.multiply(new THREE.Matrix4().makeScale(1, (h + 0.02) / pc.h, 1)));
        }
        g.add(instanciasDaPeca(pc, matrizes, el.id)); aoCarregar();
      }).catch(() => {});
    } else if (el.item === "tubo" && el.pontos?.length) {
      // Tubos da biblioteca peça a peça (concreto ponta e bolsa DN 400/600, PEAD corrugado), sobre a vala aberta.
      const ts = trechosDe(el);
      const pts = amostrarPercurso(ts);
      const d = Number(p.diametro ?? 400) / 1000;
      // Vala aberta de verdade, na largura e profundidade escolhidas; o tubo assenta no fundo.
      const prof = Math.max(0.2, Number(p.profundidade ?? 1.2));
      const terra = superficie("mat-terra-vegetal", { relevo: 1.2 });
      g.add(cava(contornoDaFaixa(pts, Number(p.largura ?? 1)), prof, terra, terra, el.id));
      const pead = p.material === "pead";
      // Concreto: peça modelada no diâmetro escolhido, sem esticar. PEAD: a peça de 400 mm na escala do diâmetro.
      const codigo = pead ? "HID-DRN-004" : TUBO_CONCRETO[Math.round(d * 1000)] ?? (d >= 0.6 ? "HID-DRN-002" : "HID-DRN-001");
      const raio = pead ? Math.max(0.5, d / 0.4) : TUBO_CONCRETO[Math.round(d * 1000)] ? 1 : d / (d >= 0.6 ? 0.6 : 0.4);
      const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
      peca(codigo).then((pc) => {
        const n = Math.max(1, Math.round(L / pc.c));
        const matrizes: THREE.Matrix4[] = [];
        for (let i = 0; i < n; i++) {
          const a = pontoNaPosicao(ts, (L * i) / n)!, b = pontoNaPosicao(ts, (L * (i + 1)) / n)!;
          const A = P(a.ponto), B = P(b.ponto);
          const meio = A.clone().add(B).multiplyScalar(0.5).setY(-prof);
          const m = matrizDaPeca(meio, B.clone().sub(A), new THREE.Vector3(0, 1, 0), Math.max(0.01, A.distanceTo(B)) / pc.c);
          matrizes.push(m.multiply(new THREE.Matrix4().makeScale(1, raio, raio)));
        }
        g.add(instanciasDaPeca(pc, matrizes, el.id)); aoCarregar();
      }).catch(() => {});
    } else if ((el.item === "redeAgua" || el.item === "redeEsgoto") && el.pontos?.length) {
      // Rede de PVC: tubo contínuo no diâmetro escolhido, azul (água, NBR 5647) ou ocre (esgoto), no fundo da vala aberta.
      const pts = amostrarPercurso(trechosDe(el));
      const d = Number(p.diametro ?? 100) / 1000;
      const prof = Math.max(0.2, Number(p.profundidade ?? 1));
      const terra = superficie("mat-terra-vegetal", { relevo: 1.2 });
      g.add(cava(contornoDaFaixa(pts, Number(p.largura ?? 0.6)), prof, terra, terra, el.id));
      if (pts.length >= 2) {
        const curva = new THREE.CurvePath<THREE.Vector3>();
        for (let i = 1; i < pts.length; i++) curva.add(new THREE.LineCurve3(P(pts[i - 1], -prof + d / 2), P(pts[i], -prof + d / 2)));
        const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(4, (pts.length - 1) * 2), d / 2, 18, false),
          new THREE.MeshStandardMaterial({ color: el.item === "redeAgua" ? "#2f6fb5" : "#c47a35", roughness: 0.45 }));
        tubo.castShadow = true; tubo.userData.id = el.id; g.add(tubo);
      }
    } else if (item.desenho === "face") {
      const host = els.find((x) => x.id === el.hospedeiro);
      if (host) {
        const ts = trechosDe(host);
        const esp = espessuraDe(host);
        const H = cortar ? Math.min(alturaDe(host), ALTURA_DO_CORTE) : alturaDe(host);
        const de = Math.max(0, Number(p.de ?? 0));
        const ate = Math.min(H, Number(p.ate ?? 0) || H);
        if (ate - de <= 0.005) continue;
        const lado = (el.face ?? "A") === "A" ? 1 : -1;
        const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
        const [i0, i1] = el.intervalo ?? [0, L];
        const [fa, fb] = facesRebocadas(host);
        const rebocada = lado === 1 ? fa : fb;
        const mat = el.item === "revestimento"
          ? superficie(`azulejo-${String(p.placa ?? "33x45")}` in SUPERFICIES ? `azulejo-${String(p.placa ?? "33x45")}` : "azulejo-33x45")
          : el.item === "impermeabilizacao" ? IMPERMEABILIZACAO(String(p.sistema ?? "polimerica"))
          : tinta(p.material === "textura" ? "mat-textura-acrilica" : rebocada ? "mat-reboco" : alvenariaDe(host), p.material === "acetinado", corDaPintura(p.cor));
        const vaos = vaos3D(geo, host.id, cortar);
        // Mesma linha da planta: cantos em esquadria e pontas até a face da parede vizinha.
        // Camadas na ordem da obra: impermeabilização, pintura e, por cima, a cerâmica.
        // Duas demãos do mesmo serviço na mesma face (estudos antigos): a mais nova fica por cima, sem disputar
        // a mesma profundidade (era isso que fazia a tinta aparecer em faixas brancas).
        const mesmas = els.filter((x) => x.item === el.item && x.hospedeiro === el.hospedeiro && (x.face ?? "A") === (el.face ?? "A"));
        const ordem = mesmas.indexOf(el);
        const cobre = (x: Elemento) => {
          const [a0, a1] = x.intervalo ?? [0, L], q = propsDe(x);
          return a0 <= i0 + 0.01 && a1 >= i1 - 0.01 && Number(q.de ?? 0) <= de + 0.01 && (Math.min(H, Number(q.ate ?? 0) || H)) >= ate - 0.01;
        };
        // A demão de cima esconde a de baixo por inteiro: só a de cima aparece.
        if (mesmas.slice(ordem + 1).some(cobre)) continue;
        const camada = (el.item === "impermeabilizacao" ? 0.002 : el.item === "pintura" ? 0.004 : 0.008) + Math.min(3, Math.max(0, ordem)) * 0.0015;
        const linha = linhaDaFace(geo, host, lado * (esp / 2 + camada), [i0, i1]);
        // Cada camada com o seu deslocamento de profundidade, na ordem da obra: de longe as camadas ficam a poucos
        // milímetros umas das outras e, com o mesmo deslocamento, a impermeabilização e a pintura piscavam.
        const unidades = -((el.item === "impermeabilizacao" ? 2 : el.item === "pintura" ? 5 : 8) + Math.min(2, Math.max(0, ordem)));
        const m = camadaNaFace(linha, ts, esp / 2 + camada, de, ate, vaos, mat, el.id, unidades);
        if (m) g.add(m);
      }
    } else if (item.desenho === "encaixe") {
      const host = els.find((x) => x.id === el.hospedeiro);
      const r = host ? pontoNaPosicao(trechosDe(host), el.posicao ?? 0) : null;
      if (host && r) {
        const w = Number(p.largura ?? 0.8);
        const base = el.item === "janela" ? Number(p.peitoril ?? 1) : 0;
        // Paredes baixas: janela inteira acima do corte não aparece (como na planta); a parede fica cheia até o corte.
        if (cortar && acimaDoCorte(base)) continue;
        // Janela numa parede mais baixa que ela (mureta, muro baixo): não fica solta no ar acima da parede.
        // Peitoril acima do topo: a janela não cabe e não aparece; passando do topo, o caixilho vai só até o topo.
        const topoDaParede = alturaDe(host);
        if (el.item === "janela" && base >= topoDaParede - 0.1) continue;
        const ref = modeloDe(el);
        const [lat, topo] = ref?.folga ?? [0, 0];
        const h = el.item === "janela" ? Math.min(Number(p.altura ?? 1), topoDaParede - base - topo) : Number(p.altura ?? 2.1);
        const esp = espessuraDe(host);
        g.position.set(r.ponto[0], base, r.ponto[1]);
        g.rotation.y = -Math.atan2(r.tangente[1], r.tangente[0]) + (String(p.sentido ?? "A") === "B" ? Math.PI : 0);
        // Provisório até a peça carregar: caixilho simples.
        const prov = new THREE.Mesh(new THREE.BoxGeometry(w, h, Math.min(0.06, esp)), new THREE.MeshStandardMaterial({ color: el.item === "janela" ? 0x9cc4d8 : 0x9b6a3a, transparent: el.item === "janela", opacity: 0.6 }));
        prov.position.y = h / 2; prov.userData.id = el.id;
        g.add(prov);
        if (el.item === "janela") g.add(peitoril(w, esp, el.id));
        if (ref) carregar(ref.codigo).then((gltf) => {
          // Escala pelo marco: marco externo = vão bruto aberto na parede.
          const o = encaixarModelo(gltf, { largura: w + 2 * lat, altura: h + topo, escala: [ref.largura + 2 * lat, ref.altura + topo], prof: ref.prof ? esp / ref.prof : undefined, profundidade: ref.prof ? undefined : esp + 0.04 });
          if (String(p.lado ?? "esquerda") === "direita") o.scale.x *= -1;
          o.traverse((n) => { n.userData = { ...n.userData, id: el.id }; });
          g.remove(prov); g.add(o); aoCarregar();
        }).catch(() => {});
      }
    } else if (el.item === "poste" && el.pontos?.[0]) {
      g.position.set(el.pontos[0][0], 0, el.pontos[0][1]);
      g.rotation.y = -((el.rotacao ?? 0) * Math.PI) / 180;
      g.add(posteDeIluminacao(el, p, aoCarregar));
    } else if (item.desenho === "ponto" && el.pontos?.[0]) {
      const [x, y] = el.pontos[0];
      const enterrado = ENTERRADOS.has(el.item);
      // Louças assentam no piso acabado do cômodo (contrapiso + placa), não 1 cm dentro dele.
      const naLouca = el.item === "bacia" || el.item === "lavatorio" ? topoDoPiso(els, camadasDePiso, el, [x, y]) : null;
      g.position.set(x, enterrado || el.item in PECAS_NO_CHAO ? 0 : naLouca ?? 0.03, y);
      // Louças: a peça da biblioteca já vem de frente para +y da planta (fundo na parede), como o símbolo da planta.
      g.rotation.y = -((el.rotacao ?? 0) * Math.PI) / 180 + (el.item === "bacia" || el.item === "lavatorio" || el.item === "placa" ? 0 : Math.PI);
      // Boca de lobo: encaixa na guia mais próxima, com a grelha e o rebaixo do lado da pista.
      const naGuia = el.item === "bocaDeLobo" ? guiaDaBoca(els, [x, y]) : null;
      if (naGuia) { g.position.set(naGuia.ponto[0], 0, naGuia.ponto[1]); g.rotation.y = Math.atan2(naGuia.pista[0], naGuia.pista[1]); }
      let ref = modeloDe(el);
      if (!ref && PECAS_NO_CHAO[el.item]) ref = { codigo: PECAS_NO_CHAO[el.item], largura: 0, altura: 0 };
      // Quadro de embutir: vai para a parede mais próxima do centro do cômodo, com o centro a 1,50 m do piso.
      let naParede: { ponto: Ponto; normal: Ponto } | null = null;
      if (el.item === "quadro") {
        naParede = paredeMaisProxima(els, el, [x, y]);
        if (naParede) {
          g.position.set(naParede.ponto[0], 1.5, naParede.ponto[1]);
          g.rotation.y = Math.atan2(naParede.normal[0], naParede.normal[1]);
        }
        ref = { codigo: "ELE-QDR-001", largura: 0, altura: 0 };
      }
      const prov = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), new THREE.MeshStandardMaterial({ color: 0xf2f4f5 }));
      prov.position.y = el.item === "quadro" ? 0 : 0.2; prov.userData.id = el.id;
      if (el.item !== "quadro" || naParede) g.add(prov);
      if (ref && (el.item !== "quadro" || naParede)) carregar(ref.codigo).then((gltf) => {
        const o = encaixarModelo(gltf, {});
        const escala = ref.escala;
        if (escala && Math.abs(escala - 1) > 0.01) o.scale.multiplyScalar(escala);
        const caixaDe = (padrao: RegExp) => {
          const b = new THREE.Box3();
          o.updateMatrixWorld(true);
          o.traverse((n) => { if (padrao.test(n.name)) b.expandByObject(n); });
          return b;
        };
        if (el.item === "bocaDeLobo") {
          // Com grelha de ferro fundido ou só a abertura na guia chapéu (laje de fechamento no lugar da grelha).
          const comGrelha = p.grelha === "sim";
          o.traverse((n) => { if (/_g_/.test(n.name)) n.visible = comGrelha; else if (/_s_/.test(n.name)) n.visible = !comGrelha; });
          // O eixo da guia chapéu fica sobre o ponto (e sobre a guia desenhada).
          const guia = caixaDe(/_guia$/);
          if (!guia.isEmpty()) { const c = guia.getCenter(new THREE.Vector3()); o.position.x -= c.x; o.position.z -= c.z; }
        }
        if (enterrado) {
          // Enterrada como na obra: tampa 1 cm acima do chão (na pista, rente ao asfalto; boca de lobo no nível da guia) e cava 15 cm além das paredes.
          const tam = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
          const naPista = el.item === "pocoVisita" && els.some((e) => e.item === "pista" && (e.pontos?.length ?? 0) > 2 && dentro([x, y], e.pontos!));
          const topo = el.item === "bocaDeLobo" ? 0.15 : naPista ? 0.056 : 0.01;
          o.position.y = topo - tam.y;
          // Tubos de entrada e saída avançam na terra; a cava acompanha só o corpo da caixa.
          const corpo = caixaDe(/_fundo$/);
          const terra = superficie("mat-terra-vegetal", { relevo: 1.2 });
          if (corpo.isEmpty()) {
            const m = tam.z / 2 + 0.15;
            g.add(cava([[-m, -m], [m, -m], [m, m], [-m, m]], tam.y - topo, terra, terra, el.id));
          } else {
            const a = corpo.min, b = corpo.max, f = 0.1;
            g.add(cava([[a.x - f, a.z - f], [b.x + f, a.z - f], [b.x + f, b.z + f], [a.x - f, b.z + f]], tam.y - topo, terra, terra, el.id));
          }
          // Rebaixo da sarjeta: o asfalto, a base e a sarjeta se abrem no contorno do rebaixo que vem com a boca de lobo.
          const reb = el.item === "bocaDeLobo" ? caixaDe(/_rebaixo$/) : null;
          if (reb && !reb.isEmpty()) {
            const fg = new THREE.ShapeGeometry(new THREE.Shape([[reb.min.x, reb.min.z], [reb.max.x, reb.min.z], [reb.max.x, reb.max.z], [reb.min.x, reb.max.z]].map(([u, v]) => new THREE.Vector2(u, v))));
            fg.rotateX(Math.PI / 2);
            const mascara = new THREE.Mesh(fg, MASCARA_DO_REBAIXO);
            mascara.position.y = 0.052; mascara.renderOrder = -10;
            g.add(mascara);
          }
        }
        if (el.item === "arvore") {
          // Muda de 2 a 4 m (SINAPI 98511) plantada: o torrão fica abaixo do chão e o coroamento rente a ele.
          const torrao = caixaDe(/_torrao$/);
          if (!torrao.isEmpty()) o.position.y = -(torrao.max.y - torrao.min.y);
        }
        if (el.item === "placa") trocarPlaca(o, String(p.modelo ?? "r1"));
        // Quadro de embutir (27,5 cm de altura): caixa dentro da parede, moldura encostada no reboco.
        if (el.item === "quadro") o.position.set(0, -0.1375, -0.019);
        // Lavatório de inox fica na parede: o sifão começa a 43 cm do piso e a borda fica a 85 cm.
        if (el.item === "lavatorio" && p.material === "inox") o.position.y += 0.43;
        o.traverse((n) => { n.userData = { ...n.userData, id: el.id }; });
        g.remove(prov); g.add(o); aoCarregar();
      }).catch(() => {});
    }
    if (!terreo || !noTerreno(el)) g.position.y += soleira;
    raiz.add(g);
  }
  return raiz;
}

/** Realce do selecionado (laranja) e dos destacados pelo orçamento (verde-água). */
function realcar(modelo: THREE.Group | undefined, { sel, dest }: { sel: string | null; dest: string[] }) {
  if (!modelo) return;
  modelo.traverse((n) => {
    const x = n as THREE.Mesh;
    if (!x.isMesh) return;
    const id = x.userData.id as string | undefined;
    const cor = id && id === sel ? 0xf28c28 : id && dest.includes(id) ? 0x19b6c2 : null;
    if (!x.userData.original) x.userData.original = x.material;
    if (cor == null) { x.material = x.userData.original; return; }
    // Tinge a peça (cor + brilho próprio): em paredes brancas só o brilho quase não aparece.
    const tingir = (m: THREE.Material) => {
      const base = m as THREE.MeshStandardMaterial;
      if (!base.isMeshStandardMaterial) return m;
      const c = base.clone();
      c.color = c.color.clone().lerp(new THREE.Color(cor), 0.6);
      c.emissive = new THREE.Color(cor);
      c.emissiveIntensity = 0.22;
      return c;
    };
    const original = x.userData.original as THREE.Material | THREE.Material[];
    x.material = Array.isArray(original) ? original.map(tingir) : tingir(original);
  });
}

// ------------------------------------------------------------------ componente
const TRANSLUCIDO = new THREE.MeshStandardMaterial({ color: 0xe9e4dc, transparent: true, opacity: 0.18, depthWrite: false, roughness: 0.9 });
const VEDACAO = new Set(["parede", "muro", "pintura", "revestimento", "impermeabilizacao", "platibanda", "piso"]);

/** Visibilidade sem remontar: andares de cima, estrutura e paredes translúcidas para ver a estrutura. */
/**
 * Paredes baixas: o corte da tela não vale para o mapa de sombras do three.js, então o que foi cortado (parte de
 * cima de janelas, portas, louças, telhado) continuava projetando sombra sobre o topo das paredes e peitoris,
 * em listras que piscavam. Peça que passa do corte deixa de projetar sombra enquanto o corte está ligado.
 */
function sombrasDoCorte(modelo: THREE.Group | undefined, corte: number | null) {
  if (!modelo) return;
  modelo.updateMatrixWorld(true);
  const caixa = new THREE.Box3();
  modelo.traverse((n) => {
    const m = n as THREE.Mesh;
    if (!m.isMesh) return;
    if (corte == null) {
      if (m.userData.sombraAntesDoCorte !== undefined) { m.castShadow = m.userData.sombraAntesDoCorte; m.userData.sombraAntesDoCorte = undefined; }
      return;
    }
    if (!m.castShadow || m.userData.sombraAntesDoCorte !== undefined) return;
    if (caixa.setFromObject(m).max.y > corte + 0.002) { m.userData.sombraAntesDoCorte = true; m.castShadow = false; }
  });
}

function aplicarVisibilidade(modelo: THREE.Group | undefined, o: Visibilidade) {
  modelo?.traverse((n) => {
    if (n.userData.telhado) n.visible = !o.semTelhado;
    if (n.userData.andar === "acima") n.visible = o.andares === "edificio";
    if (n.userData.andar === "abaixo") n.visible = o.andares !== "andar";
    if (n.userData.teto) n.visible = o.andares === "edificio";
    if (n.userData.movel) n.visible = o.moveis;
    if (n.userData.estrutura) n.visible = o.verEstrutura;
    const m = n as THREE.Mesh;
    if (m.isMesh) {
      let p: THREE.Object3D | null = m.parent, vedacao = false;
      while (p) { if (p.userData.item) { vedacao = VEDACAO.has(p.userData.item); break; } p = p.parent; }
      if (vedacao) {
        if (o.verEstrutura && !m.userData.matOriginal) { m.userData.matOriginal = m.material; m.material = TRANSLUCIDO; m.castShadow = false; }
        else if (!o.verEstrutura && m.userData.matOriginal) { m.material = m.userData.matOriginal; m.userData.matOriginal = undefined; m.castShadow = true; }
      }
    }
  });
  // Chão translúcido para ver baldrame e estacas.
  modelo?.children.slice(0, 2).forEach((c) => {
    const mat = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
    mat.transparent = o.verEstrutura; mat.opacity = o.verEstrutura ? 0.35 : 1; mat.depthWrite = !o.verEstrutura; mat.needsUpdate = true;
  });
}

export function Vista3D({ geo, selecionado, destacados, reforma, aoSelecionar, compacto, andares, cotaAtual = 0, soleira = 0, vistaAndares: vistaControlada, aoMudarVistaAndares, sobreposto }: Props) {
  const caixaRef = useRef<HTMLDivElement>(null);
  const motor = useRef<{
    renderer: THREE.WebGLRenderer; cena: THREE.Scene; camera: THREE.PerspectiveCamera; controles: OrbitControls; sol: THREE.DirectionalLight;
    modelo?: THREE.Group; pedir: () => void; enquadrado: boolean;
  } | null>(null);
  const [apresentacao, setApresentacao] = useState(false);
  const [luzInterior, setLuzInterior] = useState(false);
  const [cortar, setCortar] = useState(false);
  const [semTelhado, setSemTelhado] = useState(false);
  const [vistaPropria, setVistaPropria] = useState<VistaAndares>("inferior");
  const vistaAndares = vistaControlada ?? vistaPropria;
  const setVistaAndares = (v: VistaAndares) => { setVistaPropria(v); aoMudarVistaAndares?.(v); };
  const [moveis, setMoveis] = useState(false);
  const [verEstrutura, setVerEstrutura] = useState(false);
  const [opcoes3d, setOpcoes3d] = useState(false);
  const [camera3d, setCamera3d] = useState("perspectiva");
  const visRef = useRef<Visibilidade>({ semTelhado: false, andares: "inferior", verEstrutura: false, moveis: false });
  const temTelhado = geo.elementos.some((e) => e.item === "telhado");
  const temEstrutura = geo.elementos.some((e) => e.item === "pilar" || e.item === "viga" || e.item === "baldrame");
  const temAcima = !!andares?.some((a) => a.cota > cotaAtual + 1e-6);
  const temAbaixo = !!andares?.some((a) => a.cota < cotaAtual - 1e-6);
  const temMoveis = [...geo.elementos].some((e) => e.item === "piso" || (e.item === "calcada" && /garagem/i.test(e.nome ?? "")));
  const [semWebgl] = useState(() => { try { const c = document.createElement("canvas"); return !(c.getContext("webgl2") || c.getContext("webgl")); } catch { return true; } });
  const selRef = useRef<{ sel: string | null; dest: string[] }>({ sel: selecionado, dest: destacados });
  // Etiqueta de medida da parede selecionada (comprimento · área), presa ao topo da parede na tela.
  const etiquetaRef = useRef<HTMLDivElement>(null);
  const alvoEtiqueta = useRef<THREE.Vector3 | null>(null);
  const [textoEtiqueta, setTextoEtiqueta] = useState("");
  const aoSelecionarRef = useRef(aoSelecionar);
  useEffect(() => { aoSelecionarRef.current = aoSelecionar; }, [aoSelecionar]);
  // Vistas fixas e giro: ângulo da câmera em volta da obra (0 = frente) e a volta automática em andamento.
  const [angulo, setAngulo] = useState(0);
  const [girando, setGirando] = useState(false);
  const giro = useRef(0);

  // Cena, câmera e controles (uma vez)
  useEffect(() => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, stencil: true }); } catch { return; }
    renderer.setPixelRatio(Math.min(2.5, Math.max(1.5, window.devicePixelRatio)));
    renderer.shadowMap.enabled = true;
    renderer.localClippingEnabled = true; // recorte das telhas nos espigões e na cumeeira
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    caixa.appendChild(renderer.domElement);
    renderer.domElement.className = "mc-3d-canvas";
    const escuro = document.documentElement.dataset.tema === "escuro";
    const cena = new THREE.Scene();
    cena.background = texturaDeFundo(escuro);
    cena.fog = new THREE.Fog(escuro ? 0x3a4044 : 0xf3f4f5, 70, 200);
    // Reflexos suaves de ambiente: porcelanato, vidro e metais ficam com aparência de material real.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const sala = new RoomEnvironment();
    const ambiente = pmrem.fromScene(sala, 0.04);
    cena.environment = ambiente.texture;
    sala.dispose();
    pmrem.dispose();
    cena.environmentIntensity = 0.26;
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    const controles = new OrbitControls(camera, renderer.domElement);
    controles.enableDamping = true;
    controles.dampingFactor = 0.09;
    controles.maxPolarAngle = Math.PI * 0.49;
    controles.minDistance = 1.5;
    controles.maxDistance = 250;
    controles.screenSpacePanning = true;
    // Botão esquerdo anda com a câmera (arrasta a vista), direito gira o cenário, rodinha aproxima no ponto do cursor.
    controles.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    controles.zoomToCursor = true;
    cena.add(new THREE.HemisphereLight(0xffffff, 0xb4b8bc, 0.85));
    const sol = new THREE.DirectionalLight(0xfff4e6, 2.7);
    sol.castShadow = true;
    const resolucaoSombra = Math.min(4096, renderer.capabilities.maxTextureSize);
    sol.shadow.mapSize.set(resolucaoSombra, resolucaoSombra);
    sol.shadow.bias = -0.0004;
    sol.shadow.normalBias = 0.03;
    sol.shadow.radius = 4;
    cena.add(sol, sol.target);

    let pedido = 0;
    const posicionarEtiqueta = () => {
      const d = etiquetaRef.current;
      if (!d) return;
      const alvo = alvoEtiqueta.current;
      if (!alvo) { d.style.visibility = "hidden"; return; }
      const v = alvo.clone().project(camera);
      const r = renderer.domElement;
      const atras = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      d.style.visibility = atras ? "hidden" : "visible";
      d.style.transform = `translate(${((v.x + 1) / 2) * r.clientWidth}px, ${((1 - v.y) / 2) * r.clientHeight}px) translate(-50%, -100%)`;
    };
    // Plano próximo da câmera acompanha a distância ao ponto olhado: a precisão de profundidade depende dele e,
    // fixo em 10 cm, de longe as camadas a milímetros (pintura, revestimento, pisos) piscavam.
    const ajustarProximo = () => {
      const perto = THREE.MathUtils.clamp(camera.position.distanceTo(controles.target) / 250, 0.05, 2);
      if (Math.abs(perto - camera.near) / camera.near > 0.15) { camera.near = perto; camera.updateProjectionMatrix(); }
    };
    const desenhar = () => { pedido = 0; const mudou = controles.update(); ajustarProximo(); renderer.render(cena, camera); posicionarEtiqueta(); if (mudou) pedir(); };
    const pedir = () => { if (!pedido) pedido = requestAnimationFrame(desenhar); };
    controles.addEventListener("change", pedir);
    const ajustar = () => {
      const r = caixa.getBoundingClientRect();
      renderer.setSize(r.width, r.height, false);
      camera.aspect = r.width / Math.max(1, r.height);
      camera.updateProjectionMatrix();
      pedir();
    };
    const ro = new ResizeObserver(ajustar);
    ro.observe(caixa);
    ajustar();

    // Clique sem arrastar seleciona a peça.
    let inicio: [number, number] | null = null;
    // Só o botão esquerdo seleciona: o direito é para girar.
    const apertar = (e: PointerEvent) => { inicio = e.button === 0 ? [e.clientX, e.clientY] : null; };
    const soltar = (e: PointerEvent) => {
      if (!inicio || Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 5) { inicio = null; return; }
      inicio = null;
      const r = renderer.domElement.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const alvo = motor.current?.modelo ? ray.intersectObject(motor.current.modelo, true).find((x) => x.object.userData.id) : undefined;
      aoSelecionarRef.current(alvo?.object.userData.id ?? null);
    };
    renderer.domElement.addEventListener("pointerdown", apertar);
    const semAutoRolagem = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };
    renderer.domElement.addEventListener("mousedown", semAutoRolagem);
    renderer.domElement.addEventListener("pointerup", soltar);
    motor.current = { renderer, cena, camera, controles, sol, pedir, enquadrado: false };
    return () => {
      ro.disconnect();
      cancelAnimationFrame(pedido);
      controles.dispose();
      renderer.domElement.removeEventListener("pointerdown", apertar);
      renderer.domElement.removeEventListener("mousedown", semAutoRolagem);
      renderer.domElement.removeEventListener("pointerup", soltar);
      ambiente.dispose();
      sol.shadow.map?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      motor.current = null;
    };
  }, []);

  // Modelo: remonta quando o desenho muda
  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    const t = setTimeout(() => {
      if (m.modelo) { m.cena.remove(m.modelo); m.modelo.traverse((n) => { const x = n as THREE.Mesh; if (x.isMesh && !x.userData.biblioteca) { x.geometry?.dispose(); } }); }
      const visivel = apresentacao ? { ...geo, elementos: geo.elementos.filter((e) => e.situacao !== "remover").map((e) => ({ ...e, situacao: "executar" as const })) } : geo;
      const corte = cortar ? ALTURA_DO_CORTE + soleira : null;
      const novo = montar(visivel, reforma && !apresentacao, cortar, () => { aplicarVisibilidade(m.modelo, visRef.current); sombrasDoCorte(m.modelo, corte); realcar(m.modelo, selRef.current); m.pedir(); }, andares, cotaAtual, soleira);
      m.modelo = novo;
      m.cena.add(novo);
      aplicarVisibilidade(novo, visRef.current);
      sombrasDoCorte(novo, corte);
      const { largura: L, profundidade: Pz } = geo.terreno;
      // Enquadra a obra (ou o terreno, se vazio) na primeira montagem.
      if (!m.enquadrado) {
        const bb = new THREE.Box3();
        novo.children.forEach((c, i) => { if (i > 3 && !c.userData.fundo) bb.expandByObject(c); });
        const soRuas = bb.isEmpty() ? caixaDasRuas(geo) : null;
        if (bb.isEmpty()) bb.copy(soRuas ?? new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(L, 0, Pz)));
        const c = bb.getCenter(new THREE.Vector3());
        // Rua: vista de 50° de cima, de frente para a rua mais longa, que corre na largura da tela.
        const eixo = geo.referencia?.ruas.length ? eixoDasRuas(geo) : new THREE.Vector3(0.75,0.98,1.15).normalize();
        const direita = new THREE.Vector3().crossVectors(m.camera.up,eixo).normalize();
        const cima = new THREE.Vector3().crossVectors(eixo,direita);
        const tangente = Math.tan(THREE.MathUtils.degToRad(m.camera.fov / 2));
        let distancia = 6;
        // Estudo de rua vazio: mede pelos cantos das pistas, não pelos cantos vazios da caixa (ruas em diagonal).
        const pontos = soRuas ? pontosDasRuas(geo) : [];
        if (pontos.length) {
          // Centro pelo que aparece na tela (não pelo meio da caixa): sem sobra de um lado e falta do outro.
          const us = pontos.map((q) => q.clone().sub(c).dot(direita)), vs = pontos.map((q) => q.clone().sub(c).dot(cima));
          // Desloca no chão: andar t na direção de "cima" projetada sobe |cima no chão| × t na tela.
          const noChao = new THREE.Vector3(cima.x, 0, cima.z), k = noChao.length() || 1;
          c.addScaledVector(direita, (Math.min(...us) + Math.max(...us)) / 2).addScaledVector(noChao.normalize(), (Math.min(...vs) + Math.max(...vs)) / 2 / k);
        }
        if (!pontos.length) for (const x of [bb.min.x,bb.max.x]) for (const y of [bb.min.y,bb.max.y]) for (const z of [bb.min.z,bb.max.z]) pontos.push(new THREE.Vector3(x, y, z));
        for (const q of pontos) {
          const offset = q.clone().sub(c);
          distancia = Math.max(distancia, offset.dot(eixo) + (soRuas ? 1.05 : 1.13) * Math.max(Math.abs(offset.dot(cima))/tangente, Math.abs(offset.dot(direita))/(tangente * m.camera.aspect)));
        }
        m.controles.target.copy(c);
        m.camera.position.copy(c).addScaledVector(eixo,distancia);
        // Área grande (rua importada do mapa): o alcance da câmera acompanha o enquadramento.
        m.camera.far = Math.max(600, distancia * 3); m.camera.near = Math.max(0.1, distancia / 1500); m.camera.updateProjectionMatrix();
        // O limite do zoom acompanha a área: numa rua de 400 m a câmera precisa se afastar mais que 250 m.
        m.controles.maxDistance = Math.max(250, distancia * 2.5);
        // A névoa do horizonte começa depois da obra: numa rua de centenas de metros ela não pode apagar a cena.
        if (m.cena.fog instanceof THREE.Fog) { m.cena.fog.near = Math.max(70, distancia * 1.1); m.cena.fog.far = Math.max(200, distancia * 3); }
        m.enquadrado = true;
      }
      const R = Math.max(L, Pz) * 0.75 + 10;
      m.sol.position.set(L / 2 + R * 0.6, R * 1.2, Pz / 2 + R * 0.4);
      m.sol.target.position.set(L / 2, 0, Pz / 2);
      const sc = m.sol.shadow.camera;
      sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = R * 4;
      sc.updateProjectionMatrix();
      realcar(novo, selRef.current);
      m.pedir();
    }, 60);
    return () => clearTimeout(t);
  }, [geo, reforma, cortar, apresentacao, andares, cotaAtual, soleira]);

  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    m.cena.environmentIntensity = luzInterior ? 0.75 : 0.26;
    m.renderer.toneMappingExposure = luzInterior ? 1.22 : 1.05;
    m.pedir();
  }, [luzInterior]);

  // Telhado oculto, andares de cima e estrutura: muda sem remontar a cena.
  useEffect(() => {
    visRef.current = { semTelhado, andares: vistaAndares, verEstrutura, moveis };
    const m = motor.current;
    aplicarVisibilidade(m?.modelo, visRef.current);
    m?.pedir();
  }, [semTelhado, vistaAndares, verEstrutura, moveis]);

  // Paredes baixas: corta tudo no plano da planta (1,50 m), inclusive portas e louças altas.
  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    m.renderer.clippingPlanes = cortar ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), ALTURA_DO_CORTE + soleira + 0.001)] : [];
    m.pedir();
  }, [cortar, soleira]);

  useEffect(() => { selRef.current = { sel: selecionado, dest: destacados }; realcar(motor.current?.modelo, selRef.current); motor.current?.pedir(); }, [selecionado, destacados]);
  useEffect(() => {
    // Espera o modelo remontar (a montagem roda logo depois da mudança do desenho).
    const t = setTimeout(() => {
      const el = selecionado ? geo.elementos.find((x) => x.id === selecionado) : undefined;
      const modelo = motor.current?.modelo;
      if (!el || (el.item !== "parede" && el.item !== "muro") || !modelo) { alvoEtiqueta.current = null; setTextoEtiqueta(""); motor.current?.pedir(); return; }
      const caixaSel = new THREE.Box3();
      modelo.traverse((n) => { if ((n as THREE.Mesh).isMesh && n.userData.id === el.id && n.visible) caixaSel.expandByObject(n); });
      if (caixaSel.isEmpty()) { alvoEtiqueta.current = null; setTextoEtiqueta(""); return; }
      const L = trechosDe(el).reduce((a, tr) => a + comprimentoTrecho(tr), 0);
      const H = alturaDe(el);
      const c = caixaSel.getCenter(new THREE.Vector3());
      alvoEtiqueta.current = new THREE.Vector3(c.x, caixaSel.max.y + 0.15, c.z);
      setTextoEtiqueta(`${L.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m · ${(L * H).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`);
      motor.current?.pedir();
    }, 260);
    return () => clearTimeout(t);
  }, [selecionado, geo, cortar, andares]);

  // A régua do giro acompanha a câmera, inclusive quando a pessoa gira com o mouse.
  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    const acompanhar = () => {
      const t = m.controles.target, c = m.camera.position;
      const a = Math.round(anguloDaCamera([c.x, c.y, c.z], [t.x, t.y, t.z]).angulo) % 360;
      setAngulo((v) => (v === a ? v : a));
    };
    m.controles.addEventListener("change", acompanhar);
    return () => { m.controles.removeEventListener("change", acompanhar); cancelAnimationFrame(giro.current); };
  }, []);

  /** Volume da obra que está visível (ou o terreno, se ainda não há nada desenhado). */
  const caixaDaObra = (): Caixa | null => {
    const m = motor.current;
    if (!m?.modelo) return null;
    const bb = new THREE.Box3();
    m.modelo.children.forEach((c, i) => { if (i > 3 && !c.userData.fundo && c.visible) bb.expandByObject(c); });
    if (bb.isEmpty()) bb.copy(caixaDasRuas(geo) ?? new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(geo.terreno.largura, 0, geo.terreno.profundidade)));
    return { min: [bb.min.x, bb.min.y, bb.min.z], max: [bb.max.x, bb.max.y, bb.max.z] };
  };
  const levarCamera = (e: Enquadramento) => {
    const m = motor.current;
    if (!m) return;
    m.controles.target.set(...e.alvo);
    m.camera.position.set(...e.posicao);
    m.camera.far = Math.max(600, e.distancia * 3); m.camera.near = Math.max(0.1, e.distancia / 1500); m.camera.updateProjectionMatrix();
    m.controles.maxDistance = Math.max(m.controles.maxDistance, e.distancia * 2.5);
    if (m.cena.fog instanceof THREE.Fog) { m.cena.fog.near = Math.max(70, e.distancia * 1.1); m.cena.fog.far = Math.max(200, e.distancia * 3); }
    m.enquadrado = true;
    m.pedir();
  };
  const pararGiro = () => { cancelAnimationFrame(giro.current); giro.current = 0; setGirando(false); };
  const irParaVista = (v: VistaFixa) => {
    const m = motor.current, c = caixaDaObra();
    if (!m || !c) return;
    pararGiro();
    levarCamera(vistaFixa(c, v, m.camera.fov, m.camera.aspect));
    setAngulo(ANGULO_DA_VISTA[v]);
  };
  /** Elevação do giro: a que a câmera já tem, dentro de uma faixa em que a obra continua legível. */
  const elevacaoDoGiro = () => {
    const m = motor.current;
    if (!m) return ELEVACAO_GIRO;
    const t = m.controles.target, c = m.camera.position;
    const e = anguloDaCamera([c.x, c.y, c.z], [t.x, t.y, t.z]).elevacao;
    return e > 60 ? ELEVACAO_GIRO : Math.max(8, e);
  };
  const girarPara = (graus: number, elevacao = elevacaoDoGiro(), distancia?: number) => {
    const m = motor.current, c = caixaDaObra();
    if (!m || !c) return;
    const d = distancia ?? distanciaDoGiro(c, elevacao, m.camera.fov, m.camera.aspect);
    levarCamera(enquadrar(c, graus, elevacao, m.camera.fov, m.camera.aspect, d));
    setAngulo(Math.round(normalizarAngulo(graus)) % 360);
  };
  /** Uma volta completa em torno da obra, parando no ângulo em que começou. */
  const darVolta = () => {
    const m = motor.current, c = caixaDaObra();
    if (!m || !c) return;
    if (girando) { pararGiro(); return; }
    const elevacao = elevacaoDoGiro();
    const distancia = distanciaDoGiro(c, elevacao, m.camera.fov, m.camera.aspect);
    const t = m.controles.target, p = m.camera.position;
    const de = anguloDaCamera([p.x, p.y, p.z], [t.x, t.y, t.z]).angulo;
    const duracao = 18000;
    let inicio = 0;
    setGirando(true);
    const passo = (agora: number) => {
      if (!inicio) inicio = agora;
      const f = Math.min(1, (agora - inicio) / duracao);
      girarPara(de + 360 * f, elevacao, distancia);
      if (f < 1) giro.current = requestAnimationFrame(passo);
      else { giro.current = 0; setGirando(false); }
    };
    giro.current = requestAnimationFrame(passo);
  };

  const vistaDeCima = () => {
    const m = motor.current;
    if (!m) return;
    pararGiro();
    const t = m.controles.target;
    const d = m.camera.position.distanceTo(t);
    m.camera.position.set(t.x, Math.max(d, 8), t.z + 0.01);
    m.pedir();
  };
  const perspectiva = () => {
    const m = motor.current;
    if (!m) return;
    pararGiro();
    m.enquadrado = false;
    const t = m.controles.target, d = Math.max(10, m.camera.position.distanceTo(t));
    m.camera.position.set(t.x + d * 0.5, d * 0.62, t.z + d * 0.75);
    m.pedir();
  };

  if (semWebgl) return <div className="mc-3d-carregando">Este aparelho não mostra 3D. A planta continua disponível.</div>;
  return (
    <div className="mc-3d" ref={caixaRef}>
      <div ref={etiquetaRef} className="mc-3d-etiqueta" aria-hidden={!textoEtiqueta} style={{ visibility: "hidden", display: textoEtiqueta ? undefined : "none" }}>{textoEtiqueta}</div>
      {opcoes3d && <div className="mc-3d-acoes mc-3d-opcoes" role="group" aria-label="Opções da vista 3D">
        {temTelhado && <button type="button" aria-pressed={semTelhado} className={semTelhado ? "ativo" : ""} onClick={() => setSemTelhado((v) => !v)} title="Esconde o telhado para ver o interior">Sem telhado</button>}
        {(temAcima || temAbaixo) && <span className="mc-3d-andares" role="group" aria-label="Andares visíveis">
          {([["andar", "Só este andar"], ["inferior", "Com o andar de baixo"], ["edificio", "Edifício completo"]] as const).filter(([v]) => v !== "inferior" || temAbaixo).map(([v, rotulo]) => (
            <button key={v} type="button" aria-pressed={vistaAndares === v} className={vistaAndares === v ? "ativo" : ""} onClick={() => setVistaAndares(v)}>{rotulo}</button>))}
        </span>}
        {temEstrutura && <button type="button" aria-pressed={verEstrutura} className={verEstrutura ? "ativo" : ""} onClick={() => setVerEstrutura((v) => !v)} title="Mostra pilares, vigas, baldrame e fundação; as paredes ficam transparentes">Estrutura</button>}
        {reforma && <button type="button" aria-pressed={apresentacao} className={apresentacao ? "ativo" : ""} onClick={() => setApresentacao((v) => !v)}>Vista final da reforma</button>}
        {temMoveis && <button type="button" aria-pressed={moveis} className={moveis ? "ativo" : ""} onClick={() => setMoveis((v) => !v)} title="Móveis e carro nas medidas reais, só para dar escala. Não entram no orçamento.">Móveis de referência</button>}
        <button type="button" aria-pressed={luzInterior} className={luzInterior ? "ativo" : ""} onClick={() => setLuzInterior((v) => !v)}>Luz de interior</button>
        <button type="button" aria-pressed={cortar} className={cortar ? "ativo" : ""} onClick={() => setCortar((v) => !v)} title="Mostra as paredes cortadas na altura da planta (1,50 m)">Paredes baixas</button>
        <label className="mc-3d-giro">
          <span>Giro <output className="num">{angulo}°</output></span>
          <input type="range" min={0} max={360} step={5} value={angulo} aria-label="Girar a vista em volta da obra, em graus"
            onChange={(e) => { pararGiro(); girarPara(Number(e.target.value)); }} />
        </label>
      </div>}
      <div className="mc-3d-camera" role="group" aria-label="Câmera 3D">
        <span className="mc-3d-camera-rotulo"><Box aria-hidden="true" /> Câmera 3D</span>
        <select aria-label="Posição da câmera" value={girando ? "girar" : camera3d} onChange={(e) => {
          const v = e.target.value; setCamera3d(v);
          if (v === "perspectiva") { pararGiro(); perspectiva(); }
          else if (v === "cima") { pararGiro(); vistaDeCima(); }
          else if (v === "girar") darVolta();
          else { pararGiro(); irParaVista(v as "frente" | "fundos" | "esquerda" | "direita"); }
        }}>
          <option value="perspectiva">Perspectiva</option><option value="cima">De cima</option>
          {(["frente", "fundos", "esquerda", "direita"] as const).map((v) => <option key={v} value={v}>{ROTULO_DA_VISTA[v]}</option>)}
          <option value="girar">Girar 360°</option>
        </select>
        <button type="button" className={opcoes3d ? "ativo" : ""} aria-expanded={opcoes3d} onClick={() => setOpcoes3d((v) => !v)} title="Telhado, andares, estrutura, móveis, luz e giro"><SlidersHorizontal aria-hidden="true" /><span className="so-leitor">Opções da vista</span></button>
      </div>
      {!compacto && <p className="mc-3d-dica">Botão esquerdo move a vista, direito gira, rodinha aproxima. Clique numa peça para ver o serviço, a quantidade e o custo.</p>}
      {sobreposto}
    </div>
  );
}
