"use client";

/**
 * Vista 3D do mesmo desenho da planta: paredes levantadas com os vãos, pisos, calçadas e redes,
 * e as peças da biblioteca 3D do CiviObras (portas, janelas, portões, louças e caixas).
 * Clique numa peça para selecioná-la; o painel lateral mostra medidas e serviços como na planta.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { amostrarPercurso, arcoDoTrecho, comprimentoTrecho, maisProximo, pontoNaPosicao, type Ponto, type Trecho } from "@/servicos/planta/geometria";
import { ALTURA_DO_CORTE, alturaDe, espessuraDe, linhaDaFace, pontasLigadas } from "@/servicos/planta/desenho";
import { geometriaDoTelhado } from "@/servicos/planta/telhado";
import { geometriaDoPavimento, pavimentosDe, propsDe, TERREO, trechosDe, vaosDe, type Elemento, type Geometria } from "@/servicos/planta/quantitativos";
import { itemDoCatalogo } from "@/servicos/planta/catalogo";

type Props = { geo: Geometria; selecionado: string | null; destacados: string[]; reforma: boolean; aoSelecionar: (id: string | null) => void; compacto?: boolean };

// ------------------------------------------------------------------ biblioteca 3D
/** Peça da biblioteca para cada item, com a medida nominal que o modelo representa (para escalar à medida desenhada). */
/**
 * folga: quanto o marco/batente passa da medida nominal da folha, de cada lado e no topo.
 * O vão na parede é aberto com essa folga, para o batente caber justo, sem fresta nem parede por cima.
 * prof: profundidade do batente no modelo; é esticado até a espessura da parede (guarnições assentam nas faces).
 */
const MODELOS: Record<string, { codigo: string; largura: number; altura: number; folga?: [number, number]; prof?: number }> = {
  "porta:abrir": { codigo: "ESQ-PMD-002", largura: 0.8, altura: 2.1, folga: [0.035, 0.035], prof: 0.14 },
  "porta:correr": { codigo: "ESQ-PAL-002", largura: 1.6, altura: 2.1, folga: [0.04, 0.04] },
  "janela:correr": { codigo: "ESQ-JAN-001", largura: 1.2, altura: 1.0 },
  "janela:maximar": { codigo: "ESQ-JAN-002", largura: 0.6, altura: 0.6 },
  "janela:basculante": { codigo: "ESQ-JAN-003", largura: 0.6, altura: 0.4 },
  "janela:abrir": { codigo: "ESQ-JAN-004", largura: 1.0, altura: 1.0 },
  "portao:abrir": { codigo: "ESQ-PFE-002", largura: 3.0, altura: 1.97 },
  "portao:correr": { codigo: "ESQ-PFE-004", largura: 2.5, altura: 2.2 },
  bacia: { codigo: "HID-LOU-001", largura: 0, altura: 0 },
  lavatorio: { codigo: "HID-LOU-003", largura: 0, altura: 0 },
  caixa: { codigo: "HID-CXS-005", largura: 0, altura: 0 },
};

function modeloDoVao(el: Elemento) {
  const p = propsDe(el);
  return MODELOS[`${el.item}:${String(p.abertura ?? (el.item === "janela" ? "correr" : "abrir"))}`];
}

/** Vãos da parede como abertos na obra (vão bruto = folha + batente). */
function vaos3D(geo: Geometria, id: string) {
  return vaosDe(geo, id).map((v) => {
    const [lat, topo] = modeloDoVao(v.el)?.folga ?? [0, 0];
    return { ...v, largura: v.largura + 2 * lat, altura: v.altura + topo };
  });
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
    p = carregador.loadAsync(`/biblioteca-3d/modelos/${codigo}.glb`);
    p.catch(() => cache.delete(codigo));
    cache.set(codigo, p);
  }
  return p;
}

const texturas = new Map<string, THREE.Texture>();
function textura(nome: string, repetir = 1) {
  const chave = `${nome}:${repetir}`;
  let t = texturas.get(chave);
  if (!t) {
    t = new THREE.TextureLoader().load(`/biblioteca-3d/terreno/${nome}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repetir, repetir);
    if (nome.endsWith("_cor")) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    texturas.set(chave, t);
  }
  return t;
}

/** Piso cerâmico desenhado na hora: placas com rejunte, na medida real (1 repetição = 1 placa). */
const pisos = new Map<string, THREE.CanvasTexture>();
function texturaDePiso(tipo: "ceramico" | "porcelanato" | "azulejo") {
  let t = pisos.get(tipo);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const base = tipo === "porcelanato" ? [226, 222, 214] : tipo === "azulejo" ? [232, 240, 238] : [214, 196, 168];
  g.fillStyle = `rgb(${base.join(",")})`;
  g.fillRect(0, 0, 256, 256);
  // Leve variação de tom, como peças de lotes diferentes.
  for (let i = 0; i < 900; i++) {
    const v = (Math.random() - 0.5) * 14;
    g.fillStyle = `rgba(${base.map((x) => Math.round(x + v)).join(",")},0.35)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 10, 3 + Math.random() * 10);
  }
  g.strokeStyle = tipo === "porcelanato" ? "rgba(150,146,138,0.9)" : "rgba(140,128,110,0.9)";
  g.lineWidth = tipo === "porcelanato" ? 2 : 4;
  g.strokeRect(0, 0, 256, 256);
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  pisos.set(tipo, t);
  return t;
}

/** Gramado desenhado na hora: tufos em vários tons, 1 repetição = 2 m. */
let gramado: THREE.CanvasTexture | null = null;
function texturaDeGrama() {
  if (gramado) return gramado;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#7fa45f";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    const tom = [[110, 152, 78], [134, 170, 96], [96, 138, 66], [148, 180, 110]][i % 4];
    g.fillStyle = `rgba(${tom.join(",")},0.35)`;
    g.beginPath(); g.arc(Math.random() * 512, Math.random() * 512, 12 + Math.random() * 40, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, v = Math.random();
    g.strokeStyle = v > 0.5 ? "rgba(160,196,118,0.55)" : "rgba(70,110,50,0.45)";
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 4); g.stroke();
  }
  gramado = new THREE.CanvasTexture(c);
  gramado.wrapS = gramado.wrapT = THREE.RepeatWrapping;
  gramado.colorSpace = THREE.SRGBColorSpace;
  gramado.anisotropy = 8;
  return gramado;
}
function materialDeGrama(largura: number, profundidade: number) {
  const map = texturaDeGrama().clone();
  map.repeat.set(largura / 2, profundidade / 2);
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, roughness: 1, color: 0xc4cdb4 });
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

/** Reboco pintado: grão fino e manchas leves, 1 repetição = 1,5 m. */
let reboco: THREE.CanvasTexture | null = null;
function texturaDeReboco() {
  if (reboco) return reboco;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f1ede6"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = 225 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.5)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
  }
  reboco = new THREE.CanvasTexture(c);
  reboco.wrapS = reboco.wrapT = THREE.RepeatWrapping;
  reboco.colorSpace = THREE.SRGBColorSpace;
  reboco.anisotropy = 8;
  return reboco;
}

// ------------------------------------------------------------------ montagem
const P = (p: Ponto, y = 0) => new THREE.Vector3(p[0], y, p[1]);

/** Topo da parede cortada: mesmo preenchimento escuro da planta (NBR 6492). */
const TOPO_CORTADO = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.9 });
const RODAPE = new THREE.MeshStandardMaterial({ color: 0xcfc7ba, roughness: 0.55 });

// Texturas repetíveis em escala métrica. A altura das fiadas é independente do comprimento da parede.
function superficieMineral(tipo: string) {
  const largura = 512;
  const tela = document.createElement("canvas");
  const relevo = document.createElement("canvas");
  tela.width = tela.height = relevo.width = relevo.height = largura;
  const cor = tela.getContext("2d")!;
  const altura = relevo.getContext("2d")!;
  const pixels = cor.createImageData(largura, largura);
  const alturas = altura.createImageData(largura, largura);
  const junta = !["cimento", "granito"].includes(tipo);
  const fiadas = tipo === "tijolo" ? 12 : 5;
  const colunas = tipo === "concreto" ? 2 : 4;
  const paleta = tipo === "granito" ? [144, 140, 135] : tipo === "intertravado" ? [155, 138, 122] : tipo === "tijolo" ? [163, 84, 55] : tipo === "ceramico" ? [188, 102, 62] : [158, 155, 146];
  let estado = 94273;
  for (let y = 0; y < largura; y++) {
    const fy = y / largura * fiadas, linha = Math.floor(fy);
    for (let x = 0; x < largura; x++) {
      estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
      const ruido = estado / 4294967296;
      const fx = x / largura * colunas + (linha % 2) / 2;
      const bx = fx % 1, by = fy % 1;
      const borda = Math.min(Math.min(bx, 1 - bx) / colunas, Math.min(by, 1 - by) / fiadas);
      const face = junta ? Math.min(1, Math.max(0, (borda - 0.003 + ruido * 0.0015) * 330)) : 1;
      const tom = junta ? 10 * Math.sin(linha * 31 + (Math.floor(fx) % colunas) * 13) : 0;
      const i = (y * largura + x) * 4;
      for (let canal = 0; canal < 3; canal++) {
        pixels.data[i + canal] = (paleta[canal] + tom) * face + [153, 147, 133][canal] * (1 - face) + (ruido - 0.5) * (tipo === "granito" ? 105 : 31);
        alturas.data[i + canal] = 60 + face * 140 + (ruido - 0.5) * 38;
      }
      pixels.data[i + 3] = alturas.data[i + 3] = 255;
    }
  }
  cor.putImageData(pixels, 0, 0);
  altura.putImageData(alturas, 0, 0);
  const map = new THREE.CanvasTexture(tela), bumpMap = new THREE.CanvasTexture(relevo);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bumpMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
  }
  return { map, bumpMap };
}
const minerais = new Map<string, ReturnType<typeof superficieMineral>>();
function materialMineral(tipo: string) {
  let mapas = minerais.get(tipo);
  if (!mapas) { mapas = superficieMineral(tipo); minerais.set(tipo, mapas); }
  return new THREE.MeshStandardMaterial({ ...mapas, roughness: 0.92, bumpScale: tipo === "cimento" ? 0.0015 : 0.006 });
}

function materialParede(el: Elemento, reforma: boolean) {
  if (el.situacao === "remover") return new THREE.MeshStandardMaterial({ color: 0xe0b23a, transparent: true, opacity: 0.35, roughness: 0.9 });
  if (el.situacao === "existente") return new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.95 });
  if (reforma) return new THREE.MeshStandardMaterial({ color: el.situacao === "substituir" ? 0xf1cfa5 : 0xf2dcd6, roughness: 0.9 });
  const map = texturaDeReboco().clone();
  map.repeat.set(1 / 1.5, 1 / 1.5); map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, color: el.item === "muro" ? 0xe3ddd2 : 0xffffff, roughness: 0.93, normalMap: textura("concreto_normal", 0.35), normalScale: new THREE.Vector2(0.18, 0.18) });
}

function caixa(comp: number, alt: number, esp: number, mat: THREE.Material | THREE.Material[], a: THREE.Vector3, b: THREE.Vector3, base: number, id: string, inicio = 0) {
  const g = new THREE.BoxGeometry(comp, alt, esp);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    uv.setXY(i, uv.getX(i) * (face < 2 ? esp : comp) + (face < 2 ? 0 : inicio),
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
function parede(geo: Geometria, el: Elemento, ligadas: [boolean, boolean], reforma: boolean, cortar: boolean) {
  const grupo = new THREE.Group();
  const ts = trechosDe(el);
  const esp = espessuraDe(el);
  const H = cortar ? Math.min(alturaDe(el), ALTURA_DO_CORTE) : alturaDe(el);
  const corpo = materialParede(el, reforma);
  // Faces da caixa: +x, -x, topo, base, +z, -z. Com as paredes baixas, o topo mostra o corte.
  const p = propsDe(el);
  const mineral = !reforma && el.situacao !== "remover" && (el.item === "muro" || (el.item === "parede" && p.material === "bloco"));
  const nucleo = mineral ? materialMineral(el.item === "parede" ? "ceramico" : String(p.material ?? "ceramico")) : corpo;
  const faces = String(p.revestir ?? "2");
  const mat = [nucleo, nucleo, cortar ? TOPO_CORTADO : nucleo, nucleo, faces === "0" ? nucleo : corpo, faces === "2" ? corpo : nucleo];
  const comRodape = el.item === "parede" && el.situacao !== "remover";
  const vaos = el.situacao === "remover" ? [] : vaos3D(geo, el.id);
  let s = 0;
  ts.forEach((t, iT) => {
    const L = comprimentoTrecho(t);
    const arco = arcoDoTrecho(t);
    const n = arco ? Math.max(4, Math.ceil(L / 0.2)) : 1;
    for (let i = 0; i < n; i++) {
      let s0 = s + (L * i) / n, s1 = s + (L * (i + 1)) / n;
      const ext0 = iT === 0 && i === 0 && !el.fechado && ligadas[0] ? esp / 2 : 0;
      const ext1 = iT === ts.length - 1 && i === n - 1 && !el.fechado && ligadas[1] ? esp / 2 : 0;
      s0 -= ext0; s1 += ext1;
      const cortes = [s0, s1, ...vaos.flatMap((v) => [v.posicao - v.largura / 2, v.posicao + v.largura / 2]).filter((x) => x > s0 && x < s1)].sort((a, b) => a - b);
      for (let j = 0; j < cortes.length - 1; j++) {
        const a = cortes[j], b = cortes[j + 1];
        if (b - a < 0.002) continue;
        const pa = pontoEm(ts, a), pb = pontoEm(ts, b);
        const meio = (a + b) / 2;
        const vao = vaos.find((v) => meio > v.posicao - v.largura / 2 && meio < v.posicao + v.largura / 2);
        const comp = Math.hypot(pb.x - pa.x, pb.z - pa.z) + (arco ? 0.004 : 0);
        const porta = vao && vao.base <= 0.001;
        if (comRodape && !porta) grupo.add(caixa(comp, 0.07, esp + 0.02, RODAPE, pa, pb, 0, el.id));
        if (!vao) grupo.add(caixa(comp, H, esp, mat, pa, pb, 0, el.id, a));
        else {
          if (vao.base > 0.001) grupo.add(caixa(comp, Math.min(vao.base, H), esp, mat, pa, pb, 0, el.id, a));
          const topo = vao.base + vao.altura;
          if (topo < H - 0.001) grupo.add(caixa(comp, H - topo, esp, mat, pa, pb, topo, el.id, a));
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
  return new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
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

function faixaAoLongo(pts: Ponto[], largura: number, y: number, mat: THREE.Material, id: string) {
  const g = new THREE.Group();
  for (let i = 0; i < pts.length - 1; i++) {
    const a = P(pts[i]), b = P(pts[i + 1]);
    const L = a.distanceTo(b);
    if (L < 1e-4) continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.02, largura), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(-(b.z - a.z), b.x - a.x);
    m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    m.receiveShadow = true;
    m.userData.id = id;
    g.add(m);
  }
  return g;
}

function tuboAoLongo(pts: Ponto[], raio: number, y: number, mat: THREE.Material, id: string) {
  const curva = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < pts.length - 1; i++) curva.add(new THREE.LineCurve3(P(pts[i], y), P(pts[i + 1], y)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(8, pts.length * 2), raio, 20, false), mat);
  m.castShadow = true; m.receiveShadow = true;
  m.userData.id = id;
  return m;
}

/** Coloca a peça da biblioteca: centrada, apoiada na base e escalada para a medida desenhada. */
function esquadriaPorMaterial(item: string, material: unknown, abertura: string, largura: number, altura: number, esp: number, id: string) {
  const madeira = item === "janela" && material === "madeira";
  const metal = (item === "porta" || item === "portao") && material === "aluminio";
  if (!madeira && !metal) return null;

  const grupo = new THREE.Group();
  const perfil = new THREE.MeshStandardMaterial(madeira
    ? { color: 0x80543a, roughness: 0.69 }
    : { color: 0xc7ccce, metalness: 0.78, roughness: 0.34 });
  const secao = madeira ? 0.065 : 0.045;
  const prof = Math.min(esp, madeira ? 0.09 : 0.065);
  function peca(w: number, h: number, d: number, x: number, y: number, z: number, mat = perfil) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.userData.id = id;
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = true;
    grupo.add(mesh);
  }
  const meio = altura / 2;
  for (const lado of [-1, 1]) peca(secao, altura, prof, lado * (largura - secao) / 2, meio, 0);
  peca(largura, secao, prof, 0, altura - secao / 2, 0);
  if (item !== "porta") peca(largura, secao, prof, 0, secao / 2, 0);
  if (madeira) {
    const vidro = new THREE.MeshPhysicalMaterial({ color: 0xb8d8dc, transparent: true, opacity: 0.40, roughness: 0.13, metalness: 0.18 });
    const n = abertura === "correr" ? 2 : 1;
    const vao = (largura - 2 * secao) / n;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * vao;
      const z = n === 2 ? (i - 0.5) * prof / 2 : 0;
      peca(vao, altura - 2 * secao, 0.007, x, meio, z, vidro);
      peca(secao * 0.6, altura - secao, prof / 2, x + vao / 2 - secao * 0.3, meio, z);
      peca(vao, secao * 0.6, prof / 2, x, meio, z);
    }
  } else {
    const vao = Math.max(0.02, largura - 2 * secao);
    const n = Math.max(1, Math.ceil(vao / (item === "portao" ? 0.12 : 0.075)));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * vao;
      const fechada = item === "porta";
      peca(vao / n - (fechada ? 0.002 : 0.025), altura - 2 * secao, prof / 2, x, meio, 0);
    }
    peca(vao, secao, prof, 0, item === "portao" ? meio : secao / 2, 0);
    peca(0.024, 0.16, 0.035, largura / 2 - 2 * secao, meio, prof / 2);
  }
  return grupo;
}

function acabamentoDoModelo(o: THREE.Object3D, item: string, escolha: unknown) {
  const metal = escolha === "aluminio" && (item === "porta" || item === "portao") || escolha === "inox" && item === "lavatorio";
  const madeira = escolha === "madeira" && item === "janela";
  if (!metal && !madeira) return;
  const acabamento = new THREE.MeshStandardMaterial(madeira
    ? { color: 0x855738, roughness: 0.62 }
    : { color: escolha === "inox" ? 0xbfc4c7 : 0xc1c4c4, metalness: 0.88, roughness: escolha === "inox" ? 0.25 : 0.38 });
  o.traverse((no) => {
    if (!(no instanceof THREE.Mesh)) return;
    const trocar = (mat: THREE.Material) => {
      const nome = (no.name + " " + mat.name).toLowerCase();
      if (mat.transparent || /vidro|glass|torneira|faucet|dobradi|handle|puxador|borracha|rubber|chrome/.test(nome)) return mat;
      return acabamento;
    };
    no.material = Array.isArray(no.material) ? no.material.map(trocar) : trocar(no.material);
  });
}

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

const GRANITO = new THREE.MeshStandardMaterial({ color: 0x5d5f61, roughness: 0.25 });

/** Peitoril de granito sob a janela, 3 cm além do vão nas laterais e 2,5 cm além das faces da parede. */
function peitoril(w: number, esp: number, id: string) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.02, esp + 0.05), GRANITO);
  m.position.set(0, -0.01, 0); m.castShadow = true; m.receiveShadow = true; m.userData.id = id;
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
  m.castShadow = true; m.receiveShadow = true; m.userData.id = id;
  return m;
}

const TESTEIRA = new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.7 });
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
};
const LIMITE_DE_PECAS = 9000;

/** Peça da biblioteca normalizada: comprimento em x, largura em z, apoiada em y = 0 e centrada. */
type Peca = { geometria: THREE.BufferGeometry; material: THREE.Material; c: number; l: number; h: number };
const pecas = new Map<string, Promise<Peca>>();
function peca(codigo: string): Promise<Peca> {
  let p = pecas.get(codigo);
  if (!p) {
    p = carregar(codigo).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      let malha: THREE.Mesh | null = null;
      gltf.scene.traverse((n) => { if (!malha && (n as THREE.Mesh).isMesh) malha = n as THREE.Mesh; });
      if (!malha) throw new Error(codigo);
      const m = malha as THREE.Mesh;
      const geometria = m.geometry.clone().applyMatrix4(m.matrixWorld);
      geometria.computeBoundingBox();
      let t = geometria.boundingBox!.getSize(new THREE.Vector3());
      if (t.z > t.x) { geometria.rotateY(Math.PI / 2); geometria.computeBoundingBox(); t = geometria.boundingBox!.getSize(new THREE.Vector3()); }
      const bb = geometria.boundingBox!;
      geometria.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      geometria.computeBoundingBox();
      geometria.computeBoundingSphere();
      return { geometria, material: Array.isArray(m.material) ? m.material[0] : m.material, c: t.x, l: t.z, h: t.y };
    });
    p.catch(() => pecas.delete(codigo));
    pecas.set(codigo, p);
  }
  return p;
}

/** Base ortonormal (x ao longo da peça, y "para cima" da peça) já posicionada. */
function matrizDaPeca(origem: THREE.Vector3, eixoX: THREE.Vector3, cima: THREE.Vector3, escalaX = 1) {
  const x = eixoX.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, cima).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new THREE.Matrix4().makeBasis(x.multiplyScalar(escalaX), y, z).setPosition(origem);
}

function instancias(pc: Peca, matrizes: THREE.Matrix4[], id: string, planos?: THREE.Plane[], cor?: number) {
  let material = pc.material;
  if (cor != null) { const m = pc.material.clone() as THREE.MeshStandardMaterial; m.map = null; m.color = new THREE.Color(cor); material = m; }
  if (planos?.length) { material = material.clone(); material.clippingPlanes = planos; material.clipShadows = true; }
  const im = new THREE.InstancedMesh(pc.geometria, material, matrizes.length);
  matrizes.forEach((m, k) => im.setMatrixAt(k, m));
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  im.castShadow = true; im.receiveShadow = true;
  im.userData = { id, telhado: true, biblioteca: true };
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
    const L = Math.hypot(nx, nz); nx /= L; nz /= L;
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
  const tx = texturaDeTelha(tipo);
  const mat = new THREE.MeshStandardMaterial({ map: tx.map, roughness: tipo === "metalica" ? 0.45 : 0.85, metalness: tipo === "metalica" ? 0.35 : 0, side: THREE.DoubleSide });
  const { L, V, i, fator, beiral: bei, beiralAltura: hb, topo } = t;
  const P = (s: number, v: number): Ponto => (t.aoLongoDeX ? [t.x0 + s, t.y0 + v] : [t.x0 + v, t.y0 + s]);
  const V3 = (s: number, v: number, h: number) => { const q = P(s, v); return new THREE.Vector3(q[0], h, q[1]); };
  const dirS = P(1, 0), o0 = P(0, 0);
  const uS: Ponto = [dirS[0] - o0[0], dirS[1] - o0[1]];
  const uV: Ponto = [uS[1], uS[0]];
  const neg = (q: Ponto): Ponto => [-q[0], -q[1]];
  const esp = 0.15;
  const comParedes = p.ajuste !== "livre";
  const parede = materialParede({ id: "", item: "parede", situacao: "executar" } as Elemento, false);
  const planosAgua: THREE.Mesh[] = [];
  const addAgua = (m: THREE.Mesh) => { planosAgua.push(m); g.add(m); };
  const testeira = (a: THREE.Vector3, b: THREE.Vector3) => g.add(pecaEntre(a.clone().add(new THREE.Vector3(0, -0.09, 0)), b.clone().add(new THREE.Vector3(0, -0.09, 0)), 0.025, 0.2, TESTEIRA, el.id));
  const aguas: Agua[] = [];
  const cumeeiras: [THREE.Vector3, THREE.Vector3][] = [];
  const espigoes: [THREE.Vector3, THREE.Vector3][] = [];
  const beirais: [THREE.Vector3, THREE.Vector3, Ponto][] = []; // pontas do beiral e direção para fora
  if (t.forma === "duas") {
    addAgua(agua([P(0, 0), P(L, 0), P(L, V / 2), P(0, V / 2)], [hb, hb, topo, topo], [P(0, 0), P(L, 0)], fator, mat, tx.tw, tx.th, el.id));
    addAgua(agua([P(0, V), P(0, V / 2), P(L, V / 2), P(L, V)], [hb, topo, topo, hb], [P(0, V), P(L, V)], fator, mat, tx.tw, tx.th, el.id));
    aguas.push({ pts: [P(0, 0), P(L, 0), P(L, V / 2), P(0, V / 2)], o: P(0, 0), u: uS, w: uV, recortar: [false, true, true, true] });
    aguas.push({ pts: [P(0, V), P(L, V), P(L, V / 2), P(0, V / 2)], o: P(0, V), u: uS, w: neg(uV), recortar: [false, true, true, true] });
    cumeeiras.push([V3(0, V / 2, topo), V3(L, V / 2, topo)]);
    beirais.push([V3(0, 0, hb), V3(L, 0, hb), neg(uV)], [V3(0, V, hb), V3(L, V, hb), uV]);
    testeira(V3(0, 0, hb), V3(L, 0, hb)); testeira(V3(0, V, hb), V3(L, V, hb));
    // Testeiras das empenas, do beiral à cumeeira.
    for (const s of [0, L]) { testeira(V3(s, 0, hb), V3(s, V / 2, topo)); testeira(V3(s, V, hb), V3(s, V / 2, topo)); }
    if (comParedes) for (const sg of [bei + esp / 2, L - bei - esp / 2]) {
      g.add(oitao([V3(sg, bei, t.base), V3(sg, V - bei, t.base), V3(sg, V / 2, topo - 0.02)], esp, parede, el.id));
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
    addAgua(agua([P(0, 0), P(L, 0), P(L, V), P(0, V)], [hb, hb, topo, topo], [P(0, 0), P(L, 0)], fator, mat, tx.tw, tx.th, el.id));
    aguas.push({ pts: [P(0, 0), P(L, 0), P(L, V), P(0, V)], o: P(0, 0), u: uS, w: uV, recortar: [false, true, true, true] });
    beirais.push([V3(0, 0, hb), V3(L, 0, hb), neg(uV)]);
    testeira(V3(0, 0, hb), V3(L, 0, hb)); testeira(V3(0, V, topo), V3(L, V, topo));
    for (const s of [0, L]) testeira(V3(s, 0, hb), V3(s, V, topo));
    // Lado alto: a parede sobe até a água; nas laterais, oitões triangulares.
    const alto = t.base + i * (V - 2 * bei);
    if (comParedes) {
      for (const sg of [bei + esp / 2, L - bei - esp / 2]) g.add(oitao([V3(sg, bei, t.base), V3(sg, V - bei, t.base), V3(sg, V - bei, alto - 0.02)], esp, parede, el.id));
      if (alto - t.base > 0.02) g.add(caixa(L - 2 * bei, alto - t.base - 0.02, esp, parede, V3(bei, V - bei - esp / 2, 0), V3(L - bei, V - bei - esp / 2, 0), t.base, el.id));
    }
  }

  // Peças da biblioteca: telhas, cumeeira, espigões e, se houver, calhas e condutores.
  const pedidos: Promise<unknown>[] = [];
  const pronto = new THREE.Group();
  pedidos.push(peca(ref.telha).then((pc) => {
    const lotes = aguas.map((a) => telhasNaAgua(a, hb, i, fator, pc, ref));
    if (lotes.some((x) => !x)) return;
    for (const l of lotes) if (l && l.matrizes.length) pronto.add(instancias(pc, l.matrizes, el.id, l.planos));
    // Com as telhas no lugar, o plano da água vira o forro visto por baixo do beiral.
    for (const m of planosAgua) { m.material = FORRO; m.userData.original = undefined; m.position.y -= 0.005; }
  }));
  const cima = new THREE.Vector3(0, 1, 0);
  if (cumeeiras.length) pedidos.push(peca(ref.cumeeira).then((pc) => {
    const ms = cumeeiras.flatMap(([a, b]) => fila(pc, a, b, cima, ref.sobreposicao, -Math.min(pc.h * 0.35, i * pc.l * 0.3)));
    pronto.add(instancias(pc, ms, el.id, undefined, ref.corCumeeira));
  }));
  if (espigoes.length) pedidos.push(peca(ref.espigao).then((pc) => {
    const ms = espigoes.flatMap(([a, b]) => {
      const dir = new THREE.Vector3().subVectors(b, a).normalize();
      const lado = new THREE.Vector3().crossVectors(dir, cima).normalize();
      const up = new THREE.Vector3().crossVectors(lado, dir).normalize();
      return fila(pc, a, b, up, ref.sobreposicao, 0.01);
    });
    pronto.add(instancias(pc, ms, el.id, undefined, ref.corCumeeira));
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
  Promise.allSettled(pedidos).then(() => {
    pronto.traverse((n) => { n.userData.telhado = true; });
    g.add(pronto);
    aoCarregar();
  });
  g.traverse((n) => { n.userData.telhado = true; });
  return g;
}

let texturaDeck: THREE.CanvasTexture | undefined;
function madeiraDoDeck(wpc: boolean) {
  if (!texturaDeck) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    for (let y = 0; y < 256; y++) {
      const junta = y % 32 < 2;
      const tabua = Math.floor(y / 32);
      for (let x = 0; x < 256; x++) {
        const veio = 10 * Math.sin(y * 1.5 + Math.sin(x * 0.04) * 2.1) + 5 * Math.sin(y * 3.12 + x * 0.13);
        const luz = junta ? 60 : 174 + (tabua % 3) * 10 + veio;
        ctx.fillStyle = `rgb(${luz},${luz},${luz})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    texturaDeck = new THREE.CanvasTexture(canvas);
    texturaDeck.colorSpace = THREE.SRGBColorSpace;
    texturaDeck.wrapS = texturaDeck.wrapT = THREE.RepeatWrapping;
  }
  return new THREE.MeshStandardMaterial({ map: texturaDeck, color: wpc ? 0x8f8176 : 0xc99872, roughness: wpc ? 0.71 : 0.86 });
}

function montar(geo: Geometria, reforma: boolean, cortar: boolean, aoCarregar: () => void, terreno = true): THREE.Group {
  if (geo.pavimentos?.length) {
    const raiz = montar(geometriaDoPavimento(geo, TERREO.id), reforma, cortar, aoCarregar);
    const terreo = pavimentosDe(geo).find((p) => p.id === TERREO.id) ?? TERREO;
    for (const filho of raiz.children.slice(4)) filho.position.y += terreo.cota;
    for (const piso of pavimentosDe(geo)) {
      if (piso.id === TERREO.id) continue;
      const grupo = montar(geometriaDoPavimento(geo, piso.id), reforma, cortar, aoCarregar, false);
      grupo.position.y = piso.cota;
      raiz.add(grupo);
    }
    return raiz;
  }
  const raiz = new THREE.Group();
  const { largura: TL, profundidade: TP } = geo.terreno;
  const piscinas = geo.elementos.filter((el) => el.item === "piscina" && el.situacao !== "remover");
  if (terreno) {
  // Chão de estúdio: entorno claro, lote um tom abaixo com malha de 1 m e divisa em traço fino.
  const contorno = (x: number, y: number, w: number, h: number) => [
    new THREE.Vector2(x, y), new THREE.Vector2(x + w, y), new THREE.Vector2(x + w, y + h), new THREE.Vector2(x, y + h),
  ];
  const solo = (forma: THREE.Shape, cor: number, altura: number) => {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(forma), new THREE.MeshStandardMaterial({ color: cor, roughness: 1, side: THREE.DoubleSide }));
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = altura;
    mesh.receiveShadow = true;
    return mesh;
  };
  const externo = new THREE.Shape(contorno(-160, -160, TL + 320, TP + 320));
  externo.holes.push(new THREE.Path(contorno(0, 0, TL, TP).reverse()));
  const areaLote = new THREE.Shape(contorno(0, 0, TL, TP));
  for (const el of piscinas) {
    const f = forma(el);
    if (f && f.getPoints().every((p) => p.x > 0 && p.y > 0 && p.x < TL && p.y < TP)) areaLote.holes.push(new THREE.Path(f.getPoints()));
  }
  const entorno = solo(externo, 0xf1f2f3, -0.02);
  const lote = solo(areaLote, 0xe7e9eb, -0.005);
  raiz.add(entorno, lote);
  const malha: THREE.Vector3[] = [];
  for (let x = 1; !piscinas.length && x < TL; x++) malha.push(P([x, 0], 0.002), P([x, TP], 0.002));
  for (let y = 1; !piscinas.length && y < TP; y++) malha.push(P([0, y], 0.002), P([TL, y], 0.002));
  raiz.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(malha), new THREE.LineBasicMaterial({ color: 0xd5d8db })));
  const divisa = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([P([0, 0], 0.01), P([TL, 0], 0.01), P([TL, TP], 0.01), P([0, TP], 0.01)]), new THREE.LineDashedMaterial({ color: 0x7d858c, dashSize: 0.6, gapSize: 0.25 }));
  divisa.computeLineDistances();
  raiz.add(divisa);
  }

  const ligadas = pontasLigadas(geo);
  const els = geo.elementos;
  for (const el of els) {
    const item = itemDoCatalogo(el.item);
    if (!item) continue;
    const p = propsDe(el);
    const g = new THREE.Group();
    g.userData.id = el.id;
    if (el.item === "telhado" && el.pontos?.length) g.add(telhado(el, aoCarregar));
    else if ((el.item === "parede" || el.item === "muro") && el.pontos?.length) g.add(parede(geo, el, ligadas.get(el.id) ?? [false, false], reforma, cortar));
    else if (el.item === "piso" && el.pontos?.length) {
      const porcelanato = p.acabamento === "porcelanato";
      const map = texturaDePiso(porcelanato ? "porcelanato" : "ceramico").clone();
      map.repeat.set(1 / (porcelanato ? 0.6 : 0.45), 1 / (porcelanato ? 0.6 : 0.45));
      map.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({ map, roughness: porcelanato ? 0.3 : 0.65, color: el.situacao === "remover" ? 0xe8c96a : 0xffffff });
      const m = placa(el, 0, 0.03, mat); if (m) g.add(m);
    } else if (el.item === "piscina" && el.pontos?.length) {
      const profundidade = Number(p.profundidade ?? 1.4);
      const espessura = Number(p.espessura ?? 0.2);
      const fibra = p.sistema === "fibra";
      const acabamento = new THREE.MeshStandardMaterial({ color: fibra ? 0x75bdcf : 0x66a6ba, roughness: fibra ? 0.33 : 0.5, side: THREE.DoubleSide });
      const agua = new THREE.MeshPhysicalMaterial({ color: 0x087e99, roughness: 0.19, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.66, side: THREE.DoubleSide, depthWrite: false });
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
      const mat = madeiraDoDeck(p.material === "wpc");
      const m = placa(el, 0, 0.055, mat);
      if (m) g.add(m);
    } else if (el.item === "calcada" && el.pontos?.length) {
      const m = placa(el, 0, p.material === "intertravado" ? 0.08 : 0.06, materialMineral(String(p.material ?? "cimento"))); if (m) g.add(m);
    } else if (el.item === "canteiro" && el.pontos?.length) {
      const mg = materialDeGrama(4, 4); mg.color = new THREE.Color(0xc9d6bd);
      const m = placa(el, 0, 0.1, mg); if (m) g.add(m);
    } else if (el.item === "laje" && el.pontos?.length) {
      const m = placa(el, Number(p.nivel ?? 2.8), Number(p.lt ?? 12) / 100, new THREE.MeshStandardMaterial({ color: 0xb8b8b2, transparent: true, opacity: 0.22, depthWrite: false })); if (m) g.add(m);
    } else if ((el.item === "escavacao" || el.item === "aterro" || el.item === "base") && el.pontos?.length) {
      const prof = Number(p.profundidade ?? 0.3);
      const cor = el.item === "base" ? 0x9e9e94 : el.item === "aterro" ? 0xc4a26e : 0x7a5a36;
      const m = placa(el, el.item === "escavacao" ? -prof : 0, el.item === "escavacao" ? prof - 0.004 : Math.min(prof, 0.4), new THREE.MeshStandardMaterial({ color: cor, transparent: el.item === "escavacao", opacity: 0.55, roughness: 1 }));
      if (m) g.add(m);
    } else if (el.item === "guia" && el.pontos?.length) {
      const material = materialMineral(String(p.material ?? "cimento"));
      // Perfil transversal com face inclinada, quinas chanfradas e juntas entre peças.
      const perfil = new THREE.Shape();
      perfil.moveTo(-0.075, 0); perfil.lineTo(0.075, 0);
      perfil.lineTo(0.075, 0.045); perfil.lineTo(0.050, 0.143);
      perfil.lineTo(0.043, 0.15); perfil.lineTo(-0.068, 0.15);
      perfil.lineTo(-0.075, 0.143); perfil.closePath();
      for (const trecho of trechosDe(el)) {
        const L = comprimentoTrecho(trecho);
        if (L < 0.006) continue;
        const pecas = Math.ceil(L);
        for (let i = 0; i < pecas; i++) {
          const inicio = L * i / pecas + 0.002, fim = L * (i + 1) / pecas - 0.002;
          const curva = !!arcoDoTrecho(trecho);
          const forma = new THREE.ExtrudeGeometry(perfil, { depth: fim - inicio, steps: curva ? 6 : 1, bevelEnabled: false });
          const pos = forma.attributes.position;
          for (let j = 0; j < pos.count; j++) {
            const r = pontoNaPosicao([trecho], inicio + pos.getZ(j))!;
            const lateral = pos.getX(j);
            pos.setXYZ(j, r.ponto[0] + lateral * r.tangente[1], pos.getY(j), r.ponto[1] - lateral * r.tangente[0]);
          }
          forma.computeVertexNormals();
          const guia = new THREE.Mesh(forma, material);
          guia.castShadow = guia.receiveShadow = true;
          guia.userData.id = el.id;
          g.add(guia);
        }
      }
    } else if (el.item === "cerca" && el.pontos?.length) {
      const pts = amostrarPercurso(trechosDe(el));
      const h = Number(p.altura ?? 2);
      const tela = new THREE.MeshStandardMaterial({ color: 0x6d7a80, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
      const poste = p.material === "aco" ? new THREE.MeshStandardMaterial({ color: 0xbac1c4, metalness: 0.82, roughness: 0.4 }) : materialMineral("cimento");
      for (let i = 0; i < pts.length - 1; i++) g.add(caixa(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]), h, 0.01, tela, P(pts[i]), P(pts[i + 1]), 0, el.id));
      const ts = trechosDe(el);
      const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
      const n = Math.max(1, Math.round(L / 2.5));
      for (let i = 0; i <= n; i++) { const r = pontoNaPosicao(ts, (L * i) / n); if (!r) continue; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, h, 10), poste); c.position.set(r.ponto[0], h / 2, r.ponto[1]); c.castShadow = true; c.userData.id = el.id; g.add(c); }
    } else if (el.item === "tubo" && el.pontos?.length) {
      const pts = amostrarPercurso(trechosDe(el));
      const d = Number(p.diametro ?? 400) / 1000;
      g.add(faixaAoLongo(pts, Number(p.largura ?? 1), 0.004, new THREE.MeshStandardMaterial({ color: 0x6b4f2e, roughness: 1 }), el.id));
      g.add(tuboAoLongo(pts, d / 2 + 0.05, d * 0.15, p.material === "pead" ? new THREE.MeshStandardMaterial({ color: 0x292a2b, roughness: 0.48 }) : materialMineral("cimento"), el.id));
    } else if (item.desenho === "face") {
      const host = els.find((x) => x.id === el.hospedeiro);
      if (host) {
        const ts = trechosDe(host);
        const esp = espessuraDe(host);
        const H = cortar ? Math.min(alturaDe(host), ALTURA_DO_CORTE) : alturaDe(host);
        const de = Number(p.de ?? 0), ate = Number(p.ate ?? 0) || H;
        const lado = (el.face ?? "A") === "A" ? 1 : -1;
        const L = ts.reduce((a, t) => a + comprimentoTrecho(t), 0);
        const [i0, i1] = el.intervalo ?? [0, L];
        const mat = el.item === "revestimento"
          ? (() => { const map = texturaDePiso("azulejo").clone(); const [largura, altura] = String(p.placa ?? "20x20").split("x").map(Number); map.repeat.set(100 / largura, 100 / altura); map.needsUpdate = true; return new THREE.MeshStandardMaterial({ map, roughness: 0.3 }); })()
          : el.item === "impermeabilizacao" ? new THREE.MeshStandardMaterial({ color: ({ polimerica: 0x989792, aditivo: 0xaba79f, emulsao: 0x343230, poliuretano: 0x777c78, manta: 0x494745 } as Record<string, number>)[String(p.sistema)] ?? 0x494745, roughness: p.sistema === "poliuretano" ? 0.48 : 0.85 }) : new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: p.material === "acetinado" ? 0.4 : 0.88 });
        const vaos = vaos3D(geo, host.id);
        // Mesma linha da planta: cantos em esquadria e pontas até a face da parede vizinha.
        const linha = linhaDaFace(geo, host, lado * (esp / 2 + 0.004), [i0, i1]);
        for (let k = 0; k < linha.length - 1; k++) {
          const A = linha[k], B = linha[k + 1];
          const lk = Math.hypot(B[0] - A[0], B[1] - A[1]);
          const n = Math.max(1, Math.ceil(lk / 0.25));
          for (let i = 0; i < n; i++) {
            const qa: Ponto = [A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n];
            const qb: Ponto = [A[0] + ((B[0] - A[0]) * (i + 1)) / n, A[1] + ((B[1] - A[1]) * (i + 1)) / n];
            const m = maisProximo(ts, [(qa[0] + qb[0]) / 2, (qa[1] + qb[1]) / 2])?.posicao ?? 0;
            const vao = vaos.find((v) => m > v.posicao - v.largura / 2 && m < v.posicao + v.largura / 2);
            const pa = new THREE.Vector3(qa[0], 0, qa[1]), pb = new THREE.Vector3(qb[0], 0, qb[1]);
            const faixas: [number, number][] = vao ? [[de, Math.min(ate, vao.base)], [Math.max(de, vao.base + vao.altura), ate]] : [[de, ate]];
            for (const [y0, y1] of faixas) if (y1 - y0 > 0.005) g.add(caixa(pa.distanceTo(pb) + 0.002, Math.min(y1, H) - y0, 0.006, mat, pa, pb, y0, el.id, m - pa.distanceTo(pb) / 2));
          }
        }
      }
    } else if (item.desenho === "encaixe") {
      const host = els.find((x) => x.id === el.hospedeiro);
      const r = host ? pontoNaPosicao(trechosDe(host), el.posicao ?? 0) : null;
      if (host && r) {
        const w = Number(p.largura ?? 0.8), h = Number(p.altura ?? 2.1);
        const base = el.item === "janela" ? Number(p.peitoril ?? 1) : 0;
        const abertura = String(p.abertura ?? (el.item === "janela" ? "correr" : "abrir"));
        const ref = MODELOS[`${el.item}:${abertura}`];
        const [lat, topo] = ref?.folga ?? [0, 0];
        const esp = espessuraDe(host);
        g.position.set(r.ponto[0], base, r.ponto[1]);
        g.rotation.y = -Math.atan2(r.tangente[1], r.tangente[0]) + (String(p.sentido ?? "A") === "B" ? Math.PI : 0);
        // Provisório até a peça carregar: caixilho simples.
        const prov = new THREE.Mesh(new THREE.BoxGeometry(w, h, Math.min(0.06, esp)), new THREE.MeshStandardMaterial({ color: el.item === "janela" ? 0x9cc4d8 : 0x9b6a3a, transparent: el.item === "janela", opacity: 0.6 }));
        prov.position.y = h / 2; prov.userData.id = el.id;
        const variante = esquadriaPorMaterial(el.item, p.material, abertura, w + 2 * lat, h + topo, esp, el.id);
        g.add(variante ?? prov);
        if (variante) { prov.geometry.dispose(); prov.material.dispose(); }
        if (el.item === "janela") g.add(peitoril(w, esp, el.id));
        if (ref && !variante) carregar(ref.codigo).then((gltf) => {
          // Escala pelo marco: marco externo = vão bruto aberto na parede.
          const o = encaixarModelo(gltf, { largura: w + 2 * lat, altura: h + topo, escala: [ref.largura + 2 * lat, ref.altura + topo], prof: ref.prof ? esp / ref.prof : undefined, profundidade: ref.prof ? undefined : esp + 0.04 });
          if (String(p.lado ?? "esquerda") === "direita") o.scale.x *= -1;
          o.traverse((n) => { n.userData = { ...n.userData, id: el.id }; });
          acabamentoDoModelo(o, el.item, p.material);
        g.remove(prov); g.add(o); aoCarregar();
        }).catch(() => {});
      }
    } else if (item.desenho === "ponto" && el.pontos?.[0]) {
      const [x, y] = el.pontos[0];
      g.position.set(x, el.item === "caixa" ? -0.6 : 0.03, y);
      g.rotation.y = -((el.rotacao ?? 0) * Math.PI) / 180 + Math.PI;
      const ref = MODELOS[el.item];
      const prov = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), new THREE.MeshStandardMaterial({ color: 0xf2f4f5 }));
      prov.position.y = 0.2; prov.userData.id = el.id; g.add(prov);
      if (ref) carregar(ref.codigo).then((gltf) => {
        const o = encaixarModelo(gltf, {});
        if (el.item === "caixa") o.position.y = 0.6 - new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).y + 0.62;
        o.traverse((n) => { n.userData = { ...n.userData, id: el.id }; });
        acabamentoDoModelo(o, el.item, p.material);
        g.remove(prov); g.add(o); aoCarregar();
      }).catch(() => {});
    }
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
export function Vista3D({ geo, selecionado, destacados, reforma, aoSelecionar, compacto }: Props) {
  const caixaRef = useRef<HTMLDivElement>(null);
  const motor = useRef<{
    renderer: THREE.WebGLRenderer; cena: THREE.Scene; camera: THREE.PerspectiveCamera; controles: OrbitControls; sol: THREE.DirectionalLight;
    modelo?: THREE.Group; pedir: () => void; enquadrado: boolean;
  } | null>(null);
  const [apresentacao, setApresentacao] = useState(false);
  const [luzInterior, setLuzInterior] = useState(false);
  const [cortar, setCortar] = useState(false);
  const [semTelhado, setSemTelhado] = useState(false);
  const semTelhadoRef = useRef(false);
  const temTelhado = geo.elementos.some((e) => e.item === "telhado");
  const [semWebgl] = useState(() => { try { const c = document.createElement("canvas"); return !(c.getContext("webgl2") || c.getContext("webgl")); } catch { return true; } });
  const selRef = useRef<{ sel: string | null; dest: string[] }>({ sel: selecionado, dest: destacados });
  const aoSelecionarRef = useRef(aoSelecionar);
  useEffect(() => { aoSelecionarRef.current = aoSelecionar; }, [aoSelecionar]);

  // Cena, câmera e controles (uma vez)
  useEffect(() => {
    const caixa = caixaRef.current;
    if (!caixa) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true }); } catch { return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 600);
    const controles = new OrbitControls(camera, renderer.domElement);
    controles.enableDamping = true;
    controles.dampingFactor = 0.09;
    controles.maxPolarAngle = Math.PI * 0.49;
    controles.minDistance = 1.5;
    controles.maxDistance = 250;
    controles.screenSpacePanning = true;
    // Rodinha: girar aproxima; segurar e arrastar move a vista (como nos programas de desenho).
    controles.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    cena.add(new THREE.HemisphereLight(0xffffff, 0xb4b8bc, 0.85));
    const sol = new THREE.DirectionalLight(0xfff4e6, 2.7);
    sol.castShadow = true;
    sol.shadow.mapSize.set(2048, 2048);
    sol.shadow.bias = -0.0004;
    sol.shadow.normalBias = 0.03;
    sol.shadow.radius = 4;
    cena.add(sol, sol.target);

    let pedido = 0;
    const desenhar = () => { pedido = 0; const mudou = controles.update(); renderer.render(cena, camera); if (mudou) pedir(); };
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
    const apertar = (e: PointerEvent) => { inicio = [e.clientX, e.clientY]; };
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
      const novo = montar(visivel, reforma && !apresentacao, cortar, () => { realcar(m.modelo, selRef.current); m.pedir(); });
      m.modelo = novo;
      m.cena.add(novo);
      novo.traverse((n) => { if (n.userData.telhado) n.visible = !semTelhadoRef.current; });
      const { largura: L, profundidade: Pz } = geo.terreno;
      // Enquadra a obra (ou o terreno, se vazio) na primeira montagem.
      if (!m.enquadrado) {
        const bb = new THREE.Box3();
        novo.children.forEach((c, i) => { if (i > 3) bb.expandByObject(c); });
        if (bb.isEmpty()) bb.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(L, 0, Pz));
        const c = bb.getCenter(new THREE.Vector3());
        const tam = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z, 6);
        m.controles.target.set(c.x, 0.8, c.z);
        // Painel estreito (planta + 3D): afasta a câmera para a obra caber inteira.
        const f = Math.max(1, 1.35 / Math.max(0.3, m.camera.aspect));
        m.camera.position.set(c.x + tam * 0.75 * f, tam * 0.95 * f, c.z + tam * 1.15 * f);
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
  }, [geo, reforma, cortar, apresentacao]);

  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    m.cena.environmentIntensity = luzInterior ? 0.75 : 0.26;
    m.renderer.toneMappingExposure = luzInterior ? 1.22 : 1.05;
    m.pedir();
  }, [luzInterior]);

  // Telhado oculto: mostra o interior sem remontar a cena.
  useEffect(() => {
    semTelhadoRef.current = semTelhado;
    const m = motor.current;
    m?.modelo?.traverse((n) => { if (n.userData.telhado) n.visible = !semTelhado; });
    m?.pedir();
  }, [semTelhado]);

  // Paredes baixas: corta tudo no plano da planta (1,50 m), inclusive portas e louças altas.
  useEffect(() => {
    const m = motor.current;
    if (!m) return;
    m.renderer.clippingPlanes = cortar ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), ALTURA_DO_CORTE + 0.001)] : [];
    m.pedir();
  }, [cortar]);

  useEffect(() => { selRef.current = { sel: selecionado, dest: destacados }; realcar(motor.current?.modelo, selRef.current); motor.current?.pedir(); }, [selecionado, destacados]);

  const vistaDeCima = () => {
    const m = motor.current;
    if (!m) return;
    const t = m.controles.target;
    const d = m.camera.position.distanceTo(t);
    m.camera.position.set(t.x, Math.max(d, 8), t.z + 0.01);
    m.pedir();
  };
  const perspectiva = () => {
    const m = motor.current;
    if (!m) return;
    m.enquadrado = false;
    const t = m.controles.target, d = Math.max(10, m.camera.position.distanceTo(t));
    m.camera.position.set(t.x + d * 0.5, d * 0.62, t.z + d * 0.75);
    m.pedir();
  };

  if (semWebgl) return <div className="mc-3d-carregando">Este aparelho não mostra 3D. A planta continua disponível.</div>;
  return (
    <div className="mc-3d" ref={caixaRef}>
      <div className="mc-3d-acoes" role="toolbar" aria-label="Vista 3D">
        <button type="button" onClick={perspectiva}>Perspectiva</button>
        <button type="button" onClick={vistaDeCima}>De cima</button>
        {temTelhado && <button type="button" className={semTelhado ? "ativo" : ""} onClick={() => setSemTelhado((v) => !v)} title="Esconde o telhado para ver o interior">Sem telhado</button>}
        {reforma && <button type="button" aria-pressed={apresentacao} className={apresentacao ? "ativo" : ""} onClick={() => setApresentacao((v) => !v)}>Vista final da reforma</button>}
        <button type="button" aria-pressed={luzInterior} className={luzInterior ? "ativo" : ""} onClick={() => setLuzInterior((v) => !v)}>Luz de interior</button>
        <button type="button" className={cortar ? "ativo" : ""} onClick={() => setCortar((v) => !v)} title="Mostra as paredes cortadas na altura da planta (1,50 m)">Paredes baixas</button>
      </div>
      {!compacto && <p className="mc-3d-dica">Arraste para girar. Rodinha pressionada move a vista; girar a rodinha aproxima. Clique numa peça para ver os serviços.</p>}
    </div>
  );
}
