import Arquivo from "./arquivo/page";
import { EtiquetaSaldoAberto } from "@/componentes/SaldoAberto";
import { saldosAbertosDasObras, SITUACOES_DE_OBRA_CONCLUIDA, type SaldoAbertoDaObra } from "@/servicos/saldo-obra-concluida";
import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { AlertTriangle, ArrowRight, Columns3, Filter, List, Map as MapIcon, Plus, Search } from "lucide-react";
import { dataCurta, moeda, percentual } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import {
  FASES, MARCOS, ORDENS, ROTULO_FASE, ROTULO_FASE_CURTO, ROTULO_ORDEM, panoramaDasObras, type Fase, type ObraNoPanorama,
} from "@/servicos/panorama-obras";
import { obrasArquivadas } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { FORMAS_EXECUCAO, INTERVENCOES, ROTULO_FORMA, ROTULO_INTERVENCAO, ROTULO_SITUACAO, ROTULO_TIPO, SITUACOES, TIPOS_OBRA } from "@/servicos/rotulos";
import Form from "next/form";

export const metadata: Metadata = { title: "Obras" };

type Busca = { busca?: string; fase?: string; tipo?: string; intervencao?: string; forma?: string; municipio?: string; situacao?: string; ordem?: string; ver?: string; atrasadas?: string };

/** Grupos do quadro: cada coluna junta as fases que o engenheiro trata juntas. */
const COLUNAS: { titulo: string; fases: Fase[] }[] = [
  { titulo: "Orçamento", fases: ["sem_orcamento", "elaboracao"] },
  { titulo: "Cotação", fases: ["cotacao", "cotado"] },
  { titulo: "Aprovado e contratando", fases: ["aprovado", "contratacao"] },
  { titulo: "Em obra", fases: ["contratada", "execucao", "paralisada"] },
  { titulo: "Encerradas", fases: ["concluida", "cancelada"] },
];

export default async function Obras({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  if (q.ver === "arquivadas") return <Arquivo />;
  const ator = comoAtor(await exigirUsuario());
  const p = await panoramaDasObras(ator, { ...q, atrasadas: q.atrasadas === "1" });
  const arquivadas = (await obrasArquivadas(ator)).length;
  const saldos = await saldosAbertosDasObras(ator, p.obras.filter((o) => (SITUACOES_DE_OBRA_CONCLUIDA as readonly string[]).includes(o.situacao)).map((o) => o.id))
    .catch((e) => { console.error("Saldos em aberto das obras", e); return new Map<string, SaldoAbertoDaObra>(); });
  const quadro = q.ver === "quadro";
  const link = (muda: Partial<Busca>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...q, ...muda })) if (v) u.set(k, v);
    const t = u.toString();
    return t ? `/obras?${t}` : "/obras";
  };
  const filtrosAvancados = !!(q.tipo || q.intervencao || q.forma || q.municipio || q.situacao);
  const filtrando = !!(q.busca || q.fase || filtrosAvancados || q.atrasadas);
  const total = Object.values(p.contagem).reduce((a, b) => a + b, 0);

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Visão geral</div>
          <h1 className="titulo">Obras</h1>
          <p className="subtitulo">
            {pode(ator, "obra.ver_todas") ? "Todas as obras" : "Suas obras"}, com a fase de cada uma e o próximo passo.
          </p>
        </div>
        <div className="barra-acoes">
          <Link href="/mapa" className="botao botao-neutro"><MapIcon /> Mapa</Link>
          {pode(ator, "obra.criar") && <Link href="/comecar" className="botao botao-primario"><Plus /> Nova obra</Link>}
        </div>
      </div>

      <div className="indicadores obras-indicadores">
        <div className="indicador indicador-destaque"><span>Obras</span><b className="num">{total}</b><small>{p.contagem.execucao} em execução · {p.contagem.elaboracao + p.contagem.sem_orcamento} em orçamento</small></div>
        {p.verOrcamento && <div className="indicador" title="Soma do orçamento aprovado de cada obra (ou do rascunho, se ainda não houver aprovado), com BDI."><span>Orçado ⓘ</span><b className="num">{moeda(p.totais.orcado)}</b><small>com BDI, na data-base de cada orçamento</small></div>}
        <div className="indicador" title="Valor inicial dos contratos, sem aditivos."><span>Contratado ⓘ</span><b className="num">{moeda(p.totais.contratado)}</b><small>valor inicial dos contratos</small></div>
        <div className="indicador" title="Soma das medições aprovadas (valor bruto)."><span>Medido ⓘ</span><b className="num">{moeda(p.totais.medido)}</b><small>{p.totais.contratado > 0 ? `${percentual((p.totais.medido / p.totais.contratado) * 100, 1)} do contratado` : "medições aprovadas"}</small></div>
        {p.verCotacao && <div className="indicador"><span>Cotações abertas</span><b className="num">{p.totais.cotacoesAbertas}</b><small>aguardando propostas ou homologação</small></div>}
        {p.atrasadas > 0 && (
          <Link href={link({ atrasadas: q.atrasadas ? undefined : "1" })} className={`indicador indicador-alerta${q.atrasadas ? " ativo" : ""}`}>
            <span><AlertTriangle /> Prazo vencido</span><b className="num">{p.atrasadas}</b><small>{q.atrasadas ? "mostrando só estas · clique para ver todas" : "término previsto já passou · ver"}</small>
          </Link>
        )}
      </div>

      <Form className="cartao obras-busca" role="search" action="/obras" scroll={false}>
        <div className="campo obras-busca-termo">
          <label htmlFor="f-busca">Buscar</label>
          <div className="entrada-icone">
            <Search aria-hidden="true" />
            <input id="f-busca" name="busca" type="search" className="entrada-texto" defaultValue={q.busca ?? ""}
              placeholder="Nome, código, imóvel, endereço, processo, contrato, empresa ou CNPJ" />
          </div>
        </div>
        <div className="campo"><label htmlFor="f-ordem">Ordenar por</label>
          <select id="f-ordem" name="ordem" className="entrada-texto" defaultValue={q.ordem ?? "recentes"}>
            {ORDENS.map((o) => <option key={o} value={o}>{ROTULO_ORDEM[o]}</option>)}
          </select>
        </div>
        <details className="obras-mais-filtros" open={filtrosAvancados}>
          <summary>Mais filtros{filtrosAvancados ? " (ativos)" : ""}</summary>
          <div className="obras-filtros-grade">
            <div className="campo"><label htmlFor="f-tipo">Tipo de obra</label>
              <select id="f-tipo" name="tipo" className="entrada-texto" defaultValue={q.tipo ?? ""}>
                <option value="">Todos</option>{TIPOS_OBRA.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
              </select></div>
            <div className="campo"><label htmlFor="f-intervencao">Intervenção</label>
              <select id="f-intervencao" name="intervencao" className="entrada-texto" defaultValue={q.intervencao ?? ""}>
                <option value="">Todas</option>{INTERVENCOES.map((t) => <option key={t} value={t}>{ROTULO_INTERVENCAO[t]}</option>)}
                <option value="nenhuma">Não informada</option>
              </select></div>
            <div className="campo"><label htmlFor="f-forma">Execução</label>
              <select id="f-forma" name="forma" className="entrada-texto" defaultValue={q.forma ?? ""}>
                <option value="">Todas</option>{FORMAS_EXECUCAO.map((t) => <option key={t} value={t}>{ROTULO_FORMA[t]}</option>)}
              </select></div>
            <div className="campo"><label htmlFor="f-mun">Município</label>
              <select id="f-mun" name="municipio" className="entrada-texto" defaultValue={q.municipio ?? ""}>
                <option value="">Todos</option>{p.municipios.map((m) => <option key={m} value={m}>{m}</option>)}
              </select></div>
            <div className="campo"><label htmlFor="f-sit">Situação cadastral</label>
              <select id="f-sit" name="situacao" className="entrada-texto" defaultValue={q.situacao ?? ""}>
                <option value="">Todas</option>{SITUACOES.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
              </select></div>
          </div>
        </details>
        {q.fase && <input type="hidden" name="fase" value={q.fase} />}
        {q.ver && <input type="hidden" name="ver" value={q.ver} />}
        <div className="filtros-acoes">
          <button className="botao botao-primario"><Filter /> Filtrar</button>
          {filtrando && <Link href={quadro ? "/obras?ver=quadro" : "/obras"} className="botao botao-neutro">Limpar</Link>}
        </div>
      <div className="obras-barra">
        <div className="chips" aria-label="Fase da obra">
          <Link href={link({ fase: undefined })} className={`chip ${!q.fase ? "chip-ativo" : ""}`}>Todas as fases <small className="num">{total}</small></Link>
          {FASES.filter((f) => p.contagem[f] > 0 || f === q.fase).map((f) => (
            <Link key={f} href={link({ fase: f })} className={`chip chip-fase fase-${f} ${q.fase === f ? "chip-ativo" : ""}`} title={ROTULO_FASE[f]}>
              <i aria-hidden="true" />{ROTULO_FASE_CURTO[f]} <small className="num">{p.contagem[f]}</small>
            </Link>
          ))}
        </div>
        <div className="alternar-vista" role="group" aria-label="Forma de ver">
          <Link href={link({ ver: undefined })} className={`chip ${!quadro ? "chip-ativo" : ""}`} aria-current={!quadro ? "page" : undefined}><List /> Lista</Link>
          <Link href={link({ ver: "quadro" })} className={`chip ${quadro ? "chip-ativo" : ""}`} aria-current={quadro ? "page" : undefined}><Columns3 /> Quadro por fase</Link>
        </div>
      </div>
      </Form>


      {q.busca && <p className="obras-resultado">{p.obras.length} {p.obras.length === 1 ? "obra encontrada" : "obras encontradas"} para <b>“{q.busca}”</b>.</p>}

      {p.obras.length === 0 ? (
        <div className="cartao vazio">
          <b>{filtrando ? "Nenhuma obra encontrada" : "Nenhuma obra"}</b>
          {filtrando
            ? <><span>Tente outro termo ou tire algum filtro. A busca procura também no número do contrato, na empresa e no processo.</span><Link href="/obras" className="botao botao-texto">Limpar filtros</Link></>
            : pode(ator, "obra.criar") && <Link href="/comecar" className="botao botao-primario"><Plus /> Cadastrar a primeira obra</Link>}
        </div>
      ) : quadro ? (
        <div className="obras-quadro">
          {COLUNAS.map((c) => {
            const lista = p.obras.filter((o) => c.fases.includes(o.fase));
            return (
              <section key={c.titulo} className={`obras-coluna${lista.length ? "" : " obras-coluna-vazia"}`} aria-label={c.titulo}>
                <h2>{c.titulo} <small className="num">{lista.length}</small></h2>
                {lista.length ? lista.map((o) => <CartaoObra key={o.id} o={o} compacto verOrc={p.verOrcamento} saldo={saldos.get(o.id)} />) : <p className="fraco">Nenhuma obra nesta fase.</p>}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="obras-lista">
          {p.obras.map((o) => <CartaoObra key={o.id} o={o} verOrc={p.verOrcamento} saldo={saldos.get(o.id)} />)}
        </div>
      )}
      {arquivadas > 0 && (
        <p className="fraco" style={{ marginTop: 16 }}>
          <Link href="/obras?ver=arquivadas">{arquivadas === 1 ? "1 obra arquivada" : `${arquivadas} obras arquivadas`}</Link>
        </p>
      )}
      <div style={{ marginTop: 18 }}><ComoFunciona area="obras" /></div>
    </>
  );
}

function CartaoObra({ o, compacto, verOrc, saldo }: { o: ObraNoPanorama; compacto?: boolean; verOrc: boolean; saldo?: SaldoAbertoDaObra }) {
  const local = [o.municipio, o.uf].filter(Boolean).join(" / ");
  const c = o.cotacao;
  return (
    <article className={`cartao obra-cartao${compacto ? " obra-cartao-compacto" : ""}`}>
      <header className="obra-cartao-topo">
        <Link href={`/obras/${o.id}`} className="obra-cartao-nome">
          <b>{o.nome}</b>
          <small><span className="num">{o.codigo}</span> · {ROTULO_TIPO[o.tipo]}{o.intervencao && ROTULO_INTERVENCAO[o.intervencao] !== ROTULO_TIPO[o.tipo] ? ` · ${ROTULO_INTERVENCAO[o.intervencao]}` : ""}{local ? ` · ${local}` : ""}</small>
        </Link>
        <span className={`fase-etiqueta fase-${o.fase}`}>{ROTULO_FASE[o.fase]}</span>
        {saldo && <EtiquetaSaldoAberto saldo={saldo} />}
      </header>

      <ol className="obra-marcos" aria-label="Andamento">
        {MARCOS.map((m, i) => (
          <li key={m} className={`marco-${o.marcos[i]}`} title={`${m}: ${{ feito: "concluído", atual: "em andamento", pendente: "a fazer", pulado: "não usado" }[o.marcos[i]]}`}>
            <i aria-hidden="true" /><span>{m}</span>
          </li>
        ))}
      </ol>

      <p className="obra-cartao-detalhe">{o.detalhe}</p>

      {!compacto && (
        <dl className="obra-numeros">
          {verOrc && (
            <div><dt>Orçado</dt><dd className="num">{o.orcamento ? moeda(o.orcamento.total) : "—"}</dd>
              {o.orcamento && <small>{o.orcamento.situacao === "aprovado" ? "aprovado" : "em elaboração"} · {o.orcamento.rotulo}</small>}</div>
          )}
          <div><dt>Cotação</dt>
            <dd>{c.abertas ? `${c.respostas} de ${c.convidados}` : c.apuradas ? "Homologada" : "Não pedida"}</dd>
            {c.abertas > 0 && <small>responderam{c.prazo ? ` · prazo ${dataCurta(c.prazo.slice(0, 10))}` : ""}</small>}
            {!c.abertas && c.economia != null && Number(c.economia) > 0 && <small>economia de {moeda(c.economia)}</small>}
            {!c.abertas && !c.apuradas && <small>opcional</small>}
          </div>
          <div><dt>Contratado</dt><dd className="num">{o.contrato ? moeda(o.contrato.valor) : "—"}</dd>{o.contrato && <small>contrato {o.contrato.numero}</small>}</div>
          <div><dt>Medido</dt><dd className="num">{o.contrato ? moeda(o.medido) : "—"}</dd>
            {o.percentualMedido != null && (
              <small className="obra-barra" title={`${percentual(o.percentualMedido, 1)} do valor contratado`}>
                <span style={{ width: `${o.percentualMedido}%` }} />{percentual(o.percentualMedido, 1)}
              </small>
            )}
          </div>
        </dl>
      )}

      <footer className="obra-cartao-rodape">
        <span className="fraco">
          {o.dataFimPrevista ? <>Término previsto {dataCurta(o.dataFimPrevista)}</> : "Sem término previsto"}
          {o.atrasada && <b className="obra-atrasada"> · prazo vencido</b>}
          {o.encontradoEm && <> · encontrada em: {o.encontradoEm}</>}
        </span>
        {o.proximo
          ? <Link href={o.proximo.href} className="botao botao-neutro botao-pequeno">{o.proximo.rotulo} <ArrowRight /></Link>
          : <span className="obra-aguardando">{o.aguardando && <small className="fraco">{o.aguardando} · </small>}<Link href={`/obras/${o.id}`} className="botao botao-texto botao-pequeno">Abrir obra</Link></span>}
      </footer>
    </article>
  );
}
