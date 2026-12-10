/**
 * Da leitura conferida aos elementos do modo construção. Os ids saem do arquivo (hash) e do candidato,
 * sempre iguais para o mesmo PDF: aplicar de novo não duplica nada e preserva o que a pessoa mudou.
 * O que a prancha não informa (altura, material, acabamento) entra com o valor usual e fica marcado
 * em `aConfirmar`: o desenho aparece em 2D e 3D, mas as quantidades que dependem dele ficam bloqueadas.
 */
import { catalogoDoTipo, type TipoEstudo } from "../catalogo";
import { encostarNaParede } from "../loucas";
import type { Elemento, Geometria } from "../quantitativos";
import type { AreaLev, SimboloLev, TrechoLev } from "./levantamento";
import type { Leitura, P } from "./reconhecer";

export type Decisoes = {
  /** Candidatos que a pessoa decidiu não aplicar (ids da leitura: w1, o3, r2, x4). */
  excluir?: string[];
  /** Valores informados na conferência, aplicados a todos os elementos daquele tipo. */
  alturaParedes?: number;
  materialParedes?: "bloco" | "drywall";
  pavimentoId?: string;
  /** Folha do PDF (0 = primeira). As folhas seguintes ganham um marcador no id para não colidir. */
  folha?: number;
  /** Reforma: a planta mostra o que já existe (entra como "existente", sem custo). */
  situacao?: "existente";
  /** Levantamento: item do catálogo escolhido para cada área, traçado ou símbolo ("" = só referência). */
  mapa?: Record<string, string>;
  /** Tipo do estudo, para sugerir só itens do catálogo dele. */
  tipo?: TipoEstudo;
};

type ItemLev = { tipo: "area"; x: AreaLev } | { tipo: "trecho"; x: TrechoLev } | { tipo: "simbolo"; x: SimboloLev };
/**
 * Item do catálogo sugerido para cada peça do levantamento, só entre os itens do tipo do estudo.
 * Sem correspondência clara, fica "" (referência, sem custo) e a pessoa escolhe na conferência.
 */
export function itemSugerido(l: Leitura, it: ItemLev, tipo: TipoEstudo = "livre"): string {
  const ids = new Set(catalogoDoTipo(tipo).map((i) => i.id));
  const tem = (id: string) => (ids.has(id) ? id : "");
  const txt = `${"nome" in it.x ? it.x.nome : ""} ${it.x.descricao ?? ""} ${it.x.etiqueta ?? ""}`.toLocaleLowerCase("pt-BR");
  if (it.tipo === "area") {
    if (/canteir|gram|jardim|verde/.test(txt)) return tem("canteiro");
    if (/passeio|cal[cç]ada|pra[cç]a|piso/.test(txt)) return tem("calcada");
    return "";
  }
  if (it.tipo === "trecho") return it.x.dn || it.x.de || it.x.ate || /tubo|rede|ramal|coletor|galeria/.test(txt) ? tem("tubo") : "";
  if (it.x.vista) return "";
  return /caixa|bocas? de lobo|po[cç]os?\b|capta[cç]|inspe[cç]/.test(txt) ? tem("caixa") : "";
}
export function itensDoLevantamento(l: Leitura): ItemLev[] {
  const v = l.levantamento;
  if (!v) return [];
  return [...v.areas.map((x) => ({ tipo: "area" as const, x })), ...v.trechos.map((x) => ({ tipo: "trecho" as const, x })), ...v.simbolos.map((x) => ({ tipo: "simbolo" as const, x }))];
}

export const prefixoDoArquivo = (hash: string) => `p${hash.slice(0, 7).toLowerCase()}`;
export const idDoElemento = (hash: string, candidato: string) => `${prefixoDoArquivo(hash)}-${candidato}`;
/** Candidato de origem de um elemento importado (ou null se o elemento não veio de PDF). `folha` começa em 0. */
export function origemDoElemento(id: string): { prefixo: string; candidato: string; folha: number } | null {
  const m = id.match(/^(p[0-9a-f]{7})-(?:f(\d{1,3}))?([a-z]\d{1,4})$/);
  return m ? { prefixo: m[1], candidato: m[3], folha: m[2] ? Number(m[2]) - 1 : 0 } : null;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const MARGEM = 2;

/** Deslocamento que põe o desenho a 2 m do canto do terreno. */
export function deslocamentoDaLeitura(l: Leitura): P {
  const v = l.levantamento;
  const pts: P[] = [...l.paredes.flatMap((p) => [p.a, p.b]), ...l.ambientes.flatMap((a) => a.contorno),
    ...(v ? [...v.areas.flatMap((a) => a.contorno), ...v.trechos.flatMap((t) => t.pontos), ...v.simbolos.filter((x) => !x.vista).map((x) => x.centro)] : [])];
  if (!pts.length) return [0, 0];
  return [r3(MARGEM - Math.min(...pts.map((p) => p[0]))), r3(MARGEM - Math.min(...pts.map((p) => p[1])))];
}

export function elementosDaLeitura(l: Leitura, hash: string, d: Decisoes = {}): { elementos: Elemento[]; deslocamento: P } {
  const fora = new Set(d.excluir ?? []);
  const off = deslocamentoDaLeitura(l);
  const mv = (p: P): P => [r3(p[0] + off[0]), r3(p[1] + off[1])];
  const marca = d.folha ? `f${d.folha + 1}` : "";
  const id = (c: string) => idDoElemento(hash, marca + c);
  const pav = d.pavimentoId && d.pavimentoId !== "terreo" ? { pavimentoId: d.pavimentoId } : {};
  const elementos: Elemento[] = [];
  const pendentes = (...campos: (string | false)[]) => campos.filter(Boolean).join(" ");

  for (const p of l.paredes) {
    if (fora.has(p.id)) continue;
    // Altura: a informada na conferência vence; depois a escrita na prancha (pé-direito, altura das divisórias).
    const altura = d.alturaParedes ?? p.altura;
    const situacao = p.situacao ?? d.situacao ?? "executar";
    // Traço simples fino: a pena não é a espessura da parede (fica a confirmar). Parede existente não entra no orçamento.
    const fina = !!p.tracoSimples && p.espessura < 0.1;
    elementos.push({
      id: id(p.id), item: "parede", nome: p.nome, situacao, origemMedida: "projeto", ...pav,
      pontos: [mv(p.a), mv(p.b)],
      props: {
        material: d.materialParedes ?? p.material ?? "bloco", altura: altura ?? 2.8, espessura: fina ? 0.15 : p.espessura,
        aConfirmar: situacao === "existente" ? "" : pendentes(altura == null && "altura", !d.materialParedes && !p.material && "material", fina && "espessura"),
      },
    });
  }
  const paredesAplicadas = new Set(elementos.map((e) => e.id));
  for (const a of l.aberturas) {
    if (fora.has(a.id) || !paredesAplicadas.has(id(a.paredeId))) continue;
    const amb = l.ambientes.find((x) => x.id && pontoNoPoligono(a.centro, x.contorno, 0.3));
    const banho = amb?.uso === "banheiro";
    const sit = a.situacao ?? d.situacao ?? "executar";
    const nome = a.etiqueta && a.nome ? `${a.nome} (${a.etiqueta})` : a.nome;
    elementos.push(a.tipo === "porta" ? {
      id: id(a.id), item: "porta", nome, situacao: sit, origemMedida: "projeto", ...pav,
      hospedeiro: id(a.paredeId), posicao: a.posicao,
      props: { largura: a.largura, altura: a.altura ?? 2.1, material: "madeira", abertura: "abrir", lado: a.lado ?? "esquerda", sentido: a.sentido ?? "A", aConfirmar: pendentes(a.altura == null && "altura", "material") },
    } : {
      id: id(a.id), item: "janela", nome, situacao: sit, origemMedida: "projeto", ...pav,
      hospedeiro: id(a.paredeId), posicao: a.posicao,
      props: banho && a.altura == null
        ? { largura: a.largura, altura: 0.6, peitoril: 1.5, material: "aluminio", abertura: "basculante", acabamentoPeitoril: "nenhum", aConfirmar: "altura peitoril material" }
        : { largura: a.largura, altura: a.altura ?? 1.2, peitoril: a.peitoril ?? 1.0, material: "aluminio", abertura: "correr", aConfirmar: pendentes(a.altura == null && "altura", a.peitoril == null && "peitoril", "material") },
    });
  }
  for (const r of l.ambientes) {
    if (fora.has(r.id)) continue;
    elementos.push({
      id: id(r.id), item: "piso", nome: r.nome, situacao: d.situacao ?? "executar", origemMedida: "projeto", ...pav,
      pontos: r.contorno.map(mv), fechado: true,
      props: {
        uso: r.externo ? "ambiente" : r.uso, acabamento: "ceramico", contrapiso: "sim",
        rodape: r.externo || r.uso === "banheiro" ? "nao" : "sim", eletrica: r.externo ? "nao" : "sim", aConfirmar: "acabamento",
      },
    });
  }
  for (const x of l.pecas) {
    if (!x.aplicavel || fora.has(x.id) || (x.tipo !== "bacia" && x.tipo !== "lavatorio")) continue;
    const c = mv(x.centro);
    const encosto = encostarNaParede(elementos, x.tipo, c, 0.8);
    elementos.push({
      id: id(x.id), item: x.tipo, nome: x.descricao, situacao: d.situacao ?? "executar", origemMedida: "projeto", ...pav,
      pontos: [encosto?.ponto ?? c], rotacao: encosto?.rotacao ?? 0, props: {},
    });
  }
  // Levantamento: só o que tem item no catálogo escolhido (ou sugerido); o resto fica como referência.
  for (const it of itensDoLevantamento(l)) {
    if (fora.has(it.x.id)) continue;
    const item = d.mapa?.[it.x.id] ?? itemSugerido(l, it, d.tipo);
    if (!item) continue;
    const base = { id: id(it.x.id), item, situacao: (d.situacao ?? "executar") as Elemento["situacao"], origemMedida: "projeto" as const, ...pav };
    if (it.tipo === "area") {
      const intertravado = (l.legenda?.frases ?? []).some((f) => /intertravad/i.test(f));
      elementos.push({ ...base, nome: it.x.nome, pontos: it.x.contorno.map(mv), fechado: true,
        props: item === "calcada" ? { material: intertravado ? "intertravado" : "cimento", aConfirmar: intertravado ? "" : "material" }
          // Camada de base lida na seção da prancha: a espessura dela vira a profundidade da base.
          : item === "base" && camadaBase(l, it.x.id) ? { profundidade: camadaBase(l, it.x.id)!.espessura } : {} });
    } else if (it.tipo === "trecho") {
      const t = it.x;
      const sims = l.levantamento!.simbolos;
      const prof = [t.de, t.ate].map((k) => sims.find((x) => x.id === k)?.profundidade).filter((v): v is number => v != null);
      const dn = t.dn && [400, 600].includes(t.dn) ? String(t.dn) : undefined;
      elementos.push({ ...base, nome: `${t.nome}${t.descricao ? ` (${t.descricao})` : ""}`, pontos: t.pontos.map(mv),
        props: item === "tubo" ? {
          material: "concreto", diametro: dn ?? "400", largura: 1.0, profundidade: prof.length === 2 ? Math.round(((prof[0] + prof[1]) / 2) * 100) / 100 : 1.2,
          aConfirmar: pendentes("material", !dn && "diametro", prof.length < 2 && "profundidade", "largura"),
        } : {} });
    } else {
      const x = it.x;
      const sit = x.situacao === "substituir" || x.situacao === "remover" || x.situacao === "existente" ? x.situacao : base.situacao;
      elementos.push({ ...base, situacao: sit, nome: `${x.etiqueta ? `${x.etiqueta} · ` : ""}${x.descricao ?? x.nomeForma}`, pontos: [mv(x.centro)], rotacao: 0, props: {} });
    }
  }
  // Só entra o que existe no catálogo do tipo do estudo (planta de edificação num estudo de drenagem não vira parede).
  if (d.tipo) {
    const ids = new Set(catalogoDoTipo(d.tipo).map((i) => i.id));
    return { elementos: elementos.filter((e) => ids.has(e.item)), deslocamento: off };
  }
  return { elementos, deslocamento: off };
}

const camadaBase = (l: Leitura, areaId: string) => l.levantamento?.camadas.find((c) => c.areaId === areaId && /^base\b/i.test(c.nome));

function pontoNoPoligono(p: P, poly: P[], margem: number) {
  const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
  return p[0] >= Math.min(...xs) - margem && p[0] <= Math.max(...xs) + margem && p[1] >= Math.min(...ys) - margem && p[1] <= Math.max(...ys) + margem;
}

export type ResumoAplicacao = { novos: number; preservados: number; mantidosFora: number; total: number; ids: string[] };

/**
 * Junta os elementos importados ao desenho do estudo, sem duplicar:
 * - id que já existe no desenho fica como está (com as correções da pessoa);
 * - id que já foi aplicado antes e não está mais no desenho foi apagado pela pessoa: continua fora
 *   (a não ser que nenhum elemento do arquivo esteja no desenho: aí a aplicação foi desfeita e tudo volta);
 * - o resto entra.
 */
export function mesclarNaGeometria(geo: Geometria, novos: Elemento[], jaAplicados: string[] = []): { geometria: Geometria; resumo: ResumoAplicacao } {
  const existentes = new Set(geo.elementos.map((e) => e.id));
  // Se nada do arquivo continua no desenho (a aplicação foi desfeita), aplicar de novo traz tudo de volta.
  const antes = new Set(novos.some((e) => existentes.has(e.id)) ? jaAplicados : []);
  const entram: Elemento[] = [];
  let preservados = 0, mantidosFora = 0;
  const fora = new Set<string>();
  for (const e of novos) {
    if (existentes.has(e.id)) { preservados++; continue; }
    if (antes.has(e.id) || (e.hospedeiro && fora.has(e.hospedeiro))) { mantidosFora++; fora.add(e.id); continue; }
    entram.push(e);
  }
  const pts = [...geo.elementos, ...entram].flatMap((e) => e.pontos ?? []);
  const largura = Math.max(geo.terreno.largura, ...pts.map((p) => Math.ceil(p[0] + MARGEM)));
  const profundidade = Math.max(geo.terreno.profundidade, ...pts.map((p) => Math.ceil(p[1] + MARGEM)));
  return {
    geometria: { ...geo, terreno: { ...geo.terreno, largura, profundidade }, elementos: [...geo.elementos, ...entram] },
    resumo: { novos: entram.length, preservados, mantidosFora, total: novos.length, ids: novos.map((e) => e.id) },
  };
}
