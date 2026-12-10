/**
 * Leitura dos textos da prancha: legenda de convenções, quadro de esquadrias, memória e notas.
 * Não conhece nenhuma prancha: procura padrões de escrita comuns em projeto
 * ("J1: janela, 1,50 × 1,20 m", "Tracejado: divisória a remover", "Substituir L2 e L4 por LED de 36 W",
 * "PV-01: 99,00 m" sob "Níveis de fundo", "Pé-direito: 2,80 m").
 * Tudo guarda a frase de origem, para a conferência mostrar de onde veio cada valor.
 */
import type { TextoPdf } from "./extrair";

export type SituacaoLida = "executar" | "existente" | "remover" | "substituir";
export type Forma = "circulo" | "quadrado" | "retangulo";
export type Marca = "x" | "ponto" | "cruz";
export type Padrao = { forma?: Forma; marca?: Marca; linha?: "tracejada" | "dupla" | "contorno"; cor?: string };
export type Convencao = { padrao: Padrao; significado: string; situacao?: SituacaoLida; frase: string };
export type InfoEtiqueta = {
  descricao?: string; situacao?: SituacaoLida; tipo?: "porta" | "janela";
  largura?: number; altura?: number; peitoril?: number; potencia?: number; nivel?: number; dn?: number;
  pendente?: string; frases: string[];
};
export type DadoLegenda = { rotulo: string; valores: number[]; unidade: string; frase: string; secao?: string };
export type CamadaLegenda = { nome: string; espessura: number; frase: string };
export type Legenda = {
  frases: { texto: string; secao?: string }[];
  convencoes: Convencao[];
  etiquetas: Record<string, InfoEtiqueta>;
  dados: DadoLegenda[];
  camadas: CamadaLegenda[];
  trechos: { de: string; ate: string; comprimento: number; frase: string }[];
  terreno?: { cota: number; frase: string };
  alturaParedes?: { valor: number; frase: string };
  alturaDivisorias?: { valor: number; frase: string };
  /** Material das paredes citado nas notas (drywall, bloco cerâmico). */
  materialParedes?: { valor: "bloco" | "drywall"; frase: string };
  /** Frases em que a própria prancha diz que falta informação (sem etiqueta). */
  ausencias: string[];
};

const ETQ = String.raw`[A-Z]{1,3}-?\d{1,3}`;
const num = (s: string) => Number(s.replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
const NUM = String.raw`(\d{1,5}(?:[.,]\d{1,3})?)`;

export function situacaoDoTexto(t: string): SituacaoLida | undefined {
  const s = t.toLocaleLowerCase("pt-BR");
  if (/substitu|\btroca/.test(s)) return "substituir";
  if (/remov|demol|retir/.test(s)) return "remover";
  if (/mantid|\bmanter\b|conserv|existent|j[aá] exist/.test(s)) return "existente";
  if (/execut|constru|\bnov[ao]s?\b|instal|projetad|implant/.test(s)) return "executar";
  return undefined;
}

/** Lista de etiquetas numa expressão: "L2, L4 e L6", "L1 a L6", "PV-01 a PV-03". */
export function etiquetasDe(expr: string, conhecidas: Set<string> = new Set()): string[] {
  const re = new RegExp(String.raw`\b(${ETQ}|${[...conhecidas].filter((k) => !/\d/.test(k)).map((k) => k.replace(/[-]/g, "\\-")).join("|") || "(?!x)x"})\b(?:\s+a\s+(${ETQ}))?`, "g");
  const r: string[] = [];
  for (const m of expr.matchAll(re)) {
    r.push(m[1]);
    if (m[2]) {
      const a = m[1].match(/^([A-Z]{1,3}-?)(\d+)$/), b = m[2].match(/^([A-Z]{1,3}-?)(\d+)$/);
      if (a && b && a[1] === b[1]) {
        const w = a[2].length, i0 = Number(a[2]), i1 = Number(b[2]);
        for (let i = i0 + 1; i <= i1 && i - i0 < 200; i++) r.push(a[1] + String(i).padStart(w, "0"));
      } else r.push(m[2]);
    }
  }
  return [...new Set(r)];
}

function padraoDe(desc: string): Padrao | null {
  const s = desc.toLocaleLowerCase("pt-BR");
  const p: Padrao = {};
  if (/c[ií]rcul/.test(s)) p.forma = "circulo";
  else if (/quadrad/.test(s)) p.forma = "quadrado";
  else if (/ret[aâ]ngul/.test(s)) p.forma = "retangulo";
  if (/com (um )?x\b|\bx\b/.test(s)) p.marca = "x";
  else if (/ponto/.test(s)) p.marca = "ponto";
  else if (/cruz/.test(s)) p.marca = "cruz";
  if (/tracejad|pontilhad/.test(s)) p.linha = "tracejada";
  else if (/linha dupla|tra[cç]o duplo/.test(s)) p.linha = "dupla";
  else if (/contorno|tra[cç]o (cheio|grosso)|linha (cheia|grossa)/.test(s)) p.linha = "contorno";
  const cor = s.match(/\b(azul|vermelh[oa]|amarel[oa]|verde|laranja|cinza|pret[oa])\b/);
  if (cor) p.cor = cor[1];
  return p.forma || p.linha || p.cor ? p : null;
}

/** Junta as linhas de cada bloco de texto em frases, guardando o título do bloco. */
function frasesDe(textos: TextoPdf[]): { texto: string; secao?: string }[] {
  const ordem = [...textos].sort((a, b) => (a.x - a.largura / 2) - (b.x - b.largura / 2) || a.y - b.y);
  const colunas: TextoPdf[][] = [];
  for (const t of ordem) {
    if (Math.abs(t.angulo) > 3) continue;
    const esq = t.x - t.largura / 2;
    const c = colunas.find((k) => Math.abs((k[0].x - k[0].largura / 2) - esq) < 3);
    if (c) c.push(t); else colunas.push([t]);
  }
  const frases: { texto: string; secao?: string }[] = [];
  for (const c of colunas) {
    c.sort((a, b) => a.y - b.y);
    const corpo = Math.min(...c.map((t) => t.altura));
    let secao: string | undefined;
    let atual = "", ultimoY = -Infinity;
    const fechar = () => {
      for (const f of atual.split(/(?<=[.;])\s+(?=[A-ZÀ-Ú0-9])/)) if (f.trim()) frases.push({ texto: f.trim(), secao });
      atual = "";
    };
    for (const t of c) {
      const titulo = t.altura > corpo + 0.5 && !/[.:]$/.test(t.texto);
      if (titulo || t.y - ultimoY > t.altura * 2.2) fechar();
      if (titulo) { secao = t.texto; ultimoY = t.y; continue; }
      atual = atual ? `${atual} ${t.texto}` : t.texto;
      ultimoY = t.y;
    }
    fechar();
  }
  return frases;
}

const CAMADA = /^(revestimento|capa|cbuq|base|sub-?base|refor[cç]o|regulariza[cç][aã]o|lastro|camada|imprima[cç][aã]o|binder|contrapiso)/i;

export function lerLegenda(textos: TextoPdf[], etiquetasDoDesenho: Set<string> = new Set()): Legenda {
  const frases = frasesDe(textos);
  const L: Legenda = { frases, convencoes: [], etiquetas: {}, dados: [], camadas: [], trechos: [], ausencias: [] };
  const etq = (k: string) => (L.etiquetas[k] ??= { frases: [] });
  const ETQS = new RegExp(String.raw`^((?:${ETQ}|${[...etiquetasDoDesenho].filter((k) => !/\d/.test(k)).join("|") || "(?!x)x"})(?:\s*(?:,|e|a)\s*(?:${ETQ}))*)\s*(?::|\/|\s+(?:é|s[aã]o)(?=\s))\s*(.+)$`);

  for (const { texto, secao } of frases) {
    const f = texto.replace(/\s+/g, " ").replace(/\.$/, "");
    const baixa = f.toLocaleLowerCase("pt-BR");
    const nivelSecao = /n[ií]ve|cota|fundo|greide/i.test(secao ?? "");

    // Medidas em geral ("Rótulo: 12,00 × 6,00 m").
    const md = f.match(new RegExp(String.raw`^([^:]{2,60}):\s*${NUM}(?:\s*[×x]\s*${NUM})?\s*(m²|m³|m|cm|mm|W|kW|%)\b`));
    if (md) L.dados.push({ rotulo: md[1].trim(), valores: [num(md[2]), ...(md[3] ? [num(md[3])] : [])], unidade: md[4], frase: texto, secao });

    // Alturas de parede.
    const alt = f.match(new RegExp(String.raw`(p[ée][- ]direito|altura d[ao]s? (?:paredes?|alvenarias?))[^\d]{0,30}${NUM}\s*m\b`, "i"));
    if (alt) L.alturaParedes = { valor: num(alt[2]), frase: texto };
    // Material das paredes citado em nota.
    if (!L.materialParedes) {
      if (/drywall|gesso acartonado/i.test(f)) L.materialParedes = { valor: "drywall", frase: texto };
      else if (/bloco cer[aâ]mico|alvenaria de bloco|tijolo/i.test(f)) L.materialParedes = { valor: "bloco", frase: texto };
    }
    // "2,39 m de altura de parede" (nota de reforma).
    const alt2 = alt ? null : f.match(new RegExp(String.raw`${NUM}\s*m\s+de\s+altura\s+d[eao]s?\s+(?:paredes?|alvenarias?|divis[oó]rias?)`, "i"));
    if (alt2 && !L.alturaParedes) L.alturaParedes = { valor: num(alt2[1]), frase: texto };
    const div = f.match(new RegExp(String.raw`altura d[ao]s? divis[oó]rias?[^\d]{0,20}${NUM}\s*m\b`, "i"));
    if (div) L.alturaDivisorias = { valor: num(div[1]), frase: texto };

    // Cota do terreno.
    const ter = f.match(new RegExp(String.raw`terreno[^\d]{0,40}?${NUM}\s*m\b`, "i"));
    if (ter && num(ter[1]) > 5) L.terreno = { cota: num(ter[1]), frase: texto };

    // Camadas da seção ("Base granular: 0,15 m", "Base 15 cm").
    const cam = f.match(new RegExp(String.raw`^([A-Za-zÀ-ú][A-Za-zÀ-ú -]{2,40}?)\s*:?\s*${NUM}\s*(m|cm|mm)$`));
    if (cam && CAMADA.test(cam[1])) {
      const e = num(cam[2]) / (cam[3] === "cm" ? 100 : cam[3] === "mm" ? 1000 : 1);
      const nome = cam[1].trim();
      if (e > 0 && e <= 1.5 && !L.camadas.some((c) => c.nome.split(/\s/)[0].toLowerCase() === nome.split(/\s/)[0].toLowerCase())) L.camadas.push({ nome, espessura: e, frase: texto });
    }

    // Convenção gráfica ("Tracejado: divisória a remover", "Quadrado com X: substituir").
    const conv = f.match(/^([^:]{3,40}):\s*(.+)$/);
    if (conv && !ETQS.test(f) && !/^\s*\d/.test(conv[2])) {
      const p = padraoDe(conv[1]);
      if (p) { L.convencoes.push({ padrao: p, significado: conv[2], situacao: situacaoDoTexto(conv[2]), frase: texto }); continue; }
    }

    // Frase iniciada por etiquetas ("J1: janela, 1,50 × 1,20 m", "T1 e T2: ramais DN 300", "PV-01 a PV-02: 30,00 m").
    const ini = f.match(ETQS);
    if (ini) {
      const lista = etiquetasDe(ini[1], etiquetasDoDesenho);
      const resto = ini[2];
      const so = resto.match(new RegExp(String.raw`^${NUM}\s*m$`));
      const doisPontos = /^\s*[A-Z]{1,3}-?\d{1,3}\s+a\s+[A-Z]{1,3}-?\d{1,3}\s*$/.test(ini[1]);
      if (so && doisPontos && lista.length >= 2 && !nivelSecao) {
        const [de, ate] = ini[1].split(/\s+a\s+/).map((x) => x.trim());
        L.trechos.push({ de, ate, comprimento: num(so[1]), frase: texto });
        continue;
      }
      for (const k of lista) {
        const e = etq(k);
        e.frases.push(texto);
        if (so && nivelSecao) { e.nivel = num(so[1]); continue; }
        if (!e.descricao) e.descricao = resto.replace(/^(um|uma|o|a|os|as)\s+/i, "").replace(/^\s*(remo[cç][aã]o|execu[cç][aã]o)\s*:\s*/i, "$1: ");
        const sit = situacaoDoTexto(resto) ?? situacaoDoTexto(ini[1] + " " + f.slice(0, f.indexOf(resto)));
        if (sit) e.situacao = sit;
        if (/\bporta\b/i.test(resto)) e.tipo = "porta";
        else if (/\bjanela|basculante|maxim/i.test(resto)) e.tipo = "janela";
        const dim = resto.match(new RegExp(String.raw`${NUM}\s*[×x]\s*${NUM}\s*m\b`));
        if (dim && e.tipo) { e.largura = num(dim[1]); e.altura = num(dim[2]); }
        const dn = resto.match(/\bDN\s*(\d{2,4})/i);
        if (dn) e.dn = Number(dn[1]);
        const w = resto.match(new RegExp(String.raw`${NUM}\s*(k?W)\b`));
        if (w) e.potencia = num(w[1]) * (w[2] === "kW" ? 1000 : 1);
        if (/n[aã]o (especifica|indica|informa)|sem especifica|especifica[cç][aã]o pendente|fora de cat[aá]logo|sem pre[cç]o/i.test(f)) e.pendente = texto;
      }
      continue;
    }

    // Frase com verbo e etiquetas no meio ("Substituir L2, L4 e L6 por LED de 36 W", "Peitoril de J1: 1,00 m").
    const lista = etiquetasDe(f, etiquetasDoDesenho);
    if (lista.length) {
      // "Duas bocas de lobo: BL-01 e BL-02" — o que vem antes dos dois-pontos descreve as etiquetas.
      const rotulo = f.match(new RegExp(String.raw`^([^:]{3,50}):\s*(?:${ETQ})(?:\s*(?:,|e|a)\s*(?:${ETQ}))*$`));
      if (rotulo) {
        const d = rotulo[1].replace(/^(um|uma|dois|duas|tr[eê]s|quatro|os|as|o|a)\s+/i, "").trim();
        for (const k of lista) { const e = etq(k); e.frases.push(texto); e.descricao ??= d; }
        continue;
      }
      const sit = situacaoDoTexto(f.split(/\bpor\b/)[0]);
      // "Apoios nas extremidades A1 e A2": o substantivo antes das etiquetas descreve as peças.
      const antes = f.slice(0, f.search(new RegExp(String.raw`\b(?:${ETQ})\b`))).trim();
      const descAntes = !sit && /^[A-ZÀ-Ú][a-zà-ú]+(?:\s+[a-zà-ú]+){0,4}$/.test(antes) && !/\b(de|da|do|das|dos|para|em|no|na|com|e|a|o|ao)$/i.test(antes) ? antes : undefined;
      const w = f.match(new RegExp(String.raw`${NUM}\s*(k?W)\b`));
      const peit = f.match(new RegExp(String.raw`peitoril.{0,30}?${NUM}\s*m\b`, "i"));
      const pend = /n[aã]o (especifica|indica|informa)|sem especifica|especifica[cç][aã]o pendente|fora de cat[aá]logo|sem pre[cç]o/i.test(f);
      for (const k of lista) {
        const e = etq(k);
        e.frases.push(texto);
        if (sit) e.situacao = sit;
        if (w && sit !== "existente") e.potencia = num(w[1]) * (w[2] === "kW" ? 1000 : 1);
        if (peit) e.peitoril = num(peit[1]);
        if (pend) e.pendente = texto;
        if (descAntes) e.descricao ??= descAntes;
      }
      continue;
    }
    if (/n[aã]o (indica|informa|especifica|traz)|informa[cç][aã]o ausente|sem (indica|informa)/.test(baixa)) {
      // Aviso no mesmo bloco de uma etiqueta ("QX é uma peça especial…" / "…não especifica material") vale para ela.
      const doBloco = Object.entries(L.etiquetas).filter(([, e]) => e.frases.some((fr) => frases.find((x) => x.texto === fr)?.secao === secao && secao));
      if (doBloco.length) for (const [, e] of doBloco) { e.pendente = texto; e.frases.push(texto); }
      else L.ausencias.push(texto);
    }
  }
  return L;
}
