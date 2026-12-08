import { CalendarClock } from "lucide-react";
import { dataCurta } from "@/lib/formato";
import { diaDaSemana, ROTULO_SITUACAO_REUNIAO, type ReuniaoNaArea } from "@/servicos/reuniao-selecao";

const COR = { marcada: "et-azul", realizada: "et-verde", cancelada: "et-neutra" } as const;

/** Reuniões que o órgão marcou com a empresa depois de selecioná-la para a obra. */
export function ReunioesMarcadas({ reunioes, titulo = "Reuniões marcadas" }: { reunioes: ReuniaoNaArea[]; titulo?: string }) {
  if (!reunioes.length) return null;
  return (
    <section className="cartao surgir" id="reunioes">
      <h2 className="cartao-titulo"><CalendarClock style={{ width: 18, height: 18, verticalAlign: "-3px", marginRight: 6 }} />{titulo}</h2>
      <ul className="reuniao-lista">
        {reunioes.map((r) => (
          <li key={r.id} className="reuniao-item">
            <div className="reuniao-topo">
              <b>{r.objeto}</b>
              <span className={`etiqueta ${COR[r.situacao]}`}>{ROTULO_SITUACAO_REUNIAO[r.situacao]}</span>
            </div>
            <span className="fraco">{r.orgao} · {r.obra}</span>
            <dl className="dados" style={{ marginTop: 8 }}>
              <div><dt>Data e hora</dt><dd className="num">{dataCurta(r.data)} ({diaDaSemana(r.data)}), às {r.hora}</dd></div>
              {r.local && <div><dt>Local</dt><dd>{r.local}</dd></div>}
              {r.link && <div><dt>Link</dt><dd><a href={r.link} target="_blank" rel="noopener noreferrer">{r.link}</a></dd></div>}
              {r.observacao && <div><dt>Pauta</dt><dd>{r.observacao}</dd></div>}
              {r.motivoCancelamento && <div><dt>Motivo do cancelamento</dt><dd>{r.motivoCancelamento}</dd></div>}
            </dl>
          </li>
        ))}
      </ul>
    </section>
  );
}
