/**
 * Organiza materiais das bases (SINAPI, SICRO, SCO-Rio) em família e tamanho, para escolher como numa loja:
 * primeiro o que é (bloco cerâmico, bloco de concreto, tijolo maciço), depois a medida (9 × 19 × 39 cm).
 * Só lê a descrição oficial; não muda código, preço nem unidade.
 */

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

/** Palavras que abrem a descrição e já são o nome do material. */
const COMPOSTOS = ["MEIO BLOCO", "ELEMENTO VAZADO", "CHAPA DE GESSO", "PLACA DE GESSO", "TELA DE ACO", "FITA DE PAPEL", "CAIXA DE PASSAGEM", "CAIXA SIFONADA", "CAIXA D'AGUA", "CAIXA DAGUA",
  "REGISTRO DE GAVETA", "REGISTRO DE PRESSAO", "REGISTRO DE ESFERA", "VASO SANITARIO", "PISO CERAMICO", "PISO VINILICO", "PISO PORCELANATO", "TINTA ACRILICA", "TINTA LATEX", "MASSA CORRIDA", "ARGAMASSA COLANTE",
  "CABO DE COBRE", "FIO DE COBRE", "ELETRODUTO", "DISJUNTOR", "TOMADA", "INTERRUPTOR", "TELHA", "CUMEEIRA", "CALHA", "RUFO", "PORTA", "JANELA", "VIDRO", "TUBO", "JOELHO", "LUVA", "TE "];

/** Qualificadores que separam famílias do mesmo nome (bloco cerâmico × bloco de concreto). */
const QUALIFICADORES = ["FERRO GALVANIZADO", "CPVC", "PPR", "PEX", "CONCRETO CELULAR", "CONCRETO", "GESSO", "VIDRO", "MACICO", "FURADO", "CERAMICO", "CERAMICA", "PORCELANATO", "FIBROCIMENTO", "PVC", "PEAD", "COBRE", "ALUMINIO",
  "ACO GALVANIZADO", "ACO INOX", "ACO", "FERRO FUNDIDO", "MADEIRA", "GRANITO", "MARMORE", "LOUCA", "ACRILICA", "ESMALTE", "EPOXI", "ASFALTICA"];

/** Materiais que pedem "de" no nome (bloco de concreto), ao contrário dos adjetivos (bloco cerâmico). */
const SUBSTANTIVOS = new Set(["FERRO GALVANIZADO", "CONCRETO", "CONCRETO CELULAR", "GESSO", "VIDRO", "PVC", "PEAD", "COBRE", "ALUMINIO", "ACO", "ACO GALVANIZADO", "ACO INOX", "FERRO FUNDIDO", "MADEIRA", "GRANITO", "MARMORE", "FIBROCIMENTO", "PORCELANATO"]);

/** Peças de alvenaria se separam também pela função: estrutural ou vedação (NBR 6136 e NBR 15270). */
const PECAS_ALVENARIA = new Set(["BLOCO", "MEIO BLOCO", "CANALETA"]);

const PALAVRAS_VAZIAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "COM", "PARA", "EM", "TIPO", "/", "-"]);

/** Não são materiais, embora venham cadastrados como tal em algumas bases (mão de obra com encargos). */
export const naoEMaterial = (descricao: string) => /ENCARGOS SOCIAIS|\(DESONERADO\)$/.test(semAcento(descricao));

const capitalizar = (t: string) => {
  const m = t.toLowerCase()
    .replace(/\bceramico\b/g, "cerâmico").replace(/\bceramica\b/g, "cerâmica").replace(/\bmacico\b/g, "maciço").replace(/\baco\b/g, "aço")
    .replace(/\baluminio\b/g, "alumínio").replace(/\bmarmore\b/g, "mármore").replace(/\bacrilica\b/g, "acrílica").replace(/\bepoxi\b/g, "epóxi")
    .replace(/\bc?pvc\b/g, (x) => x.toUpperCase()).replace(/\b(pead|ppr|pex)\b/g, (x) => x.toUpperCase()).replace(/\blouca\b/g, "louça").replace(/\basfaltica\b/g, "asfáltica").replace(/\bvinilico\b/g, "vinílico")
    .replace(/\bsifonada\b/g, "sifonada").replace(/\bpressao\b/g, "pressão").replace(/\bsanitario\b/g, "sanitário").replace(/\bd'?agua\b/g, "d'água")
    .replace(/\bacrilica\b/g, "acrílica").replace(/\blatex\b/g, "látex").replace(/\bvedacao\b/g, "vedação").replace(/\bdivisoria\b/g, "divisória").replace(/\bcobogo\b/g, "cobogó")
    .replace(/\btabua\b/g, "tábua").replace(/\bpeca\b/g, "peça").replace(/\bca-(\d+)/g, "CA-$1");
  return m.charAt(0).toUpperCase() + m.slice(1);
};

const num = (v: string) => v.replace(".", ",");

/** Medida principal da descrição: dimensões (9 × 19 × 39 cm), espessura, diâmetro ou bitola. */
export function tamanhoDoMaterial(descricao: string): string | null {
  const d = semAcento(descricao).replace(/\*/g, "");
  const dims = d.match(/(\d+(?:[.,]\d+)?)\s*X\s*(\d+(?:[.,]\d+)?)(?:\s*X\s*(\d+(?:[.,]\d+)?))?\s*(MM|CM|M)\b/);
  if (dims) return `${[dims[1], dims[2], dims[3]].filter(Boolean).map(num).join(" × ")} ${dims[4].toLowerCase()}`;
  const entre = d.match(/\((\d+(?:[.,]\d+)?)\s*X\s*(\d+(?:[.,]\d+)?)(?:\s*X\s*(\d+(?:[.,]\d+)?))?\)\s*(MM|CM|M)\b/);
  if (entre) return `${[entre[1], entre[2], entre[3]].filter(Boolean).map(num).join(" × ")} ${entre[4].toLowerCase()}`;
  const dn = d.match(/\bDN\s*=?\s*(\d+)(?:[ .](\d+\/\d+))?(?:[.,](\d+))?\s*("|MM)?/);
  if (dn) return dn[2] ? `DN ${dn[1]} ${dn[2]}"` : `DN ${dn[1]}${dn[3] ? `,${dn[3]}` : ""}${dn[4] === '"' ? '"' : ""}`;
  const esp = d.match(/\bE\s*=\s*(\d+(?:[.,]\d+)?)\s*(MM|CM)\b/);
  if (esp) return `espessura ${num(esp[1])} ${esp[2].toLowerCase()}`;
  const pol = d.match(/(\d+(?:[ .]\d+\/\d+|\/\d+)?)\s*"/);
  if (pol) return `${pol[1].replace(".", " ")}"`;
  const bitola = d.match(/(\d+(?:[.,]\d+)?)\s*(MM|CM|MM2|L|KG|ML)\b/);
  if (bitola) return `${num(bitola[1])} ${bitola[2] === "MM2" ? "mm²" : bitola[2].toLowerCase()}`;
  const corrente = d.match(/(\d+(?:[.,]\d+)?)\s?A\b/);
  if (corrente) return `${num(corrente[1])} A`;
  return null;
}

/** Família do material: o nome que abre a descrição, o material de que é feito e, em blocos e canaletas, a função. */
export function familiaDoMaterial(descricao: string): string {
  const d = semAcento(descricao).replace(/\*/g, "").replace(/\s+/g, " ").trim()
    .replace(/^REGISTRO (GAVETA|PRESSAO|ESFERA)\b/, "REGISTRO DE $1");
  const composto = COMPOSTOS.find((c) => d.startsWith(c));
  const cabeca = composto ? composto.trim() : (d.split(/[ ,(]/).find((p) => p && !PALAVRAS_VAZIAS.has(p)) ?? d);
  const resto = d.slice(cabeca.length).split(/[,(]/)[0];
  // Aço de armadura se escolhe pela categoria (CA-50, CA-60).
  if (cabeca === "ACO") { const ca = resto.match(/\bCA-?\s?(\d+)/); return capitalizar(ca ? `ACO CA-${ca[1]}` : cabeca); }
  const jaQualificado = cabeca.includes(" ") && QUALIFICADORES.some((q) => cabeca.includes(q));
  const qual = jaQualificado ? undefined : QUALIFICADORES.find((q) => new RegExp(`\\b${q}\\b`).test(resto));
  let nome = qual && !cabeca.includes(qual) ? `${cabeca} ${SUBSTANTIVOS.has(qual) ? "DE " : ""}${qual}` : cabeca;
  if (PECAS_ALVENARIA.has(cabeca) && qual !== "CONCRETO CELULAR" && qual !== "GESSO" && qual !== "VIDRO") {
    if (/\bESTRUTURAL\b/.test(resto)) nome += " ESTRUTURAL";
    else if (/\bVEDACAO\b|\bPARA ALVENARIA\b/.test(resto)) nome += " DE VEDACAO";
  }
  return capitalizar(nome);
}

/** Ordena tamanhos pelo primeiro número (9 × 19 × 39 antes de 14 × 19 × 39). */
export function compararTamanho(a: string | null, b: string | null) {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  const n = (t: string) => (t.match(/\d+(?:,\d+)?/g) ?? []).map((x) => Number(x.replace(",", ".")));
  const x = n(a), y = n(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return a.localeCompare(b);
}
