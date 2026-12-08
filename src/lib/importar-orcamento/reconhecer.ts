import { endereco } from "./enderecos";
import type {
  AbaLida, Ajustes, BaseLida, Celula, Coluna, Composicao, Folha, FonteItem, Ignorada, ItemSintetico, Leitura, LinhaAnalitica, MapaColunas,
  Origem, RegimeBase, TipoAba, TipoLinha, ValorComOrigem,
} from "./tipos";

// ---------------------------------------------------------------------------
// Texto e números
// ---------------------------------------------------------------------------
export const normalizar = (v: Celula | undefined) =>
  String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const texto = (v: Celula | undefined) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());

/**
 * Número de uma célula. Aceita número do Excel e texto no padrão brasileiro (1.234,56), com R$ ou %.
 * `decimalPonto` trata "1.234" como 1,234 (coeficientes escritos como texto).
 */
export function numero(v: Celula | undefined, decimalPonto = false): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = v.replace(/R\$|%|\s/g, "");
  if (!s || !/^[-+(]?[\d.,]+\)?$/.test(s)) return null;
  const negativo = s.startsWith("(") || s.startsWith("-");
  s = s.replace(/[()+-]/g, "");
  const ultimoPonto = s.lastIndexOf("."), ultimaVirgula = s.lastIndexOf(",");
  if (ultimaVirgula > ultimoPonto) s = s.replace(/\./g, "").replace(",", ".");
  else if (ultimoPonto > ultimaVirgula && ultimaVirgula >= 0) s = s.replace(/,/g, "");
  else if (ultimoPonto >= 0 && !decimalPonto && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negativo ? -n : n;
}

/** Código como texto, sem casas decimais acrescentadas pelo Excel (103689.0 vira 103689). */
function codigoDe(v: Celula | undefined): string | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  const t = v.trim();
  return t || null;
}

const ITEM = /^\d{1,3}(\.\d{1,4}){0,5}\.?$/;
const itemDe = (v: Celula | undefined): string | null => {
  if (v == null) return null;
  const t = typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(v)) : v.trim();
  return ITEM.test(t) ? t.replace(/\.$/, "") : null;
};

// ---------------------------------------------------------------------------
// Bases de preço
// ---------------------------------------------------------------------------
export function fonteDe(fonteTexto: string | null, codigo: string | null, padrao: FonteItem | null): FonteItem {
  const t = normalizar(fonteTexto);
  if (t) {
    if (/sinapi/.test(t)) return "sinapi";
    if (/sicro/.test(t)) return "sicro";
    if (/^sco\b|sco-?rio|sco rj/.test(t)) return "sco";
    return "propria";
  }
  const c = (codigo ?? "").trim().toUpperCase();
  if (/^[A-Z]{2}\s?\d{2}\.\d{2}\.\d{3,4}/.test(c)) return "sco";
  if (/^\d{7}$/.test(c)) return padrao === "sinapi" ? "sinapi" : "sicro";
  if (/^\d{4,6}(\/\d{1,3})?$/.test(c)) return padrao === "sicro" || padrao === "sco" ? padrao : "sinapi";
  return "propria";
}

// ---------------------------------------------------------------------------
// Cabeçalho e colunas
// ---------------------------------------------------------------------------
/** Papel de uma coluna pelo rótulo do cabeçalho. */
export function papelDoRotulo(rotulo: string): Coluna | null {
  const l = normalizar(rotulo);
  if (!l) return null;
  const comBdi = /(com|c\/|c\.)\s*bdi|\bcom bdi\b/.test(l);
  const semBdi = /(sem|s\/|s\.)\s*bdi/.test(l);
  const unit = /unit|unid\.?\s*\(r\$\)|^valor unit|^v\.? unit|p\.? ?unit|pu\b/.test(l) && !/^unid(ade)?\.?$/.test(l);
  if (/^(item|it\.?|n[ºo°]\.?|numero|ord(em)?)$/.test(l) || /^item\b/.test(l)) return "item";
  if (/c[oó]d|^codigo/.test(l) && !/descri/.test(l)) return "codigo";
  if (/^(banco|fonte|base|ref(erencia)?\.?|origem|tabela)$/.test(l) || /^(banco|fonte|base de preco|referencia)\b/.test(l)) return "fonte";
  if (/descri|discrimina|especifica/.test(l)) return "descricao";
  if (/^(tipo|natureza|classe|categoria)\b/.test(l)) return "tipo";
  if (/^(un|und|unid|unidade|u\.?m\.?|un\.)\.?$/.test(l) || /^unid(ade)?\b/.test(l) && !unit) return "unidade";
  if (/coef|indice|consumo|^coeficiente/.test(l)) return "coeficiente";
  if (/quant|qtd|qtde|^quant/.test(l)) return "quantidade";
  if (/^%?\s*bdi\s*%?$|^bdi\b/.test(l) && !unit && !/total/.test(l)) return "bdi";
  if (unit || /pre[cç]o un|custo un|valor un/.test(l)) {
    if (comBdi) return "precoUnit";
    if (semBdi || /custo/.test(l)) return "custoUnit";
    return "unitario";
  }
  if (/total|parcial|valor|subtotal|importancia/.test(l)) {
    if (comBdi) return "totalCom";
    if (semBdi) return "totalSem";
    return "total";
  }
  if (/^pre[cç]o$|^custo$/.test(l)) return "unitario";
  return null;
}

type Cabecalho = { linha: number; colunas: MapaColunas; rotulos: string[]; pontos: number };

/** Procura nas primeiras linhas a que mais se parece com um cabeçalho (pode ocupar duas linhas). */
export function acharCabecalho(linhas: Celula[][]): Cabecalho | null {
  let melhor: Cabecalho | null = null;
  const limite = Math.min(linhas.length, 80);
  for (let r = 0; r < limite; r++) {
    const linha = linhas[r] ?? [];
    const textos = linha.filter((c) => typeof c === "string").length;
    if (textos < 3 || linha.some((c) => typeof c === "number")) continue;
    // Cabeçalho em duas linhas (ex.: "Preço unitário" sobre "Sem BDI | Com BDI").
    const prox = linhas[r + 1] ?? [];
    const proxTexto = prox.filter((c) => typeof c === "string").length >= 2 && !prox.some((c) => typeof c === "number") && !itemDe(prox[0]);
    const largura = Math.max(linha.length, proxTexto ? prox.length : 0);
    const rotulos: string[] = [];
    let anterior = "";
    for (let c = 0; c < largura; c++) {
      const a = texto(linha[c]) || (proxTexto && texto(prox[c]) ? anterior : "");
      if (texto(linha[c])) anterior = texto(linha[c]);
      rotulos.push([a, proxTexto ? texto(prox[c]) : ""].filter(Boolean).join(" ").trim());
    }
    const colunas: MapaColunas = {};
    let pontos = 0;
    rotulos.forEach((rot, c) => {
      const p = papelDoRotulo(rot);
      if (p && colunas[p] == null) { colunas[p] = c; pontos++; }
    });
    if (colunas.descricao == null || pontos < 3) continue;
    if (colunas.unidade == null && colunas.quantidade == null && colunas.coeficiente == null) continue;
    if (!melhor || pontos > melhor.pontos) melhor = { linha: proxTexto ? r + 1 : r, colunas, rotulos, pontos };
  }
  return melhor;
}

/** Coluna sem rótulo com "Composição", "Composição Auxiliar" e "Insumo" (padrão de várias planilhas analíticas). */
function colunaDeTipoLinha(linhas: Celula[][], de: number, colunas: MapaColunas): number | null {
  const contagem = new Map<number, number>();
  for (let r = de; r < Math.min(linhas.length, de + 400); r++) {
    (linhas[r] ?? []).forEach((v, c) => {
      if (/^(composicao( auxiliar| principal)?|insumo)$/.test(normalizar(v))) contagem.set(c, (contagem.get(c) ?? 0) + 1);
    });
  }
  const [c, n] = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (c == null || (n ?? 0) < 2) return null;
  return Object.values(colunas).includes(c) && colunas.tipo !== c ? (colunas.tipo == null ? c : null) : c;
}

// ---------------------------------------------------------------------------
// Dados gerais: BDI, base, data-base, regime
// ---------------------------------------------------------------------------
const MESES: Record<string, string> = {
  jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06", jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12",
};
const UFS = "AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO";

export function lerBase(t: string, origem: Origem): BaseLida | null {
  const n = normalizar(t);
  const f = n.match(/\b(sinapi|sicro\s?\d?|sco(-rio)?|emop|orse|seinfra|cpos|cdhu|sbc|sudecap|siurb|setop|agesul|iopes)\b/);
  if (!f) return null;
  const fonte: FonteItem = /sinapi/.test(f[1]) ? "sinapi" : /sicro/.test(f[1]) ? "sicro" : /^sco/.test(f[1]) ? "sco" : "propria";
  let mes: string | null = null;
  const m1 = n.match(/\b(0?[1-9]|1[0-2])\s*[/\-.]\s*(20\d{2})\b/);
  const m2 = n.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*[/\-.]?\s*(?:de\s+)?(20\d{2}|\d{2})\b/);
  if (m1) mes = `${m1[2]}-${m1[1].padStart(2, "0")}`;
  else if (m2) mes = `${m2[2].length === 2 ? `20${m2[2]}` : m2[2]}-${MESES[m2[1]]}`;
  const uf = t.match(new RegExp(`\\b(${UFS})\\b`))?.[1] ?? null;
  const regime: RegimeBase | null = /n[ao]o[ -]?desonerad|sem desonera/.test(n) ? "nao_desonerado" : /desonerad|com desonera/.test(n) ? "desonerado" : null;
  return { fonte, texto: t.slice(0, 160), uf, mes, regime, origem };
}

function percentual(v: Celula | undefined): number | null {
  const n = numero(v);
  if (n == null) return null;
  if (n > 0 && n < 1) return Math.round(n * 1e6) / 1e4;
  return n >= 0 && n < 100 ? n : null;
}

type Metadados = { bdi: ValorComOrigem | null; bdiFornecimento: ValorComOrigem | null; base: BaseLida | null };

/** Procura BDI e base de preços nas linhas de título (acima do cabeçalho) e nas linhas de total. */
function lerMetadados(f: Folha, linhas: number[]): Metadados {
  const m: Metadados = { bdi: null, bdiFornecimento: null, base: null };
  for (const r of linhas) {
    const linha = f.linhas[r] ?? [];
    const junto = linha.map(texto).filter(Boolean).join(" ");
    if (!junto) continue;
    const origem = (c?: number): Origem => ({ arquivo: f.arquivo, aba: f.aba, linha: r + 1, ...(c != null ? { celula: endereco(r, c) } : {}) });
    if (!m.base) m.base = lerBase(junto, origem());
    linha.forEach((v, c) => {
      const n = normalizar(v);
      if (!/\bbdi\b/.test(n)) return;
      const forn = /fornec|material|equip|diferenciado|reduzido/.test(n);
      // "BDI: 25,00%" na mesma célula ou o número na célula seguinte.
      const naCelula = n.match(/bdi[^0-9]{0,40}?(\d{1,2}(?:[.,]\d{1,4})?)\s*%/);
      let valor = naCelula ? percentual(naCelula[1]) : null;
      let col = c;
      if (valor == null) {
        for (let k = c + 1; k < Math.min(linha.length, c + 6); k++) {
          const p = percentual(linha[k]);
          if (p != null && p > 0) { valor = p; col = k; break; }
          if (texto(linha[k]) && numero(linha[k]) == null) break;
        }
      }
      if (valor == null || valor <= 0) return;
      if (forn) { if (!m.bdiFornecimento) m.bdiFornecimento = { valor, origem: origem(col) }; } else if (!m.bdi) m.bdi = { valor, origem: origem(col) };
    });
  }
  return m;
}

// ---------------------------------------------------------------------------
// Classificação das abas
// ---------------------------------------------------------------------------
const TOTAL = /^(sub-?total|total|valor total|soma|total geral|total do orcamento|total da etapa|custo total|preco total|valor global|total global)\b/;
const PARECE_TOTAL = (t: string) => TOTAL.test(t) || /\btotal (geral|global|com bdi|sem bdi|do orcamento|da obra)\b/.test(t) || /=>|^(valor (do|com|sem) bdi|mo sem ls|ls =>|bdi =>)/.test(t);

function classificar(f: Folha, cab: Cabecalho | null, tipoLinha: number | null): { tipo: TipoAba; motivo?: string } {
  const nome = normalizar(f.aba) + " " + normalizar(f.arquivo);
  if (!cab) return { tipo: "ignorada", motivo: "Sem cabeçalho de orçamento (descrição, unidade e quantidade ou coeficiente)." };
  const c = cab.colunas;
  if (c.coeficiente != null || tipoLinha != null) return { tipo: "analitica" };
  if (/anal[ií]?tic|composic|cpu\b/.test(nome)) return { tipo: "analitica" };
  if (c.quantidade != null && (c.custoUnit != null || c.precoUnit != null || c.unitario != null || c.total != null || c.totalCom != null || c.totalSem != null)) {
    return { tipo: "sintetica" };
  }
  return { tipo: "ignorada", motivo: "Não tem quantidade e preço, nem coeficiente." };
}

// ---------------------------------------------------------------------------
// Sintética
// ---------------------------------------------------------------------------
function lerSintetica(f: Folha, aba: AbaLida, padrao: FonteItem | null, bdi: number | null, out: Leitura) {
  const c = aba.colunas;
  const sem = new Set(f.semValor);
  const grupos: string[] = [];
  const totaisAba: { texto: string; valor: number; origem: Origem }[] = [];
  const ini = (aba.linhaCabecalho ?? -1) + 1;
  let lidas = 0;
  const precoComBdi = aba.unitarioComBdi;
  for (let r = ini; r < f.linhas.length; r++) {
    const linha = f.linhas[r] ?? [];
    if (!linha.some((v) => v != null)) { out.vazias++; continue; }
    const origem = (col?: number): Origem => ({ arquivo: f.arquivo, aba: f.aba, linha: r + 1, ...(col != null ? { celula: endereco(r, col) } : {}) });
    const v = (k: Coluna) => (c[k] == null ? null : linha[c[k]!]);
    const desc = texto(v("descricao"));
    const nDesc = normalizar(desc);
    const juntos = normalizar(linha.map(texto).join(" "));
    const item = itemDe(v("item"));
    const q = numero(v("quantidade"));
    const und = texto(v("unidade"));
    // Linhas de total e subtotal: guardadas para comparar, não viram item.
    if (PARECE_TOTAL(nDesc) || (!desc && PARECE_TOTAL(juntos)) || (/^total\b/.test(normalizar(v("item"))) )) {
      const valor = [c.totalCom, c.total, c.totalSem, ...linha.map((_, i) => i).reverse()].map((i) => (i == null ? null : numero(linha[i]))).find((x) => x != null && x > 0);
      if (valor != null) totaisAba.push({ texto: juntos, valor, origem: origem() });
      continue;
    }
    if (!desc) {
      if (linha.some((x) => typeof x === "number" || numero(x) != null)) out.ignoradas.push({ origem: origem(), motivo: "Valores sem descrição.", texto: linha.map(texto).filter(Boolean).join(" · ").slice(0, 160) });
      else out.vazias++;
      continue;
    }
    // Grupo (etapa): tem descrição e não tem quantidade nem unidade.
    if (q == null && !und) {
      const nivel = item ? item.split(".").length : Math.max(1, grupos.length);
      grupos.splice(nivel - 1, grupos.length, desc.replace(/^\d+(\.\d+)*\s*[-–.]?\s*/, "").trim() || desc);
      continue;
    }
    lidas++;
    const avisos: string[] = [];
    for (const k of ["quantidade", "custoUnit", "precoUnit", "unitario", "total", "totalCom", "totalSem"] as Coluna[]) {
      if (c[k] != null && sem.has(endereco(r, c[k]!))) out.formulasSemValor.push({ origem: origem(c[k]), campo: k });
    }
    let custo = numero(v("custoUnit"));
    let preco = numero(v("precoUnit"));
    const unitario = numero(v("unitario"));
    if (unitario != null) {
      if (custo == null && (preco != null || precoComBdi === false || precoComBdi == null)) custo = unitario;
      else if (preco == null) preco = unitario;
    }
    const total = numero(v("totalCom")) ?? numero(v("total")) ?? numero(v("totalSem"));
    const bdiCel = v("bdi");
    let bdiItem = percentual(bdiCel);
    const bdiTexto = normalizar(bdiCel);
    let tipoBdi: "obra" | "fornecimento" = /fornec|diferenc|reduz|material/.test(bdiTexto) ? "fornecimento" : "obra";
    if (bdiItem != null && bdi != null && Math.abs(bdiItem - bdi) > 0.005) tipoBdi = "fornecimento";
    if (bdiItem == null && tipoBdi === "fornecimento") bdiItem = null;
    // Só o preço com BDI: o custo sai dele, pelo BDI do item.
    if (custo == null && preco != null) {
      const taxa = (bdiItem ?? (tipoBdi === "obra" ? bdi : null));
      if (taxa != null) {
        custo = Math.round((preco / (1 + taxa / 100)) * 100) / 100;
        avisos.push(`Custo sem BDI calculado a partir do preço com BDI (${String(taxa).replace(".", ",")}%).`);
      }
    }
    if (q == null || q <= 0) avisos.push("Sem quantidade.");
    if (custo == null) avisos.push("Sem preço unitário.");
    if (!und) avisos.push("Sem unidade.");
    const codigo = codigoDe(v("codigo"));
    const fonteTexto = texto(v("fonte")) || null;
    out.itens.push({
      item, codigo, fonteTexto, fonte: fonteDe(fonteTexto, codigo, padrao), descricao: desc, unidade: und.toUpperCase(),
      quantidade: q, custoUnitario: custo, precoUnitario: preco, totalArquivo: total, bdiItem, tipoBdi,
      etapa: grupos.join(" - ") || "SERVIÇOS", origem: origem(c.descricao), avisos,
    });
  }
  aba.linhasLidas = lidas;
  // Total do arquivo: com BDI quando a linha diz; senão o último total sem qualificação.
  for (const t of totaisAba) {
    if (/sub-?total|total da etapa/.test(t.texto)) continue;
    if (/sem bdi|custo direto|custo total/.test(t.texto)) out.totais.semBdi ??= { valor: t.valor, origem: t.origem };
    else if (/com bdi|geral|global|do orcamento|da obra|valor total/.test(t.texto)) out.totais.comBdi = { valor: t.valor, origem: t.origem };
  }
  if (!out.totais.comBdi && !out.totais.semBdi) {
    const ultimo = totaisAba.filter((t) => !/sub-?total/.test(t.texto)).at(-1);
    if (ultimo) {
      if (aba.unitarioComBdi === false && c.precoUnit == null && c.totalCom == null) out.totais.semBdi = { valor: ultimo.valor, origem: ultimo.origem };
      else out.totais.comBdi = { valor: ultimo.valor, origem: ultimo.origem };
    }
  }
}

// ---------------------------------------------------------------------------
// Analítica
// ---------------------------------------------------------------------------
const OFICIOS = /servente|pedreiro|carpinteiro|eletricista|encanador|bombeiro hidr|ajudante|operador|mestre|engenheiro|pintor|armador|serralheiro|azulejista|ladrilhista|gesseiro|vidraceiro|soldador|montador|apontador|almoxarife|tecnico|motorista|vigia|marceneiro|impermeabilizador|calceteiro|topografo|auxiliar|encarregado|cadista|desenhista|arquiteto|estagiario|jardineiro/;
const MAQUINAS = /caminh|retroescav|escavadeira|betoneira|compactador|rolo |motoniveladora|guindaste|vibrador|grupo gerador|bomba|trator|carregadeira|munck|guindauto|perfuratriz|martelete|serra circular|vibroacabadora|usina|caminhao|veiculo|andaime/;

export function tipoDaLinha(tipo: string, unidade: string, descricao: string): TipoLinha {
  const t = normalizar(tipo), u = normalizar(unidade), d = normalizar(descricao);
  if (/m[aã]o de obra|^mo$|^m\.o\.?$/.test(t)) return "mao_de_obra";
  if (/equip/.test(t)) return "equipamento";
  if (/material|^mat/.test(t)) return "material";
  if (/taxa|encargo/.test(t)) return "taxa";
  if (/servi[cç]o|composi|terceir/.test(t)) return "servico";
  if (/^(chp|chi)$/.test(u)) return "equipamento";
  if (u === "h" || u === "mes" || u === "hora") {
    if (MAQUINAS.test(d)) return "equipamento";
    if (OFICIOS.test(d)) return "mao_de_obra";
  }
  return "material";
}

function lerAnalitica(f: Folha, aba: AbaLida, tipoLinhaCol: number | null, padrao: FonteItem | null, out: Leitura) {
  const c = aba.colunas;
  // Em várias analíticas a coluna "Quant." é o coeficiente.
  const colCoef = c.coeficiente ?? c.quantidade;
  const colPreco = c.unitario ?? c.custoUnit ?? c.precoUnit;
  const colParcial = c.total ?? c.totalSem ?? c.totalCom;
  const colTipo = tipoLinhaCol ?? c.tipo;
  const sem = new Set(f.semValor);
  let atual: Composicao | null = null;
  let lidas = 0;
  const ini = (aba.linhaCabecalho ?? -1) + 1;
  for (let r = ini; r < f.linhas.length; r++) {
    const linha = f.linhas[r] ?? [];
    if (!linha.some((v) => v != null)) { out.vazias++; continue; }
    const origem = (col?: number): Origem => ({ arquivo: f.arquivo, aba: f.aba, linha: r + 1, ...(col != null ? { celula: endereco(r, col) } : {}) });
    const v = (i: number | null | undefined) => (i == null ? null : linha[i]);
    const desc = texto(v(c.descricao));
    const nDesc = normalizar(desc);
    const juntos = normalizar(linha.map(texto).join(" "));
    if (PARECE_TOTAL(nDesc) || (!desc && PARECE_TOTAL(juntos)) || /=>/.test(juntos)) continue;
    const tipoTxt = normalizar(v(colTipo));
    const codigo = codigoDe(v(c.codigo));
    const coef = numero(v(colCoef), true);
    const und = texto(v(c.unidade)).toUpperCase();
    const item = itemDe(v(c.item));
    const fonteTexto = texto(v(c.fonte)) || null;
    const ehCabecalhoComp = /^composicao( principal)?$/.test(tipoTxt)
      || (!/auxiliar|insumo/.test(tipoTxt) && !!desc && !!codigo && (coef == null || (item != null && colCoef !== c.quantidade && coef == null)) && !tipoTxt.match(/material|mao|equip|servico|taxa/));
    if (ehCabecalhoComp) {
      const numeros = linha.map((x, i) => ({ i, n: numero(x) })).filter((x) => x.n != null && x.i !== c.item && x.i !== c.codigo && x.i !== colCoef);
      const custo = [colParcial, colPreco].map((i) => (i == null ? null : numero(linha[i]))).find((x) => x != null) ?? numeros.at(-1)?.n ?? null;
      atual = {
        item, codigo: codigo!, fonteTexto, fonte: fonteDe(fonteTexto, codigo, padrao), descricao: desc, unidade: und, custoInformado: custo,
        linhas: [], origem: origem(c.descricao),
      };
      out.composicoes.push(atual);
      lidas++;
      continue;
    }
    if (coef != null && coef > 0 && desc) {
      if (!atual) { out.ignoradas.push({ origem: origem(), motivo: "Insumo antes de qualquer composição.", texto: desc.slice(0, 160) }); continue; }
      for (const i of [colCoef, colPreco, colParcial]) if (i != null && sem.has(endereco(r, i))) out.formulasSemValor.push({ origem: origem(i), campo: "analitica" });
      let preco = numero(v(colPreco));
      const parcial = numero(v(colParcial));
      if (preco == null && parcial != null) preco = Math.round((parcial / coef) * 10000) / 10000;
      atual.linhas.push({
        codigo: codigo ?? "-", descricao: desc, unidade: und, tipo: tipoDaLinha(/auxiliar|composi/.test(tipoTxt) ? "servico" : tipoTxt, und, desc),
        coeficiente: coef, preco, parcial, auxiliar: /auxiliar|composi/.test(tipoTxt), fonteTexto, origem: origem(c.descricao),
      });
      lidas++;
      continue;
    }
    if (linha.some((x) => typeof x === "number")) out.ignoradas.push({ origem: origem(), motivo: "Linha da analítica sem coeficiente.", texto: linha.map(texto).filter(Boolean).join(" · ").slice(0, 160) });
  }
  aba.linhasLidas = lidas;
}

// ---------------------------------------------------------------------------
// Leitura completa
// ---------------------------------------------------------------------------
export const chaveDaAba = (f: { arquivo: string; aba: string }) => `${f.arquivo}::${f.aba}`;

/** O preço unitário único da sintética inclui o BDI? Decide pelos totais da própria aba. */
function unitarioComBdiPelosTotais(f: Folha, cab: Cabecalho): boolean | null {
  const c = cab.colunas;
  if (c.unitario == null) return null;
  if (c.custoUnit != null) return true;
  if (c.precoUnit != null) return false;
  const rotulo = normalizar(cab.rotulos[c.unitario]);
  if (/com bdi|c\/ ?bdi/.test(rotulo)) return true;
  if (/sem bdi|s\/ ?bdi|custo/.test(rotulo)) return false;
  // Pelos totais escritos: quando "total com BDI" bate com a soma de quantidade × unitário, o unitário já tem BDI.
  let soma = 0;
  let comBdi: number | null = null, semBdi: number | null = null;
  for (let r = cab.linha + 1; r < f.linhas.length; r++) {
    const l = f.linhas[r] ?? [];
    const t = normalizar(l.map(texto).join(" "));
    const ultimo = [...l].reverse().map((x) => numero(x)).find((x) => x != null) ?? null;
    if (PARECE_TOTAL(normalizar(l[c.descricao!])) || PARECE_TOTAL(t)) {
      if (/sub-?total/.test(t)) continue;
      if (/sem bdi|custo direto/.test(t)) semBdi = ultimo; else if (/com bdi|geral|global/.test(t)) comBdi = ultimo;
      continue;
    }
    const q = numero(l[c.quantidade!]), u = numero(l[c.unitario]);
    if (q != null && u != null) soma += q * u;
  }
  const perto = (a: number | null) => a != null && soma > 0 && Math.abs(a - soma) <= Math.max(1, soma * 0.0005);
  if (perto(comBdi) && !perto(semBdi)) return true;
  if (perto(semBdi)) return false;
  return null;
}

export function reconhecer(folhas: Folha[], ajustes: Ajustes = {}): Leitura {
  const out: Leitura = {
    abas: [], itens: [], composicoes: [], ignoradas: [], vazias: 0, totais: { semBdi: null, comBdi: null },
    bdi: null, bdiFornecimento: null, base: null, formulasSemValor: [],
  };
  const preparadas = folhas.map((f) => {
    const chave = chaveDaAba(f);
    const auto = acharCabecalho(f.linhas);
    const manual = ajustes.colunas?.[chave];
    const cab: Cabecalho | null = manual && auto ? { ...auto, colunas: manual } : manual ? { linha: 0, colunas: manual, rotulos: (f.linhas[0] ?? []).map(texto), pontos: 0 } : auto;
    const tipoLinha = cab ? colunaDeTipoLinha(f.linhas, cab.linha + 1, cab.colunas) : null;
    const cls = classificar(f, cab, tipoLinha);
    const tipo = ajustes.tipos?.[chave] ?? cls.tipo;
    const unitarioComBdi = ajustes.unitarioComBdi?.[chave] ?? (cab && tipo === "sintetica" ? unitarioComBdiPelosTotais(f, cab) : null);
    const aba: AbaLida = {
      chave, arquivo: f.arquivo, aba: f.aba, tipo, tipoDetectado: cls.tipo, linhaCabecalho: cab?.linha ?? null, colunas: cab?.colunas ?? {},
      rotulos: cab?.rotulos ?? [], unitarioComBdi, linhasLidas: 0, motivo: tipo === "ignorada" ? cls.motivo ?? "Deixada de fora na conferência." : undefined,
    };
    // Dados gerais: linhas acima do cabeçalho e as últimas linhas da aba.
    const meta = lerMetadados(f, [
      ...Array.from({ length: Math.max(0, (cab?.linha ?? 15) + 1) }, (_, i) => i),
      ...Array.from({ length: Math.min(30, f.linhas.length) }, (_, i) => f.linhas.length - 1 - i).filter((i) => i > (cab?.linha ?? 15)),
    ]);
    return { f, aba, tipoLinha, meta };
  });
  for (const p of preparadas) {
    if (p.aba.tipo === "ignorada") continue;
    out.bdi ??= p.meta.bdi; out.bdiFornecimento ??= p.meta.bdiFornecimento; out.base ??= p.meta.base;
  }
  const bdi = ajustes.bdi != null && ajustes.bdi !== "" ? numero(ajustes.bdi) : out.bdi?.valor ?? null;
  const padrao = out.base?.fonte ?? null;
  // Sintéticas primeiro; a analítica é cruzada depois.
  for (const p of preparadas) if (p.aba.tipo === "sintetica") lerSintetica(p.f, p.aba, padrao, bdi, out);
  for (const p of preparadas) if (p.aba.tipo === "analitica") lerAnalitica(p.f, p.aba, p.tipoLinha, padrao, out);
  out.abas = preparadas.map((p) => p.aba);
  return out;
}

export type { Ignorada, LinhaAnalitica };
