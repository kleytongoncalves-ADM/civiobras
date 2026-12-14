// Ponto de entrada do sistema na Cloudflare (Workers).
// As requisições vão para o Next, montado pelo adaptador OpenNext em .open-next/worker.js (gerado no build).
// A tarefa agendada (todo dia às 8h de Brasília) chama a rota dos lembretes com a chave de tarefa,
// calculada a partir do COTACAO_SEGREDO, como a tarefa do Netlify fazia.
import { default as next } from "../.open-next/worker.js";
import { chaveDeTarefa } from "./chave-tarefa.mjs";

const worker = {
  fetch: next.fetch,

  async scheduled(evento, env, ctx) {
    const pedido = new Request("https://civiobras.interno/api/tarefas/lembretes", {
      method: "POST",
      headers: { "x-chave-tarefa": chaveDeTarefa(env, "lembretes") },
    });
    const resposta = await next.fetch(pedido, env, ctx);
    if (!resposta.ok) throw new Error(`Lembretes de cotação: HTTP ${resposta.status} (${evento.cron})`);
    console.log("Lembretes de cotação:", await resposta.text());
  },
};

export default worker;
