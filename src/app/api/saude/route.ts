import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Verificação de funcionamento: o site responde e o banco aceita consulta. Não expõe detalhes. */
export async function GET() {
  const cabecalhos = { "Cache-Control": "no-store" };
  try {
    await pool().query("select 1");
    return Response.json({ ok: true }, { headers: cabecalhos });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: cabecalhos });
  }
}
