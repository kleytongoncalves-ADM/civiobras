/**
 * Leitor geral de plantas em PDF vetorial. Da folha extraída (traços e textos) ao modelo proposto:
 * escala calibrada pelas cotas, paredes, portas, janelas, ambientes, áreas externas, pilares, louças,
 * referências de área e a lista do que falta para orçar. Não conhece nenhuma planta específica:
 * só convenções de desenho (pena grossa = parede cortada, duas linhas finas no vão = janela,
 * folha e giro = porta, texto dentro do contorno = nome do ambiente, número junto da medida = cota).
 *
 * Todo resultado guarda de onde veio (ids dos traços e textos da folha), para conferir sobre o original.
 * Medidas em metros; a folha fica em pontos (1/72 pol). Coordenada do modelo = coordenada da folha ÷ escala.
 */
import { arcoDePontos, type FolhaPdf, type P, type Traco, type TextoPdf } from "./extrair";
import { lerLegenda, type Legenda, type SituacaoLida } from "./legenda";
import { barrasDeEscala, ehMoldura, ETIQUETA, levantar, naVista, vistasAuxiliares, type Levantamento } from "./levantamento";
import { dentroDaCaixa, vistaDoTexto, vistasDaPrancha } from "./vistas-prancha";
import { paredesPorFaces, penaDeCorte } from "./paredes-faces";
import { areasDeReforma } from "./reforma";
export type { P } from "./extrair";

export const VERSAO_LEITOR = "1.1.0";

export type TipoCota = "livre" | "eixo" | "externa" | "extensao" | "linha";
export type CotaLida = {
  textoId: number; valor: number; texto: string; unidade: "m" | "cm" | "mm"; direcao: "horizontal" | "vertical" | "inclinada";
  /** Trecho medido no desenho que a cota descreve, nas coordenadas da folha. */
  de?: P; ate?: P; tipo?: TipoCota;
  /** Medida do desenho com a escala adotada (m) e a diferença para o valor escrito. */
  desenhado?: number; diferenca?: number; situacao: "confere" | "pequena" | "diverge" | "sem-associacao";
  /** Traço da linha de cota desenhada, quando a medida veio dela. */
  tracoDaLinha?: number;
};
export type Escala = {
  ptPorMetro: number | null;
  metodo: "cotas" | "escala-escrita" | "portas" | "manual" | "nenhuma";
  horizontal: number | null; vertical: number | null;
  /** Diferença entre a escala das cotas horizontais e das verticais (fração). */
  distorcao: number | null;
  cotasUsadas: number;
  semEscalaDeclarada: boolean;
  escalaEscrita: string | null;
};
export type ParedeLida = {
  id: string; a: P; b: P; espessura: number; tracos: number[]; nome: string;
  /** Situação pela legenda da reforma (contorno, tracejado, linha dupla). */
  situacao?: SituacaoLida; convencao?: string;
  /** Altura escrita na prancha (pé-direito, altura das divisórias) e a frase de onde veio. */
  altura?: number; fonteAltura?: string;
  /** Material citado nas notas da prancha (só nas paredes novas) e a frase de onde veio. */
  material?: "bloco" | "drywall"; fonteMaterial?: string;
  /** Desenhada em traço simples: a espessura do traço não é a da parede. */
  tracoSimples?: boolean;
};
export type AberturaLida = {
  id: string; tipo: "porta" | "janela"; paredeId: string; posicao: number; largura: number;
  lado?: "esquerda" | "direita"; sentido?: "A" | "B"; tracos: number[]; centro: P; nome?: string;
  /** Dados do quadro de esquadrias da prancha (etiqueta P1, J1…). */
  etiqueta?: string; altura?: number; peitoril?: number; fonte?: string; situacao?: SituacaoLida;
};
export type AmbienteLido = {
  id: string; nome: string; uso: string; externo: boolean; contorno: P[]; area: number; perimetro: number;
  textoIds: number[]; hachura: boolean; largura: number; profundidade: number;
};
export type PecaLida = { id: string; tipo: "bacia" | "lavatorio" | "chuveiro" | "pia" | "pilar" | "simbolo"; centro: P; largura: number; profundidade: number; ambienteId?: string; tracos: number[]; aplicavel: boolean; descricao: string };
export type AreaDeclarada = { textoId: number; rotulo: string; valor: number; calculado: number | null; criterio: string; diferenca: number | null };
export type Pendencia = { id: string; campo: string; alvo: string; afeta: string; comoCompletar: string; elementos: string[] };
export type Destino = "parede" | "abertura" | "contorno de área" | "hachura de piso" | "pilar" | "louça ou símbolo" | "fundo de texto" | "linha de cota"
  | "vista auxiliar" | "moldura e escala" | "levantamento" | "não usado";
/** Resumo da legenda guardado com a leitura (para a conferência mostrar o que foi lido da prancha). */
export type LegendaLida = Pick<Legenda, "convencoes" | "alturaParedes" | "alturaDivisorias" | "materialParedes" | "terreno" | "ausencias" | "camadas"> & {
  etiquetas: Record<string, { descricao?: string; situacao?: SituacaoLida }>;
  /** Frases da prancha (notas e legenda), para materiais citados ("piso intertravado"). */
  frases: string[];
};

export type Leitura = {
  versao: string;
  folha: { numero: number; largura: number; altura: number; rotacao: number };
  origem: "vetorial" | "escaneada" | "hibrida" | "vazia";
  /** Folha escaneada cujas linhas e textos vieram da leitura da imagem (o resto da leitura é o mesmo). */
  lidaDaImagem?: boolean;
  escala: Escala;
  cotas: CotaLida[];
  paredes: ParedeLida[];
  aberturas: AberturaLida[];
  ambientes: AmbienteLido[];
  pecas: PecaLida[];
  areasDeclaradas: AreaDeclarada[];
  areaConstruida: number | null;
  contornoConstruido: P[];
  pendencias: Pendencia[];
  avisos: string[];
  notas: string[];
  destinos: Record<Destino, number>;
  /** Traços que ficaram sem destino, para a revisão conferir (ids da folha). */
  naoUsados: number[];
  /** O que não é edificação (ou sobrou dela): áreas, traçados e símbolos medidos. */
  levantamento?: Levantamento;
  legenda?: LegendaLida;
  /** Lida só como levantamento (sem paredes): pelo tipo do estudo ou porque as paredes não fecham nenhum ambiente. */
  semParedes?: boolean;
  /** Folha sem planta para orçar (capa, índice, notas, cortes, perspectivas). */
  semPlanta?: boolean;
  /** Ajustes da conferência que entraram nesta leitura (refeitos ao ler de novo). */
  ajustes?: AjustesLeitura;
};

// ------------------------------------------------------------------ utilidades
const CAMADA_PAREDE = /parede|alvenaria|wall|veda[cç]|drywall|divis[oó]ria|muro/i;
const fmtM2 = (v: number) => `${v.toFixed(2).replace(".", ",")} m²`;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const luz = (hex?: string) => {
  if (!hex) return 1;
  const v = parseInt(hex.slice(1), 16);
  return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
};
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mediana = (v: number[]) => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const NUMERO = /^(\d{1,4})(?:[.,](\d{1,3}))?(?:\s*(m|cm|mm))?$/;

type Seg = { a: P; b: P; w: number; traco: number; par?: number; sit?: SituacaoLida; conv?: string; divisoria?: boolean };

const distSeg = (p: P, a: P, b: P) => {
  const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L2));
  return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
};
/** `m` está sobre a parede `o`: alinhado com o eixo, dentro da faixa e do comprimento dela. */
function sobrePosto(m: Seg, o: Seg) {
  const L = dist(o.a, o.b), Lm = dist(m.a, m.b);
  if (L < 1e-6 || Lm < 1e-6) return false;
  const u: P = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L];
  if (Math.abs(u[0] * (m.b[1] - m.a[1]) - u[1] * (m.b[0] - m.a[0])) / Lm > 0.02) return false;
  const off = (q: P) => Math.abs(-u[1] * (q[0] - o.a[0]) + u[0] * (q[1] - o.a[1]));
  const ao = (q: P) => u[0] * (q[0] - o.a[0]) + u[1] * (q[1] - o.a[1]);
  return off(m.a) <= o.w / 2 + 1 && off(m.b) <= o.w / 2 + 1 && Math.min(ao(m.a), ao(m.b)) >= -o.w && Math.max(ao(m.a), ao(m.b)) <= L + o.w;
}
/** Duas linhas paralelas com vão entre elas (linha dupla): devolve a parede única, com o eixo no meio. */
function paredeDupla(A: Seg, B: Seg): Seg | null {
  const L = dist(A.a, A.b), LB = dist(B.a, B.b);
  if (L < 1e-6 || LB < 1e-6) return null;
  const u: P = [(A.b[0] - A.a[0]) / L, (A.b[1] - A.a[1]) / L], n: P = [-u[1], u[0]];
  if (Math.abs(u[0] * (B.b[1] - B.a[1]) - u[1] * (B.b[0] - B.a[0])) / LB > 0.017) return null;
  const d = n[0] * (B.a[0] - A.a[0]) + n[1] * (B.a[1] - A.a[1]);
  const vao = Math.abs(d) - (A.w + B.w) / 2;
  if (vao < Math.min(A.w, B.w) * 0.5 || Math.abs(d) > Math.max(A.w, B.w) * 3.5) return null;
  const pr = (q: P) => u[0] * q[0] + u[1] * q[1];
  const a0 = Math.min(pr(A.a), pr(A.b)), a1 = Math.max(pr(A.a), pr(A.b)), b0 = Math.min(pr(B.a), pr(B.b)), b1 = Math.max(pr(B.a), pr(B.b));
  if (Math.min(a1, b1) - Math.max(a0, b0) < Math.min(a1 - a0, b1 - b0) * 0.8) return null;
  const c = n[0] * A.a[0] + n[1] * A.a[1] + d / 2;
  const pt = (t: number): P => [u[0] * t + n[0] * c, u[1] * t + n[1] * c];
  return { a: pt(Math.min(a0, b0)), b: pt(Math.max(a1, b1)), w: Math.abs(d) + (A.w + B.w) / 2, traco: A.traco, par: B.traco };
}
type Ret = { cx: number; cy: number; comp: number; larg: number; ang: number; pontos: P[] };

/** Retângulo (4 cantos em ângulo reto) a partir de um traço fechado. */
function retangulo(t: Traco): Ret | null {
  let ps = t.pontos;
  if (ps.length >= 5 && dist(ps[0], ps[ps.length - 1]) < 0.01) ps = ps.slice(0, -1);
  if (ps.length !== 4 || t.curvo) return null;
  for (let i = 0; i < 4; i++) {
    const a = ps[i], b = ps[(i + 1) % 4], c = ps[(i + 2) % 4];
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
    const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1);
    if (Math.abs(cos) > 0.03) return null;
  }
  const l1 = dist(ps[0], ps[1]), l2 = dist(ps[1], ps[2]);
  const [p, q] = l1 >= l2 ? [ps[0], ps[1]] : [ps[1], ps[2]];
  return { cx: (ps[0][0] + ps[2][0]) / 2, cy: (ps[0][1] + ps[2][1]) / 2, comp: Math.max(l1, l2), larg: Math.min(l1, l2), ang: Math.atan2(q[1] - p[1], q[0] - p[0]), pontos: ps };
}

/** Feixes de três ou mais retas finas paralelas, do mesmo tamanho e bem juntas (vidro e caixilho): não são parede. */
function feixesDeVidro(tracos: Traco[], maxVao: number): Set<number> {
  const retas = tracos.filter((t) => t.contorno && !t.curvo && !t.preenchimento && t.pontos.length === 2 && !t.tracejado)
    .map((t) => ({ t, a: t.pontos[0], b: t.pontos[1], L: dist(t.pontos[0], t.pontos[1]) })).filter((x) => x.L > maxVao * 2);
  const ids = new Set<number>();
  for (const x of retas) {
    if (ids.has(x.t.id)) continue;
    const u: P = [(x.b[0] - x.a[0]) / x.L, (x.b[1] - x.a[1]) / x.L];
    const off = (y: (typeof retas)[number]) => -u[1] * (y.a[0] - x.a[0]) + u[0] * (y.a[1] - x.a[1]);
    const par = retas.filter((y) => Math.abs(y.L - x.L) <= maxVao && Math.abs(u[0] * (y.b[1] - y.a[1]) - u[1] * (y.b[0] - y.a[0])) / y.L < 0.02 && Math.abs(off(y)) <= maxVao
      && Math.min(dist(y.a, x.a) + dist(y.b, x.b), dist(y.a, x.b) + dist(y.b, x.a)) <= maxVao * 0.4 + 2 * Math.abs(off(y)));
    if (new Set(par.map((y) => Math.round(off(y) * 2))).size >= 3) for (const y of par) ids.add(y.t.id);
  }
  return ids;
}

function segmentosDe(t: Traco): [P, P][] {
  const s: [P, P][] = [];
  for (let i = 0; i + 1 < t.pontos.length; i++) s.push([t.pontos[i], t.pontos[i + 1]]);
  if (t.fechado && t.pontos.length > 2) s.push([t.pontos[t.pontos.length - 1], t.pontos[0]]);
  return s.filter(([a, b]) => dist(a, b) > 1e-6);
}

function dentroDoPoligono(p: P, poly: P[]) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}
const areaPoligono = (p: P[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const perimetroPoligono = (p: P[]) => p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0);

// ------------------------------------------------------------------ nomes e usos dos ambientes
const USOS: [RegExp, string, boolean][] = [
  [/\b(quarto|dormit|su[ií]te)/i, "quarto", false],
  [/\b(sal[aã]o?|estar|jantar|living)/i, "sala", false],
  [/\b(cozinha|copa)/i, "cozinha", false],
  [/\b(banh|wc\b|lavabo|sanit)/i, "banheiro", false],
  [/\b(servi[cç]o|lavanderia)/i, "servico", false],
  [/\b(circula|hall|corredor)/i, "circulacao", false],
  [/\b(varanda|sacada|terra[cç]o|abrigo|garagem|quintal|deck|externa|cal[cç]ada|p[aá]tio)/i, "ambiente", true],
];
function usoDoNome(nome: string): { uso: string; externo: boolean } {
  for (const [re, uso, externo] of USOS) if (re.test(nome)) return { uso, externo };
  return { uso: "ambiente", externo: false };
}
const tituloAmbiente = (s: string) => s.toLocaleLowerCase("pt-BR").replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase("pt-BR")).replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (m) => m.toLowerCase());

// ------------------------------------------------------------------ leitura
/** Ajustes feitos na conferência: escala por dois pontos e linhas que fecham ambientes (coordenadas da folha, em pt). */
export type AjustesLeitura = { ptPorMetro?: number; limites?: [P, P][] };
export type OpcoesLeitura = AjustesLeitura & { semParedes?: boolean };

/**
 * Lê a folha. Paredes que não fecham nenhum ambiente nem têm portas ou janelas não são edificação
 * (rede, guarda-corpo, eixo): a folha é lida de novo só como levantamento.
 */
export function reconhecer(folha: FolhaPdf, opcoes: OpcoesLeitura = {}): Leitura {
  const l = lerFolha(folha, opcoes);
  if (!opcoes.semParedes && l.origem !== "escaneada" && l.paredes.length && !l.aberturas.length && !fechaAmbiente.get(l)) {
    const r = lerFolha(folha, { ...opcoes, semParedes: true });
    r.notas.unshift("As linhas grossas não fecham nenhum ambiente: a folha foi lida como levantamento (áreas, traçados e símbolos), não como edificação.");
    return r;
  }
  return l;
}

/** Leituras cujas paredes fecham algum espaço (além da própria faixa da parede). */
const fechaAmbiente = new WeakMap<Leitura, boolean>();

function lerFolha(folha: FolhaPdf, opcoes: OpcoesLeitura): Leitura {
  let fecha = false;
  const avisos: string[] = [];
  const notas: string[] = [];
  const destino = new Map<number, Destino>();
  const marcar = (ids: number[], d: Destino) => { for (const i of ids) if (!destino.has(i)) destino.set(i, d); };
  // Moldura da prancha, barra de escala e vistas auxiliares (seção, perfil, elevação) ficam fora das medidas.
  // Prancha real com títulos de vista ("PLANTA BAIXA / 1 : 50"): lê só a planta principal; as outras vistas
  // (outras plantas do mesmo pavimento, cortes, detalhes) não somam.
  const vp = vistasDaPrancha(folha, (t) => ehMoldura(t, folha));
  const vistas = vp ? [] : vistasAuxiliares(folha);
  const principal = vp && vp.principal != null ? vp.vistas[vp.principal] : null;
  const barras = barrasDeEscala(folha);
  const caixaT = (t: Traco) => { const xs = t.pontos.map((p) => p[0]), ys = t.pontos.map((p) => p[1]); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
  for (const t of folha.tracos) {
    const c = caixaT(t);
    if (ehMoldura(t, folha) || barras.some((b) => c.x0 >= b.x0 && c.x1 <= b.x1 && c.y0 >= b.y0 && c.y1 <= b.y1)) destino.set(t.id, "moldura e escala");
    else if (naVista([(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2], vistas)) destino.set(t.id, "vista auxiliar");
  }
  if (vp) {
    for (const t of folha.tracos) {
      if (destino.has(t.id)) continue;
      const v = vp.vistaDoTraco.get(t.id);
      if (v == null) { if (!principal || !dentroDaCaixa(t.pontos[0], principal.caixa)) destino.set(t.id, "moldura e escala"); }
      else if (v !== vp.principal) destino.set(t.id, "vista auxiliar");
    }
  }
  const tracos = folha.tracos.filter((t) => !destino.has(t.id));
  const textosNaVista = new Set(folha.textos.filter((t) => {
    if (naVista([t.x, t.y], vistas)) return true;
    if (!vp) return false;
    if (principal && dentroDaCaixa([t.x, t.y], principal.caixa, 2)) return principal.textos.includes(t.id);
    const v = vistaDoTexto(t, vp);
    return v != null || !principal;
  }).map((t) => t.id));
  const etiquetasDoDesenho = new Set(folha.textos.filter((t) => ETIQUETA.test(t.texto)).map((t) => t.texto));
  const legenda = lerLegenda(folha.textos, etiquetasDoDesenho);
  const convDe = (linha: "tracejada" | "dupla" | "contorno") => legenda.convencoes.find((c) => c.padrao.linha === linha);
  const textosUsados = new Set<number>();

  // Origem da folha: vetorial (traços), escaneada (só imagem) ou híbrida.
  const areaFolha = folha.largura * folha.altura;
  const areaImagens = folha.imagens.reduce((s, i) => s + i.largura * i.altura, 0);
  const origem: Leitura["origem"] = tracos.length < 8 && areaImagens > areaFolha * 0.3 ? "escaneada"
    : tracos.length >= 8 && areaImagens > areaFolha * 0.3 ? "hibrida" : tracos.length < 8 ? "vazia" : "vetorial";

  // ---------------------------------------------------------------- 1. paredes, pilares e áreas
  const comContorno = tracos.filter((t) => t.contorno && t.espessura > 0 && luz(t.contorno) < 0.55);
  // Camadas do CAD gravadas no PDF: com uma camada de paredes, só ela entra como parede (móveis e hachuras ficam fora,
  // mesmo desenhados com a mesma pena).
  const camadasParede = [...new Set(tracos.map((t) => t.camada).filter((c): c is string => !!c && CAMADA_PAREDE.test(c)))];
  const daParede = (t: Traco) => !camadasParede.length || (!!t.camada && camadasParede.includes(t.camada));
  const paraParede = comContorno.filter(daParede);
  if (camadasParede.length) notas.push(`Paredes pela camada do desenho: ${camadasParede.join(", ")}.`);
  const penas = comContorno.map((t) => t.espessura);
  // Pena fina de referência (cotas, chamadas): o quartil inferior, para os símbolos não puxarem o limite para cima.
  const penaTipica = (() => { const v = [...penas].sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 4)] : 0.5; })();
  let limiteParede = Math.max(1.5, penaTipica * 2.2);
  const segParede: Seg[] = [];
  const sem = !!opcoes.semParedes;
  // Vidro e caixilho (feixe de retas finas a menos de ~25 cm entre si na escala 1:50) ficam fora das paredes.
  const vidros = feixesDeVidro(comContorno.filter((t) => t.espessura < 0.6), 14);
  for (const t of paraParede) {
    if (sem || t.espessura < limiteParede || t.curvo || t.tracejado || vidros.has(t.id)) continue;
    // Contorno de polígono com preenchimento claro é a borda de uma área (canteiro, piso), não parede.
    if (t.fechado && t.preenchimento && luz(t.preenchimento) >= 0.8 && luz(t.preenchimento) < 0.985) continue;
    for (const [a, b] of segmentosDe(t)) if (dist(a, b) >= t.espessura * 1.2) segParede.push({ a, b, w: t.espessura, traco: t.id });
  }
  // Traço de outra cor sobre a parede: janela marcada (ex.: "em azul: janelas"). Sai da parede e vira vão com janela.
  const marcadores: Seg[] = [];
  const corDe = (i: number) => tracos.find((t) => t.id === i)?.contorno;
  if (segParede.length) {
    const porCor = new Map<string, number>();
    for (const sg of segParede) porCor.set(corDe(sg.traco) ?? "", (porCor.get(corDe(sg.traco) ?? "") ?? 0) + dist(sg.a, sg.b));
    const corParede = [...porCor].sort((a, b) => b[1] - a[1])[0][0];
    for (let i = segParede.length - 1; i >= 0; i--) {
      const sg = segParede[i];
      if (corDe(sg.traco) === corParede) continue;
      if (segParede.some((o) => o !== sg && corDe(o.traco) === corParede && sobrePosto(sg, o))) { marcadores.push(sg); segParede.splice(i, 1); }
    }
  }
  // Traço branco grosso sobre a parede: máscara que abre o vão (porta desenhada por cima da parede contínua).
  const mascaras: Seg[] = sem ? [] : tracos.filter((t) => t.contorno && luz(t.contorno) >= 0.95 && !t.curvo && t.espessura >= 1.5)
    .flatMap((t) => segmentosDe(t).map(([a, b]) => ({ a, b, w: t.espessura, traco: t.id })))
    .filter((m) => segParede.some((o) => sobrePosto(m, o)));
  // Linha dupla: duas linhas paralelas com um vão entre elas são uma parede só (eixo no meio).
  const dupla = convDe("dupla");
  for (let i = 0; i < segParede.length; i++) for (let j = i + 1; j < segParede.length; j++) {
    const A = segParede[i], B = segParede[j];
    const m = paredeDupla(A, B);
    if (!m) continue;
    segParede.splice(j, 1); segParede[i] = { ...m, sit: dupla?.situacao, conv: dupla?.frase, divisoria: /divis/i.test(dupla?.significado ?? "") };
    j = i;
  }
  // Paredes pelas faces (Revit, ArchiCAD): duas linhas na pena de corte com a parede entre elas.
  let porFaces = false;
  let espessuraMinima = 0;
  let penaFaces = 0;
  if (!sem && segParede.length === 0) {
    const pena = penaDeCorte(paraParede);
    if (pena) {
      const den = principal?.escala ?? Number(folha.textos.map((t) => t.texto).join(" ").match(/\b1\s*[:/]\s*(\d{2,4})\b/)?.[1] ?? 50);
      const ptm = 72 / 0.0254 / (den || 50);
      const trechos = paredesPorFaces(paraParede, pena, 0.03 * ptm, 0.5 * ptm);
      if (trechos.length) {
        segParede.push(...trechos);
        limiteParede = pena * 0.95;
        porFaces = true;
        espessuraMinima = 0.03 * ptm;
        penaFaces = pena;
      }
    }
  }
  // Paredes em linha dupla (padrão comum de CAD): sem traço grosso nem preenchimento, a parede é o espaço
  // entre duas linhas finas paralelas próximas. Entra quando a folha não tem paredes no outro padrão,
  // ou quando a legenda diz o que a linha dupla é (só os pares que encostam nas paredes).
  const semVidro = paraParede.filter((t) => !vidros.has(t.id));
  const paredesDuplas = sem ? [] : segParede.length === 0 ? linhasDuplas(semVidro, folha)
    : dupla ? linhasDuplas(semVidro.filter((t) => t.espessura < limiteParede), folha).filter((d) => [d.a, d.b].every((q) => segParede.some((o) => distSeg(q, o.a, o.b) <= o.w * 1.5 + 2)))
      .map((d) => ({ ...d, sit: dupla.situacao, conv: dupla.frase, divisoria: /divis/i.test(dupla.significado) })) : [];
  // Linha dupla solta, sem encostar em nenhuma outra parede, é móvel desenhado com contorno duplo (cama, mesa, armário),
  // e linha dupla mais fina que uma parede real (6 cm, a menor divisória de drywall) também não é parede.
  if (segParede.length === 0 && paredesDuplas.length > 1) {
    const ptmD = 72 / 0.0254 / (principal?.escala ?? Number(folha.textos.map((t) => t.texto).join(" ").match(/\b1\s*[:/]\s*(\d{2,4})\b/)?.[1] ?? 50));
    const encosta = (d: Seg, o: Seg) => [d.a, d.b].some((q) => distSeg(q, o.a, o.b) <= (d.w + o.w) / 2 + 2);
    for (let i = paredesDuplas.length - 1; i >= 0; i--) {
      const d = paredesDuplas[i];
      if (d.w < 0.06 * ptmD || !paredesDuplas.some((o) => o !== d && encosta(d, o))) paredesDuplas.splice(i, 1);
    }
  }
  segParede.push(...paredesDuplas);
  // Tracejado que vai de parede a parede, quando a legenda diz o que ele é (ex.: "tracejado: divisória a remover").
  const tracejada = convDe("tracejada");
  if (tracejada && segParede.length) {
    for (const t of tracos) {
      if (!t.tracejado || t.curvo || !t.contorno || t.espessura < 0.8) continue;
      for (const [a, b] of segmentosDe(t)) {
        if (![a, b].every((q) => segParede.some((o) => distSeg(q, o.a, o.b) <= o.w * 1.5 + 2))) continue;
        segParede.push({ a, b, w: Math.max(t.espessura, mediana(segParede.map((x) => x.w)) * 0.6), traco: t.id, sit: tracejada.situacao, conv: tracejada.frase, divisoria: /divis/i.test(tracejada.significado) });
      }
    }
  }
  const contornoConv = convDe("contorno");
  if (contornoConv) for (const sg of segParede) if (!sg.sit) { sg.sit = contornoConv.situacao; sg.conv = contornoConv.frase; }
  const pilaresPt: { r: Ret; traco: number }[] = [];
  const areasPt: { pontos: P[]; traco: number; cor?: string }[] = [];
  for (const t of tracos) {
    if (!t.preenchimento) continue;
    const l = luz(t.preenchimento);
    const r = retangulo(t);
    if (l < 0.45 && r && !sem && r.larg >= espessuraMinima && daParede(t)) {
      if (r.comp / r.larg >= 2.5) {
        const u: P = [Math.cos(r.ang), Math.sin(r.ang)];
        segParede.push({ a: [r.cx - (u[0] * r.comp) / 2, r.cy - (u[1] * r.comp) / 2], b: [r.cx + (u[0] * r.comp) / 2, r.cy + (u[1] * r.comp) / 2], w: r.larg, traco: t.id });
      } else if (r.comp / r.larg < 1.6) pilaresPt.push({ r, traco: t.id });
    } else if (l >= 0.8 && l < 0.985 && t.pontos.length >= 3 && t.fechado !== false) {
      const xs = t.pontos.map((p) => p[0]), ys = t.pontos.map((p) => p[1]);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      if (w * h > areaFolha * 0.6 || w < 4 || h < 4) continue;
      if (!t.curvo) areasPt.push({ pontos: t.pontos, traco: t.id, cor: t.preenchimento });
    }
  }
  marcar(segParede.map((s) => s.traco), "parede");
  marcar(segParede.flatMap((s) => (s.par != null ? [s.par] : [])), "parede");
  marcar(paredesDuplas.map((s) => s.par), "parede");
  marcar(pilaresPt.map((p) => p.traco), "pilar");
  marcar(areasPt.map((a) => a.traco), "contorno de área");
  // Fundo branco atrás de textos (rótulos com máscara).
  for (const t of tracos) {
    if (t.preenchimento && luz(t.preenchimento) >= 0.985 && !t.contorno) marcar([t.id], "fundo de texto");
  }

  // Linhas de parede: mesmo ângulo e mesmo alinhamento, em pedaços ao longo do eixo.
  type PecaPt = { t0: number; t1: number; w: number; traco: number; sit?: SituacaoLida; conv?: string; divisoria?: boolean };
  type Linha = { u: P; n: P; c: number; pecas: PecaPt[]; marcas: { t0: number; t1: number; traco: number }[] };
  const linhas: Linha[] = [];
  for (const s of segParede) {
    const L = dist(s.a, s.b);
    let u: P = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L];
    if (u[0] < -1e-9 || (Math.abs(u[0]) < 1e-9 && u[1] < 0)) u = [-u[0], -u[1]];
    const n: P = [-u[1], u[0]];
    const c = n[0] * s.a[0] + n[1] * s.a[1];
    let linha = linhas.find((l) => Math.abs(l.u[0] * u[1] - l.u[1] * u[0]) < 0.017 && Math.abs(l.c - c) <= Math.max(s.w, ...l.pecas.map((p) => p.w)) / 2);
    if (!linha) { linha = { u, n, c, pecas: [], marcas: [] }; linhas.push(linha); }
    const t0 = linha.u[0] * s.a[0] + linha.u[1] * s.a[1], t1 = linha.u[0] * s.b[0] + linha.u[1] * s.b[1];
    linha.pecas.push({ t0: Math.min(t0, t1), t1: Math.max(t0, t1), w: s.w, traco: s.traco, sit: s.sit, conv: s.conv, divisoria: s.divisoria });
  }
  for (const l of linhas) {
    l.pecas.sort((p, q) => p.t0 - q.t0);
    // Junta pedaços sobrepostos ou encostados.
    const juntas: Linha["pecas"] = [];
    for (const p of l.pecas) {
      const ult = juntas[juntas.length - 1];
      if (ult && p.t0 <= ult.t1 + Math.min(ult.w, p.w) * 0.3 && ult.sit === p.sit) { ult.t1 = Math.max(ult.t1, p.t1); ult.w = Math.max(ult.w, p.w); }
      else juntas.push({ ...p });
    }
    l.pecas = juntas;
    // Máscaras (vão aberto por cima) e marcas de janela cortam a parede.
    for (const m of [...mascaras, ...marcadores]) {
      const L = dist(m.a, m.b);
      if (Math.abs(l.u[0] * (m.b[1] - m.a[1]) - l.u[1] * (m.b[0] - m.a[0])) / L > 0.02) continue;
      const off = l.n[0] * m.a[0] + l.n[1] * m.a[1] - l.c;
      const w = Math.max(...l.pecas.map((p) => p.w), 0);
      if (Math.abs(off) > w / 2 + 1) continue;
      const m0 = Math.min(l.u[0] * m.a[0] + l.u[1] * m.a[1], l.u[0] * m.b[0] + l.u[1] * m.b[1]), m1 = Math.max(l.u[0] * m.a[0] + l.u[1] * m.a[1], l.u[0] * m.b[0] + l.u[1] * m.b[1]);
      if (!l.pecas.some((p) => p.t0 < m1 && p.t1 > m0)) continue;
      l.pecas = l.pecas.flatMap((p) => p.t1 <= m0 || p.t0 >= m1 ? [p] : [...(p.t0 < m0 - 0.5 ? [{ ...p, t1: m0 }] : []), ...(p.t1 > m1 + 0.5 ? [{ ...p, t0: m1 }] : [])]);
      if (marcadores.includes(m)) l.marcas.push({ t0: m0, t1: m1, traco: m.traco });
      marcar([m.traco], "abertura");
    }
  }
  const retsParede = linhas.flatMap((l) => l.pecas.map((p) => {
    const a: P = [l.u[0] * p.t0 + l.n[0] * l.c, l.u[1] * p.t0 + l.n[1] * l.c];
    const b: P = [l.u[0] * p.t1 + l.n[0] * l.c, l.u[1] * p.t1 + l.n[1] * l.c];
    const h = p.w / 2;
    return [[a[0] + l.n[0] * h, a[1] + l.n[1] * h], [b[0] + l.n[0] * h, b[1] + l.n[1] * h], [b[0] - l.n[0] * h, b[1] - l.n[1] * h], [a[0] - l.n[0] * h, a[1] - l.n[1] * h]] as P[];
  }));

  // ---------------------------------------------------------------- 2. textos: cotas, ambientes, referências
  const caixa = (() => {
    let ps = [...retsParede.flat(), ...areasPt.flatMap((a) => a.pontos), ...pilaresPt.flatMap((p) => p.r.pontos)];
    // Sem paredes nem áreas (rede, traçado): vale o desenho todo.
    if (!ps.length) ps = tracos.flatMap((t) => t.pontos);
    if (!ps.length) return null;
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  })();
  const perto = (t: TextoPdf, m: number) => !!caixa && t.x >= caixa.x0 - m && t.x <= caixa.x1 + m && t.y >= caixa.y0 - m && t.y <= caixa.y1 + m;
  const textos = juntarLinhas(folha.textos);
  const todoTexto = folha.textos.map((t) => t.texto).join(" ");
  const semEscalaDeclarada = /sem\s+escala|fora\s+de\s+escala|n[aã]o\s+escal/i.test(todoTexto);
  const escritas = todoTexto.match(/\b(?:esc(?:ala)?\.?\s*)?1\s*[:/]\s*(\d{2,4})\b/i);
  const escalaEscrita = principal?.escala ? `1:${principal.escala}` : escritas ? `1:${escritas[1]}` : null;

  // Etiqueta de ambiente do Revit e afins: nome e, logo abaixo, a área ("13,41 m²") em outra linha.
  const areasSoltas = folha.textos.filter((t) => !textosNaVista.has(t.id) && /^\d{1,5}(?:[.,]\d{1,2})?\s*m²$/.test(t.texto.trim()));
  const areaSob = (t: TextoPdf) => areasSoltas.find((a) => a.y > t.y && a.y - t.y <= Math.max(t.altura, a.altura) * 3.2 && Math.abs(a.x - t.x) <= Math.max(t.largura, a.largura) / 2 + 2);
  const cotasBrutas: { t: TextoPdf; valor: number; unidade: CotaLida["unidade"] }[] = [];
  const rotulos: TextoPdf[] = [];
  const declaradas: { t: TextoPdf; rotulo: string; valor: number; rotuloId?: number }[] = [];
  for (const t of textos) {
    if (textosNaVista.has(t.id) || t.texto.trim().length < 2 && !/\d/.test(t.texto) || barras.some((b) => t.x >= b.x0 && t.x <= b.x1 && t.y >= b.y0 && t.y <= b.y1)) continue;
    const s = t.texto.replace(/\s+/g, " ").trim();
    for (const m of s.matchAll(/([A-Za-zÀ-ú][A-Za-zÀ-ú ]{1,30}?)\s+(\d{1,5}(?:[.,]\d{1,2})?)\s*m²(?!\s+de\b)/gi)) {
      declaradas.push({ t, rotulo: m[1].trim(), valor: Number(m[2].replace(".", "").replace(",", ".")) });
    }
    const m = s.match(NUMERO);
    if (m && perto(t, 60)) {
      const temDecimal = m[2] != null;
      const v = Number(`${m[1]}.${m[2] ?? "0"}`);
      if (m[3]) {
        const u = m[3] as CotaLida["unidade"];
        const vm = v / (u === "cm" ? 100 : u === "mm" ? 1000 : 1);
        if (vm >= 0.05 && vm <= 2000) cotasBrutas.push({ t, valor: vm, unidade: u });
      } else if (temDecimal && v >= 0.1 && v <= 500) cotasBrutas.push({ t, valor: v, unidade: "m" });
      else if (!temDecimal && v >= 30 && v < 1000) cotasBrutas.push({ t, valor: v / 100, unidade: "cm" });
      else if (!temDecimal && v >= 1000 && v < 100000) cotasBrutas.push({ t, valor: v / 1000, unidade: "mm" });
      continue;
    }
    if (/m²/.test(s) || !perto(t, 2)) { notas.push(s); continue; }
    if (ETIQUETA.test(s) && !(/^[A-Z]{2,3}$/.test(s) && usoDoNome(s).uso !== "ambiente")) continue;
    if (/^[A-Za-zÀ-ú][A-Za-zÀ-ú0-9 .\-/]{1,40}$/.test(s) && (/[a-zà-ú]{3}/i.test(s) || usoDoNome(s).uso !== "ambiente" || areaSob(t))) rotulos.push(t);
    else notas.push(s);
  }

  {
    // Com etiquetas de ambiente (nome + área), textos de outro tamanho e sem área são anotações (móvel, painel), não ambientes.
    const comArea = rotulos.filter((t) => areaSob(t));
    if (comArea.length >= 1) {
      const alturas = comArea.map((t) => t.altura);
      for (let i = rotulos.length - 1; i >= 0; i--) {
        const t = rotulos[i];
        if (!areaSob(t) && !alturas.some((h) => Math.abs(h - t.altura) < 0.3)) { notas.push(t.texto); rotulos.splice(i, 1); }
      }
    }
    for (const t of comArea) {
      const a = areaSob(t)!;
      declaradas.push({ t: a, rotulo: tituloAmbiente(t.texto), valor: Number(a.texto.replace(/\s*m²/, "").replace(".", "").replace(",", ".")), rotuloId: t.id });
      const i = notas.indexOf(a.texto);
      if (i >= 0) notas.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------- 3. escala pelas cotas
  const direcaoDe = (t: TextoPdf): P => { const a = (t.angulo * Math.PI) / 180; return [Math.cos(a), -Math.sin(a)]; };
  type Cand = { de: P; ate: P; comp: number; tipo: TipoCota; distancia: number; traco?: number };
  const obstaculos = [...retsParede.map((p) => ({ pontos: p, parede: true })), ...areasPt.map((a) => ({ pontos: a.pontos, parede: false })), ...pilaresPt.map((p) => ({ pontos: p.r.pontos, parede: false }))];
  // Linhas finas e retas que ainda não têm destino: podem ser a própria linha de cota.
  const linhasFinas = tracos.filter((t) => t.contorno && !t.curvo && !destino.has(t.id) && t.espessura < limiteParede)
    .flatMap((t) => segmentosDe(t).map(([a, b]) => ({ a, b, traco: t.id })));
  // Onde outras linhas finas cruzam uma linha de cota (posição ao longo dela).
  const cruzamentos = new Map<string, number[]>();
  const linhasCruzando = (f: { a: P; b: P; traco: number }) => {
    const k = `${f.traco}:${f.a[0]},${f.a[1]}`;
    const ja = cruzamentos.get(k);
    if (ja) return ja;
    const L = dist(f.a, f.b), fu: P = [(f.b[0] - f.a[0]) / L, (f.b[1] - f.a[1]) / L];
    const r: number[] = [];
    for (const o of linhasFinas) {
      if (o.traco === f.traco) continue;
      const e: P = [o.b[0] - o.a[0], o.b[1] - o.a[1]];
      const den = fu[0] * e[1] - fu[1] * e[0];
      if (Math.abs(den) < 0.3 * Math.hypot(e[0], e[1])) continue;
      const w: P = [o.a[0] - f.a[0], o.a[1] - f.a[1]];
      const tt = (w[0] * e[1] - w[1] * e[0]) / den, ss = (w[0] * fu[1] - w[1] * fu[0]) / den;
      if (ss >= -0.05 && ss <= 1.05 && tt >= -0.5 && tt <= L + 0.5) r.push(tt);
    }
    cruzamentos.set(k, r);
    return r;
  };
  const candidatos = cotasBrutas.map(({ t }): Cand[] => {
    const d = direcaoDe(t);
    const c: P = [t.x, t.y];
    const lista: Cand[] = [];
    const dentroDeParede = retsParede.some((p) => dentroDoPoligono(c, p));
    // a) raio ao longo do texto, dos dois lados, até a primeira face.
    const eventos = (sinal: 1 | -1, comAreas: boolean) => {
      const ev: { t: number; parede: boolean; saida?: number }[] = [];
      for (const o of obstaculos) {
        if (!comAreas && !o.parede) continue;
        const ts: number[] = [];
        const ps = o.pontos;
        for (let i = 0; i < ps.length; i++) {
          const a = ps[i], b = ps[(i + 1) % ps.length];
          const e: P = [b[0] - a[0], b[1] - a[1]];
          const den = d[0] * e[1] - d[1] * e[0];
          if (Math.abs(den) < 1e-9) continue;
          const w: P = [a[0] - c[0], a[1] - c[1]];
          const tt = (w[0] * e[1] - w[1] * e[0]) / den;
          const ss = (w[0] * d[1] - w[1] * d[0]) / den;
          if (ss >= -1e-6 && ss <= 1 + 1e-6) ts.push(tt * sinal);
        }
        const pos = ts.filter((x) => x > 0.01).sort((x, y) => x - y);
        if (!pos.length) continue;
        if (o.parede) { if (pos.length >= 2) ev.push({ t: pos[0], parede: true, saida: pos[pos.length - 1] }); }
        else ev.push({ t: pos[0], parede: false });
      }
      return ev.sort((x, y) => x.t - y.t)[0];
    };
    if (!dentroDeParede) for (const comAreas of [false, true]) {
      const mais = eventos(1, comAreas), menos = eventos(-1, comAreas);
      if (mais && menos && (comAreas ? !(mais.parede && menos.parede) : true)) {
        const ponto = (s: number): P => [c[0] + d[0] * s, c[1] + d[1] * s];
        const variantes: [number, number, TipoCota][] = [[menos.t, mais.t, "livre"]];
        if (mais.parede && menos.parede) {
          variantes.push([(menos.t + menos.saida!) / 2, (mais.t + mais.saida!) / 2, "eixo"], [menos.saida!, mais.saida!, "externa"]);
        }
        for (const [a, b, tipo] of variantes) if (!lista.some((x) => Math.abs(x.comp - (a + b)) < 0.3)) lista.push({ de: ponto(-a), ate: ponto(b), comp: a + b, tipo, distancia: 0 });
      }
    }
    // b) extensão do que está ao lado do texto (cota externa, fora do desenho).
    const n: P = [-d[1], d[0]];
    const u0 = c[0] * d[0] + c[1] * d[1], v0 = c[0] * n[0] + c[1] * n[1];
    const alcance = t.altura * 6;
    // Cada linha de parede entra pelo eixo e também até a face externa das paredes que a encontram nas pontas.
    const linhasInteiras = linhas.flatMap((l) => [0, 1].map((k) => ({ l, k }))).map(({ l, k }) => {
      const h = Math.max(...l.pecas.map((p) => p.w)) / 2;
      const t0 = Math.min(...l.pecas.map((p) => p.t0)) - k * h, t1 = Math.max(...l.pecas.map((p) => p.t1)) + k * h;
      const a: P = [l.u[0] * t0 + l.n[0] * l.c, l.u[1] * t0 + l.n[1] * l.c], b: P = [l.u[0] * t1 + l.n[0] * l.c, l.u[1] * t1 + l.n[1] * l.c];
      return { pontos: [[a[0] + l.n[0] * h, a[1] + l.n[1] * h], [b[0] + l.n[0] * h, b[1] + l.n[1] * h], [b[0] - l.n[0] * h, b[1] - l.n[1] * h], [a[0] - l.n[0] * h, a[1] - l.n[1] * h]] as P[] };
    });
    const feitos = [...linhasInteiras, ...obstaculos.filter((o) => !o.parede)].map((o) => {
      const us = o.pontos.map((p) => p[0] * d[0] + p[1] * d[1]), vs = o.pontos.map((p) => p[0] * n[0] + p[1] * n[1]);
      return { umin: Math.min(...us), umax: Math.max(...us), vmin: Math.min(...vs), vmax: Math.max(...vs) };
    });
    for (const f of feitos) {
      if (v0 >= f.vmin && v0 <= f.vmax) continue;
      const acima = v0 > f.vmax;
      const borda = acima ? f.vmax : f.vmin;
      const h = Math.abs(v0 - borda);
      if (h > alcance || u0 < f.umin - t.largura / 2 || u0 > f.umax + t.largura / 2) continue;
      const ponto = (u: number): P => [d[0] * u + n[0] * borda, d[1] * u + n[1] * borda];
      if (!lista.some((x) => Math.abs(x.comp - (f.umax - f.umin)) < 0.5)) lista.push({ de: ponto(f.umin), ate: ponto(f.umax), comp: f.umax - f.umin, tipo: "extensao", distancia: h });
      // Une as peças com a mesma borda que se encostam (parede + parede, varanda + abrigo).
      let lo = f.umin, hi = f.umax, mudou = true;
      while (mudou) {
        mudou = false;
        for (const g of feitos) {
          const bg = acima ? g.vmax : g.vmin;
          if (Math.abs(bg - borda) > 1 || (acima ? v0 <= g.vmax : v0 >= g.vmin)) continue;
          if (g.umin <= hi + 1 && g.umax >= lo - 1 && (g.umin < lo - 1e-6 || g.umax > hi + 1e-6)) { lo = Math.min(lo, g.umin); hi = Math.max(hi, g.umax); mudou = true; }
        }
      }
      if (!lista.some((x) => Math.abs(x.comp - (hi - lo)) < 0.5)) lista.push({ de: ponto(lo), ate: ponto(hi), comp: hi - lo, tipo: "extensao", distancia: h });
    }
    // c) a linha de cota desenhada junto do texto (com ou sem setas e traços nas pontas).
    for (const f of linhasFinas) {
      const L = dist(f.a, f.b);
      if (L < t.largura) continue;
      const fu: P = [(f.b[0] - f.a[0]) / L, (f.b[1] - f.a[1]) / L];
      if (Math.abs(fu[0] * d[1] - fu[1] * d[0]) > 0.02) continue;
      const h = Math.abs((c[0] - f.a[0]) * -fu[1] + (c[1] - f.a[1]) * fu[0]);
      const s0 = (c[0] - f.a[0]) * fu[0] + (c[1] - f.a[1]) * fu[1];
      if (h > t.altura * 1.8 || s0 < 0 || s0 > L) continue;
      // Linha de cota com traços de chamada ou tiques cruzando: a medida vai de um tique ao outro em volta do texto
      // (a linha costuma passar um pouco dos tiques, e numa cota corrida há vários tiques na mesma linha).
      let antes = -Infinity, depois = Infinity;
      for (const x of linhasCruzando(f)) {
        if (x < s0 - 0.5 && x > antes) antes = x;
        if (x > s0 + 0.5 && x < depois) depois = x;
      }
      if (Number.isFinite(antes) && Number.isFinite(depois) && depois - antes >= t.largura * 0.8) {
        const pt = (q: number): P => [f.a[0] + fu[0] * q, f.a[1] + fu[1] * q];
        lista.push({ de: pt(antes), ate: pt(depois), comp: depois - antes, tipo: "linha", distancia: h, traco: f.traco });
        continue;
      }
      lista.push({ de: f.a, ate: f.b, comp: L, tipo: "linha", distancia: h, traco: f.traco });
    }
    return lista;
  });

  let ptPorMetro: number | null = opcoes.ptPorMetro ?? null;
  let metodo: Escala["metodo"] = ptPorMetro ? "manual" : "nenhuma";
  const erroDe = (comp: number, valor: number, s: number) => Math.abs(comp / s / valor - 1);
  if (!ptPorMetro) {
    // Hipóteses: a escala de cada candidato; vence a que explica mais cotas (até 3%).
    let melhor: { s: number; votos: number; erro: number } | null = null;
    for (let i = 0; i < cotasBrutas.length; i++) {
      for (const c of candidatos[i]) {
        const s = c.comp / cotasBrutas[i].valor;
        let votos = 0, erro = 0;
        cotasBrutas.forEach((k, j) => {
          const e = Math.min(...candidatos[j].map((x) => erroDe(x.comp, k.valor, s)), Infinity);
          if (e <= 0.03) { votos++; erro += e; }
        });
        if (!melhor || votos > melhor.votos || (votos === melhor.votos && erro < melhor.erro)) melhor = { s, votos, erro };
      }
    }
    if (melhor && melhor.votos >= 2) {
      const usadas: number[] = [];
      cotasBrutas.forEach((k, j) => {
        // A linha de cota desenhada é a medida do desenhista: vale antes das extensões, se concordar.
        const ord = candidatos[j].map((x) => ({ x, e: erroDe(x.comp, k.valor, melhor!.s) })).sort((a, b) => a.e - b.e);
        const best = (ord[0] && ord.find((c) => c.x.tipo === "linha" && c.e <= ord[0].e + 0.005)) || ord[0];
        if (best && best.e <= 0.05) usadas.push(best.x.comp / k.valor);
      });
      ptPorMetro = mediana(usadas);
      metodo = "cotas";
    } else if (escalaEscrita && !semEscalaDeclarada) {
      ptPorMetro = 72 / 0.0254 / Number(escalaEscrita.split(":")[1]);
      metodo = "escala-escrita";
    } else {
      // Sem cotas e sem escala escrita: pela largura das portas. Arco de um quarto de volta com a folha saindo
      // do centro; o raio mais comum é a porta de 0,80 m (a de uso geral em residências e salas).
      const raios: number[] = [];
      const retasF = tracos.filter((t) => !t.curvo && t.pontos.length === 2);
      for (const t of tracos) {
        if (!t.curvo || t.fechado) continue;
        const ar = arcoDePontos(t.pontos);
        if (!ar) continue;
        const a = t.pontos[0], b = t.pontos[t.pontos.length - 1], r = ar.raio;
        if (r < 8 || Math.abs(dist(a, b) - r * Math.SQRT2) > r * 0.15) continue;
        const temFolha = retasF.some((f) => [f.pontos[0], f.pontos[1]].some((q) => dist(q, ar.centro) < r * 0.08) && Math.abs(dist(f.pontos[0], f.pontos[1]) - r) < r * 0.1);
        if (temFolha) raios.push(r);
      }
      if (raios.length) {
        raios.sort((x, y) => x - y);
        // Grupo de raios iguais (3%) com mais portas; empate fica com o maior (porta comum é maior que a do banheiro).
        let melhorR = raios[0], melhorN = 0;
        for (const r of raios) { const n = raios.filter((x) => Math.abs(x / r - 1) <= 0.03).length; if (n >= melhorN) { melhorN = n; melhorR = r; } }
        let s = melhorR / 0.8;
        // Aproxima de uma escala usual quando fica a menos de 5% dela.
        const usual = [20, 25, 50, 75, 100, 125, 200].map((d) => 72 / 0.0254 / d).find((u) => Math.abs(s / u - 1) <= 0.05);
        if (usual) s = usual;
        ptPorMetro = s;
        metodo = "portas";
        avisos.push(`Escala estimada pela largura das portas (${raios.length} ${raios.length === 1 ? "porta" : "portas"} de 0,80 m${usual ? `, 1:${Math.round(72 / 0.0254 / s)}` : ""}). Confira com uma medida conhecida em "Calibrar por dois pontos".`);
      }
    }
  }

  const cotas: CotaLida[] = cotasBrutas.map((k, i) => {
    const ang = ((k.t.angulo % 180) + 180) % 180;
    const direcao = ang < 5 || ang > 175 ? "horizontal" : Math.abs(ang - 90) < 5 ? "vertical" : "inclinada";
    const base: CotaLida = { textoId: k.t.id, valor: k.valor, texto: k.t.texto, unidade: k.unidade, direcao, situacao: "sem-associacao" };
    if (!ptPorMetro || !candidatos[i].length) return base;
    const ordem: Record<TipoCota, number> = { linha: 0, livre: 0, extensao: 0.001, eixo: 0.004, externa: 0.006 };
    const best = candidatos[i].map((x) => ({ x, e: erroDe(x.comp, k.valor, ptPorMetro!) + ordem[x.tipo] + x.distancia * 1e-5 })).sort((a, b) => a.e - b.e)[0];
    const desenhado = best.x.comp / ptPorMetro;
    const e = Math.abs(desenhado / k.valor - 1);
    if (e > 0.25) return base;
    return {
      ...base, de: best.x.de, ate: best.x.ate, tipo: best.x.tipo, desenhado: r3(desenhado), diferenca: r3(desenhado - k.valor), tracoDaLinha: best.x.traco,
      situacao: e <= 0.02 ? "confere" : e <= 0.05 ? "pequena" : "diverge",
    };
  });
  marcar(cotas.flatMap((c) => (c.tracoDaLinha != null ? [c.tracoDaLinha] : [])), "linha de cota");
  const usadas = cotas.filter((c) => c.situacao === "confere" || c.situacao === "pequena");
  const escalaDir = (dir: CotaLida["direcao"]) => { const v = usadas.filter((c) => c.direcao === dir).map((c) => (c.desenhado! * ptPorMetro!) / c.valor); return v.length ? mediana(v) : null; };
  const sH = ptPorMetro ? escalaDir("horizontal") : null, sV = ptPorMetro ? escalaDir("vertical") : null;
  const escala: Escala = {
    ptPorMetro: ptPorMetro ? Math.round(ptPorMetro * 10000) / 10000 : null, metodo,
    horizontal: sH ? Math.round(sH * 10000) / 10000 : null, vertical: sV ? Math.round(sV * 10000) / 10000 : null,
    distorcao: sH && sV ? Math.round((sH / sV - 1) * 10000) / 10000 : null,
    cotasUsadas: usadas.length, semEscalaDeclarada, escalaEscrita,
  };
  if (escalaEscrita && metodo === "cotas" && ptPorMetro) {
    const dif = ptPorMetro / (72 / 0.0254 / Number(escalaEscrita.slice(2))) - 1;
    if (Math.abs(dif) > 0.03) avisos.push(`A escala escrita na folha (${escalaEscrita}) não confere com as cotas (${(dif * 100).toFixed(1).replace(".", ",")}%). Foi adotada a das cotas; a folha pode ter sido impressa ampliada ou reduzida.`);
  }
  if (escala.distorcao != null && Math.abs(escala.distorcao) > 0.02) avisos.push(`As cotas horizontais e verticais indicam escalas diferentes (${(escala.distorcao * 100).toFixed(1).replace(".", ",")}%). O desenho pode estar deformado.`);

  const vazio: Leitura = {
    versao: VERSAO_LEITOR, folha: { numero: folha.numero, largura: folha.largura, altura: folha.altura, rotacao: folha.rotacao }, origem, escala, cotas,
    ...(opcoes.ptPorMetro || opcoes.limites?.length ? { ajustes: { ...(opcoes.ptPorMetro ? { ptPorMetro: opcoes.ptPorMetro } : {}), ...(opcoes.limites?.length ? { limites: opcoes.limites } : {}) } } : {}),
    paredes: [], aberturas: [], ambientes: [], pecas: [], areasDeclaradas: declaradas.map((d) => ({ textoId: d.t.id, rotulo: d.rotulo, valor: d.valor, calculado: null, criterio: "", diferenca: null })),
    areaConstruida: null, contornoConstruido: [], pendencias: [], avisos, notas, destinos: contarDestinos(folha.tracos, destino), naoUsados: [],
    legenda: {
      convencoes: legenda.convencoes, alturaParedes: legenda.alturaParedes, materialParedes: legenda.materialParedes, alturaDivisorias: legenda.alturaDivisorias, terreno: legenda.terreno, ausencias: legenda.ausencias, camadas: legenda.camadas,
      frases: legenda.frases.map((f) => f.texto).filter((f) => f.length > 12).slice(0, 80),
      etiquetas: Object.fromEntries(Object.entries(legenda.etiquetas).filter(([, e]) => e.descricao || e.situacao).map(([k, e]) => [k, { descricao: e.descricao, situacao: e.situacao }])),
    },
    ...(sem ? { semParedes: true } : {}),
  };
  if (origem === "escaneada") {
    avisos.push("Folha escaneada (imagem): não há traços para o leitor reconhecer. As medidas precisam vir das cotas da folha.");
    return { ...vazio, pendencias: [{ id: "pd-escaneada", campo: "Traçado", alvo: `Folha ${folha.numero}`, afeta: "Todas as quantidades", comoCompletar: "Anexe o PDF exportado do CAD, se houver. Sem ele, desenhe as paredes no modo construção com as cotas da folha; a imagem fica guardada aqui para consulta.", elementos: [] }] };
  }
  // Folha sem planta: só cortes, vistas ou perspectivas (com título), ou capa, índice e notas (sem desenho).
  if (vp && vp.principal == null) {
    notas.push(`Folha só com ${vp.vistas.map((v) => v.titulo).join(", ")}: corte, vista e perspectiva não entram no orçamento.`);
    return { ...vazio, semPlanta: true };
  }
  if (segParede.length <= 2 && !areasPt.length && tracos.length < 30 && cotasBrutas.length < 2) {
    notas.push("Folha sem desenho de planta (capa, índice, notas ou imagem): nada a orçar.");
    return { ...vazio, semPlanta: true };
  }
  if (!ptPorMetro) {
    avisos.push(segParede.length ? "Não foi possível calibrar pelas cotas. Marque dois pontos e informe a distância real." : "Nenhuma parede reconhecida nesta folha.");
    return { ...vazio, pendencias: [{ id: "pd-escala", campo: "Escala", alvo: `Folha ${folha.numero}`, afeta: "Todas as medidas", comoCompletar: "Clique em \"Calibrar por dois pontos\", marque uma medida conhecida e digite o valor.", elementos: [] }] };
  }
  const s = ptPorMetro;
  const M = (p: P): P => [r3(p[0] / s), r3(p[1] / s)];
  const levantarResto = (ambs: AmbienteLido[]) => {
    const usados = new Set<number>();
    for (const [id, d] of destino) {
      // Com as vistas da prancha separadas, o que está fora da planta principal já tem destino.
      if (d === "vista auxiliar" && !vp) continue;
      if (d === "contorno de área") {
        const a = areasPt.find((x) => x.traco === id);
        if (a && !ambs.some((r) => r.textoIds.length && (dentroDoPoligono(centroDe(a.pontos.map(M)), r.contorno) || r.contorno.every((q) => dentroDoPoligono(q, expandir(a.pontos.map(M), 0.05)))))) continue;
      }
      usados.add(id);
    }
    const lev = levantar({ folha, ptPorMetro: s, legenda, vistas, usados, textosUsados });
    marcar(lev.tracosUsados, "levantamento");
    return lev;
  };
  if (sem) {
    const lev = levantarResto([]);
    if (!lev.areas.length && !lev.trechos.length && !lev.simbolos.length) avisos.push("Nada mensurável reconhecido nesta folha: nem paredes, nem áreas, traçados ou símbolos.");
    const naoUsados = folha.tracos.filter((t) => !destino.has(t.id)).map((t) => t.id);
    return { ...vazio, levantamento: lev, pendencias: lev.pendencias, avisos: [...avisos, ...lev.avisos], destinos: contarDestinos(folha.tracos, destino), naoUsados };
  }

  // ---------------------------------------------------------------- 4. aberturas nos vãos das linhas de parede
  const finos: Seg[] = [];
  for (const t of tracos) {
    if (!t.contorno || t.espessura >= limiteParede || t.curvo) continue;
    for (const [a, b] of segmentosDe(t)) finos.push({ a: M(a), b: M(b), w: t.espessura / s, traco: t.id });
  }
  const curvas = tracos.filter((t) => t.curvo && t.contorno);
  type Peca = { t0: number; t1: number; w: number; tracos: number[]; sit?: SituacaoLida; conv?: string; divisoria?: boolean };
  type LinhaM = { u: P; n: P; c: number; pecas: Peca[]; marcas: { t0: number; t1: number; traco: number }[]; aberturas: { t0: number; t1: number; tipo: "porta" | "janela"; lado?: "esquerda" | "direita"; sentido?: "A" | "B"; tracos: number[] }[] };
  const linhasM: LinhaM[] = linhas.map((l) => ({
    u: l.u, n: l.n, c: l.c / s, pecas: l.pecas.map((p) => ({ t0: p.t0 / s, t1: p.t1 / s, w: p.w / s, tracos: [p.traco], sit: p.sit, conv: p.conv, divisoria: p.divisoria })),
    marcas: l.marcas.map((m) => ({ t0: m.t0 / s, t1: m.t1 / s, traco: m.traco })), aberturas: [],
  }));
  // Junta os tracos de origem por pedaço (mais de um traço pode formar o mesmo pedaço).
  for (const l of linhasM) for (const p of l.pecas) {
    p.tracos = segParede.filter((sg) => {
      const pa = (sg.a[0] * l.u[0] + sg.a[1] * l.u[1]) / s, pb = (sg.b[0] * l.u[0] + sg.b[1] * l.u[1]) / s;
      const off = ((sg.a[0] * l.n[0] + sg.a[1] * l.n[1]) / s) - l.c;
      return Math.abs(off) <= p.w && Math.min(pa, pb) >= p.t0 - 0.01 && Math.max(pa, pb) <= p.t1 + 0.01;
    }).map((sg) => sg.traco);
  }
  // Arcos de porta: dobradiça (centro), ponta na posição fechada e ponto do meio (lado para onde abre).
  const arcosPorta: { c: P; fechada: P; meio: P; tracos: number[] }[] = [];
  if (porFaces) for (const t of curvas) {
    const ar = arcoDePontos(t.pontos);
    if (!ar) continue;
    const r = ar.raio / s;
    const ps = t.pontos.map(M);
    const a = ps[0], b = ps[ps.length - 1], c = M(ar.centro);
    if (r < 0.45 || r > 1.4 || Math.abs(dist(a, b) - r * Math.SQRT2) > r * 0.3) continue;
    const folhaEm = (q: P) => finos.some((f) => (dist(f.a, c) < 0.1 && dist(f.b, q) < 0.12) || (dist(f.b, c) < 0.1 && dist(f.a, q) < 0.12));
    const fechada = folhaEm(a) && !folhaEm(b) ? b : folhaEm(b) && !folhaEm(a) ? a : null;
    if (!fechada) continue;
    const aberta = fechada === a ? b : a;
    arcosPorta.push({ c, fechada, meio: aberta, tracos: [t.id, ...finos.filter((f) => [f.a, f.b].some((q) => dist(q, c) < 0.1) && [f.a, f.b].some((q) => dist(q, aberta) < 0.15)).map((f) => f.traco)] });
  }
  // Porta junto de uma parede perpendicular: a parede continua até a outra (verga sobre a porta). Um pedaço
  // mínimo no encontro faz o vão aparecer entre os pedaços, e a porta é lida como em qualquer vão.
  if (arcosPorta.length) for (const l of linhasM) {
    if (!l.pecas.length) continue;
    const extras: Peca[] = [];
    for (const lado of [1, -1] as const) {
      const fim = lado === 1 ? Math.max(...l.pecas.map((p) => p.t1)) : Math.min(...l.pecas.map((p) => p.t0));
      const w = Math.max(...l.pecas.map((p) => p.w));
      let melhor: { t: number; w2: number } | null = null;
      for (const l2 of linhasM) {
        if (l2 === l) continue;
        const den = l.u[0] * l2.u[1] - l.u[1] * l2.u[0];
        if (Math.abs(den) < 0.5) continue;
        // Ponto da linha l: u*t + n*c; na linha l2: n2·x = c2.
        const t = (l2.c - (l2.n[0] * l.n[0] + l2.n[1] * l.n[1]) * l.c) / (l2.n[0] * l.u[0] + l2.n[1] * l.u[1]);
        const x: P = [l.u[0] * t + l.n[0] * l.c, l.u[1] * t + l.n[1] * l.c];
        const t2 = l2.u[0] * x[0] + l2.u[1] * x[1];
        const peca = l2.pecas.find((p) => t2 >= p.t0 - w && t2 <= p.t1 + w);
        if (!peca) continue;
        const d = (t - fim) * lado - peca.w / 2;
        if (d < 0.4 || d > 1.4) continue;
        if (!melhor || Math.abs(t - fim) < Math.abs(melhor.t - fim)) melhor = { t, w2: peca.w };
      }
      if (!melhor) continue;
      const borda = melhor.t - (lado * melhor.w2) / 2;
      const emLinha = (q: P) => [q[0] * l.u[0] + q[1] * l.u[1], q[0] * l.n[0] + q[1] * l.n[1] - l.c] as const;
      const temPorta = arcosPorta.some((ar) => {
        const [tc, oc] = emLinha(ar.c), [tq, oq] = emLinha(ar.fechada);
        const lo = Math.min(fim, borda) - 0.2, hi = Math.max(fim, borda) + 0.2;
        return Math.abs(oc) <= w / 2 + 0.25 && Math.abs(oq) <= w / 2 + 0.25 && tc >= lo && tc <= hi && tq >= lo && tq <= hi;
      });
      if (!temPorta) continue;
      const p0 = lado === 1 ? borda : borda - 0.01;
      extras.push({ t0: p0, t1: p0 + 0.01, w: l.pecas[0].w, tracos: [], sit: l.pecas[0].sit, conv: l.pecas[0].conv, divisoria: l.pecas[0].divisoria });
    }
    if (extras.length) l.pecas = [...l.pecas, ...extras].sort((a, b) => a.t0 - b.t0);
  }
  const usados = new Set<number>();
  for (const l of linhasM) {
    const novas: Peca[] = [];
    for (const p of l.pecas) {
      const ant = novas[novas.length - 1];
      if (!ant) { novas.push({ ...p }); continue; }
      const g0 = ant.t1, g1 = p.t0, g = g1 - g0;
      const w = Math.max(ant.w, p.w);
      const emLinha = (q: P) => [q[0] * l.u[0] + q[1] * l.u[1], q[0] * l.n[0] + q[1] * l.n[1] - l.c] as const;
      let abertura: LinhaM["aberturas"][number] | null = null;
      if (g < 0.3) { ant.t1 = p.t1; ant.tracos.push(...p.tracos); continue; }
      const marca = l.marcas.find((m) => Math.min(m.t1, g1) - Math.max(m.t0, g0) >= g * 0.7);
      if (marca) abertura = { t0: g0, t1: g1, tipo: "janela", tracos: [marca.traco] };
      if (!abertura && g <= 4 && porFaces) {
        // Porta pelo arco de giro (Revit e afins): a dobradiça e a ponta fechada do arco ficam no vão.
        const cands = arcosPorta.map((ar) => {
          const [tc, oc] = emLinha(ar.c), [tq, oq] = emLinha(ar.fechada);
          if (Math.abs(oc) > w / 2 + 0.25 || Math.abs(oq) > w / 2 + 0.25) return null;
          const lo = Math.min(tc, tq), hi = Math.max(tc, tq);
          if (lo < g0 - 0.2 || hi > g1 + 0.2 || hi - lo < g * 0.35) return null;
          return { ar, tc, om: emLinha(ar.meio)[1] };
        }).filter(Boolean) as { ar: (typeof arcosPorta)[number]; tc: number; om: number }[];
        if (cands.length) {
          const c0 = cands[0];
          abertura = { t0: g0, t1: g1, tipo: "porta", lado: Math.abs(c0.tc - g0) <= Math.abs(c0.tc - g1) ? "esquerda" : "direita", sentido: c0.om >= 0 ? "A" : "B", tracos: cands.flatMap((x) => x.ar.tracos) };
        }
      }
      if (!abertura && g <= 4) {
        // Porta: folha perpendicular saindo de uma ponta do vão, com o giro (reta ou arco) até a outra ponta.
        for (const f of finos) {
          const [ta, oa] = emLinha(f.a), [tb, ob] = emLinha(f.b);
          if (Math.abs(ta - tb) > 0.03) continue;
          const comp = Math.abs(oa - ob);
          if (comp < g * 0.65 || comp > g * 1.4) continue;
          const base = Math.abs(oa) < Math.abs(ob) ? { t: ta, o: oa, fim: ob } : { t: tb, o: ob, fim: oa };
          if (Math.abs(base.o) > w / 2 + 0.06) continue;
          const ponta = Math.abs(base.t - g0) < 0.08 ? "ini" : Math.abs(base.t - g1) < 0.08 ? "fim" : null;
          if (!ponta) continue;
          const outra = ponta === "ini" ? g1 : g0;
          const giro = finos.filter((x) => x.traco !== f.traco && [x.a, x.b].some((q) => { const [tq, oq] = emLinha(q); return Math.abs(tq - base.t) < 0.06 && Math.abs(oq - base.fim) < 0.06; })
            && [x.a, x.b].some((q) => { const [tq, oq] = emLinha(q); return Math.abs(tq - outra) < 0.08 && Math.abs(oq) < w / 2 + 0.06; }));
          const arcos = curvas.filter((cv) => {
            const ps = cv.pontos.map((q) => emLinha(M(q)));
            return ps.some(([tq, oq]) => Math.abs(tq - outra) < 0.08 && Math.abs(oq) < w / 2 + 0.06) && ps.some(([tq, oq]) => Math.abs(tq - base.t) < 0.08 && Math.abs(oq - base.fim) < 0.08);
          });
          // Sem o giro (reta ou arco) a linha pode ser hachura ou cota: não basta para ser porta.
          if (!giro.length && !arcos.length) continue;
          abertura = {
            t0: g0, t1: g1, tipo: "porta", lado: ponta === "ini" ? "esquerda" : "direita", sentido: base.fim >= 0 ? "A" : "B",
            tracos: [f.traco, ...giro.map((x) => x.traco), ...arcos.map((x) => x.id)],
          };
          break;
        }
        if (!abertura) {
          // Janela: duas ou mais linhas finas paralelas dentro da faixa da parede, do tamanho do vão
          // (a borda de uma área ou de uma hachura passa direto pelo vão e não conta).
          const paralelas = finos.filter((f) => {
            const [ta, oa] = emLinha(f.a), [tb, ob] = emLinha(f.b);
            if (Math.abs(oa - ob) > 0.02 || Math.abs(oa) > w / 2 + 0.04) return false;
            const lo = Math.min(ta, tb), hi = Math.max(ta, tb);
            return lo >= g0 - 0.12 && hi <= g1 + 0.12 && Math.min(hi, g1) - Math.max(lo, g0) >= g * 0.7;
          });
          const offs = [...new Set(paralelas.map((f) => Math.round(emLinha(f.a)[1] * 100)))];
          if (offs.length >= 2) abertura = { t0: g0, t1: g1, tipo: "janela", tracos: paralelas.map((f) => f.traco) };
        }
      }
      if (abertura) {
        l.aberturas.push(abertura);
        abertura.tracos.forEach((i) => usados.add(i));
        ant.t1 = p.t1; ant.tracos.push(...p.tracos);
      } else novas.push({ ...p });
    }
    l.pecas = novas;
  }
  marcar([...usados], "abertura");

  // ---------------------------------------------------------------- 5. paredes (eixo), com encontros ajustados
  type ParedeT = { a: P; b: P; w: number; tracos: number[]; linha: LinhaM; t0: number; t1: number; sit?: SituacaoLida; conv?: string; divisoria?: boolean };
  const paredesT: ParedeT[] = [];
  for (const l of linhasM) for (const p of l.pecas) {
    const pt = (t: number): P => [l.u[0] * t + l.n[0] * l.c, l.u[1] * t + l.n[1] * l.c];
    paredesT.push({ a: pt(p.t0), b: pt(p.t1), w: p.w, tracos: p.tracos, linha: l, t0: p.t0, t1: p.t1, sit: p.sit, conv: p.conv, divisoria: p.divisoria });
  }
  const cruzamento = (p: ParedeT, q: ParedeT): P | null => {
    const d1: P = [p.b[0] - p.a[0], p.b[1] - p.a[1]], d2: P = [q.b[0] - q.a[0], q.b[1] - q.a[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (dist(p.a, p.b) < 1e-6 || dist(q.a, q.b) < 1e-6 || Math.abs(den) < 1e-9 * dist(p.a, p.b) * dist(q.a, q.b)) return null;
    const w: P = [q.a[0] - p.a[0], q.a[1] - p.a[1]];
    const t = (w[0] * d2[1] - w[1] * d2[0]) / den;
    return [p.a[0] + d1[0] * t, p.a[1] + d1[1] * t];
  };
  for (let volta = 0; volta < 2; volta++) {
    for (const p of paredesT) {
      for (const ponta of ["a", "b"] as const) {
        let melhor: { x: P; d: number } | null = null;
        for (const q of paredesT) {
          if (q === p) continue;
          const x = cruzamento(p, q);
          if (!x) continue;
          const d = dist(p[ponta], x);
          const tol = Math.max(p.w, q.w) * 0.9 + 0.02;
          if (d > tol) continue;
          // O cruzamento precisa cair dentro da outra parede (com folga de meia espessura).
          const Lq = dist(q.a, q.b);
          const tq = ((x[0] - q.a[0]) * (q.b[0] - q.a[0]) + (x[1] - q.a[1]) * (q.b[1] - q.a[1])) / Lq;
          if (tq < -p.w || tq > Lq + p.w) continue;
          if (!melhor || d < melhor.d) melhor = { x, d };
        }
        if (melhor) p[ponta] = melhor.x;
      }
    }
  }
  // Pedaço que encolheu até virar ponto nos encontros não é parede.
  for (let i = paredesT.length - 1; i >= 0; i--) if (dist(paredesT[i].a, paredesT[i].b) < 1e-3) paredesT.splice(i, 1);
  paredesT.sort((p, q) => (Math.min(p.a[1], p.b[1]) - Math.min(q.a[1], q.b[1])) || (Math.min(p.a[0], p.b[0]) - Math.min(q.a[0], q.b[0])));
  const paredes: ParedeLida[] = paredesT.map((p, i) => {
    const alt = p.divisoria ? legenda.alturaDivisorias ?? legenda.alturaParedes : legenda.alturaParedes;
    return {
      id: `w${i + 1}`, a: [r3(p.a[0]), r3(p.a[1])], b: [r3(p.b[0]), r3(p.b[1])], espessura: r3(p.w), tracos: [...new Set(p.tracos)], nome: `Parede ${i + 1}`,
      ...(p.sit ? { situacao: p.sit, convencao: p.conv } : {}), ...(alt ? { altura: alt.valor, fonteAltura: alt.frase } : {}),
    };
  });
  const aberturas: AberturaLida[] = [];
  paredesT.forEach((p, i) => {
    const L = dist(p.a, p.b);
    for (const ab of p.linha.aberturas) {
      const meio = (ab.t0 + ab.t1) / 2;
      const c: P = [p.linha.u[0] * meio + p.linha.n[0] * p.linha.c, p.linha.u[1] * meio + p.linha.n[1] * p.linha.c];
      const pos = ((c[0] - p.a[0]) * (p.b[0] - p.a[0]) + (c[1] - p.a[1]) * (p.b[1] - p.a[1])) / L;
      if (pos < 0 || pos > L) continue;
      // Lado e face no sentido a→b da parede final (a linha tem o mesmo sentido que u).
      const mesmo = (p.b[0] - p.a[0]) * p.linha.u[0] + (p.b[1] - p.a[1]) * p.linha.u[1] >= 0;
      const lado = ab.lado ? (mesmo ? ab.lado : ab.lado === "esquerda" ? "direita" : "esquerda") : undefined;
      const sentido = ab.sentido ? (mesmo ? ab.sentido : ab.sentido === "A" ? "B" : "A") : undefined;
      aberturas.push({ id: "", tipo: ab.tipo, paredeId: paredes[i].id, posicao: r3(pos), largura: r2(ab.t1 - ab.t0), lado, sentido, tracos: ab.tracos, centro: [r3(c[0]), r3(c[1])] });
    }
  });
  aberturas.sort((a, b) => (a.centro[1] - b.centro[1]) || (a.centro[0] - b.centro[0])).forEach((a, i) => { a.id = `o${i + 1}`; });
  const contaPortas = { porta: 0, janela: 0 };
  // Nome provisório; o nome definitivo (com o ambiente) vem depois de achar os ambientes.

  // ---------------------------------------------------------------- 6. ambientes (preenchimento entre as paredes)
  const areasM = areasPt.map((a) => ({ pontos: a.pontos.map(M), traco: a.traco }));
  const pilaresM = pilaresPt.map((p) => ({ c: M([p.r.cx, p.r.cy]), lado: p.r.comp / s, traco: p.traco }));
  const todos = [...paredes.flatMap((p) => [p.a, p.b]), ...areasM.flatMap((a) => a.pontos), ...pilaresM.map((p) => p.c)];
  const ambientes: AmbienteLido[] = [];
  let areaConstruida: number | null = null;
  let contornoConstruido: P[] = [];
  let tracoSimples = false;
  if (todos.length) {
    const xs = todos.map((p) => p[0]), ys = todos.map((p) => p[1]);
    const X0 = Math.min(...xs) - 0.6, Y0 = Math.min(...ys) - 0.6, X1 = Math.max(...xs) + 0.6, Y1 = Math.max(...ys) + 0.6;
    const cel = Math.max(0.01, Math.max(X1 - X0, Y1 - Y0) / 1600);
    const W = Math.ceil((X1 - X0) / cel), H = Math.ceil((Y1 - Y0) / cel);
    const parede = new Uint8Array(W * H);
    const pintar = (poly: P[], grade: Uint8Array, v = 1) => {
      const pxs = poly.map((p) => p[0]), pys = poly.map((p) => p[1]);
      const i0 = Math.max(0, Math.floor((Math.min(...pxs) - X0) / cel)), i1 = Math.min(W - 1, Math.ceil((Math.max(...pxs) - X0) / cel));
      const j0 = Math.max(0, Math.floor((Math.min(...pys) - Y0) / cel)), j1 = Math.min(H - 1, Math.ceil((Math.max(...pys) - Y0) / cel));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (dentroDoPoligono([X0 + (i + 0.5) * cel, Y0 + (j + 0.5) * cel], poly)) grade[j * W + i] = v;
    };
    const faixaDaParede = (p: ParedeLida, extra = 0): P[] => {
      const L = dist(p.a, p.b) || 1;
      const u: P = [(p.b[0] - p.a[0]) / L, (p.b[1] - p.a[1]) / L], n: P = [-u[1], u[0]];
      const h = p.espessura / 2, e = h + extra;
      return [[p.a[0] - u[0] * e + n[0] * h, p.a[1] - u[1] * e + n[1] * h], [p.b[0] + u[0] * e + n[0] * h, p.b[1] + u[1] * e + n[1] * h],
        [p.b[0] + u[0] * e - n[0] * h, p.b[1] + u[1] * e - n[1] * h], [p.a[0] - u[0] * e - n[0] * h, p.a[1] - u[1] * e - n[1] * h]];
    };
    for (const p of paredes) pintar(faixaDaParede(p), parede);
    // Limites de ambiente que não são parede (só para separar os ambientes, sem custo):
    // vãos de porta entre pedaços alinhados de parede, a porta junto de uma parede perpendicular,
    // o tracejado de vão que vai de parede a parede e o vidro curvo que liga duas paredes.
    const tiraEntre = (a: P, b: P, w: number): P[] => {
      const L = dist(a, b) || 1, n: P = [-(b[1] - a[1]) / L * w / 2, (b[0] - a[0]) / L * w / 2];
      return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]];
    };
    const naParede = (q: P, tol: number) => paredes.some((p) => distSeg(q, p.a, p.b) <= p.espessura / 2 + tol);
    // Linhas traçadas na conferência ("Fechar ambiente"): só separam ambientes, sem custo.
    // As pontas avançam 15 cm para encostar na parede mesmo com o clique um pouco antes dela.
    for (const [a0, b0] of opcoes.limites ?? []) {
      const a = M(a0), b = M(b0), L = dist(a, b);
      if (L < 0.05) continue;
      const u: P = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      pintar(tiraEntre([a[0] - u[0] * 0.15, a[1] - u[1] * 0.15], [b[0] + u[0] * 0.15, b[1] + u[1] * 0.15], 0.05), parede);
    }
    if (!porFaces) {
      // Vidro ou caixilho entre duas paredes: feixe de três ou mais linhas finas paralelas, do mesmo tamanho,
      // com as duas pontas encostadas em parede. Fecha o ambiente (a frente de vidro da sala de reunião).
      const retas = tracos.filter((t) => t.contorno && !t.curvo && !t.preenchimento && t.pontos.length === 2 && !destino.has(t.id))
        .map((t) => { const a = M(t.pontos[0]), b = M(t.pontos[1]); return { t, a, b, L: dist(a, b) }; }).filter((x) => x.L >= 0.5);
      const usadas = new Set<number>();
      for (const x of retas) {
        if (usadas.has(x.t.id)) continue;
        const u: P = [(x.b[0] - x.a[0]) / x.L, (x.b[1] - x.a[1]) / x.L];
        const off = (y: (typeof retas)[number]) => -u[1] * (y.a[0] - x.a[0]) + u[0] * (y.a[1] - x.a[1]);
        const par = retas.filter((y) => Math.abs(u[0] * (y.b[1] - y.a[1]) - u[1] * (y.b[0] - y.a[0])) / y.L < 0.02 && Math.abs(off(y)) <= 0.3
          && Math.min(dist(y.a, x.a) + dist(y.b, x.b), dist(y.a, x.b) + dist(y.b, x.a)) <= 0.1 + 2 * Math.abs(off(y)));
        if (new Set(par.map((y) => Math.round(off(y) * 100))).size < 3) continue;
        if (!par.every((y) => naParede(y.a, 0.2) && naParede(y.b, 0.2))) continue;
        for (const y of par) { usadas.add(y.t.id); pintar(tiraEntre(y.a, y.b, 0.05), parede); }
        marcar(par.map((y) => y.t.id), "abertura");
      }
    }
    if (porFaces) {
      // Vértices dos traços que não são parede, para saber se há algo desenhado num vão.
      const grade = new Map<string, P[]>();
      const chave = (q: P) => `${Math.floor(q[0] / 0.25)},${Math.floor(q[1] / 0.25)}`;
      for (const t of tracos) if (destino.get(t.id) !== "parede" && t.contorno) for (const q of t.pontos.map(M)) { const k = chave(q); if (!grade.has(k)) grade.set(k, []); grade.get(k)!.push(q); }
      const algoNaFaixa = (poly: P[]) => {
        const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
        for (let x = Math.floor(Math.min(...xs) / 0.25); x <= Math.floor(Math.max(...xs) / 0.25); x++) for (let y = Math.floor(Math.min(...ys) / 0.25); y <= Math.floor(Math.max(...ys) / 0.25); y++)
          if ((grade.get(`${x},${y}`) ?? []).some((q) => dentroDoPoligono(q, poly))) return true;
        return false;
      };
      // 0. Hachura cheia das paredes cortadas (a cor que está dentro das paredes): pilares e ressaltos também separam.
      const porCor = new Map<string, { dentro: number; total: number; polys: P[][] }>();
      for (const t of tracos) {
        if (!t.preenchimento || luz(t.preenchimento) >= 0.8 || t.pontos.length < 3) continue;
        const ps = t.pontos.map(M), a = areaPoligono(ps);
        if (a < 1e-4) continue;
        const e = porCor.get(t.preenchimento) ?? { dentro: 0, total: 0, polys: [] };
        e.total += a; e.polys.push(ps);
        if (naParede(centroDe(ps), 0.02)) e.dentro += a;
        porCor.set(t.preenchimento, e);
      }
      const corParede = [...porCor].filter(([, e]) => e.dentro > e.total * 0.5).sort((a, b) => b[1].dentro - a[1].dentro)[0];
      if (corParede) for (const ps of corParede[1].polys) if (ps.some((q) => naParede(q, 0.1))) pintar(ps, parede);
      // Janela da vista (recorte do PDF) que corta as paredes: o desenho acaba ali, então a borda fecha o ambiente.
      for (const r of folha.recortes ?? []) {
        const cs: P[] = [M([r.x0, r.y0]), M([r.x1, r.y0]), M([r.x1, r.y1]), M([r.x0, r.y1])];
        const lados = cs.map((q, i) => [q, cs[(i + 1) % 4]] as [P, P]);
        const cortadas = paredes.filter((p) => [p.a, p.b].some((q) => lados.some(([a, b]) => distSeg(q, a, b) <= p.espessura + 0.05)));
        const dentro = paredes.filter((p) => dentroDoPoligono(p.a, cs) || dentroDoPoligono(p.b, cs));
        if (!cortadas.length || dentro.length < paredes.length * 0.6) continue;
        for (const [a, b] of lados) pintar(tiraEntre(a, b, 0.04), parede);
        if (!notas.some((n) => n.startsWith("A planta foi cortada"))) notas.push("A planta foi cortada pela janela da vista: os ambientes junto do corte vão só até a borda do desenho.");
      }
      // 1. Porta: o arco de giro vai da folha aberta até a posição fechada; a reta da dobradiça (centro do arco)
      //    até a ponta fechada é o vão.
      for (const t of tracos) {
        if (!t.curvo || !t.contorno || t.pontos.length < 5) continue;
        const ps = t.pontos.map(M);
        const a = ps[0], b = ps[ps.length - 1], m = ps[Math.floor(ps.length / 2)];
        const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
        if (Math.abs(d) < 1e-9) continue;
        const a2 = a[0] ** 2 + a[1] ** 2, m2 = m[0] ** 2 + m[1] ** 2, b2 = b[0] ** 2 + b[1] ** 2;
        const c: P = [(a2 * (m[1] - b[1]) + m2 * (b[1] - a[1]) + b2 * (a[1] - m[1])) / d, (a2 * (b[0] - m[0]) + m2 * (a[0] - b[0]) + b2 * (m[0] - a[0])) / d];
        const r = dist(c, a);
        if (r < 0.45 || r > 1.4 || Math.abs(dist(c, b) - r) > 0.03 || Math.abs(dist(a, b) - r * Math.SQRT2) > r * 0.25) continue;
        // A folha (reta fina) sai da dobradiça até uma das pontas do arco; a outra ponta é a posição fechada.
        const folhaEm = (q: P) => finos.some((f) => (dist(f.a, c) < 0.08 && dist(f.b, q) < 0.12) || (dist(f.b, c) < 0.08 && dist(f.a, q) < 0.12) || (distSeg(q, f.a, f.b) < 0.06 && distSeg(c, f.a, f.b) < 0.08));
        const fechada = folhaEm(a) && !folhaEm(b) ? b : folhaEm(b) && !folhaEm(a) ? a : naParede(a, 0.15) && !naParede(b, 0.15) ? a : b;
        const u: P = [(fechada[0] - c[0]) / r, (fechada[1] - c[1]) / r];
        pintar(tiraEntre([c[0] - u[0] * 0.08, c[1] - u[1] * 0.08], [fechada[0] + u[0] * 0.08, fechada[1] + u[1] * 0.08], 0.05), parede);
      }
      // 2. Vão entre pedaços alinhados de parede com algo desenhado nele (janela, vidro, caixilho).
      for (const l of linhasM) {
        const ps = paredesT.filter((p) => p.linha === l).sort((a, b) => a.t0 - b.t0);
        for (let i = 0; i + 1 < ps.length; i++) {
          const g = ps[i + 1].t0 - ps[i].t1;
          const faixa = tiraEntre(ps[i].b, ps[i + 1].a, Math.min(ps[i].w, ps[i + 1].w));
          if (g > 0 && g <= 3 && algoNaFaixa(faixa)) pintar(faixa, parede);
        }
      }
      // 3. Tracejado de vão de parede a parede e 4. vidro ou caixilho (pena intermediária) encadeado a partir das paredes.
      // Janela desenhada como feixe de linhas finas paralelas do mesmo tamanho (caixilho e vidro) também entra.
      const retas = tracos.filter((t) => t.contorno && !t.curvo && !t.preenchimento && t.pontos.length === 2 && destino.get(t.id) !== "parede")
        .map((t) => { const a = M(t.pontos[0]), b = M(t.pontos[1]); return { t, a, b, L: dist(a, b) }; }).filter((x) => x.L >= 0.5);
      const doFeixe = new Set<number>();
      for (const x of retas) {
        if (doFeixe.has(x.t.id)) continue;
        const u: P = [(x.b[0] - x.a[0]) / x.L, (x.b[1] - x.a[1]) / x.L];
        const par = retas.filter((y) => Math.abs(u[0] * (y.b[1] - y.a[1]) - u[1] * (y.b[0] - y.a[0])) / y.L < 0.02
          && Math.abs(-u[1] * (y.a[0] - x.a[0]) + u[0] * (y.a[1] - x.a[1])) <= 0.3
          && Math.min(dist(y.a, x.a) + dist(y.b, x.b), dist(y.a, x.b) + dist(y.b, x.a)) <= 0.25 + 2 * Math.abs(-u[1] * (y.a[0] - x.a[0]) + u[0] * (y.a[1] - x.a[1])));
        const offs = new Set(par.map((y) => Math.round((-u[1] * (y.a[0] - x.a[0]) + u[0] * (y.a[1] - x.a[1])) * 100)));
        if (offs.size >= 3) for (const y of par) doFeixe.add(y.t.id);
      }
      const meia = tracos.filter((t) => t.contorno && destino.get(t.id) !== "parede" && !t.preenchimento && luz(t.contorno) < 0.55
        && (t.tracejado ? !t.curvo : t.espessura >= limiteParede * 0.6 || doFeixe.has(t.id))).map((t) => ({ t, ps: t.pontos.map(M) }));
      const polysParede = corParede ? corParede[1].polys : [];
      const pintados = new Set<number>();
      const pontosPintados: P[] = [];
      for (let volta = 0; volta < 6; volta++) {
        let mudou = false;
        for (const { t, ps } of meia) {
          if (pintados.has(t.id)) continue;
          const toca = (q: P) => naParede(q, 0.2) || pontosPintados.some((x) => dist(x, q) < 0.08) || polysParede.some((ps) => dentroDoPoligono(q, expandir(ps, 0.08)));
          const ok = t.tracejado ? toca(ps[0]) && toca(ps[ps.length - 1]) && dist(ps[0], ps[ps.length - 1]) <= 4 : toca(ps[0]) || toca(ps[ps.length - 1]);
          if (!ok) continue;
          pintados.add(t.id); mudou = true;
          pontosPintados.push(ps[0], ps[ps.length - 1]);
          for (let i = 0; i + 1 < ps.length; i++) pintar(tiraEntre(ps[i], ps[i + 1], 0.05), parede);
        }
        if (!mudou) break;
      }
    }

    const preencher = (i0: number, j0: number, livre: (k: number) => boolean) => {
      const marca = new Uint8Array(W * H);
      const fila = [j0 * W + i0];
      marca[fila[0]] = 1;
      let borda = false;
      for (let q = 0; q < fila.length; q++) {
        const k = fila[q], i = k % W, j = (k / W) | 0;
        if (i === 0 || j === 0 || i === W - 1 || j === H - 1) borda = true;
        for (const v of [k - 1, k + 1, k - W, k + W]) {
          if (v < 0 || v >= W * H || marca[v] || !livre(v)) continue;
          if ((v === k - 1 && i === 0) || (v === k + 1 && i === W - 1)) continue;
          marca[v] = 1; fila.push(v);
        }
      }
      return { marca, borda, celulas: fila.length };
    };
    // Faces das paredes e bordas das áreas, para o contorno ficar exato.
    const linhasX: number[] = [], linhasY: number[] = [];
    for (const p of paredes) for (const q of faixaDaParede(p)) { linhasX.push(q[0]); linhasY.push(q[1]); }
    for (const a of areasM) for (const q of a.pontos) { linhasX.push(q[0]); linhasY.push(q[1]); }
    const contorno = (marca: Uint8Array): P[] => ajustar(tracarContorno(marca, W, H).map(([i, j]) => [X0 + i * cel, Y0 + j * cel] as P), linhasX, linhasY, cel * 1.6);
    const celDe = (p: P): [number, number] => [Math.min(W - 1, Math.max(0, Math.floor((p[0] - X0) / cel))), Math.min(H - 1, Math.max(0, Math.floor((p[1] - Y0) / cel)))];

    // Área construída: tudo que o lado de fora não alcança (paredes inclusive).
    const fora = preencher(0, 0, (k) => !parede[k]).marca;
    const dentroMask = new Uint8Array(W * H);
    for (let k = 0; k < W * H; k++) { dentroMask[k] = fora[k] ? 0 : 1; if (!fora[k] && !parede[k]) fecha = true; }
    if (fecha) {
      contornoConstruido = contorno(dentroMask);
      areaConstruida = r2(areaPoligono(contornoConstruido));
      // Parede em traço simples: se as cotas gerais terminam no meio do traço (e não na face de fora dele),
      // o traço é a própria face e a área sai pelo traço, sem a meia espessura da pena.
      const xs = contornoConstruido.map((p) => p[0]), ys = contornoConstruido.map((p) => p[1]);
      const larg = Math.max(...xs) - Math.min(...xs), prof = Math.max(...ys) - Math.min(...ys);
      const wMax = mediana(paredes.map((p) => p.espessura));
      const recuos = cotas.filter((c) => (c.situacao === "confere" || c.situacao === "pequena") && c.desenhado && (c.direcao === "horizontal" || c.direcao === "vertical")).map((c) => {
        const total = c.direcao === "horizontal" ? larg : prof;
        return (total - c.desenhado!) / 2;
      }).filter((d) => d > wMax * 0.3 && d <= wMax * 0.75);
      if (recuos.length && wMax < 0.1) {
        const d = mediana(recuos);
        const r1 = recuar(contornoConstruido, d), r2b = recuar(contornoConstruido, -d);
        contornoConstruido = areaPoligono(r1) < areaPoligono(r2b) ? r1 : r2b;
        areaConstruida = r2(areaPoligono(contornoConstruido));
        tracoSimples = true;
        for (const p of paredes) p.tracoSimples = true;
        notas.push(`Paredes em traço simples (${Math.round(wMax * 100)} cm de pena): as cotas gerais vão até o meio do traço, então a área construída foi medida pelo traço. A espessura real das paredes fica a confirmar.`);
      }
    }

    const regioes: { marca: Uint8Array; rotulos: TextoPdf[]; externo: boolean; area?: (typeof areasM)[number]; semRotulo?: boolean }[] = [];
    for (const t of rotulos) {
      const c = M([t.x, t.y]);
      let [i, j] = celDe(c);
      if (parede[j * W + i]) {
        // Rótulo sobre a parede: procura a célula livre mais próxima.
        let achou = false;
        for (let r = 1; r < 40 && !achou; r++) for (const [di, dj] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
          const ii = i + di, jj = j + dj;
          if (ii >= 0 && jj >= 0 && ii < W && jj < H && !parede[jj * W + ii]) { i = ii; j = jj; achou = true; break; }
        }
      }
      const ja = regioes.find((r) => r.marca[j * W + i]);
      if (ja) { ja.rotulos.push(t); continue; }
      const f = preencher(i, j, (k) => !parede[k]);
      if (!f.borda) { regioes.push({ marca: f.marca, rotulos: [t], externo: false }); continue; }
      // Vazou para fora: é área externa, limitada pelo seu preenchimento (menos as paredes).
      const area = areasM.find((a) => dentroDoPoligono(c, a.pontos));
      if (!area) { avisos.push(`"${t.texto}": ambiente sem contorno fechado. Desenhe o contorno ou feche as paredes.`); continue; }
      const marca = new Uint8Array(W * H);
      pintar(area.pontos, marca);
      if (!tracoSimples) for (let k = 0; k < W * H; k++) if (parede[k]) marca[k] = 0;
      regioes.push({ marca, rotulos: [t], externo: true, area });
    }
    // Etiquetas que dividem o espaço: dois ambientes no mesmo contorno, ou um ambiente bem maior que a área escrita
    // nele (divisória que a planta não desenha). O corte é reto, onde o espaço é mais estreito, guiado pelas áreas escritas.
    const areaCel = cel * cel;
    const declDe = (t: TextoPdf) => declaradas.find((d) => d.rotuloId === t.id)?.valor;
    const celDoRotulo = (t: TextoPdf) => celDe(M([t.x, t.y]));
    const somar = (m: Uint8Array) => { let n = 0; for (let k = 0; k < W * H; k++) n += m[k]; return n; };
    type Corte = { eixo: "x" | "y"; pos: number; largura: number; a: Uint8Array; b: Uint8Array; nota?: string };
    const cortes = (m: Uint8Array, eixo: "x" | "y", de: number, ate: number) => {
      // Células da região por coluna (ou linha) e a largura livre em cada posição.
      const n = eixo === "x" ? W : H, porPos = new Int32Array(n);
      for (let k = 0; k < W * H; k++) if (m[k]) porPos[eixo === "x" ? k % W : (k / W) | 0]++;
      // "antes": área da região antes da posição do corte.
      const lista: { pos: number; largura: number; antes: number }[] = [];
      let acum = 0;
      for (let p = 0; p < Math.min(n - 1, ate); p++) {
        if (p >= Math.max(1, de) && porPos[p]) lista.push({ pos: p, largura: porPos[p] * cel, antes: acum * areaCel });
        acum += porPos[p];
      }
      return lista;
    };
    const partir = (m: Uint8Array, eixo: "x" | "y", pos: number): [Uint8Array, Uint8Array] => {
      const a = new Uint8Array(W * H), b = new Uint8Array(W * H);
      for (let k = 0; k < W * H; k++) if (m[k]) ((eixo === "x" ? k % W : (k / W) | 0) < pos ? a : b)[k] = 1;
      return [a, b];
    };
    const dividirRegiao = (r: (typeof regioes)[number]): (typeof regioes)[number][] => {
      if (r.externo) return [r];
      const total = somar(r.marca) * areaCel;
      if (r.rotulos.length >= 2) {
        // Separa as etiquetas pelo eixo em que estão mais afastadas, no maior intervalo entre elas.
        const cs = r.rotulos.map((t) => ({ t, c: celDoRotulo(t) }));
        const dx = Math.max(...cs.map((x) => x.c[0])) - Math.min(...cs.map((x) => x.c[0])), dy = Math.max(...cs.map((x) => x.c[1])) - Math.min(...cs.map((x) => x.c[1]));
        const eixo: "x" | "y" = dx >= dy ? "x" : "y", ix = eixo === "x" ? 0 : 1;
        cs.sort((a, b) => a.c[ix] - b.c[ix]);
        let k = 0;
        for (let i = 1; i < cs.length - 1; i++) if (cs[i + 1].c[ix] - cs[i].c[ix] > cs[k + 1].c[ix] - cs[k].c[ix]) k = i;
        const lado1 = cs.slice(0, k + 1), lado2 = cs.slice(k + 1);
        const d1 = lado1.map((x) => declDe(x.t)), d2 = lado2.map((x) => declDe(x.t));
        const alvo = d1.every((v) => v != null) && d2.every((v) => v != null) ? (d1 as number[]).reduce((s, v) => s + v, 0) / ((d1 as number[]).reduce((s, v) => s + v, 0) + (d2 as number[]).reduce((s, v) => s + v, 0)) : null;
        const opcoes = cortes(r.marca, eixo, lado1[lado1.length - 1].c[ix] + 1, lado2[0].c[ix]);
        if (!opcoes.length) return [r];
        const minL = Math.min(...opcoes.map((o) => o.largura));
        const nota = (o: { antes: number }) => Math.abs(o.antes / total - (alvo ?? 0));
        // Com as áreas escritas, o corte que melhor as reproduz entre os mais estreitos; sem elas, o mais estreito.
        const melhor = (alvo != null ? opcoes.filter((o) => o.largura <= minL * 1.5 + 0.3).sort((a, b) => nota(a) - nota(b)) : opcoes.sort((a, b) => a.largura - b.largura))[0];
        if (melhor.largura > 4) return [r];
        const [a, b] = partir(r.marca, eixo, melhor.pos);
        return [...dividirRegiao({ ...r, marca: a, rotulos: lado1.map((x) => x.t) }), ...dividirRegiao({ ...r, marca: b, rotulos: lado2.map((x) => x.t) })];
      }
      const d = declDe(r.rotulos[0]);
      if (d == null || total <= d * 1.1 || total - d < 1) return [r];
      // Um ambiente só, bem maior que a área escrita: corta onde o espaço estreita, ou entre a etiqueta e outro nome
      // escrito no mesmo espaço (balcão, área de espera), deixando a área escrita do lado da etiqueta.
      const c = celDoRotulo(r.rotulos[0]);
      const naRegiao = (m: Uint8Array, t: TextoPdf) => { const [i, j] = celDe(M([t.x, t.y])); return m[j * W + i] === 1; };
      const outrosNomes = folha.textos.filter((t) => !textosNaVista.has(t.id) && !rotulos.includes(t) && /^[A-Za-zÀ-ú][A-Za-zÀ-ú .\-/]{3,40}$/.test(t.texto.trim()) && naRegiao(r.marca, t)
        && !r.rotulos.some((x) => x.texto.toLocaleUpperCase("pt-BR").includes(t.texto.trim().toLocaleUpperCase("pt-BR"))));
      let achado: Corte | null = null;
      for (const eixo of ["x", "y"] as const) {
        const ix = eixo === "x" ? 0 : 1;
        const todas = cortes(r.marca, eixo, 0, eixo === "x" ? W : H);
        if (!todas.length) continue;
        const larguraTipica = mediana(todas.map((o) => o.largura));
        for (const o of todas) {
          if (o.largura > 3) continue;
          const ar = c[ix] < o.pos ? o.antes : total - o.antes;
          if (Math.abs(ar - d) / d > 0.06 || total - ar < 0.8) continue;
          if (achado && o.largura >= achado.largura) continue;
          const estreita = o.largura <= larguraTipica * 0.85;
          const ladoDoResto = (t: TextoPdf) => { const q = celDe(M([t.x, t.y]))[ix]; return c[ix] < o.pos ? q >= o.pos : q < o.pos; };
          if (!estreita && !outrosNomes.some(ladoDoResto)) continue;
          const [a, b] = partir(r.marca, eixo, o.pos);
          const [doRotulo, resto] = c[ix] < o.pos ? [a, b] : [b, a];
          achado = { eixo, pos: o.pos, largura: o.largura, a: doRotulo, b: resto };
        }
      }
      if (!achado) return [r];
      // O pedaço que sobra leva o nome de um texto escrito nele, se houver.
      const nomeDoResto = outrosNomes.find((t) => naRegiao(achado!.b, t));
      const resto = { ...r, marca: achado.b, rotulos: nomeDoResto ? [nomeDoResto] : [], semRotulo: !nomeDoResto };
      notas.push(`${tituloAmbiente(r.rotulos[0].texto)}: a área escrita (${fmtM2(d)}) separou ${fmtM2(somar(achado.b) * areaCel)} sem divisória desenhada${nomeDoResto ? ` (${tituloAmbiente(nomeDoResto.texto)})` : ""}. Confira o limite na conferência.`);
      if (nomeDoResto) { const i = notas.indexOf(nomeDoResto.texto); if (i >= 0) notas.splice(i, 1); }
      return [{ ...r, marca: achado.a }, resto];
    };
    for (let i = regioes.length - 1; i >= 0; i--) {
      const partes = dividirRegiao(regioes[i]);
      if (partes.length > 1) regioes.splice(i, 1, ...partes);
    }
    // Dos dois lados de cada linha traçada na conferência: o espaço fechado sem etiqueta vira ambiente sem nome.
    for (const [a0, b0] of opcoes.limites ?? []) {
      const a = M(a0), b = M(b0), L = dist(a, b);
      if (L < 0.05) continue;
      const n: P = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const lado of [1, -1]) {
        const [i, j] = celDe([m[0] + n[0] * 0.15 * lado, m[1] + n[1] * 0.15 * lado]);
        const k = j * W + i;
        if (parede[k] || regioes.some((r) => r.marca[k])) continue;
        const f = preencher(i, j, (v) => !parede[v]);
        if (f.borda || f.celulas * areaCel < 0.5) continue;
        regioes.push({ marca: f.marca, rotulos: [], externo: false, semRotulo: true });
      }
    }
    const hachuradas = new Set<number>();
    // Hachura de piso: linhas finas claras inteiras dentro de uma área preenchida (reticulado de piso).
    for (const t of tracos) {
      if (!t.contorno || t.preenchimento || luz(t.contorno) < 0.6 || t.espessura >= limiteParede || destino.has(t.id)) continue;
      const ps = t.pontos.map(M);
      const area = areasM.find((a) => ps.every((q) => dentroDoPoligono(q, expandir(a.pontos, 0.02))));
      if (area) { hachuradas.add(area.traco); marcar([t.id], "hachura de piso"); }
    }
    // Contorno das áreas (linha fina sobre a borda do preenchimento).
    for (const t of tracos) {
      if (!t.contorno || destino.has(t.id) || t.curvo) continue;
      const ps = t.pontos.map(M);
      if (areasM.some((a) => ps.every((q) => noContorno(q, a.pontos, 0.015)))) marcar([t.id], "contorno de área");
    }
    regioes.forEach((r) => {
      const nome = r.semRotulo ? "Ambiente sem nome" : tituloAmbiente(r.rotulos.map((t) => t.texto).join(" / "));
      const poly = contorno(r.marca);
      if (poly.length < 3) return;
      const { uso, externo } = usoDoNome(nome);
      if (r.rotulos.length > 1) avisos.push(`${r.rotulos.map((t) => t.texto).join(" e ")} ficaram no mesmo contorno. Confira se falta uma parede entre eles.`);
      const pxs = poly.map((p) => p[0]), pys = poly.map((p) => p[1]);
      ambientes.push({
        id: "", nome, uso, externo: r.externo || externo, contorno: poly.map(([x, y]) => [r3(x), r3(y)] as P), area: r2(areaPoligono(poly)), perimetro: r2(perimetroPoligono(poly)),
        textoIds: r.rotulos.map((t) => t.id), hachura: (r.area && hachuradas.has(r.area.traco)) || areasM.some((a) => hachuradas.has(a.traco) && poly.some(() => dentroDoPoligono(centroDe(a.pontos), poly))),
        largura: r2(Math.max(...pxs) - Math.min(...pxs)), profundidade: r2(Math.max(...pys) - Math.min(...pys)),
      });
    });
    // Nomes repetidos ganham número (Quarto 1, Quarto 2), na ordem de leitura (de cima para baixo).
    ambientes.sort((a, b) => (Math.min(...a.contorno.map((p) => p[1])) - Math.min(...b.contorno.map((p) => p[1]))) || (Math.min(...a.contorno.map((p) => p[0])) - Math.min(...b.contorno.map((p) => p[0]))));
    const vezes = new Map<string, number>();
    for (const a of ambientes) vezes.set(a.nome, (vezes.get(a.nome) ?? 0) + 1);
    const contagem = new Map<string, number>();
    ambientes.forEach((a, i) => {
      a.id = `r${i + 1}`;
      if ((vezes.get(a.nome) ?? 0) > 1) { const k = (contagem.get(a.nome) ?? 0) + 1; contagem.set(a.nome, k); a.nome = `${a.nome} ${k}`; }
    });
  }

  // Planta de reforma na mesma prancha: parede pintada "a construir" é nova, "a demolir" sai, e o resto é existente.
  const reforma = vp && porFaces ? areasDeReforma(folha, vp, penaFaces) : null;
  if (reforma) {
    const areasM = reforma.areas.map((a) => ({ ...a, pontos: expandir(a.pontos.map(M), 0.03) }));
    // Cada parede é dividida onde a cor muda (parte nova e parte existente na mesma linha).
    const fraseDe = (sit: SituacaoLida) => reforma.areas.find((a) => a.situacao === sit)?.frase ?? `Sem cor em "${reforma.titulo}"`;
    const divididas: ParedeLida[] = [];
    const novoId = new Map<string, { id: string; t0: number; t1: number }[]>();
    for (const p of paredes) {
      const L = dist(p.a, p.b);
      const n = Math.max(2, Math.ceil(L / 0.05));
      const sitEm = (k: number): SituacaoLida => {
        const q: P = [p.a[0] + ((p.b[0] - p.a[0]) * (k + 0.5)) / n, p.a[1] + ((p.b[1] - p.a[1]) * (k + 0.5)) / n];
        const a = areasM.find((x) => dentroDoPoligono(q, x.pontos));
        return a ? a.situacao : p.situacao ?? "existente";
      };
      const runs: { sit: SituacaoLida; k0: number; k1: number }[] = [];
      for (let k = 0; k < n; k++) { const sit = sitEm(k); const u = runs[runs.length - 1]; if (u && u.sit === sit) u.k1 = k + 1; else runs.push({ sit, k0: k, k1: k + 1 }); }
      // Pedaço menor que 30 cm junta com o vizinho (borda da hachura, encontro de paredes).
      for (let i = runs.length - 1; i >= 0 && runs.length > 1; i--) if ((runs[i].k1 - runs[i].k0) * (L / n) < 0.3) { const viz = runs[i - 1] ?? runs[i + 1]; viz.k0 = Math.min(viz.k0, runs[i].k0); viz.k1 = Math.max(viz.k1, runs[i].k1); runs.splice(i, 1); }
      for (let i = runs.length - 1; i > 0; i--) if (runs[i].sit === runs[i - 1].sit) { runs[i - 1].k1 = runs[i].k1; runs.splice(i, 1); }
      const pecas: { id: string; t0: number; t1: number }[] = [];
      runs.forEach((r, i) => {
        const t0 = (r.k0 / n) * L, t1 = (r.k1 / n) * L;
        const pt = (t: number): P => [r3(p.a[0] + ((p.b[0] - p.a[0]) * t) / L), r3(p.a[1] + ((p.b[1] - p.a[1]) * t) / L)];
        const id = runs.length > 1 ? `${p.id}-${i + 1}` : p.id;
        divididas.push({ ...p, id, a: pt(t0), b: pt(t1), situacao: r.sit, convencao: r.sit === p.situacao && p.convencao ? p.convencao : fraseDe(r.sit) });
        pecas.push({ id, t0, t1 });
      });
      novoId.set(p.id, pecas);
    }
    for (const ab of aberturas) {
      const pecas = novoId.get(ab.paredeId);
      if (!pecas || pecas.length < 2) continue;
      const pc = pecas.find((x) => ab.posicao >= x.t0 - 1e-6 && ab.posicao <= x.t1 + 1e-6) ?? pecas[0];
      ab.paredeId = pc.id; ab.posicao = r3(ab.posicao - pc.t0);
    }
    paredes.splice(0, paredes.length, ...divididas);
    const renomear = new Map<string, string>();
    paredes.forEach((p, i) => { renomear.set(p.id, `w${i + 1}`); p.id = `w${i + 1}`; p.nome = `Parede ${i + 1}`; });
    for (const ab of aberturas) {
      ab.paredeId = renomear.get(ab.paredeId) ?? ab.paredeId;
      const host = paredes.find((p) => p.id === ab.paredeId);
      if (host?.situacao === "existente" || host?.situacao === "remover") ab.situacao = host.situacao; else delete ab.situacao;
    }
    // Paredes a demolir só aparecem na planta de reforma: entram pela faixa colorida.
    const den = principal?.escala ?? 50, ptmR = 72 / 0.0254 / den;
    for (const a of reforma.areas.filter((x) => x.situacao === "remover")) {
      const falsa: Traco = { id: a.traco, pontos: a.pontos, curvo: false, fechado: true, contorno: "#000000", espessura: 1, preenchimento: undefined };
      const trechos = paredesPorFaces([falsa], 1, 0.03 * ptmR, 0.5 * ptmR);
      const vistos: { a: P; b: P }[] = [];
      for (const tr of trechos) {
        const A = M(tr.a), B = M(tr.b);
        if (vistos.some((v) => (dist(v.a, A) < 0.02 && dist(v.b, B) < 0.02) || (dist(v.a, B) < 0.02 && dist(v.b, A) < 0.02))) continue;
        if (dist(A, B) < 0.2) continue;
        vistos.push({ a: A, b: B });
        const alt = legenda.alturaParedes;
        paredes.push({ id: `w${paredes.length + 1}`, a: [r3(A[0]), r3(A[1])], b: [r3(B[0]), r3(B[1])], espessura: r3(tr.w / s), tracos: [a.traco], nome: `Parede ${paredes.length + 1}`, situacao: "remover", convencao: a.frase, ...(alt ? { altura: alt.valor, fonteAltura: alt.frase } : {}) });
      }
    }
    const n = { executar: paredes.filter((p) => p.situacao === "executar").length, remover: paredes.filter((p) => p.situacao === "remover").length, existente: paredes.filter((p) => p.situacao === "existente").length };
    notas.push(`Situação das paredes pela planta "${reforma.titulo}": ${n.executar} a construir, ${n.remover} a demolir e ${n.existente} existentes.`);
  }

  // Nomes das aberturas: ambiente de cada lado.
  const ambienteEm = (p: P) => ambientes.find((a) => dentroDoPoligono(p, a.contorno));
  for (const ab of aberturas) {
    const pw = paredes.find((p) => p.id === ab.paredeId)!;
    const L = dist(pw.a, pw.b);
    const n: P = [-(pw.b[1] - pw.a[1]) / L, (pw.b[0] - pw.a[0]) / L];
    const o = pw.espessura / 2 + 0.25;
    const lados = [ambienteEm([ab.centro[0] + n[0] * o, ab.centro[1] + n[1] * o]), ambienteEm([ab.centro[0] - n[0] * o, ab.centro[1] - n[1] * o])].filter(Boolean) as AmbienteLido[];
    contaPortas[ab.tipo]++;
    const internos = lados.filter((x) => !x.externo), externos = lados.filter((x) => x.externo);
    const nm = (x: AmbienteLido) => x.nome.toLocaleLowerCase("pt-BR");
    const de = (x: AmbienteLido) => `d${generoDo(nm(x))} ${nm(x)}`;
    let nome: string;
    if (ab.tipo === "janela") nome = internos.length ? `Janela ${de(internos[0])}` : lados.length ? `Janela ${de(lados[0])}` : `Janela ${contaPortas.janela}`;
    else if (internos.length === 2) {
      const quem = internos.find((x) => x.uso !== "sala" && x.uso !== "circulacao") ?? internos[0];
      nome = internos.every((x) => x.uso !== "sala" && x.uso !== "circulacao") ? `Porta entre ${nm(internos[0])} e ${nm(internos[1])}` : `Porta ${de(quem)}`;
    } else if (internos.length === 1 && externos.length) nome = `Porta ${de(internos[0])} para ${nm(externos[0])}`;
    else if (internos.length === 1) nome = `Porta ${de(internos[0])}`;
    else nome = `Porta ${contaPortas.porta}`;
    (ab as AberturaLida & { nome?: string }).nome = nome;
  }
  const nomesAb = new Map<string, number>();
  for (const ab of aberturas as (AberturaLida & { nome?: string })[]) nomesAb.set(ab.nome!, (nomesAb.get(ab.nome!) ?? 0) + 1);
  const seqAb = new Map<string, number>();
  for (const ab of aberturas as (AberturaLida & { nome?: string })[]) if ((nomesAb.get(ab.nome!) ?? 0) > 1) { const k = (seqAb.get(ab.nome!) ?? 0) + 1; seqAb.set(ab.nome!, k); ab.nome = `${ab.nome} (${k})`; }
  // Nome das paredes: os ambientes de cada lado, ao longo de todo o comprimento.
  for (const p of paredes) {
    const L = dist(p.a, p.b);
    const n: P = [-(p.b[1] - p.a[1]) / L, (p.b[0] - p.a[0]) / L];
    const o = p.espessura / 2 + 0.2;
    const lado = (sinal: number) => {
      const nomes: string[] = [];
      let fora = false;
      for (let k = 1; k < 10; k++) {
        const m: P = [p.a[0] + ((p.b[0] - p.a[0]) * k) / 10 + n[0] * o * sinal, p.a[1] + ((p.b[1] - p.a[1]) * k) / 10 + n[1] * o * sinal];
        const amb = ambienteEm(m);
        if (!amb || amb.externo) fora = true;
        if (amb) { const nm = amb.nome.toLocaleLowerCase("pt-BR"); if (!nomes.includes(nm)) nomes.push(nm); }
      }
      return { nomes, fora: fora && !nomes.some((x) => ambientes.find((a) => a.nome.toLocaleLowerCase("pt-BR") === x && !a.externo)) };
    };
    const A = lado(1), B = lado(-1);
    const lista = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}` : v[0]);
    const internosA = A.nomes.filter((x) => !ambientes.find((a) => a.nome.toLocaleLowerCase("pt-BR") === x)?.externo);
    const internosB = B.nomes.filter((x) => !ambientes.find((a) => a.nome.toLocaleLowerCase("pt-BR") === x)?.externo);
    if (internosA.length && internosB.length) p.nome = `Parede entre ${lista([...internosA, ...internosB.filter((x) => !internosA.includes(x))])}`;
    else if (internosA.length || internosB.length) p.nome = `Parede externa (${lista(internosA.length ? internosA : internosB)})`;
    if (p.nome.length > 78) p.nome = `${p.nome.slice(0, 75)}…`;
  }
  const nomesRepetidos = new Map<string, number>();
  for (const p of paredes) nomesRepetidos.set(p.nome, (nomesRepetidos.get(p.nome) ?? 0) + 1);
  const seq = new Map<string, number>();
  for (const p of paredes) if ((nomesRepetidos.get(p.nome) ?? 0) > 1) { const k = (seq.get(p.nome) ?? 0) + 1; seq.set(p.nome, k); p.nome = `${p.nome} (${k})`; }

  // Quadro de esquadrias: a etiqueta escrita junto da abertura (J1) ou, sem ela, a única etiqueta do tipo com a mesma largura.
  const tagsDoDesenho = folha.textos.filter((t) => ETIQUETA.test(t.texto) && !textosNaVista.has(t.id) && legenda.etiquetas[t.texto]?.tipo);
  for (const ab of aberturas) {
    const host = paredes.find((p) => p.id === ab.paredeId);
    if (host?.situacao === "existente" || host?.situacao === "remover") ab.situacao = host.situacao;
    const perto = tagsDoDesenho.filter((t) => legenda.etiquetas[t.texto].tipo === ab.tipo).map((t) => ({ t, d: dist(M([t.x, t.y]), ab.centro) })).filter((x) => x.d <= 1.5).sort((a, b) => a.d - b.d)[0];
    let k: string | undefined;
    if (perto) { k = perto.t.texto; textosUsados.add(perto.t.id); }
    else {
      const cands = Object.entries(legenda.etiquetas).filter(([, e]) => e.tipo === ab.tipo && (e.largura == null || Math.abs(e.largura - ab.largura) <= 0.06));
      if (cands.length === 1) k = cands[0][0];
    }
    if (!k) continue;
    const e = legenda.etiquetas[k];
    ab.etiqueta = k;
    if (e.altura) ab.altura = e.altura;
    if (e.peitoril != null) ab.peitoril = e.peitoril;
    ab.fonte = [...new Set(e.frases.filter((f) => f !== k))].join(" ");
    if (e.largura && Math.abs(e.largura - ab.largura) > 0.06) avisos.push(`${ab.nome ?? ab.id}: largura desenhada ${String(ab.largura).replace(".", ",")} m; ${k} na prancha tem ${String(e.largura).replace(".", ",")} m.`);
  }
  for (const t of tagsDoDesenho) textosUsados.add(t.id);

  // ---------------------------------------------------------------- 7. peças: pilares e louças
  const pecas: PecaLida[] = [];
  pilaresM.forEach((p) => pecas.push({ id: "", tipo: "pilar", centro: p.c, largura: r2(p.lado), profundidade: r2(p.lado), ambienteId: ambienteEm(p.c)?.id, tracos: [p.traco], aplicavel: false, descricao: `Pilar ${Math.round(p.lado * 100)} × ${Math.round(p.lado * 100)} cm` }));
  const fechadosCurvos = tracos.filter((t) => t.curvo && t.contorno && !destino.has(t.id));
  const grupos: { tracos: Traco[]; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const t of fechadosCurvos) {
    const ps = t.pontos.map(M);
    const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
    const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    if (b.x1 - b.x0 > 1.2 || b.y1 - b.y0 > 1.2) continue;
    const g = grupos.find((q) => b.x0 >= q.x0 - 0.01 && b.x1 <= q.x1 + 0.01 && b.y0 >= q.y0 - 0.01 && b.y1 <= q.y1 + 0.01 || q.x0 >= b.x0 - 0.01 && q.x1 <= b.x1 + 0.01 && q.y0 >= b.y0 - 0.01 && q.y1 <= b.y1 + 0.01);
    if (g) { g.tracos.push(t); g.x0 = Math.min(g.x0, b.x0); g.y0 = Math.min(g.y0, b.y0); g.x1 = Math.max(g.x1, b.x1); g.y1 = Math.max(g.y1, b.y1); }
    else grupos.push({ tracos: [t], ...b });
  }
  for (const g of grupos) {
    const c: P = [r3((g.x0 + g.x1) / 2), r3((g.y0 + g.y1) / 2)];
    const lw = g.x1 - g.x0, lh = g.y1 - g.y0;
    const maior = Math.max(lw, lh), menor = Math.min(lw, lh);
    const amb = ambienteEm(c);
    // Fora dos ambientes, figura pequena é símbolo do levantamento (luminária, árvore, caixa), não louça.
    if (!amb) continue;
    // Planta do Revit: o leiaute de móveis vem em linhas finas; só entra o que tem forma de louça.
    const pequenaLouca = maior >= 0.3 && maior <= 1.0 && menor >= 0.25;
    const uso = amb?.uso;
    let tipo: PecaLida["tipo"] = "simbolo", descricao = "Símbolo sem correspondência no catálogo";
    let aplicavel = false;
    const fechado = g.tracos.some((t) => dist(t.pontos[0], t.pontos[t.pontos.length - 1]) < 0.5 || t.fechado);
    if (fechado && maior <= 0.25 && maior / menor < 1.3) { tipo = "chuveiro"; descricao = uso === "banheiro" ? "Chuveiro ou ralo" : "Ralo ou ponto"; }
    else if (fechado && uso === "banheiro" && maior >= 0.42 && maior <= 0.8 && menor >= 0.28 && menor <= 0.55) {
      if (g.tracos.length >= 2) { tipo = "bacia"; descricao = "Bacia sanitária"; } else { tipo = "lavatorio"; descricao = "Lavatório"; }
      aplicavel = true;
    } else if ((uso === "cozinha" || uso === "servico") && (!porFaces || pequenaLouca)) { tipo = "pia"; descricao = uso === "cozinha" ? "Cuba da pia" : "Tanque"; }
    if (porFaces && tipo === "simbolo") continue;
    pecas.push({ id: "", tipo, centro: c, largura: r2(lw), profundidade: r2(lh), ambienteId: amb?.id, tracos: g.tracos.map((t) => t.id), aplicavel, descricao });
  }
  pecas.forEach((p, i) => { p.id = `x${i + 1}`; });
  marcar(pecas.filter((p) => p.tipo !== "pilar").flatMap((p) => p.tracos), "louça ou símbolo");
  // Linhas retas pequenas junto das louças (sifão, bancada) ficam como parte do símbolo.
  for (const t of tracos) {
    if (destino.has(t.id) || !t.contorno) continue;
    const ps = t.pontos.map(M);
    const junto = (q: P, p: PecaLida, m: number) => Math.abs(q[0] - p.centro[0]) < p.largura / 2 + m && Math.abs(q[1] - p.centro[1]) < p.profundidade / 2 + m;
    if (pecas.some((p) => p.tipo !== "pilar" && (ps.every((q) => junto(q, p, 0.3)) || (ps.length === 2 && dist(ps[0], ps[1]) < 1 && ps.some((q) => junto(q, p, 0.03)))))) marcar([t.id], "louça ou símbolo");
  }
  // Bancada: retângulo claro sem nome encostado na parede, onde está a cuba.
  for (const t of tracos) {
    if (destino.has(t.id)) continue;
    const ps = t.pontos.map(M);
    if (pecas.some((p) => p.tipo === "pia" && ps.some((q) => dist(q, p.centro) < 1.4)) && ps.length <= 5) marcar([t.id], "louça ou símbolo");
  }

  // ---------------------------------------------------------------- 8. áreas declaradas × calculadas
  const internas = ambientes.filter((a) => !a.externo), externas = ambientes.filter((a) => a.externo);
  const somaExt = r2(externas.reduce((s2, a) => s2 + a.area, 0));
  const areasDeclaradas: AreaDeclarada[] = declaradas.map((d) => {
    const rot = d.rotulo.toLocaleLowerCase("pt-BR");
    let calculado: number | null = null, criterio = "";
    const amb = ambientes.find((a) => d.rotuloId != null ? a.textoIds.includes(d.rotuloId) : a.nome.toLocaleLowerCase("pt-BR") === rot);
    if (amb) { calculado = amb.area; criterio = "Área do ambiente pelas faces internas das paredes"; }
    else if (/^(casa|constru|edifica|resid|[aá]rea coberta|privativa)/.test(rot) && areaConstruida != null) { calculado = areaConstruida; criterio = "Área construída pelas faces externas das paredes (paredes incluídas)"; }
    else if (/extern|descobert|varanda/.test(rot)) { calculado = somaExt; criterio = `Soma das áreas externas (${externas.map((a) => a.nome).join(", ")}), sem a faixa das paredes`; }
    else if (/^total/.test(rot) && areaConstruida != null) { calculado = r2(areaConstruida + somaExt); criterio = "Área construída + áreas externas"; }
    else if (/[uú]til|interna/.test(rot)) { calculado = r2(internas.reduce((s2, a) => s2 + a.area, 0)); criterio = "Soma das áreas internas dos ambientes"; }
    return { textoId: d.t.id, rotulo: d.rotulo, valor: d.valor, calculado, criterio, diferenca: calculado != null ? r2(calculado - d.valor) : null };
  });
  for (const a of areasDeclaradas) if (a.calculado != null && a.criterio.startsWith("Área do ambiente") && a.calculado > a.valor * 1.1 && a.calculado - a.valor >= 0.5)
    avisos.push(`${a.rotulo}: ${fmtM2(a.calculado)} pelo desenho e ${fmtM2(a.valor)} escritos na prancha. Pode faltar uma divisória que a planta não desenha: trace o limite com "Fechar ambiente".`);

  // ---------------------------------------------------------------- 9. o que falta para orçar
  const pendencias: Pendencia[] = [];
  const mat = legenda.materialParedes;
  if (mat) for (const p of paredes) if (p.situacao !== "existente" && p.situacao !== "remover") { p.material = mat.valor; p.fonteMaterial = mat.frase; }
  const orcaveis = paredes.filter((p) => p.situacao !== "existente");
  const semAltura = orcaveis.filter((p) => p.altura == null);
  if (semAltura.length) pendencias.push({ id: "pd-altura-paredes", campo: "Altura das paredes (pé-direito)", alvo: `${semAltura.length} paredes`, afeta: "Alvenaria, chapisco, massa, pintura, estrutura e telhado", comoCompletar: "Informe a altura na conferência ou no cartão de cada parede. Sem ela, só o comprimento fica disponível.", elementos: semAltura.map((p) => p.id) });
  const semMaterial = orcaveis.filter((p) => !p.material);
  if (semMaterial.length) pendencias.push({ id: "pd-material-paredes", campo: "Material das paredes", alvo: `${semMaterial.length} paredes`, afeta: "Escolha da composição de alvenaria", comoCompletar: "Escolha bloco cerâmico ou drywall. A prancha não traz legenda de material.", elementos: semMaterial.map((p) => p.id) });
  const portas = aberturas.filter((a) => a.tipo === "porta" && a.situacao !== "existente"), janelas = aberturas.filter((a) => a.tipo === "janela" && a.situacao !== "existente");
  const portasSem = portas.filter((a) => a.altura == null), janelasSem = janelas.filter((a) => a.altura == null || a.peitoril == null);
  if (portas.length) pendencias.push({ id: "pd-portas", campo: portasSem.length ? "Altura e material das portas" : "Material das portas", alvo: `${portas.length} portas`, afeta: "Kit de porta e desconto do vão na parede",
    comoCompletar: portasSem.length ? "Sem quadro de esquadrias na prancha. Confirme 2,10 m e o material, ou informe outro valor." : "A altura veio do quadro de esquadrias; falta o material.", elementos: portas.map((p) => p.id) });
  if (janelas.length) pendencias.push({ id: "pd-janelas", campo: janelasSem.length ? "Altura, peitoril e material das janelas" : "Material das janelas", alvo: `${janelas.length} janelas`, afeta: "Área de esquadria e desconto do vão na parede",
    comoCompletar: janelasSem.length ? "Sem quadro de esquadrias na prancha. Informe altura, peitoril e caixilho." : "Altura e peitoril vieram do quadro de esquadrias; falta o caixilho.", elementos: janelas.map((p) => p.id) });
  if (ambientes.length) pendencias.push({ id: "pd-pisos", campo: "Acabamento de piso", alvo: `${ambientes.length} ambientes`, afeta: "Revestimento de piso", comoCompletar: "A hachura indica cerâmica onde existe; confirme o acabamento de cada ambiente.", elementos: ambientes.map((a) => a.id) });
  const fora = cotas.filter((c) => c.situacao === "diverge");
  if (fora.length) avisos.push(`${fora.length} cota(s) não batem com o desenho na escala adotada: ${fora.map((c) => `${c.texto} (desenhado ${String(c.desenhado).replace(".", ",")} m)`).join("; ")}.`);
  const semCota = cotas.filter((c) => c.situacao === "sem-associacao");
  if (semCota.length) avisos.push(`${semCota.length} cota(s) sem trecho correspondente no desenho: ${semCota.map((c) => c.texto).join(", ")}.`);
  const semFerramenta = pecas.filter((p) => !p.aplicavel);
  if (semFerramenta.length) notas.push(`Fica como referência, sem ferramenta no catálogo: ${resumirTipos(semFerramenta)}.`);

  for (const a of ambientes) a.textoIds.forEach((i) => textosUsados.add(i));
  const levantamento = levantarResto(ambientes);
  if (porFaces && ambientes.length) {
    // Edificação do Revit: símbolos sem legenda dentro dos ambientes são o leiaute de móveis, não serviço.
    const predio = contornoConstruido.length >= 3 ? expandir(contornoConstruido, 0.3) : null;
    const noPredio = (c: P) => ambientes.some((a) => dentroDoPoligono(c, a.contorno)) || (predio != null && dentroDoPoligono(c, predio));
    const moveis = levantamento.simbolos.filter((x) => !x.descricao && !x.vista && noPredio(x.centro));
    const tampos = levantamento.areas.filter((a) => !a.descricao && !a.etiqueta && a.area < 2 && noPredio(centroDe(a.contorno)));
    if (moveis.length || tampos.length) {
      const fora = new Set([...moveis, ...tampos].map((x) => x.id));
      levantamento.simbolos = levantamento.simbolos.filter((x) => !fora.has(x.id));
      levantamento.areas = levantamento.areas.filter((x) => !fora.has(x.id));
      const mudou = new Set<string>();
      for (const a of levantamento.areas) {
        const c = a.contem.filter((i) => !fora.has(i));
        if (c.length === a.contem.length) continue;
        a.contem = c;
        a.liquida = r2(a.area - c.reduce((t, i) => t + (levantamento.areas.find((b) => b.id === i)?.area ?? 0), 0));
        mudou.add(a.id);
      }
      // Área que perdeu os móveis de dentro volta a valer inteira (o piso passa por baixo deles).
      levantamento.resumo = levantamento.resumo.filter((r) => !(r.grupo === "Áreas" && r.ids.length === 1 && mudou.has(r.ids[0]) && /: sem /.test(r.descricao)))
        .map((r) => r.grupo === "Áreas" && r.ids.length === 1 && mudou.has(r.ids[0]) && !levantamento.areas.find((a) => a.id === r.ids[0])!.contem.length
          ? { ...r, descricao: r.descricao.replace(/: total$/, ""), criterio: "Contorno fechado, como desenhado" } : r);
      levantamento.pendencias = levantamento.pendencias.filter((p) => p.id !== "pl-simbolos");
      const resto = levantamento.simbolos.filter((x) => !x.descricao && !x.vista);
      if (resto.length) levantamento.pendencias.push({ id: "pl-simbolos", campo: "Significado dos símbolos", alvo: `${resto.length} símbolo(s): ${[...new Set(resto.map((x) => x.nomeForma.toLowerCase()))].join(", ")}`, afeta: "Qual serviço cada símbolo representa", comoCompletar: "A legenda não explica esses símbolos. Escolha o item do catálogo na conferência ou deixe como referência.", elementos: resto.map((x) => x.id) });
      levantamento.resumo = levantamento.resumo.flatMap((r) => {
        if (!r.ids.some((i) => fora.has(i))) return [r];
        const ids = r.ids.filter((i) => !fora.has(i));
        return ids.length && r.unidade === "un" ? [{ ...r, ids, quantidade: ids.length }] : [];
      });
      notas.push(`Móveis e bancadas do leiaute (${fora.size} figuras dentro da edificação) ficam fora do orçamento.`);
    }
  }
  const temLev = levantamento.areas.length || levantamento.trechos.length || levantamento.simbolos.length;
  pendencias.push(...levantamento.pendencias);
  avisos.push(...levantamento.avisos);
  const naoUsados = folha.tracos.filter((t) => !destino.has(t.id)).map((t) => t.id);
  if (!paredes.length && !temLev) {
    avisos.push(`Nenhuma parede reconhecida nesta folha: o padrão gráfico não foi identificado (${naoUsados.length} traços sem destino). O leitor entende paredes cheias, hachuradas ou em linha dupla.`);
    pendencias.unshift({ id: "pd-paredes", campo: "Paredes", alvo: `Folha ${folha.numero}`, afeta: "Paredes, portas, janelas e tudo o que depende delas",
      comoCompletar: "Anexe o PDF exportado do CAD (com as paredes desenhadas) ou desenhe as paredes no modo construção usando as cotas da folha.", elementos: [] });
  }
  const resultado: Leitura = {
    ...vazio, paredes, aberturas: aberturas.map((a) => ({ ...a })), ambientes, pecas, areasDeclaradas, areaConstruida, contornoConstruido: contornoConstruido.map(([x, y]) => [r3(x), r3(y)] as P),
    pendencias, avisos, notas, destinos: contarDestinos(folha.tracos, destino), naoUsados, ...(temLev ? { levantamento } : {}),
  };
  fechaAmbiente.set(resultado, fecha);
  return resultado;
}

function resumirTipos(ps: PecaLida[]) {
  const c = new Map<string, number>();
  for (const p of ps) c.set(p.descricao, (c.get(p.descricao) ?? 0) + 1);
  return [...c].map(([k, v]) => `${v} × ${k.toLocaleLowerCase("pt-BR")}`).join(", ");
}
const generoDo = (nome: string) => (/^(cozinha|sala|varanda|área|garagem|suíte|circulação|lavanderia|copa)/i.test(nome) ? "a" : "o");

function contarDestinos(tracos: Traco[], destino: Map<number, Destino>): Record<Destino, number> {
  const r: Record<Destino, number> = { parede: 0, abertura: 0, "contorno de área": 0, "hachura de piso": 0, pilar: 0, "louça ou símbolo": 0, "fundo de texto": 0, "linha de cota": 0, "vista auxiliar": 0, "moldura e escala": 0, levantamento: 0, "não usado": 0 };
  for (const t of tracos) r[destino.get(t.id) ?? "não usado"]++;
  return r;
}

const centroDe = (ps: P[]): P => [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length];
/** Recuo verdadeiro do contorno (cada lado anda `d` para dentro). */
function recuar(ps: P[], d: number): P[] {
  const sinal = ps.reduce((acc, a, i) => { const b = ps[(i + 1) % ps.length]; return acc + a[0] * b[1] - b[0] * a[1]; }, 0) > 0 ? 1 : -1;
  const n = ps.length;
  const lados = ps.map((a, i) => {
    const b = ps[(i + 1) % n];
    const L = dist(a, b) || 1;
    const nx = (-(b[1] - a[1]) / L) * -sinal, ny = ((b[0] - a[0]) / L) * -sinal;
    return { a: [a[0] + nx * d, a[1] + ny * d] as P, b: [b[0] + nx * d, b[1] + ny * d] as P };
  });
  return lados.map((l, i) => {
    const k = lados[(i + n - 1) % n];
    const d1: P = [k.b[0] - k.a[0], k.b[1] - k.a[1]], d2: P = [l.b[0] - l.a[0], l.b[1] - l.a[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-12) return l.a;
    const t = ((l.a[0] - k.a[0]) * d2[1] - (l.a[1] - k.a[1]) * d2[0]) / den;
    return [k.a[0] + d1[0] * t, k.a[1] + d1[1] * t] as P;
  });
}
function expandir(ps: P[], m: number): P[] {
  const c = centroDe(ps);
  return ps.map((p) => { const d = dist(p, c) || 1; return [p[0] + ((p[0] - c[0]) / d) * m * 1.5, p[1] + ((p[1] - c[1]) / d) * m * 1.5] as P; });
}
function noContorno(q: P, poly: P[], tol: number) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const L = dist(a, b);
    if (L < 1e-9) continue;
    const t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (L * L);
    if (t < -0.01 || t > 1.01) continue;
    const d = Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / L;
    if (d <= tol) return true;
  }
  return false;
}

/** Textos em duas linhas alinhadas à esquerda ("ÁREA DE" / "SERVIÇO") viram um só rótulo. */
function juntarLinhas(textos: TextoPdf[]): TextoPdf[] {
  const usados = new Set<number>();
  const r: TextoPdf[] = [];
  const letras = (t: TextoPdf) => /^[A-Za-zÀ-ú][A-Za-zÀ-ú .\-/]*$/.test(t.texto);
  for (const t of textos) {
    if (usados.has(t.id)) continue;
    let atual = { ...t };
    let ultima = t;
    if (letras(t) && t.angulo === 0) {
      for (;;) {
        const prox = textos.find((u) => !usados.has(u.id) && u.id !== atual.id && letras(u) && u.angulo === 0 && Math.abs(u.altura - atual.altura) < 0.5
          && (Math.abs((u.x - u.largura / 2) - (ultima.x - ultima.largura / 2)) < atual.altura * 0.6 || Math.abs(u.x - ultima.x) < atual.altura * 0.6) && u.y - ultima.y > atual.altura * 0.9 && u.y - ultima.y < atual.altura * 1.9);
        if (!prox) break;
        usados.add(prox.id);
        ultima = prox;
        const x0 = Math.min(atual.x - atual.largura / 2, prox.x - prox.largura / 2), x1 = Math.max(atual.x + atual.largura / 2, prox.x + prox.largura / 2);
        atual = { ...atual, texto: `${atual.texto} ${prox.texto}`, x: (x0 + x1) / 2, y: (atual.y + prox.y) / 2, largura: x1 - x0 };
      }
    }
    usados.add(t.id);
    r.push(atual);
  }
  return r;
}

/**
 * Contorno externo de uma região marcada na grade, como polígono de cantos (coordenadas de grade).
 * Junta as arestas entre célula marcada e não marcada (sentido horário na tela) e fica com o maior laço.
 */
function tracarContorno(marca: Uint8Array, W: number, H: number): [number, number][] {
  const em = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && marca[j * W + i] === 1;
  const saidas = new Map<number, number[]>();
  const chave = (x: number, y: number) => y * (W + 1) + x;
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const k = chave(x0, y0);
    const l = saidas.get(k);
    if (l) l.push(chave(x1, y1)); else saidas.set(k, [chave(x1, y1)]);
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (!marca[j * W + i]) continue;
    if (!em(i, j - 1)) add(i, j, i + 1, j);
    if (!em(i + 1, j)) add(i + 1, j, i + 1, j + 1);
    if (!em(i, j + 1)) add(i + 1, j + 1, i, j + 1);
    if (!em(i - 1, j)) add(i, j + 1, i, j);
  }
  const xy = (k: number): [number, number] => [k % (W + 1), Math.floor(k / (W + 1))];
  let melhor: [number, number][] = [], melhorArea = 0;
  for (const [inicio] of saidas) {
    if (!saidas.get(inicio)?.length) continue;
    const laco: [number, number][] = [];
    let atual = inicio, dx = 0, dy = 0;
    for (let passo = 0; passo < 4 * W * H + 8; passo++) {
      const l = saidas.get(atual);
      if (!l || !l.length) break;
      let idx = 0;
      if (l.length > 1) {
        // Encontro em diagonal: vira à direita (mantém a região colada).
        const [x, y] = xy(atual);
        idx = l.findIndex((k) => { const [nx, ny] = xy(k); const ex = nx - x, ey = ny - y; return dx * ey - dy * ex > 0; });
        if (idx < 0) idx = 0;
      }
      const prox = l.splice(idx, 1)[0];
      const [x, y] = xy(atual), [nx, ny] = xy(prox);
      const ndx = nx - x, ndy = ny - y;
      if (ndx !== dx || ndy !== dy) laco.push([x, y]);
      dx = ndx; dy = ndy;
      atual = prox;
      if (atual === inicio) break;
    }
    if (laco.length >= 3) {
      const a = Math.abs(laco.reduce((s, p, i) => { const q = laco[(i + 1) % laco.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
      if (a > melhorArea) { melhorArea = a; melhor = laco; }
    }
  }
  return melhor;
}

/** Ajusta cada vértice às faces de parede e bordas de área mais próximas e tira degraus da grade. */
function ajustar(ps: P[], xs: number[], ys: number[], tol: number): P[] {
  const perto = (v: number, lista: number[]) => {
    let melhor = v, d = tol;
    for (const l of lista) { const e = Math.abs(l - v); if (e < d) { d = e; melhor = l; } }
    return melhor;
  };
  let r = ps.map(([x, y]) => [perto(x, xs), perto(y, ys)] as P);
  // Degraus menores que a tolerância (ruído da grade) somem: junta vértices quase iguais e colineares.
  for (let volta = 0; volta < 3; volta++) {
    const s: P[] = [];
    for (const p of r) if (!s.length || dist(s[s.length - 1], p) > tol * 0.5) s.push(p);
    if (s.length > 2 && dist(s[0], s[s.length - 1]) <= tol * 0.5) s.pop();
    const t: P[] = [];
    for (let i = 0; i < s.length; i++) {
      const a = s[(i + s.length - 1) % s.length], b = s[i], c = s[(i + 1) % s.length];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cr) > tol * tol * 0.25 || dist(a, c) < 1e-9) t.push(b);
    }
    r = t;
  }
  return r;
}

/** Pares de linhas finas, retas e paralelas, a 5–40 cm uma da outra e lado a lado em boa parte do comprimento. */
function linhasDuplas(tracos: Traco[], folha: FolhaPdf): (Seg & { par: number })[] {
  const texto = folha.textos.map((t) => t.texto).join(" ");
  const esc = texto.match(/\b(?:esc(?:ala)?\.?\s*)?1\s*[:/]\s*(\d{2,4})\b/i);
  const ptm = esc ? 72 / 0.0254 / Number(esc[1]) : null;
  const [gMin, gMax] = ptm ? [0.05 * ptm, 0.4 * ptm] : [1.5, 14];
  const segs: { a: P; b: P; u: P; L: number; traco: number }[] = [];
  for (const t of tracos) {
    if (t.curvo) continue;
    for (const [a, b] of segmentosDe(t)) {
      const L = dist(a, b);
      if (L < gMax * 2) continue;
      let u: P = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      if (u[0] < -1e-9 || (Math.abs(u[0]) < 1e-9 && u[1] < 0)) u = [-u[0], -u[1]];
      segs.push({ a, b, u, L, traco: t.id });
    }
  }
  const proj = (s: { a: P; b: P }, u: P) => { const t0 = u[0] * s.a[0] + u[1] * s.a[1], t1 = u[0] * s.b[0] + u[1] * s.b[1]; return [Math.min(t0, t1), Math.max(t0, t1)]; };
  const vizinho = segs.map((s, i) => {
    let melhor = -1, dMelhor = Infinity;
    const n: P = [-s.u[1], s.u[0]];
    const [s0, s1] = proj(s, s.u);
    segs.forEach((o, j) => {
      if (j === i || Math.abs(s.u[0] * o.u[1] - s.u[1] * o.u[0]) > 0.017) return;
      const d = Math.abs(n[0] * (o.a[0] - s.a[0]) + n[1] * (o.a[1] - s.a[1]));
      if (d < gMin || d > gMax || d >= dMelhor) return;
      const [o0, o1] = proj(o, s.u);
      const sobre = Math.min(s1, o1) - Math.max(s0, o0);
      if (sobre < Math.min(s.L, o.L) * 0.6) return;
      melhor = j; dMelhor = d;
    });
    return melhor;
  });
  const r: (Seg & { par: number })[] = [];
  vizinho.forEach((j, i) => {
    if (j < i || vizinho[j] !== i) return; // pares mútuos, uma vez
    const s = segs[i], o = segs[j];
    const n: P = [-s.u[1], s.u[0]];
    const d = n[0] * (o.a[0] - s.a[0]) + n[1] * (o.a[1] - s.a[1]);
    // Eixo no meio, do início ao fim da linha mais longa (a de fora chega até o canto).
    const [s0, s1] = proj(s, s.u), [o0, o1] = proj(o, s.u);
    const t0 = Math.min(s0, o0), t1 = Math.max(s1, o1);
    const c = n[0] * s.a[0] + n[1] * s.a[1] + d / 2;
    const ponto = (t: number): P => [s.u[0] * t + n[0] * c, s.u[1] * t + n[1] * c];
    r.push({ a: ponto(t0 + Math.abs(d) / 2), b: ponto(t1 - Math.abs(d) / 2), w: Math.abs(d), traco: s.traco, par: o.traco });
  });
  return r;
}
