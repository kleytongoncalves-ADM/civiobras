import { BookOpen, ExternalLink } from "lucide-react";
import { dataCurta } from "@/lib/formato";
import { fundamentos, ROTULO_APLICACAO, ROTULO_TIPO_FUNDAMENTO, type Fundamento } from "@/servicos/fundamentos";

/**
 * Segundo nível da orientação: o dispositivo, o texto oficial, a quem se aplica, a fonte e quando foi conferido.
 * Fica fechado; quem precisa abre.
 */
export function VerFundamento({ ids, rotulo = "Ver fundamento", naoAplica = [] }: { ids: string[]; rotulo?: string; naoAplica?: string[] }) {
  const lista = fundamentos(ids);
  if (!lista.length) return null;
  return (
    <details className="ver-fundamento">
      <summary><BookOpen aria-hidden="true" /> {rotulo}</summary>
      <ul>
        {lista.map((f) => <ItemFundamento key={f.id} f={f} naoAplica={naoAplica.includes(f.id)} />)}
      </ul>
    </details>
  );
}

function ItemFundamento({ f, naoAplica }: { f: Fundamento; naoAplica: boolean }) {
  return (
    <li className={naoAplica ? "vf-nao-aplica" : undefined}>
      <div className="vf-topo">
        <b>{f.dispositivo}</b>
        <span className={`etiqueta etiqueta-mini ${f.tipo === "lei" ? "et-azul" : "et-neutra"}`}>{ROTULO_TIPO_FUNDAMENTO[f.tipo]}</span>
        {naoAplica && <span className="etiqueta etiqueta-mini et-vermelha">Não se aplica a este contrato</span>}
      </div>
      <p>{f.orientacao}</p>
      <blockquote>{f.texto}</blockquote>
      <small>
        Aplica-se a: {ROTULO_APLICACAO[f.aplica]} · Conferido em {dataCurta(f.revisadoEm)} ·{" "}
        <a href={f.fonte.url} target="_blank" rel="noopener noreferrer">{f.fonte.nome} <ExternalLink aria-hidden="true" /></a>
      </small>
    </li>
  );
}
