// Chave das tarefas agendadas, a mesma que chaveDeTarefa() em src/servicos/cotacoes.ts calcula.
// A rota POST /api/tarefas/lembretes confere esta chave no cabeçalho x-chave-tarefa.
// Assim a Cloudflare não precisa de um segredo próprio para o agendador (CRON_SECRET).
import { createHash, createHmac } from "node:crypto";

export function chaveDeTarefa(env, nome) {
  const segredo = env.COTACAO_SEGREDO || env.DATABASE_URL;
  if (!segredo) throw new Error("Segredo do link de cotação não configurado (COTACAO_SEGREDO).");
  const chave = createHash("sha256").update(`cotacao-link:${segredo}`).digest();
  return createHmac("sha256", chave).update(`tarefa:${nome}`).digest("hex");
}
