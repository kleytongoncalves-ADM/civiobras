import Link from "@/componentes/Ligacao";
import { dataHora } from "@/lib/formato";
import { destinoDoEvento } from "@/servicos/obras";
import type { ConteudoImovel } from "./tipos";

export function AbaHistorico({ historico }: { historico: ConteudoImovel["historico"] }) {
  return (
    <section className="cartao">
      <h2 className="cartao-titulo">Histórico do imóvel</h2>
      {historico.length === 0 ? <p className="cartao-sub">Sem registros.</p> : (
        <ol className="linha-tempo-simples">
          {historico.map((h) => (
            <li key={h.id}>
              <span className="fraco num">{dataHora(h.quando)}</span>{" "}
              {h.registroId && h.registroTipo === "obra" ? <Link href={`/obras/${h.registroId}`}>{h.resumo}</Link>
                : h.registroId && h.registroTipo === "veiculo" ? <Link href={`/veiculos/${h.registroId}`}>{h.resumo}</Link>
                : h.registroId && h.registroTipo === "ordem_servico" ? <Link href={`/ordens-servico/${h.registroId}`}>{h.resumo}</Link>
                : h.registroId && h.registroTipo ? <Link href={destinoDoEvento(h, "")}>{h.resumo}</Link> : h.resumo}
              {h.autor && <span className="fraco"> · {h.autor}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
