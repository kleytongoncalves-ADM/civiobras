/**
 * Andares de um desenho do AutoCAD (DXF).
 *
 * O projetista costuma desenhar as plantas lado a lado no espaço do modelo, cada uma com o título embaixo
 * ("PLANTA BAIXA - TÉRREO", "1º PAVIMENTO"), e às vezes separa os andares por camada ("ARQ-PAV2-PAREDE") ou pela cota Z.
 * A identificação tenta, nesta ordem: título de cada desenho, nome da camada, cota Z. Cortes, fachadas e
 * situação ficam de fora (vistas auxiliares). Tudo é sugestão: quem importa confere e troca na tela.
 */
import type { LeituraDxf, TracoDxf } from "./leitura-dxf";
import type { Ponto } from "./geometria";

export type Caixa = [number, number, number, number];
export type GrupoDxf = {
  chave: string;
  nome: string;
  /** Ordem do andar: subsolo negativo, térreo 0, pavimentos 1, 2...; null quando não é andar. */
  nivel: number | null;
  tipo: "andar" | "auxiliar" | "sem_titulo";
  criterio: "titulo" | "camada" | "cota" | "unico";
  tracos: number[];
  caixa: Caixa;
  /** Cota Z do desenho, nas unidades do arquivo (só no critério por cota). */
  cotaZ?: number;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

const AUXILIAR = /\b(CORTES?|FACHADAS?|ELEVAC(AO|OES)|SITUAC(AO|OES)|LOCALIZAC(AO|OES)|IMPLANTAC(AO|OES)|DETALHES?|PERFIL|PERFIS|SEC(AO|OES)|VISTAS?|PLANTA DE COBERTURA|TELHADO|LEGENDA|QUADRO|CARIMBO)\b/;
const ORDINAIS: Record<string, number> = { PRIMEIRO: 1, SEGUNDO: 2, TERCEIRO: 3, QUARTO: 4, QUINTO: 5, SEXTO: 6, SETIMO: 7, OITAVO: 8, NONO: 9, DECIMO: 10 };

/** Andar descrito num texto ou nome de camada; null se o texto não fala de andar. */
export function andarDoTexto(texto: string): { nome: string; nivel: number } | { auxiliar: string } | null {
  const t = semAcento(texto).replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const aux = t.match(AUXILIAR);
  const sub = t.match(/\bSUB ?SOLO\s*(\d+)?\b/);
  if (sub) { const n = Number(sub[1] ?? 1); return { nome: n > 1 ? `Subsolo ${n}` : "Subsolo", nivel: -n }; }
  if (/\bTERREO\b|\bPAV(IMENTO)? ?TERREO\b/.test(t)) return { nome: "Térreo", nivel: 0 };
  if (/\bMEZANINO\b/.test(t)) return { nome: "Mezanino", nivel: 0.5 };
  const num = t.match(/\b(\d{1,2}) ?(?:O|º|°|ª|A)? ?(?:PAV(?:IMENTO|TO)?|ANDAR|PISO)\b/) ?? t.match(/\b(?:PAV(?:IMENTO|TO)?|ANDAR|PISO) ?(\d{1,2})\b/);
  if (num) { const n = Number(num[1]); return n === 0 ? { nome: "Térreo", nivel: 0 } : { nome: `${n}º pavimento`, nivel: n }; }
  const ord = t.match(/\b(PRIMEIRO|SEGUNDO|TERCEIRO|QUARTO|QUINTO|SEXTO|SETIMO|OITAVO|NONO|DECIMO) (PAVIMENTO|ANDAR)\b/);
  if (ord) return { nome: `${ORDINAIS[ord[1]]}º pavimento`, nivel: ORDINAIS[ord[1]] };
  if (aux) return { auxiliar: aux[0] };
  if (/\bSUPERIOR\b/.test(t)) return { nome: "Superior", nivel: 1 };
  if (/\bCOBERTURA\b|\bATICO\b/.test(t)) return { nome: "Cobertura", nivel: 90 };
  return null;
}

/** Destino sugerido pelo nome da camada (convenções usuais de escritório e da NBR 13142/AsBEA). */
export function destinoDaCamada(camada: string): "parede" | "muro" | "piso" | "" {
  const t = semAcento(camada).replace(/[_\-.]+/g, " ");
  if (/\bMURO|DIVISA\b/.test(t)) return "muro";
  if (/\bPAREDE|ALVENARIA|\bALV\b|\bPAR\b|\bWALL|\bA WALL\b/.test(t)) return "parede";
  if (/\bPISO|AMBIENTE|\bAREA|COMPARTIMENTO|\bFLOR|\bROOM/.test(t)) return "piso";
  return "";
}

/** Situação pela camada, na convenção de reforma (a demolir, existente, a construir); senão a escolhida para o desenho. */
export function situacaoDaCamada<T extends string>(camada: string, padrao: T): T | "remover" | "existente" | "executar" {
  const t = semAcento(camada).replace(/[_\-.]+/g, " ");
  if (/\b(DEMOLIR|DEMOLICAO|REMOVER|REMOCAO|DEMOL)\b/.test(t)) return "remover";
  if (/\b(EXISTENTE|EXIST|MANTER|A MANTER)\b/.test(t)) return "existente";
  if (/\b(CONSTRUIR|NOVO|NOVA|EXECUTAR|PROJETADO|PROJETADA)\b/.test(t)) return "executar";
  return padrao;
}

function caixaDe(tracos: TracoDxf[], indices: number[]): Caixa {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const i of indices) for (const [x, y] of tracos[i].pontos) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
}

/** Desenhos separados no espaço do modelo: traços cujas caixas se tocam (com folga) ficam juntos. */
function agrupar(tracos: TracoDxf[]): number[][] {
  if (!tracos.length) return [];
  const caixas = tracos.map((t, i) => caixaDe(tracos, [i]));
  const total = caixaDe(tracos, tracos.map((_, i) => i));
  const folga = Math.max(Math.hypot(total[2] - total[0], total[3] - total[1]) * 0.01, 1e-9);
  const pai = tracos.map((_, i) => i);
  const raiz = (i: number): number => { while (pai[i] !== i) { pai[i] = pai[pai[i]]; i = pai[i]; } return i; };
  // Varre por x para não comparar tudo com tudo.
  const ordem = caixas.map((_, i) => i).sort((p, q) => caixas[p][0] - caixas[q][0]);
  for (let k = 0; k < ordem.length; k++) {
    const i = ordem[k], ci = caixas[i];
    for (let m = k + 1; m < ordem.length; m++) {
      const j = ordem[m], cj = caixas[j];
      if (cj[0] > ci[2] + folga) break;
      if (cj[1] <= ci[3] + folga && cj[3] >= ci[1] - folga) pai[raiz(i)] = raiz(j);
    }
  }
  // Uma passada a mais junta caixas que cresceram depois da união.
  const mapa = new Map<number, number[]>();
  tracos.forEach((_, i) => { const r = raiz(i); mapa.set(r, [...(mapa.get(r) ?? []), i]); });
  const grupos = [...mapa.values()];
  for (let mudou = true; mudou;) {
    mudou = false;
    const cx = grupos.map((g) => caixaDe(tracos, g));
    for (let i = 0; i < grupos.length && !mudou; i++) for (let j = i + 1; j < grupos.length; j++) {
      const a = cx[i], b = cx[j];
      if (b[0] <= a[2] + folga && b[2] >= a[0] - folga && b[1] <= a[3] + folga && b[3] >= a[1] - folga) {
        grupos[i] = [...grupos[i], ...grupos[j]]; grupos.splice(j, 1); mudou = true; break;
      }
    }
  }
  return grupos;
}

/** Título do desenho: texto que fala de andar ou de vista, dentro da caixa ou logo abaixo dela. */
function tituloDoDesenho(l: LeituraDxf, caixa: Caixa) {
  const alto = caixa[3] - caixa[1], largo = caixa[2] - caixa[0];
  const lidos = l.textos.flatMap((t) => {
    if (/PROJEC|LINHA D|PROJ\.|NIVEL|N\.A\./.test(semAcento(t.texto))) return [];
    const lido = andarDoTexto(t.texto);
    if (!lido || t.x < caixa[0] - largo * 0.1 || t.x > caixa[2] + largo * 0.1) return [];
    const abaixo = t.y < caixa[1] && t.y >= caixa[1] - Math.max(alto, largo) * 0.4;
    const dentro = t.y >= caixa[1] && t.y <= caixa[3];
    return abaixo || dentro ? [{ lido, abaixo, altura: t.altura || 0, distancia: Math.abs(t.y - caixa[1]) }] : [];
  });
  // O título fica embaixo do desenho; dentro dele, só vale o maior texto (os rótulos de nível de um corte são menores que o título).
  const abaixo = lidos.filter((x) => x.abaixo);
  const lista = abaixo.length ? abaixo : lidos;
  return lista.sort((a, b) => b.altura - a.altura || a.distancia - b.distancia)[0]?.lido ?? null;
}

export function identificarAndares(l: LeituraDxf): GrupoDxf[] {
  const { tracos } = l;
  if (!tracos.length) return [];
  const todos = tracos.map((_, i) => i);

  // 1. Desenhos lado a lado, com título.
  const minimo = Math.max(3, Math.floor(tracos.length * 0.02));
  const desenhos = agrupar(tracos).filter((g) => g.length >= minimo).sort((a, b) => caixaDe(tracos, a)[0] - caixaDe(tracos, b)[0]);
  if (desenhos.length >= 2) {
    const grupos: GrupoDxf[] = desenhos.map((g, n) => {
      const caixa = caixaDe(tracos, g);
      const t = tituloDoDesenho(l, caixa);
      if (t && "nome" in t) return { chave: `d${n}`, nome: t.nome, nivel: t.nivel, tipo: "andar", criterio: "titulo", tracos: g, caixa };
      if (t) return { chave: `d${n}`, nome: t.auxiliar.charAt(0) + t.auxiliar.slice(1).toLowerCase(), nivel: null, tipo: "auxiliar", criterio: "titulo", tracos: g, caixa };
      return { chave: `d${n}`, nome: `Desenho ${n + 1}`, nivel: null, tipo: "sem_titulo", criterio: "titulo", tracos: g, caixa };
    });
    if (grupos.some((g) => g.tipo !== "sem_titulo")) return repetidos(grupos);
  }

  // 2. Camadas com o andar no nome.
  const porCamada = new Map<string, { nome: string; nivel: number; tracos: number[] }>();
  tracos.forEach((t, i) => {
    const a = andarDoTexto(t.camada);
    if (a && "nome" in a) { const g = porCamada.get(a.nome) ?? { ...a, tracos: [] }; g.tracos.push(i); porCamada.set(a.nome, g); }
  });
  if (porCamada.size >= 2) {
    const usados = new Set([...porCamada.values()].flatMap((g) => g.tracos));
    const resto = todos.filter((i) => !usados.has(i));
    const grupos: GrupoDxf[] = [...porCamada.values()].sort((a, b) => a.nivel - b.nivel)
      .map((g, n) => ({ chave: `c${n}`, nome: g.nome, nivel: g.nivel, tipo: "andar", criterio: "camada", tracos: g.tracos, caixa: caixaDe(tracos, g.tracos) }));
    if (resto.length) grupos.push({ chave: "c-resto", nome: "Camadas sem andar no nome", nivel: null, tipo: "sem_titulo", criterio: "camada", tracos: resto, caixa: caixaDe(tracos, resto) });
    return grupos;
  }

  // 3. Andares pela cota Z.
  const porZ = new Map<number, number[]>();
  tracos.forEach((t, i) => porZ.set(t.cota, [...(porZ.get(t.cota) ?? []), i]));
  const zs = [...porZ.entries()].filter(([, g]) => g.length >= minimo).sort((a, b) => a[0] - b[0]);
  if (zs.length >= 2) {
    const base = zs.findIndex(([z]) => z >= 0);
    return zs.map(([z, g], n) => {
      const nivel = n - Math.max(0, base);
      return { chave: `z${n}`, nome: nivel === 0 ? "Térreo" : nivel < 0 ? `Subsolo${nivel < -1 ? ` ${-nivel}` : ""}` : `${nivel}º pavimento`, nivel, tipo: "andar", criterio: "cota", tracos: g, caixa: caixaDe(tracos, g), cotaZ: z };
    });
  }

  // 4. Um desenho só: título, se houver; senão térreo.
  const caixa = caixaDe(tracos, todos);
  const t = tituloDoDesenho(l, caixa);
  const andar = t && "nome" in t ? t : { nome: "Térreo", nivel: 0 };
  return [{ chave: "u", nome: andar.nome, nivel: andar.nivel, tipo: "andar", criterio: "unico", tracos: todos, caixa }];
}

/** Dois desenhos com o mesmo andar (ex.: arquitetura e layout): o segundo fica como "(2)". */
function repetidos(grupos: GrupoDxf[]): GrupoDxf[] {
  const vistos = new Map<string, number>();
  return grupos.map((g) => {
    if (g.tipo !== "andar") return g;
    const n = (vistos.get(g.nome) ?? 0) + 1;
    vistos.set(g.nome, n);
    return n > 1 ? { ...g, nome: `${g.nome} (${n})` } : g;
  });
}

/** Ponto de alinhamento do andar: canto superior esquerdo do desenho, para os andares ficarem um sobre o outro. */
export function origemDoGrupo(g: GrupoDxf): Ponto {
  return [g.caixa[0], g.caixa[3]];
}

/** Pé-direito padrão entre andares criados pela importação: 2,80 m + laje de 12 cm. */
export const PISO_A_PISO = 2.92;

function dentroDoContorno([x, y]: Ponto, pontos: Ponto[]): boolean {
  let dentro = false;
  for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i++) {
    const [xi, yi] = pontos[i], [xj, yj] = pontos[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

/** Nome do ambiente escrito dentro do contorno do piso ("SALA", "QUARTO 1"); ignora cotas, áreas e títulos. */
export function nomeDoAmbiente(l: LeituraDxf, traco: TracoDxf): string | null {
  if (!traco.fechado) return null;
  const achados = l.textos.filter((t) => /[A-Za-zÀ-ú]{3,}/.test(t.texto) && !/^\s*(A\s*=|AREA|ÁREA|P\.?D\.?|PISO\s*:|NIVEL|NÍVEL|\+|-?\d)/i.test(t.texto)
    && !andarDoTexto(t.texto) && !/PROJE|ESC\./i.test(t.texto) && dentroDoContorno([t.x, t.y], traco.pontos));
  const maior = achados.sort((a, b) => b.altura - a.altura)[0];
  if (!maior) return null;
  const t = maior.texto.trim().slice(0, 60);
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}
