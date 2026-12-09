/**
 * Móveis de referência do 3D (só dão escala; não entram no orçamento).
 * Cada peça é montada com as medidas comerciais mais comuns no Brasil e devolvida com o canto
 * de trás à esquerda na origem: largura em x, profundidade em z (a frente olha para +z), altura em y.
 * As partes nunca dividem uma face no mesmo plano e voltada para o mesmo lado (sem cintilação):
 * o que encosta fica recuado ou avançado pelo menos 2 mm.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const M = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

let cache: ReturnType<typeof criarMateriais> | null = null;
function criarMateriais() {
  return {
    tecido: M(0x7d8a96, 0.95),
    almofada: M(0x9aa5ae, 0.95),
    lencol: M(0xf1eee8, 0.9),
    edredom: M(0x6f8796, 0.92),
    madeira: M(0x9b7653, 0.6),
    madeiraEscura: M(0x5d4632, 0.6),
    mdfBranco: M(0xeeebe4, 0.55),
    mdfCinza: M(0xb9b6ae, 0.6),
    inox: M(0xc9ccce, 0.32, 0.85),
    cromado: M(0xd9dcde, 0.15, 1),
    preto: M(0x1d1f22, 0.35),
    pretoFosco: M(0x2a2c2f, 0.8),
    granito: M(0x3d3f42, 0.3),
    louca: M(0xf4f5f3, 0.18),
    borracha: M(0x1a1a1a, 0.9),
    pintura: M(0x8f1f24, 0.28, 0.4),
    farol: M(0xf3f3ea, 0.1, 0.2),
    lanterna: M(0xa81a1a, 0.3),
    vidro: new THREE.MeshPhysicalMaterial({ color: 0xdfeff2, roughness: 0.05, transmission: 0.85, transparent: true, opacity: 0.35, depthWrite: false }),
    vidroFume: new THREE.MeshPhysicalMaterial({ color: 0x2b3440, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.75 }),
    tela: M(0x0d0f12, 0.15, 0.3),
  };
}
const mats = () => (cache ??= criarMateriais());

/** Monta uma peça: caixa ou caixa arredondada pelo centro. */
function montador(g: THREE.Group) {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sombra = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = sombra; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  return {
    /** Peça já montada (malha com forma própria). */
    adicionar: (o: THREE.Mesh) => { o.castShadow = true; o.receiveShadow = true; g.add(o); return o; },
    /** Caixa pelo canto (x0, y0, z0) com medidas w × h × d. */
    caixa: (x0: number, y0: number, z0: number, w: number, h: number, d: number, mat: THREE.Material, sombra = true) =>
      add(new THREE.BoxGeometry(w, h, d), mat, x0 + w / 2, y0 + h / 2, z0 + d / 2, sombra),
    redonda: (x0: number, y0: number, z0: number, w: number, h: number, d: number, raio: number, mat: THREE.Material) =>
      add(new RoundedBoxGeometry(w, h, d, 3, Math.min(raio, w / 2, h / 2, d / 2) * 0.999), mat, x0 + w / 2, y0 + h / 2, z0 + d / 2),
    /** Cilindro em pé com centro da base em (x, y0, z). */
    cilindro: (x: number, y0: number, z: number, r: number, h: number, mat: THREE.Material, lados = 16) =>
      add(new THREE.CylinderGeometry(r, r, h, lados), mat, x, y0 + h / 2, z),
    /** Cilindro deitado no eixo x (rodas, puxadores). */
    deitado: (x: number, y: number, z: number, r: number, comp: number, mat: THREE.Material, eixo: "x" | "z" = "x", lados = 20) => {
      const m = add(new THREE.CylinderGeometry(r, r, comp, lados), mat, x, y, z);
      if (eixo === "x") m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2;
      return m;
    },
  };
}

/** Bloco w × h × d com abertura retangular vertical (cuba, bacia do tanque); canto em (0, y0, 0). */
function furada(w: number, d: number, h: number, y0: number, furo: [number, number, number, number], mat: THREE.Material) {
  const [fx, fz, fw, fd] = furo;
  const f = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(w, 0), new THREE.Vector2(w, d), new THREE.Vector2(0, d)]);
  f.holes.push(new THREE.Path([new THREE.Vector2(fx, fz), new THREE.Vector2(fx, fz + fd), new THREE.Vector2(fx + fw, fz + fd), new THREE.Vector2(fx + fw, fz)]));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: h, bevelEnabled: false }), mat);
  m.rotation.x = Math.PI / 2; // forma (x, y) → (x, z); a extrusão desce a partir de y0 + h
  m.position.y = y0 + h;
  return m;
}

/**
 * Peça montada aqui na hora (aparece de imediato) e, quando houver, o modelo do Blender que a substitui
 * (public/biblioteca-3d/modelos/MOB-REF-*.glb, gerado por ferramentas/blender/moveis_v1.py).
 * O modelo tem a origem no centro da base e a frente para +z; largura de fábrica em modeloLargura (estica só em x).
 */
function peca(nome: string, w: number, d: number, montar: (m: ReturnType<typeof montador>, k: ReturnType<typeof mats>) => void, modelo?: string, modeloLargura?: number) {
  const g = new THREE.Group();
  g.name = nome;
  g.userData.pegada = [w, d];
  if (modelo) { g.userData.modelo = modelo; g.userData.modeloLargura = modeloLargura ?? w; }
  montar(montador(g), mats());
  return g;
}

/** Pés de 4 cantos (recuo r da borda). */
function pes(m: ReturnType<typeof montador>, w: number, d: number, h: number, lado: number, recuo: number, mat: THREE.Material) {
  for (const x of [recuo, w - recuo - lado]) for (const z of [recuo, d - recuo - lado]) m.caixa(x, 0, z, lado, h, lado, mat);
}

// ------------------------------------------------------------------ quarto

/** Cama de casal padrão (colchão 1,38 × 1,88 m) com cabeceira; a cabeceira fica no lado z = 0. */
export const camaCasal = () => cama("Cama de casal", 1.38, "MOB-REF-001");
/** Cama de solteiro (colchão 0,88 × 1,88 m). */
export const camaSolteiro = () => cama("Cama de solteiro", 0.88, "MOB-REF-002");

function cama(nome: string, colchao: number, modelo: string) {
  const w = colchao + 0.06, d = 1.88 + 0.08;
  return peca(nome, w, d, (m, k) => {
    m.caixa(0, 0, 0, w, 1.0, 0.05, k.madeiraEscura);                 // cabeceira
    pes(m, w, d, 0.12, 0.05, 0.04, k.madeiraEscura);
    m.caixa(0.005, 0.12, 0.05, w - 0.01, 0.2, d - 0.055, k.madeira);   // estrado / caixa
    m.redonda(0.03, 0.3205, 0.07, colchao, 0.2395, 1.88, 0.04, k.lencol); // colchão sobre o estrado (topo a 0,56 m)
    // Edredom como manta de 2 cm: tampo sobre o colchão e abas caindo rente às laterais e aos pés (não atravessa o colchão).
    const e = 0.02, zf = 0.07 + 1.88, z0 = 0.62;
    m.caixa(0.03 - 0.002 - e, 0.5605, z0, colchao + 2 * (0.002 + e), e, zf + 0.002 + e - z0, k.edredom);
    m.caixa(0.03 - 0.002 - e, 0.36, z0, e, 0.2005, zf + 0.002 + e - z0, k.edredom);
    m.caixa(0.03 + colchao + 0.002, 0.36, z0, e, 0.2005, zf + 0.002 + e - z0, k.edredom);
    m.caixa(0.03 - 0.002, 0.36, zf + 0.002, colchao + 0.004, 0.2005, e, k.edredom);
    m.redonda(0.03 - 0.002 - e, 0.5605 + e + 0.0005, z0, colchao + 2 * (0.002 + e), 0.04, 0.14, 0.018, k.edredom); // dobra sobre o tampo
    // Travesseiros deitados no colchão, entre a cabeceira e a dobra do edredom.
    const n = colchao > 1 ? 2 : 1, larg = colchao > 1 ? 0.6 : 0.62;
    for (let i = 0; i < n; i++) m.redonda(0.03 + (colchao - n * larg) / (n + 1) * (i + 1) + larg * i, 0.5605, 0.12, larg, 0.12, 0.38, 0.05, k.lencol);
  }, modelo);
}

/** Criado-mudo 45 × 40 × 55 cm com gaveta. */
export const criadoMudo = () => peca("Criado-mudo", 0.45, 0.4, (m, k) => {
  m.caixa(0, 0.06, 0, 0.45, 0.49, 0.38, k.madeira);
  pes(m, 0.45, 0.38, 0.06, 0.03, 0.02, k.madeiraEscura);
  m.caixa(0.02, 0.33, 0.38, 0.41, 0.19, 0.018, k.madeira);   // frente da gaveta
  m.caixa(0.02, 0.09, 0.38, 0.41, 0.22, 0.018, k.madeira);   // porta
  m.caixa(0.17, 0.43, 0.398, 0.11, 0.012, 0.012, k.cromado); // puxador
}, "MOB-REF-003");

/** Guarda-roupa de portas de abrir, 2,10 m de altura e 55 cm de profundidade. */
export function guardaRoupa(largura: number) {
  const w = Math.max(0.9, Math.min(largura, 2.4)), d = 0.55;
  const portas = Math.max(2, Math.round(w / 0.45));
  return peca("Guarda-roupa", w, d, (m, k) => {
    m.caixa(0, 0.08, 0, w, 2.02, d - 0.02, k.mdfBranco);
    m.caixa(0.02, 0, 0.03, w - 0.04, 0.08, d - 0.08, k.mdfCinza); // rodapé recuado
    const lp = (w - 0.006 * (portas + 1)) / portas;
    for (let i = 0; i < portas; i++) {
      const x = 0.006 + i * (lp + 0.006);
      m.caixa(x, 0.086, d - 0.02, lp, 2.008, 0.018, k.mdfBranco);
      const lado = i % 2 === 0 ? x + lp - 0.05 : x + 0.035;
      m.caixa(lado, 0.95, d - 0.002, 0.015, 0.3, 0.012, k.cromado);
    }
  }, ...(w <= 1.4 ? ["MOB-REF-004", 1.2] : w <= 1.8 ? ["MOB-REF-005", 1.6] : ["MOB-REF-006", 2.0]) as [string, number]);
}

// ------------------------------------------------------------------ sala

/** Sofá de 3 lugares 2,00 × 0,90 m (assento a 42 cm). */
export const sofa3 = () => peca("Sofá de 3 lugares", 2, 0.9, (m, k) => {
  pes(m, 2, 0.9, 0.1, 0.04, 0.05, k.madeiraEscura);
  m.redonda(0.181, 0.1, 0.012, 1.638, 0.26, 0.876, 0.03, k.tecido); // base entre os braços
  m.redonda(0, 0.1, 0, 0.18, 0.55, 0.9, 0.05, k.tecido);          // braço esquerdo
  m.redonda(1.82, 0.1, 0, 0.18, 0.55, 0.9, 0.05, k.tecido);       // braço direito
  m.redonda(0.181, 0.3605, 0.012, 1.638, 0.4995, 0.188, 0.05, k.tecido); // encosto sobre a base, entre os braços
  for (let i = 0; i < 3; i++) {
    const x = 0.185 + i * 0.545;
    m.redonda(x, 0.3605, 0.205, 0.535, 0.13, 0.689, 0.05, k.almofada); // assento sobre a base
    m.redonda(x + 0.01, 0.4905, 0.2005, 0.515, 0.37, 0.15, 0.05, k.almofada); // almofada do encosto sobre o assento, contra o encosto
  }
}, "MOB-REF-007");

/** Mesa de centro 80 × 50 × 40 cm. */
export const mesaCentro = () => peca("Mesa de centro", 0.8, 0.5, (m, k) => {
  pes(m, 0.8, 0.5, 0.37, 0.04, 0.03, k.madeiraEscura);
  m.caixa(0, 0.37, 0, 0.8, 0.03, 0.5, k.madeira);
}, "MOB-REF-008");

/** Rack 1,60 × 0,40 m com TV de 50". */
export const rackComTv = () => peca("Rack com TV", 1.6, 0.4, (m, k) => {
  m.caixa(0, 0.1, 0, 1.6, 0.4, 0.4, k.madeira);
  m.caixa(0.04, 0, 0.04, 1.52, 0.1, 0.32, k.preto);
  for (let i = 0; i < 3; i++) m.caixa(0.02 + i * 0.523, 0.13, 0.4, 0.513, 0.34, 0.012, k.madeira);
  m.caixa(0.7, 0.5, 0.15, 0.2, 0.012, 0.12, k.preto);     // pé da TV
  m.caixa(0.78, 0.512, 0.19, 0.04, 0.08, 0.03, k.preto);
  m.caixa(0.24, 0.585, 0.18, 1.12, 0.65, 0.04, k.preto);  // TV 50"
  m.caixa(0.255, 0.6, 0.221, 1.09, 0.62, 0.002, k.tela);  // tela
}, "MOB-REF-009");

/** Mesa de jantar 1,20 × 0,80 m com 4 cadeiras (a pegada já inclui as cadeiras afastadas). */
export const mesaJantar = () => peca("Mesa com 4 cadeiras", 1.2, 1.6, (m, k) => {
  const z0 = 0.4;
  for (const x of [0.05, 1.1]) for (const z of [z0 + 0.05, z0 + 0.7]) m.caixa(x, 0, z, 0.05, 0.72, 0.05, k.madeiraEscura);
  m.caixa(0, 0.72, z0, 1.2, 0.03, 0.8, k.madeira);
  for (const x of [0.15, 0.6]) {
    cadeira(m, k, x, z0 - 0.3, false);
    cadeira(m, k, x, z0 + 0.8 - 0.15, true);
  }
}, "MOB-REF-010");

function cadeira(m: ReturnType<typeof montador>, k: ReturnType<typeof mats>, x: number, z: number, deFrente: boolean) {
  for (const dx of [0.02, 0.4]) for (const dz of [0.02, 0.4]) m.caixa(x + dx, 0, z + dz, 0.03, 0.45, 0.03, k.madeiraEscura);
  m.redonda(x, 0.45, z, 0.45, 0.05, 0.45, 0.015, k.tecido);
  const zc = deFrente ? z + 0.41 : z + 0.01;
  m.caixa(x + 0.02, 0.5, zc, 0.41, 0.42, 0.03, k.madeira);
}

// ------------------------------------------------------------------ cozinha e serviço

/** Bancada de cozinha com armário, tampo de granito 2 cm e cuba de inox embutida. */
export function bancadaComCuba(largura: number) {
  const w = Math.max(1.2, Math.min(largura, 3.2)), d = 0.6, alt = 0.9;
  return peca("Bancada com cuba", w, d, (m, k) => {
    m.caixa(0.04, 0, 0.03, w - 0.08, 0.1, d - 0.1, k.pretoFosco);            // rodapé recuado
    const nPortas = Math.max(2, Math.round((w - 0.02) / 0.45));
    const lp = (w - 0.02 - 0.004 * (nPortas + 1)) / nPortas;
    for (let i = 0; i < nPortas; i++) {
      const x = 0.014 + i * (lp + 0.004);
      m.caixa(x, 0.105, d - 0.04, lp, alt - 0.13, 0.018, k.mdfBranco);
      m.caixa(x + lp / 2 - 0.08, alt - 0.08, d - 0.022, 0.16, 0.012, 0.012, k.inox);
    }
    // Tampo com abertura da cuba (50 × 40 cm), a 30% da largura.
    const cx = Math.min(w - 0.35, Math.max(0.35, w * 0.3)), cw = 0.5, cd = 0.4, cz = 0.08;
    const forma = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(w, 0), new THREE.Vector2(w, d), new THREE.Vector2(0, d)]);
    forma.holes.push(new THREE.Path([new THREE.Vector2(cx - cw / 2, cz), new THREE.Vector2(cx - cw / 2, cz + cd), new THREE.Vector2(cx + cw / 2, cz + cd), new THREE.Vector2(cx + cw / 2, cz)]));
    m.adicionar(furada(w - 0.02, d - 0.04, alt - 0.12, 0.1, [cx - cw / 2 - 0.02, cz - 0.01, cw + 0.02, cd + 0.02], k.mdfBranco)).position.x = 0.01; // armário (abertura 1 cm maior que a do granito)
    const tampo = new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: 0.02, bevelEnabled: false }), k.granito);
    tampo.rotation.x = Math.PI / 2;
    tampo.position.y = alt;
    m.adicionar(tampo);
    // Cuba: paredes e fundo por dentro da abertura, 5 mm afastados do granito e do armário (sem faces no mesmo plano).
    const fundo = alt - 0.2, e = 0.008, f = 0.005, x0 = cx - cw / 2 + f, z0 = cz + f, w0 = cw - 2 * f, d0 = cd - 2 * f, h0 = alt - fundo;
    m.caixa(x0 + e, fundo, z0 + e, w0 - 2 * e, e, d0 - 2 * e, k.inox, false); // fundo entre as paredes
    m.caixa(x0, fundo, z0, e, h0, d0, k.inox, false);
    m.caixa(x0 + w0 - e, fundo, z0, e, h0, d0, k.inox, false);
    m.caixa(x0 + e, fundo, z0, w0 - 2 * e, h0, e, k.inox, false);
    m.caixa(x0 + e, fundo, z0 + d0 - e, w0 - 2 * e, h0, e, k.inox, false);
    // Torneira de mesa.
    // Aba da cuba de embutir (1 mm) apoiada no granito: é ela que segura a cuba; as paredes sobem até ela.
    const aba = new THREE.Mesh(new THREE.ExtrudeGeometry((() => { const f2 = new THREE.Shape([new THREE.Vector2(cx - cw / 2 - 0.02, cz - 0.02), new THREE.Vector2(cx + cw / 2 + 0.02, cz - 0.02), new THREE.Vector2(cx + cw / 2 + 0.02, cz + cd + 0.02), new THREE.Vector2(cx - cw / 2 - 0.02, cz + cd + 0.02)]); f2.holes.push(new THREE.Path([new THREE.Vector2(x0 + e, z0 + e), new THREE.Vector2(x0 + e, z0 + d0 - e), new THREE.Vector2(x0 + w0 - e, z0 + d0 - e), new THREE.Vector2(x0 + w0 - e, z0 + e)])); return f2; })(), { depth: 0.001, bevelEnabled: false }), k.inox);
    aba.rotation.x = Math.PI / 2; aba.position.y = alt + 0.001;
    m.adicionar(aba);
    m.cilindro(cx, alt + 0.001, cz - 0.04, 0.018, 0.04, k.cromado);
    m.cilindro(cx, alt + 0.041, cz - 0.04, 0.011, 0.25, k.cromado);
    m.deitado(cx, alt + 0.28, cz + 0.04, 0.011, 0.16, k.cromado, "z");
  }, ...(w <= 1.35 ? ["MOB-REF-011", 1.2] : w <= 1.65 ? ["MOB-REF-012", 1.5] : ["MOB-REF-013", 1.8]) as [string, number]);
}

/** Fogão de piso 4 bocas (≈ 51 × 60 × 85 cm). */
export const fogao4Bocas = () => peca("Fogão 4 bocas", 0.51, 0.6, (m, k) => {
  m.caixa(0, 0.05, 0, 0.51, 0.8, 0.58, k.inox);
  m.caixa(0.02, 0, 0.03, 0.47, 0.05, 0.5, k.preto);
  m.caixa(0.005, 0.85, 0.005, 0.5, 0.008, 0.57, k.preto);               // mesa de vidro
  for (const x of [0.14, 0.37]) for (const z of [0.16, 0.42]) {
    m.cilindro(x, 0.858, z, 0.045, 0.012, k.pretoFosco);               // queimador
    m.caixa(x - 0.09, 0.87, z - 0.003, 0.18, 0.012, 0.006, k.pretoFosco); // grade
    m.caixa(x - 0.003, 0.871, z - 0.09, 0.006, 0.012, 0.18, k.pretoFosco);
  }
  m.caixa(0.03, 0.12, 0.58, 0.45, 0.48, 0.015, k.inox);                 // porta do forno
  m.caixa(0.07, 0.2, 0.597, 0.37, 0.28, 0.002, k.vidroFume);            // visor
  m.caixa(0.07, 0.56, 0.599, 0.37, 0.014, 0.02, k.cromado);             // puxador
  for (let i = 0; i < 4; i++) m.deitado(0.1 + i * 0.105, 0.72, 0.6, 0.017, 0.03, k.preto, "z"); // botões
}, "MOB-REF-014");

/** Geladeira duplex 70 × 70 × 180 cm. */
export const geladeira = () => peca("Geladeira", 0.7, 0.7, (m, k) => {
  m.caixa(0, 0.03, 0, 0.7, 1.77, 0.64, k.inox);
  m.caixa(0.03, 0, 0.03, 0.64, 0.03, 0.58, k.preto);
  m.caixa(0.004, 1.3, 0.64, 0.692, 0.496, 0.05, k.inox);               // porta do congelador
  m.caixa(0.004, 0.034, 0.64, 0.692, 1.258, 0.05, k.inox);             // porta do refrigerador
  m.caixa(0.06, 1.35, 0.69, 0.02, 0.3, 0.025, k.cromado);
  m.caixa(0.06, 0.9, 0.69, 0.02, 0.35, 0.025, k.cromado);
}, "MOB-REF-015");

/** Tanque de louça com coluna (≈ 60 × 55 cm, borda a 85 cm). */
export const tanque = () => peca("Tanque", 0.6, 0.55, (m, k) => {
  m.redonda(0.2, 0, 0.12, 0.2, 0.62, 0.22, 0.03, k.louca);              // coluna
  m.redonda(0, 0.62, 0, 0.6, 0.13, 0.55, 0.03, k.louca);                // fundo da bacia
  m.adicionar(furada(0.6, 0.55, 0.1, 0.745, [0.06, 0.1, 0.48, 0.38], k.louca)); // bordas
  m.cilindro(0.3, 0.85, 0.04, 0.015, 0.2, k.cromado);
  m.deitado(0.3, 1.03, 0.1, 0.01, 0.13, k.cromado, "z");
}, "MOB-REF-016");

/** Máquina de lavar de abertura frontal 60 × 65 × 85 cm. */
export const maquinaDeLavar = () => peca("Máquina de lavar", 0.6, 0.65, (m, k) => {
  m.redonda(0, 0, 0, 0.6, 0.85, 0.63, 0.02, k.mdfBranco);
  m.caixa(0.02, 0.73, 0.632, 0.56, 0.1, 0.006, k.mdfCinza);              // painel
  const porta = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 10, 32), k.cromado);
  porta.position.set(0.3, 0.38, 0.645);
  m.adicionar(porta);
  const visor = new THREE.Mesh(new THREE.CircleGeometry(0.16, 32), k.vidroFume);
  visor.position.set(0.3, 0.38, 0.642);
  m.adicionar(visor).castShadow = false;
}, "MOB-REF-017");

// ------------------------------------------------------------------ banheiro

/**
 * Box de canto em vidro temperado 8 mm: parede no fundo (z = 0, com o chuveiro) e na direita (x = w); vidro na frente
 * e na esquerda, no perfil sobre a soleira de granito de 2 cm. O piso do box é o do banheiro.
 * Chuveiro: braço de 30 cm saindo da parede a 2,10 m, chuveiro rosqueado na ponta; registro a 1,10 m.
 */
export function boxDeVidro(largura: number, profundidade: number) {
  const w = largura, d = profundidade, sb = 0.04, hs = 0.02;
  return peca("Box de vidro", w, d, (m, k) => {
    m.caixa(0, 0, d - sb, w, hs, sb, k.granito);                          // soleira da frente
    m.caixa(0, 0, 0, sb, hs, d - sb - 0.0005, k.granito);                 // soleira da esquerda
    m.caixa(0.016, hs, d - 0.024, w - 0.018, 1.93, 0.008, k.vidro, false);
    m.caixa(0.016, hs, 0.002, 0.008, 1.93, d - 0.032, k.vidro, false);
    m.caixa(0.012, 1.945, d - 0.028, w - 0.012, 0.025, 0.016, k.cromado); // trilho
    const xc = w - 0.3;
    m.deitado(xc, 2.1, 0.004, 0.03, 0.008, k.cromado, "z");               // canopla
    m.deitado(xc, 2.1, 0.15, 0.01, 0.3, k.cromado, "z");                  // braço
    m.cilindro(xc, 2.06, 0.29, 0.014, 0.03, k.cromado);                   // rosca
    m.cilindro(xc, 2.045, 0.29, 0.08, 0.015, k.cromado, 32);              // chuveiro
    m.deitado(xc, 1.1, 0.004, 0.03, 0.008, k.cromado, "z");               // canopla do registro
    m.deitado(xc, 1.1, 0.023, 0.012, 0.03, k.cromado, "z");               // registro
  }, Math.abs(w - 0.9) < 0.05 && Math.abs(d - 0.9) < 0.05 ? "MOB-REF-018" : undefined);
}

// ------------------------------------------------------------------ garagem

/** Carro de passeio compacto (4,20 × 1,75 × 1,45 m). A frente olha para +z. */
export const carro = () => peca("Carro de passeio", 1.75, 4.2, (m, k) => {
  const w = 1.75, L = 4.2;
  m.redonda(0.02, 0.2, 0.02, w - 0.04, 0.55, L - 0.04, 0.14, k.pintura);   // carroceria
  m.redonda(0.12, 0.7, 1.05, w - 0.24, 0.72, 2.05, 0.18, k.pintura);      // cabine
  m.redonda(0.11, 0.82, 1.03, w - 0.22, 0.46, 2.09, 0.12, k.vidroFume);   // vidros
  m.redonda(0.04, 0.2, 0.0, w - 0.08, 0.18, 0.08, 0.05, k.pretoFosco);   // para-choque traseiro
  m.redonda(0.04, 0.2, L - 0.08, w - 0.08, 0.18, 0.08, 0.05, k.pretoFosco); // dianteiro
  for (const x of [0.15, w - 0.43]) m.caixa(x, 0.6, L - 0.025, 0.28, 0.1, 0.02, k.farol);
  for (const x of [0.1, w - 0.38]) m.caixa(x, 0.62, 0.005, 0.28, 0.12, 0.02, k.lanterna);
  for (const x of [0.11, w - 0.11]) for (const z of [0.85, L - 0.8]) {
    m.deitado(x, 0.31, z, 0.31, 0.2, k.borracha);
    m.deitado(x + (x < w / 2 ? -0.102 : 0.102), 0.31, z, 0.19, 0.006, k.inox);
  }
}, "MOB-REF-019");
