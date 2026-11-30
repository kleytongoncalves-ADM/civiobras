import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Verificação de funcionamento: o site responde e o banco aceita consulta. Não expõe detalhes. */
export async function GET() {
  const cabecalhos = { "Cache-Control": "no-store" };
  try {
    await pool().query("select 1");
    return Response.json({ ok: true }, { headers: cabecalhos });
  } catch (e) {
    // Registra só o tipo do erro e o servidor tentado, para diagnóstico nos logs; nunca a URL completa.
    const err = e as { code?: string; message?: string };
    let servidor = "";
    try { servidor = new URL(process.env.DATABASE_URL ?? "").hostname; } catch { servidor = "URL inválida"; }
    console.error("saude: banco indisponível", { codigo: err.code, mensagem: err.message?.slice(0, 160), servidor });
    return Response.json({ ok: false }, { status: 503, headers: cabecalhos });
  }
}
