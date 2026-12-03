/**
 * Identidade das referências oficiais (SINAPI, SICRO e SCO-Rio) usadas no modo construção.
 * Funções puras, as mesmas no navegador e no servidor.
 *
 * Formato guardado no estudo:
 *   "103328"           composição da base principal do estudo (formato antigo, continua valendo)
 *   "sicro:4011209"    composição de outra fonte
 *   "i:sinapi:9836"    insumo (material, mão de obra ou equipamento) usado como item avulso
 * A versão (tabela, competência, regime e localidade) fica em `bases` do estudo, uma por fonte.
 */

export type FonteRef = "sinapi" | "sicro" | "sco" | "propria";
export const FONTES_REF: FonteRef[] = ["sinapi", "sicro", "sco", "propria"];
export const ROTULO_FONTE_REF: Record<FonteRef, string> = { sinapi: "SINAPI", sicro: "SICRO", sco: "SCO-Rio", propria: "Própria" };
/** Abrangência de cada base: o SCO é do município do Rio de Janeiro, não do estado. */
export const LOCALIDADE_DA_FONTE = (fonte: string, uf: string) => (fonte === "sco" ? "Município do Rio de Janeiro" : uf);

export type TipoRef = "composicao" | "insumo";
export type Natureza = "servico" | "material" | "mao_de_obra" | "equipamento" | "servico_terceiro" | "taxa";
export const ROTULO_NATUREZA: Record<Natureza, string> = {
  servico: "Composição (serviço)", material: "Material", mao_de_obra: "Mão de obra", equipamento: "Equipamento",
  servico_terceiro: "Serviço (insumo)", taxa: "Taxa",
};
export const naturezaDoInsumo = (tipo: string): Natureza =>
  tipo === "servico" ? "servico_terceiro" : (["material", "mao_de_obra", "equipamento", "taxa"].includes(tipo) ? (tipo as Natureza) : "material");

export type Ref = { tipo: TipoRef; fonte: FonteRef | null; codigo: string };

const CODIGO = /^[A-Za-z0-9][A-Za-z0-9 .()\/_-]{0,39}$/;
const ehFonte = (f: string): f is FonteRef => (FONTES_REF as string[]).includes(f);

export function lerRef(ref: string): Ref | null {
  const s = String(ref ?? "").trim();
  if (!s) return null;
  if (s.startsWith("i:")) {
    const [, fonte, ...resto] = s.split(":");
    const codigo = resto.join(":");
    return ehFonte(fonte) && CODIGO.test(codigo) ? { tipo: "insumo", fonte, codigo } : null;
  }
  const dois = s.indexOf(":");
  if (dois > 0) {
    const fonte = s.slice(0, dois), codigo = s.slice(dois + 1);
    return ehFonte(fonte) && CODIGO.test(codigo) ? { tipo: "composicao", fonte, codigo } : null;
  }
  return CODIGO.test(s) ? { tipo: "composicao", fonte: null, codigo: s } : null;
}

/** Referência canônica: composição da base principal fica só com o código (compatível com estudos antigos). */
export function montarRef(r: Ref, fontePrincipal?: string | null): string {
  if (r.tipo === "insumo") return `i:${r.fonte ?? fontePrincipal ?? "sinapi"}:${r.codigo}`;
  if (!r.fonte || r.fonte === fontePrincipal) return r.codigo;
  return `${r.fonte}:${r.codigo}`;
}

export const refValida = (ref: unknown): ref is string => typeof ref === "string" && lerRef(ref) != null;

/** Fonte efetiva de uma referência no estudo. */
export const fonteDaRef = (ref: string, fontePrincipal: string) => lerRef(ref)?.fonte ?? fontePrincipal;

/** Rótulo curto para listas: "SINAPI 103328", "SICRO 4011209", "SCO-Rio DR 04.40.0050 · material". */
export function rotuloRef(ref: string, fontePrincipal: string): string {
  const r = lerRef(ref);
  if (!r) return ref;
  const f = (r.fonte ?? fontePrincipal) as FonteRef;
  return `${ROTULO_FONTE_REF[f] ?? f.toUpperCase()} ${r.codigo}${r.tipo === "insumo" ? " (insumo)" : ""}`;
}

// ------------------------------------------------------------------ unidades
/** Unidade normalizada para comparar bases: M³ e M3, m² e M2, MÊS e MES são a mesma unidade. */
export function unidadeCanonica(u: string | null | undefined): string {
  return String(u ?? "").toUpperCase().replace(/²/g, "2").replace(/³/g, "3").replace(/Ê/g, "E").replace(/\s+/g, "");
}
export const mesmaUnidade = (a: string | null | undefined, b: string | null | undefined) => unidadeCanonica(a) === unidadeCanonica(b);

export type ClasseUnidade = "comprimento" | "area" | "volume" | "contagem" | "massa" | "digitada";
const CONTAGEM = new Set(["UN", "UND", "PC", "PECA", "PAR", "CJ", "JG"]);
export function classeDaUnidade(u: string): ClasseUnidade {
  const c = unidadeCanonica(u);
  if (c === "M" || c === "KM") return "comprimento";
  if (c === "M2") return "area";
  if (c === "M3") return "volume";
  if (c === "KG") return "massa";
  if (CONTAGEM.has(c)) return "contagem";
  return "digitada";
}
/** Fator da medida do desenho (metros) para a unidade da referência: só o km converte. */
export const fatorDaUnidade = (u: string) => (unidadeCanonica(u) === "KM" ? 0.001 : 1);
export const ROTULO_CLASSE: Record<ClasseUnidade, string> = {
  comprimento: "comprimento do trecho", area: "área da superfície", volume: "volume", contagem: "unidades", massa: "massa", digitada: "quantidade informada",
};

// ------------------------------------------------------------------ usos de um registro
export type Uso = "desenho" | "componente" | "direto" | "analitico";
export const ROTULO_USO: Record<Uso, string> = {
  desenho: "Desenhar na planta", componente: "Vincular a um elemento", direto: "Lançar direto no orçamento", analitico: "Recurso de composição",
};
/**
 * Destinos de um registro no sistema (catálogo de engenharia, seção 2):
 * composição medida em m, m², m³ ou unidade vai para a planta ou para um elemento; as demais entram direto com quantidade informada;
 * material, mão de obra e equipamento compõem composições e também podem entrar avulsos.
 */
export function usosDoRegistro(tipo: TipoRef, natureza: Natureza, unidade: string): Uso[] {
  const classe = classeDaUnidade(unidade);
  if (tipo === "composicao") return classe === "digitada" || classe === "massa" ? ["direto", "componente"] : ["componente", "direto", "desenho"];
  if (natureza === "material") return classe === "digitada" ? ["direto", "analitico"] : ["componente", "direto", "analitico"];
  return ["analitico", "direto"];
}

// ------------------------------------------------------------------ texto
const SIGLAS = /\b(DN|PVC|PEAD|PP|PPR|PEX|CPVC|CA-?\d+|CA|CBUQ|PMF|PB|PBA|JEI|JE|DEFOFO|NBR|ABNT|EB|PN-?\d+|K-?\d+|PA-?\d+|PS-?\d+|MPA|FCK|FBK|CM|MM|KG|KV|KVA|CV|HP|LED|AF_\S+|RJ|SINAPI|SICRO|SCO|UV|EPS|MDF|OSB|WPC|ABS|INOX|II|III|IV|VI|BSP|PEAD|SDR|PU|CM-30|RR-?\d\w?|RL-?\d\w?|CAP)\b/gi;
/** Nome curto para a lista: tira a referência AF, corta no escopo e passa para maiúsculas e minúsculas. */
export function nomeCurto(descricao: string, max = 96): string {
  let s = String(descricao ?? "").replace(/\.?\s*AF_\d{2}\/\d{4}\S*/gi, "").replace(/\s+/g, " ").trim();
  const corte = s.search(/\s[-–]\s(FORNECIMENTO|ASSENTAMENTO|INSTALA|EXECU)/i);
  if (corte > 20) s = s.slice(0, corte);
  if (s.length > max) s = `${s.slice(0, max).replace(/[\s,;-]+\S*$/, "")}…`;
  if (s === s.toUpperCase()) {
    const siglas = new Map<string, string>();
    s.replace(SIGLAS, (m) => { siglas.set(m.toLowerCase(), m.toUpperCase()); return m; });
    s = s.toLowerCase().replace(/^./, (c) => c.toUpperCase());
    s = s.replace(SIGLAS, (m) => siglas.get(m.toLowerCase()) ?? m);
  }
  return s;
}

export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ------------------------------------------------------------------ características técnicas
export type Caracteristicas = {
  /** Diâmetro nominal (DN), declarado como tal na descrição. */
  dn?: number;
  /** Dimensão informada em mm sem a palavra nominal (ex.: "D = 100 mm", "diâmetro de 400 mm"). */
  dimensao?: number;
  material?: string; classe?: string; junta?: string; aplicacao?: string;
  /** O que o registro contempla. */
  escopo?: "fornecimento_e_instalacao" | "instalacao" | "fornecimento";
};
export const ROTULO_ESCOPO: Record<NonNullable<Caracteristicas["escopo"]>, string> = {
  fornecimento_e_instalacao: "Fornecimento e assentamento", instalacao: "Só assentamento ou instalação", fornecimento: "Só fornecimento (material)",
};

const MATERIAIS: [RegExp, string][] = [
  [/\bpead\b|polietileno de alta densidade/, "PEAD"], [/\bppr\b/, "PPR"], [/\bpex\b/, "PEX"], [/\bcpvc\b/, "CPVC"], [/\bpvc\b|vinilfort/, "PVC"],
  [/ferro fundido/, "Ferro fundido"], [/aco galvanizado/, "Aço galvanizado"], [/aco carbono/, "Aço carbono"], [/\bcobre\b/, "Cobre"],
  [/concreto (asfaltico|betuminoso)|\bcbuq\b|pre-misturado|\bpmf\b/, "Concreto asfáltico"], [/concreto armado/, "Concreto armado"], [/concreto \(simples\)|concreto simples/, "Concreto simples"], [/\bconcreto\b/, "Concreto"],
  [/ceramic/, "Cerâmico"], [/fibrocimento/, "Fibrocimento"], [/polipropileno|\bpp\b/, "Polipropileno"], [/\bpolietileno\b/, "Polietileno"],
];
const APLICACOES: [RegExp, string][] = [
  [/hidrante|incendio|sprinkler/, "Incêndio"], [/aguas? pluvia|pluvial/, "Águas pluviais"], [/esgoto/, "Esgoto"],
  [/\bdreno\b|drenagem|perfurad/, "Drenagem"], [/rede de agua|aducao|abastecimento|agua fria|agua quente|distribuicao de agua/, "Água"],
  [/\bgas\b/, "Gás"], [/eletroduto|eletric/, "Elétrica"],
];

export function caracteristicas(descricao: string, tipo: TipoRef = "composicao", natureza: Natureza = "servico"): Caracteristicas {
  const t = semAcento(descricao ?? "");
  const c: Caracteristicas = {};
  const dn = t.match(/\bdn\s*=?\s*(\d{2,4})\b/) ?? t.match(/diametro nominal\s*(?:de|:)?\s*:?\s*(\d{2,4})\s*mm/);
  if (dn) c.dn = Number(dn[1]);
  else {
    const d = t.match(/\bd\s*=\s*(\d{2,4})\s*mm/) ?? t.match(/diametro\s*(?:de|:)?\s*(\d{2,4})\s*mm/) ?? t.match(/\b(\d{2,4})\s*mm\b/);
    if (d) c.dimensao = Number(d[1]);
  }
  c.material = MATERIAIS.find(([r]) => r.test(t))?.[1];
  const classe = t.match(/\bclasse\s+([a-z0-9-]+)/) ?? t.match(/\b(pa-?\d|ps-?\d|k-?\d+|pn-?\d+)\b/) ?? t.match(/\bserie\s+(normal|r|reforcada)\b/);
  if (classe) c.classe = classe[0].replace(/^classe\s+/, "").toUpperCase().replace("SERIE", "Série");
  const junta = t.match(/junta\s+(elastica|rigida|soldavel|rosqueada|argamassada)/) ?? (/\bjei\b|\bje\b/.test(t) ? ["", "elastica"] : null)
    ?? (/ponta e bolsa/.test(t) ? ["", "ponta e bolsa"] : null) ?? (/flange/.test(t) ? ["", "flangeada"] : null) ?? (/rosqueavel|rosca/.test(t) ? ["", "rosqueada"] : null)
    ?? (/soldavel/.test(t) ? ["", "soldavel"] : null);
  if (junta) c.junta = ({ elastica: "Elástica", rigida: "Rígida", soldavel: "Soldável", rosqueada: "Rosqueada", argamassada: "Argamassada", "ponta e bolsa": "Ponta e bolsa", flangeada: "Flangeada" } as Record<string, string>)[junta[1]] ?? junta[1];
  c.aplicacao = APLICACOES.find(([r]) => r.test(t))?.[1];
  if (tipo === "insumo") c.escopo = natureza === "material" ? "fornecimento" : undefined;
  else if (/^assentamento\b|exclusive (o )?fornecimento|sem fornecimento/.test(t)) c.escopo = "instalacao";
  else if (/fornecimento e (assentamento|instalacao)|fornecido e instalado|fornecimento e colocacao|inclusive fornecimento/.test(t)) c.escopo = "fornecimento_e_instalacao";
  else if (/^fornecimento\b/.test(t)) c.escopo = "fornecimento";
  return c;
}

/** Diâmetro que vale para comparar: o nominal quando declarado; senão a dimensão informada. */
export const diametroDe = (c: Caracteristicas) => c.dn ?? c.dimensao;

// ------------------------------------------------------------------ interpretação da busca
export type BuscaInterpretada = {
  texto: string;
  /** O termo inteiro pode ser um código oficial. */
  codigo: string | null;
  /** Diâmetro pedido e se a pessoa escreveu DN (nominal) ou só mm (dimensão). */
  diametro: { valor: number; nominal: boolean } | null;
  /** Grupos de palavras: cada grupo é atendido por qualquer uma das alternativas (sem acento, minúsculas). */
  grupos: string[][];
};

/** Nomes usuais e siglas que a obra usa e a tabela escreve de outro jeito. */
export const SINONIMOS: Record<string, string[]> = {
  pv: ["poco de visita"], "poco de visita": ["poco de visita", "pv"], bl: ["boca de lobo"], "boca de lobo": ["boca de lobo", "boca-de-lobo"],
  cbuq: ["concreto betuminoso usinado a quente", "concreto asfaltico"], asfalto: ["asfalt", "betuminos", "cbuq"],
  manilha: ["tubo de concreto"], "meio-fio": ["meio-fio", "meio fio", "guia"], "meio fio": ["meio-fio", "meio fio", "guia"], guia: ["guia", "meio-fio", "meio fio"],
  bgs: ["brita graduada simples"], bgtc: ["brita graduada tratada com cimento"], intertravado: ["intertravad", "bloquete", "paver"], paver: ["intertravad", "paver"],
  bloquete: ["intertravad", "bloquete"], mobilizacao: ["mobiliza"], desmobilizacao: ["desmobiliza"], "adm local": ["administracao local"],
  administracao: ["administracao", "administra"], retro: ["retroescavadeira"], retroescavadeira: ["retroescavadeira"],
  contrapiso: ["contrapiso", "contra-piso", "regularizacao de piso"], reboco: ["reboco", "massa unica", "emboco"], emboco: ["emboco", "massa unica"],
  drywall: ["drywall", "gesso acartonado"], porcelanato: ["porcelanato"], ceramica: ["ceramic"], azulejo: ["azulejo", "revestimento ceramico"],
  pead: ["pead", "polietileno de alta densidade"], jei: ["jei", "junta elastica"], esgoto: ["esgoto"], pluvial: ["pluvia"], dreno: ["dreno", "drenante"],
  vala: ["vala"], reaterro: ["reaterro"], escavacao: ["escavacao"], recomposicao: ["recomposicao", "reposicao"], piscina: ["piscina"],
  grelha: ["grelha"], tampa: ["tampa", "tampao"], tampao: ["tampao", "tampa"], caixa: ["caixa"], conexao: ["joelho", "curva", " te ", "luva", "juncao", "reducao", "conexao"],
};
const PARADAS = new Set(["de", "da", "do", "das", "dos", "para", "com", "em", "e", "o", "a", "os", "as", "um", "uma", "mm", "no", "na", "por"]);
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function interpretarBusca(termo: string): BuscaInterpretada {
  const texto = String(termo ?? "").replace(/\s+/g, " ").trim();
  const t = semAcento(texto);
  const pareceCodigo = /^[a-z]{0,3}\s?\d[\d.\s()a-z/-]{1,30}$/i.test(texto) && /\d{3,}/.test(texto) && !/\bmm\b|\bdn\b/i.test(texto);
  let resto = t;
  let diametro: BuscaInterpretada["diametro"] = null;
  const dn = resto.match(/\bdn\s*=?\s*(\d{2,4})\b/) ?? resto.match(/\bdiametro nominal\s*(?:de)?\s*(\d{2,4})\b/);
  if (dn) { diametro = { valor: Number(dn[1]), nominal: true }; resto = resto.replace(dn[0], " "); }
  else {
    const mm = resto.match(/\b(\d{2,4})\s*mm\b/) ?? resto.match(/\bd\s*=\s*(\d{2,4})\b/) ?? resto.match(/\bø\s*(\d{2,4})\b/);
    if (mm) { diametro = { valor: Number(mm[1]), nominal: false }; resto = resto.replace(mm[0], " "); }
  }
  const grupos: string[][] = [];
  // Expressões de duas palavras primeiro (boca de lobo, meio fio, poço de visita, adm local).
  for (const chave of Object.keys(SINONIMOS).filter((k) => k.includes(" ")).sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`\\b${escapar(chave)}\\b`);
    if (re.test(resto)) { grupos.push(SINONIMOS[chave]); resto = resto.replace(re, " "); }
  }
  for (const p of resto.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)) {
    if (PARADAS.has(p) || (diametro && p === String(diametro.valor))) continue;
    const base = p.length > 4 && p.endsWith("s") && !p.endsWith("ss") ? p.slice(0, -1) : p;
    grupos.push(SINONIMOS[p] ?? SINONIMOS[base] ?? [base]);
  }
  return { texto, codigo: pareceCodigo || /^[a-z]?\d{3,}$/i.test(texto) ? texto : null, diametro, grupos };
}

/** Expressão regular (POSIX do PostgreSQL e JavaScript) que acha o diâmetro escrito de qualquer jeito na descrição. */
export function padraoDoDiametro(valor: number): string {
  const v = String(Math.round(valor));
  return `(dn\\s*=?\\s*${v}([^0-9]|$)|(^|[^0-9.,])${v}\\s*mm|d\\s*=\\s*${v}\\s*mm|diametro( nominal)?( de|:)?\\s*:?\\s*${v}\\s*mm)`;
}
export const padraoDasAlternativas = (alts: string[]) => alts.map(escapar).join("|");
