import { timingSafeEqual } from "node:crypto";
import { enviarLembretes } from "@/servicos/avisos-cotacao";
import { chaveDeTarefa } from "@/servicos/cotacoes";

export const dynamic = "force-dynamic";

/** Lembrete de prazo das cotações. Chamado pela tarefa agendada da Cloudflare (cloudflare/worker.mjs) com a chave de tarefa. */
export async function POST(request: Request) {
  const recebida = Buffer.from(request.headers.get("x-chave-tarefa") ?? "");
  const esperada = Buffer.from(chaveDeTarefa("lembretes"));
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return new Response("Não autorizado", { status: 401 });
  const enviados = await enviarLembretes();
  return Response.json({ enviados });
}

/** Mesma tarefa pelo formato do agendador da Vercel ("Bearer CRON_SECRET"). Sem CRON_SECRET, responde 401. */
export async function GET(request: Request) {
  const segredo = process.env.CRON_SECRET;
  const recebida = Buffer.from(request.headers.get("authorization") ?? "");
  const esperada = Buffer.from(`Bearer ${segredo ?? ""}`);
  if (!segredo || recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return new Response("Não autorizado", { status: 401 });
  const enviados = await enviarLembretes();
  return Response.json({ enviados });
}
