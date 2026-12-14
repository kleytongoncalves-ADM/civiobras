// Ponto de entrada do sistema na Cloudflare (Workers).
// As requisições vão para o Next, montado pelo adaptador OpenNext em .open-next/worker.js (gerado no build).
// A tarefa agendada chama a mesma rota que o agendador da Vercel chama, com a mesma chave (CRON_SECRET).
import { default as next } from "../.open-next/worker.js";

const worker = {
  fetch: next.fetch,

  async scheduled(evento, env, ctx) {
    const pedido = new Request("https://civiobras.interno/api/tarefas/lembretes", {
      headers: { authorization: `Bearer ${env.CRON_SECRET ?? ""}` },
    });
    const resposta = await next.fetch(pedido, env, ctx);
    if (!resposta.ok) throw new Error(`Lembretes de cotação: HTTP ${resposta.status} (${evento.cron})`);
    console.log("Lembretes de cotação:", await resposta.text());
  },
};

export default worker;
