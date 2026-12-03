/**
 * Prazo estimado do estudo de planta.
 * Cada serviço dura as horas do ofício principal da composição (coeficiente × quantidade)
 * divididas pela equipe sugerida e pela jornada. Os serviços de uma etapa correm juntos;
 * as etapas seguem a sequência usual da obra (caminho crítico).
 */
import { calcularCpm, type DependenciaCpm } from "../cpm";
import { equipeSugerida, estimarDias, JORNADA } from "../prazo-conta";
import type { Lancamento, Linha, Preco } from "./quantitativos";

/** Etapas que precisam terminar antes de cada uma começar. */
export const SEQUENCIA: Record<string, string[]> = {
  "Demolições e remoções": [],
  "Movimento de terra": ["Demolições e remoções"],
  "Fundações": ["Movimento de terra"],
  "Drenagem": ["Movimento de terra"],
  "Paredes e vedações": ["Fundações"],
  "Muros e fechamentos": ["Movimento de terra"],
  "Estrutura": ["Paredes e vedações"],
  "Instalações elétricas": ["Paredes e vedações"],
  "Cobertura": ["Paredes e vedações", "Estrutura"],
  "Impermeabilização": ["Paredes e vedações"],
  "Revestimentos": ["Cobertura", "Paredes e vedações", "Instalações elétricas"],
  "Esquadrias": ["Revestimentos"],
  "Pisos": ["Revestimentos", "Impermeabilização"],
  "Pintura": ["Esquadrias", "Pisos"],
  "Louças e metais": ["Pisos"],
  "Pavimentação": ["Drenagem", "Muros e fechamentos"],
};

export type ServicoPrazo = { chave: string; nome: string; oficio: string | null; horas: number; equipe: number; dias: number | null };
export type EtapaCronograma = {
  etapa: string; dias: number; inicio: number; termino: number; critica: boolean; folga: number;
  depende: string[]; servicos: ServicoPrazo[]; semMaoDeObra: number;
  /** Elementos da planta que entram na etapa (para destacar). */
  elementos: string[];
};
export type CronogramaEstudo = { etapas: EtapaCronograma[]; prazo: number; horas: number; semMaoDeObra: number; jornada: number };

/** Predecessoras presentes: se a etapa anterior não existe no estudo, herda as dela. */
function predecessoras(etapa: string, presentes: Set<string>, visto = new Set<string>()): string[] {
  const r = new Set<string>();
  for (const p of SEQUENCIA[etapa] ?? []) {
    if (visto.has(p)) continue;
    visto.add(p);
    if (presentes.has(p)) r.add(p);
    else predecessoras(p, presentes, visto).forEach((x) => r.add(x));
  }
  return [...r];
}

export function cronogramaDoEstudo(linhas: Linha[], precos: Record<string, Preco>): CronogramaEstudo {
  const presentes = new Set(linhas.map((l) => l.etapa));
  return montar(linhas, precos, (etapa) => predecessoras(etapa, presentes));
}

function montar(linhas: Linha[], precos: Record<string, Preco>, preds: (etapa: string) => string[]): CronogramaEstudo {
  const ordem: string[] = [];
  for (const l of linhas) if (!ordem.includes(l.etapa)) ordem.push(l.etapa);
  const parciais = ordem.map((etapa) => {
    const servicos: ServicoPrazo[] = linhas.filter((l) => l.etapa === etapa).map((l) => {
      const p = l.codigo ? precos[l.codigo] : undefined;
      const horas = p?.horas != null ? p.horas * l.quantidade : 0;
      const equipe = equipeSugerida(horas);
      return { chave: l.chave, nome: l.nome, oficio: p?.oficio ?? null, horas: Math.round(horas * 10) / 10, equipe, dias: estimarDias({ horas, equipe }) };
    });
    const elementos = [...new Set(linhas.filter((l) => l.etapa === etapa).flatMap((l) => l.elementos))];
    return { etapa, servicos, elementos, dias: Math.max(0, ...servicos.map((s) => s.dias ?? 0)), semMaoDeObra: servicos.filter((s) => s.dias == null).length };
  }).filter((e) => e.servicos.length > 0);
  const comServico = new Set(parciais.map((e) => e.etapa));
  const deps: DependenciaCpm[] = parciais.flatMap((e) => preds(e.etapa).filter((p) => comServico.has(p)).map((p) => ({ atividadeId: e.etapa, predecessoraId: p, tipo: "TI" as const, defasagem: 0 })));
  const cpm = calcularCpm(parciais.map((e) => ({ id: e.etapa, duracao: e.dias })), deps);
  const etapas = parciais.map((e) => {
    const r = cpm.atividades.get(e.etapa)!;
    return {
      ...e, inicio: r.es + 1, termino: Math.max(r.es + 1, r.ef), folga: r.folga, critica: r.critica && e.dias > 0,
      depende: deps.filter((d) => d.atividadeId === e.etapa).map((d) => d.predecessoraId),
    };
  });
  return {
    etapas, prazo: cpm.prazo, jornada: JORNADA,
    horas: Math.round(etapas.reduce((s, e) => s + e.servicos.reduce((t, x) => t + x.horas, 0), 0)),
    semMaoDeObra: etapas.reduce((s, e) => s + e.semMaoDeObra, 0),
  };
}

/** Etapas que se repetem em cada pavimento (sobe um andar depois da laje do de baixo). */
const POR_ANDAR = new Set(["Paredes e vedações", "Estrutura", "Instalações elétricas", "Revestimentos", "Esquadrias", "Pisos", "Pintura", "Louças e metais"]);

/**
 * Prazo de edificação com mais de um pavimento: as etapas de cada andar viram barras próprias
 * ("Paredes e vedações · Superior"), e as paredes de um andar só começam depois da estrutura (laje) do andar de baixo.
 * A cobertura espera a estrutura do último andar; o acabamento do último andar espera a cobertura.
 */
export function cronogramaPorAndar(lancamentos: Lancamento[], precos: Record<string, Preco>, andarDe: (elementoId: string) => number, nomes: string[]): CronogramaEstudo {
  if (nomes.length < 2) return cronogramaDoEstudo(agruparSimples(lancamentos, () => null), precos);
  const rotulo = (etapa: string, k: number) => `${etapa} · ${nomes[k] ?? `Pavimento ${k + 1}`}`;
  const linhas = agruparSimples(lancamentos, (l) => (POR_ANDAR.has(l.etapa) ? rotulo(l.etapa, Math.max(0, andarDe(l.elementoId))) : null));
  const presentes = new Set(linhas.map((l) => l.etapa));
  const ultimo = Math.max(0, ...linhas.map((l) => nomes.findIndex((n) => l.etapa.endsWith(` · ${n}`))));
  const base = (no: string): { etapa: string; k: number } => {
    const i = no.lastIndexOf(" · ");
    if (i < 0) return { etapa: no, k: -1 };
    return { etapa: no.slice(0, i), k: nomes.indexOf(no.slice(i + 3)) };
  };
  const candidatos = (no: string): string[] => {
    const { etapa, k } = base(no);
    if (k < 0) {
      if (etapa === "Cobertura") return [rotulo("Estrutura", ultimo), rotulo("Paredes e vedações", ultimo)];
      return (SEQUENCIA[etapa] ?? []).flatMap((p) => (POR_ANDAR.has(p) ? [rotulo(p, 0)] : [p]));
    }
    if (etapa === "Paredes e vedações") return k === 0 ? ["Fundações"] : [rotulo("Estrutura", k - 1), rotulo("Paredes e vedações", k - 1)];
    const r = (SEQUENCIA[etapa] ?? []).filter((p) => p !== "Cobertura").map((p) => (POR_ANDAR.has(p) ? rotulo(p, k) : p));
    if (etapa === "Revestimentos") r.push(rotulo("Estrutura", k), ...(k === ultimo ? ["Cobertura"] : []));
    return r;
  };
  const preds = (no: string, visto = new Set<string>()): string[] => {
    const out = new Set<string>();
    for (const c of candidatos(no)) {
      if (visto.has(c)) continue;
      visto.add(c);
      if (presentes.has(c)) out.add(c); else preds(c, visto).forEach((x) => out.add(x));
    }
    return [...out];
  };
  return montar(linhas, precos, preds);
}

function agruparSimples(lancamentos: Lancamento[], etapaDe: (l: Lancamento) => string | null): Linha[] {
  const m = new Map<string, Linha>();
  for (const l of lancamentos) {
    if (!(l.quantidade > 0)) continue;
    const etapa = etapaDe(l) ?? l.etapa;
    const chave = `${etapa}|${l.codigo ?? l.regra}`;
    const x = m.get(chave);
    if (x) { x.quantidade += l.quantidade; x.elementos.push(l.elementoId); }
    else m.set(chave, { chave, codigo: l.codigo, nome: l.nome, descricao: null, unidade: l.unidade, etapa, quantidade: l.quantidade, unitario: null, total: null, elementos: [l.elementoId], memorias: [], unidadeDiferente: false });
  }
  return [...m.values()];
}
