/**
 * Prazo estimado do estudo de planta.
 * Cada serviço dura as horas do ofício principal da composição (coeficiente × quantidade)
 * divididas pela equipe sugerida e pela jornada. Os serviços de uma etapa correm juntos;
 * as etapas seguem a sequência usual da obra (caminho crítico).
 */
import { calcularCpm, type DependenciaCpm } from "../cpm";
import { equipeSugerida, estimarDias, JORNADA } from "../prazo-conta";
import type { Linha, Preco } from "./quantitativos";

/** Etapas que precisam terminar antes de cada uma começar. */
export const SEQUENCIA: Record<string, string[]> = {
  "Demolições e remoções": [],
  "Movimento de terra": ["Demolições e remoções"],
  "Drenagem": ["Movimento de terra"],
  "Paredes e vedações": ["Movimento de terra"],
  "Muros e fechamentos": ["Movimento de terra"],
  "Estrutura": ["Paredes e vedações"],
  "Cobertura": ["Paredes e vedações", "Estrutura"],
  "Impermeabilização": ["Paredes e vedações"],
  "Revestimentos": ["Cobertura", "Paredes e vedações"],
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
  const ordem: string[] = [];
  for (const l of linhas) if (!ordem.includes(l.etapa)) ordem.push(l.etapa);
  const parciais = ordem.map((etapa) => {
    const servicos: ServicoPrazo[] = linhas.filter((l) => l.etapa === etapa).map((l) => {
      const p = l.codigo ? precos[l.codigo] : undefined;
      const horas = p?.horas != null ? p.horas * l.quantidade : 0;
      const equipe = equipeSugerida(horas);
      return { chave: l.chave, nome: l.nome, oficio: p?.oficio ?? null, horas: Math.round(horas * 10) / 10, equipe, dias: estimarDias({ horas, equipe }) };
    });
    return { etapa, servicos, dias: Math.max(0, ...servicos.map((s) => s.dias ?? 0)), semMaoDeObra: servicos.filter((s) => s.dias == null).length };
  }).filter((e) => e.servicos.length > 0);
  const presentes = new Set(parciais.map((e) => e.etapa));
  const deps: DependenciaCpm[] = parciais.flatMap((e) => predecessoras(e.etapa, presentes).map((p) => ({ atividadeId: e.etapa, predecessoraId: p, tipo: "TI" as const, defasagem: 0 })));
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
