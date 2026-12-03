import { donoAtual, fornecedorAtual, usuarioAtual } from "@/lib/sessao";
import { registrarErro } from "@/servicos/erros";

export const dynamic = "force-dynamic";

/**
 * Recebe os erros que acontecem na tela de um usuário (ver componentes/MonitorDeErros.tsx).
 * Só aceita quem tem sessão; o corpo é limitado e nunca volta nada além de 204.
 */
export async function POST(request: Request) {
  const vazio = new Response(null, { status: 204 });
  try {
    const texto = await request.text();
    if (texto.length > 12000) return vazio;
    const d = JSON.parse(texto) as { mensagem?: unknown; pilha?: unknown; pagina?: unknown };
    if (typeof d.mensagem !== "string" || !d.mensagem.trim()) return vazio;
    const usuario = await usuarioAtual();
    if (!usuario && !(await fornecedorAtual()) && !(await donoAtual())) return vazio;
    await registrarErro({
      origem: "navegador",
      mensagem: d.mensagem,
      pilha: typeof d.pilha === "string" ? d.pilha : null,
      pagina: typeof d.pagina === "string" ? d.pagina : null,
      navegador: request.headers.get("user-agent"),
      usuarioId: usuario?.id ?? null,
      orgaoId: usuario?.orgaoId ?? null,
    });
  } catch {}
  return vazio;
}
