import { calcularCpm, ordenarCpm, type DependenciaCpm, type PredecessoraTexto } from "./cpm";

export type Tarefa = { inicio?: string | null; fim?: string | null; id: string; codigo: string; nome: string; duracao: number; predecessoras: PredecessoraTexto[]; avancoAtual: number; atrasada: boolean };
export type Movimento = { id: string; dias: number; limite: string | null };

export function ligacoes(tarefas: Tarefa[]) {
  const ids = new Map(tarefas.map(t => [t.codigo, t.id]));
  return tarefas.flatMap(t => t.predecessoras.map(p => ({
    atividadeId: t.id, predecessoraId: ids.get(p.codigo)!, tipo: p.tipo, defasagem: p.defasagem,
  })));
}

/** Cada movimento desloca os intervalos de entrada. A partir do cadeado,
 * conserva os inícios anteriores compensando apenas vínculos afetados. */
export function reprogramar(tarefas: Tarefa[], movimentos: Movimento[]) {
  const deps = ligacoes(tarefas);
  const ordem = ordenarCpm(tarefas, deps);
  const porId = new Map(tarefas.map(t => [t.id, t]));
  const entradas = new Map(tarefas.map(t => [t.id, [] as DependenciaCpm[]]));
  for (const d of deps) entradas.get(d.atividadeId)!.push(d);
  let plano = calcularCpm(tarefas, deps);
  for (const m of movimentos) {
    const alvo = porId.get(m.id);
    if (!alvo?.duracao || !entradas.get(m.id)?.length) throw new Error("O início desta atividade é definido pelo calendário da obra.");
    const limite = m.limite === null ? Infinity : plano.atividades.get(m.limite)?.es;
    const inicio = plano.atividades.get(m.id)!.es;
    if (limite == null || inicio >= limite || inicio + m.dias < 0 || !Number.isInteger(m.dias) || Math.abs(m.dias) > 365)
      throw new Error("Respeite o início da obra e as atividades travadas.");
    const novos = new Map<string, number>();
    for (const id of ordem) {
      const anterior = plano.atividades.get(id)!.es;
      let es = 0;
      for (const d of entradas.get(id)!) {
        const p = d.predecessoraId;
        const variacao = novos.get(p)! - plano.atividades.get(p)!.es;
        if (anterior >= limite) d.defasagem -= variacao;
        else if (id === m.id) d.defasagem += m.dias;
        if (Math.abs(d.defasagem) > 365) throw new Error("O intervalo entre atividades deve ficar entre −365 e 365 dias.");
        const fimOrigem = d.tipo[0] === "T" ? porId.get(p)!.duracao : 0;
        const fimDestino = d.tipo[1] === "T" ? porId.get(id)!.duracao : 0;
        es = Math.max(es, novos.get(p)! + fimOrigem - fimDestino + d.defasagem);
      }
      novos.set(id, es);
    }
    plano = calcularCpm(tarefas, deps);
    if (plano.atividades.get(m.id)!.es !== inicio + m.dias)
      throw new Error("As dependências impedem esse deslocamento. Confira os vínculos da atividade.");
  }
  return { deps, plano };
}
