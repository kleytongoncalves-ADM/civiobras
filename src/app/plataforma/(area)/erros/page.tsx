import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { exigirDono } from "@/lib/sessao";
import { dataHora, haQuantoTempo } from "@/lib/formato";
import { listarErros } from "@/servicos/erros";
import { acaoMarcarErro } from "../../acoes";

export const metadata: Metadata = { title: "Erros · Administração" };

export default async function ErrosDoSistema({ searchParams }: { searchParams: Promise<{ todos?: string }> }) {
  await exigirDono();
  const todos = (await searchParams).todos === "1";
  const erros = await listarErros(todos);
  const abertos = erros.filter((e) => !e.resolvido_em);
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Administração</div>
          <h1 className="titulo">Erros vistos pelos usuários</h1>
          <p className="subtitulo">
            <b>{abertos.length}</b> {abertos.length === 1 ? "erro em aberto" : "erros em aberto"} · erros iguais somam no contador
          </p>
        </div>
        <Link href={todos ? "/plataforma/erros" : "/plataforma/erros?todos=1"} className="botao">
          {todos ? "Só os em aberto" : "Mostrar resolvidos"}
        </Link>
      </div>

      {erros.length === 0 ? (
        <div className="cartao vazio">
          <b>Nenhum erro registrado</b>
          Quando alguém encontrar um erro no sistema, ele aparece aqui com a página e o horário.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {erros.map((e) => (
            <div key={e.id} className="cartao" style={{ opacity: e.resolvido_em ? 0.6 : 1 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ fontWeight: 650, overflowWrap: "anywhere" }}>{e.mensagem}</div>
                  <div className="subtitulo" style={{ marginTop: 4 }}>
                    {e.origem === "servidor" ? "Servidor" : "Navegador"} · {e.pagina ?? "página desconhecida"}
                    {e.orgao_nome ? ` · ${e.orgao_nome}` : ""}{e.usuario_nome ? ` · ${e.usuario_nome}` : ""}
                  </div>
                  <div className="subtitulo">
                    {e.ocorrencias} {e.ocorrencias === 1 ? "vez" : "vezes"} · última {haQuantoTempo(e.ultima_em)} ({dataHora(e.ultima_em)}) · primeira {dataHora(e.primeira_em)}
                  </div>
                </div>
                <form action={acaoMarcarErro}>
                  <input type="hidden" name="id" value={e.id} />
                  <input type="hidden" name="resolvido" value={e.resolvido_em ? "nao" : "sim"} />
                  <button className="botao">{e.resolvido_em ? "Reabrir" : "Marcar resolvido"}</button>
                </form>
              </div>
              {(e.pilha || e.navegador) && (
                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: "pointer" }}>Detalhes técnicos</summary>
                  {e.navegador && <div className="subtitulo" style={{ marginTop: 6, overflowWrap: "anywhere" }}>{e.navegador}</div>}
                  {e.pilha && <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12, marginTop: 6 }}>{e.pilha}</pre>}
                </details>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
