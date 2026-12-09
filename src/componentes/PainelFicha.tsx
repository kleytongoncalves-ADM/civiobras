import { ArrowRight, CircleAlert, Clock, History, ListChecks, UserRound } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { dataCurta } from "@/lib/formato";
import type { Movimento, QuadroDeTarefas, TarefaVista } from "@/servicos/tarefas-obra";

export type ItemIdentificacao = { rotulo: string; valor: React.ReactNode };
export type PendenciaFicha = { texto: string; quem?: string; href?: string; acao?: string; grave?: boolean };

const quando = (d: Date) => {
  const dt = new Date(d);
  return `${dt.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} ${dt.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`;
};

/** Link para a própria página vira âncora: o botão leva à seção certa sem recarregar. */
const naPagina = (href: string, aqui?: string) => {
  if (!aqui) return href;
  const [caminho, ancora] = href.split("#");
  return caminho === aqui ? `#${ancora || "conteudo"}` : href;
};

function LinhaTarefa({ t, aqui }: { t: TarefaVista; aqui?: string }) {
  return (
    <li className={t.minha ? "fp-tarefa fp-minha" : "fp-tarefa"}>
      <div className="fp-tarefa-texto">
        <b>{t.minha ? t.titulo : t.registro}</b>
        <span>{t.minha ? t.situacao : t.aguardando}</span>
        <small>
          <UserRound aria-hidden="true" /> {t.minha ? "Com você" : t.responsavel}
          {t.competencia && <> · competência {t.competencia}</>}
          {t.prazo && <> · prazo {dataCurta(t.prazo)}</>}
        </small>
      </div>
      {t.minha ? <Link href={naPagina(t.href, aqui)} className="botao-texto">Abrir</Link> : t.consultar && <Link href={naPagina(t.consultar.href, aqui)} className="botao-texto">Consultar</Link>}
    </li>
  );
}

/**
 * A mesma organização em todas as fichas (obra, orçamento, cotação, contrato e medição):
 * identificação, a próxima ação de quem está logado, pendências, o que corre em paralelo e o histórico.
 */
export function PainelFicha({
  identificacao, quadro, pendencias = [], historico = [], emAndamento = true, rotuloAndamento = "Em andamento nesta obra", semTarefa, semTarefaAcao, aqui, outras,
}: {
  identificacao: ItemIdentificacao[];
  quadro: QuadroDeTarefas;
  /** Caminho da página atual: tarefas desta página viram âncoras. */
  aqui?: string;
  /** Tarefas da obra fora deste registro ("Também em andamento nesta obra"). */
  outras?: TarefaVista[];
  pendencias?: PendenciaFicha[];
  historico?: Movimento[];
  emAndamento?: boolean;
  rotuloAndamento?: string;
  /** Texto quando não há nada em aberto. */
  semTarefa?: string;
  /** Atalho mostrado junto do texto quando não há tarefa (o próximo passo da página). */
  semTarefaAcao?: { href: string; rotulo: string } | null;
}) {
  const [principal, ...outrasMinhas] = quadro.minhas;
  const o = quadro.orientacao;
  const paralelas = [...quadro.todas.filter((t) => t !== principal), ...(outras ?? [])];
  return (
    <section className="cartao ficha-painel surgir" aria-label="Situação e próxima ação">
      <div className="fp-acao">
        <h2 className="fp-titulo">Minha próxima ação</h2>
        {principal ? (
          <>
            <Link href={naPagina(principal.href, aqui)} className="botao botao-primario fp-botao">{principal.titulo} <ArrowRight /></Link>
            <p className="fp-sub">{principal.registro} · {principal.situacao}{principal.competencia ? ` · competência ${principal.competencia}` : ""}</p>
            {outrasMinhas.length > 0 && (
              <ul className="fp-outras">
                {outrasMinhas.map((t) => <li key={t.chave}><Link href={naPagina(t.href, aqui)}>{t.titulo}</Link></li>)}
              </ul>
            )}
          </>
        ) : o ? (
          <div className="fp-aguardando">
            <Clock aria-hidden="true" />
            <span><b>{o.aguardando}</b>{o.consultar && <> · <Link href={naPagina(o.consultar.href, aqui)}>{o.consultar.rotulo}</Link></>}</span>
          </div>
        ) : (
          <>
            <p className="fp-sub">{semTarefa ?? "Nada em aberto agora."}</p>
            {semTarefaAcao && <Link href={naPagina(semTarefaAcao.href, aqui)} className="botao botao-neutro fp-botao" style={{ marginTop: 10 }}>{semTarefaAcao.rotulo} <ArrowRight /></Link>}
          </>
        )}
      </div>

      <dl className="fp-ident" aria-label="Identificação">
        {identificacao.filter((i) => i.valor).map((i) => <div key={i.rotulo}><dt>{i.rotulo}</dt><dd>{i.valor}</dd></div>)}
      </dl>

      {pendencias.length > 0 && (
        <div className="fp-bloco fp-pendencias">
          <h3><CircleAlert aria-hidden="true" /> Pendências</h3>
          <ul>
            {pendencias.map((p) => (
              <li key={p.texto} className={p.grave ? "grave" : undefined}>
                <span>{p.texto}{p.quem && <small> · resolve: {p.quem}</small>}</span>
                {p.href && <Link href={p.href} className="botao-texto">{p.acao ?? "Resolver"}</Link>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {emAndamento && paralelas.length > 0 && (
        <div className="fp-bloco fp-andamento">
          <h3><ListChecks aria-hidden="true" /> {rotuloAndamento}</h3>
          <ul>{paralelas.map((t) => <LinhaTarefa key={t.chave} t={t} aqui={aqui} />)}</ul>
        </div>
      )}

      {historico.length > 0 && (
        <div className="fp-bloco fp-historico">
          <h3><History aria-hidden="true" /> Última movimentação</h3>
          <ul>
            {historico.map((m) => (
              <li key={m.id}>
                {m.href ? <Link href={m.href}>{m.resumo}</Link> : <span>{m.resumo}</span>}
                <small>{quando(m.quando)}{m.autor ? ` · ${m.autor}` : ""}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
