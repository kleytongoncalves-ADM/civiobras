import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { ArrowRight, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Plus, Smartphone } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, mesAno, numero } from "@/lib/formato";
import { configuracaoDoDiario, periodoSemDiario, resumoDiarios, ROTULO_MOTIVO } from "@/servicos/campo";
import { somarDias } from "@/servicos/cpm";
import { pode } from "@/servicos/permissoes";
import { acaoAbrirDiario } from "../../../diario/acoes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";
import { PerfisDoDiario } from "./PerfisDoDiario";

export const metadata: Metadata = { title: "Diário de obra" };

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function mesVizinho(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function DiarioDaObra({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { id } = await params;
  const { mes } = await searchParams;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="diario" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "diario.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa o diário de obra</b></div></>;
  const [r, perfis] = await Promise.all([resumoDiarios(ator, id, mes), configuracaoDoDiario(ator, id)]);
  const porData = new Map(r.dias.map((d) => [d.data, d]));
  const pend = new Set(r.pendentes);
  const primeiro = `${r.mes}-01`;
  const deslocamento = new Date(`${primeiro}T12:00:00Z`).getUTCDay();
  const fim = somarDias(`${mesVizinho(r.mes, 1)}-01`, -1);
  const dias: string[] = [];
  for (let d = primeiro; d <= fim; d = somarDias(d, 1)) dias.push(d);
  const horasParadas = r.paradas.reduce((s, p) => s + p.horas, 0);

  return (
    <>
      {cab}
      <ComoFunciona area="diario" />
      {r.podeLancar && (
        <section className="cartao faixa-acao" id="diario-de-hoje">
          <div>
            <b>{r.diarioDeHoje ? (r.diarioDeHoje.situacao === "assinado" ? "Diário de hoje assinado" : "Diário de hoje em elaboração") : "Diário de hoje"}</b>
            <p className="cartao-sub">{r.diarioDeHoje
              ? (r.diarioDeHoje.situacao === "assinado" ? "Complementos e fotos ainda podem ser incluídos." : "Falta conferir clima, equipe e serviços e assinar.")
              : "Abre com a equipe alocada para você só conferir. Confira o clima, escreva o relato e lance os serviços do dia."}</p>
          </div>
          {r.diarioDeHoje
            ? <Link href={`/diario/${r.diarioDeHoje.id}`} className="botao botao-primario">{r.diarioDeHoje.situacao === "assinado" ? "Abrir" : "Continuar o diário de hoje"} <ArrowRight /></Link>
            : (
              <FormAcao acao={acaoAbrirDiario.bind(null, id)} mostrarOk={false}>
                <input type="hidden" name="data" value={r.hoje} />
                <BotaoEnviar enviando="Abrindo…"><Plus /> Preencher o diário de hoje</BotaoEnviar>
              </FormAcao>
            )}
        </section>
      )}
      <PerfisDoDiario obraId={id} cfg={perfis} />
      <div className="indicadores">
        <div className="indicador"><span>Diários registrados</span><b className="num">{r.dias.length}</b><small>em {mesAno(primeiro)}</small></div>
        <div className={`indicador${r.totalPendentes ? " indicador-destaque" : ""}`}>
          <span>Dias úteis sem diário</span>
          <b className="num">{r.totalPendentes ? <Link href={`/obras/${id}/diario?mes=${r.pendentesPorMes[0].mes}#calendario`} scroll title="Ver no calendário">{r.totalPendentes}</Link> : 0}</b>
          <small>{periodoSemDiario(r.contadoDe, r.contadoAte)}</small>
          {r.pendentesPorMes.length > 0 && (
            <small className="sem-diario-meses">
              {r.pendentesPorMes.map((m) => (
                <Link key={m.mes} href={`/obras/${id}/diario?mes=${m.mes}#calendario`} scroll className={m.mes === r.mes ? "ativo" : ""}>{mesAno(`${m.mes}-01`)}: <b className="num">{m.dias}</b></Link>
              ))}
            </small>
          )}
        </div>
        <div className="indicador"><span>{perfis.padrao ? "Aguardando visto do fiscal" : "Aguardando visto"}</span><b className="num">{r.semVisto}</b></div>
        <div className="indicador"><span>Horas paradas</span><b className="num">{numero(horasParadas, 1)} h</b><small>{r.diasChuva} {r.diasChuva === 1 ? "dia" : "dias"} com chuva</small></div>
      </div>

      <div className="diario-mes">
        <section className="cartao" id="calendario" style={{ minWidth: 0, scrollMarginTop: 84 }}>
          <div className="barra-acoes">
            <Link href={`?mes=${mesVizinho(r.mes, -1)}`} className="botao botao-neutro botao-pequeno" aria-label="Mês anterior"><ChevronLeft /></Link>
            <h2 className="cartao-titulo" style={{ textTransform: "capitalize" }}>{mesAno(primeiro)}</h2>
            <Link href={`?mes=${mesVizinho(r.mes, 1)}`} className="botao botao-neutro botao-pequeno" aria-label="Próximo mês"><ChevronRight /></Link>
            <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link href={`/obras/${id}/diario/relatorio?de=${primeiro}&ate=${fim}`} className="botao botao-neutro botao-pequeno"><FileText /> Relatório do mês</Link>
              <a href={`/obras/${id}/diario/excel?de=${primeiro}&ate=${fim}`} className="botao botao-neutro botao-pequeno"><FileSpreadsheet /> Excel</a>
              {r.podeLancar && <a href="/campo" className="botao botao-neutro botao-pequeno"><Smartphone /> Diário em campo</a>}
            </div>
          </div>
          <div className="calendario-mes" style={{ marginTop: 14 }}>
            {SEMANA.map((s) => <div key={s} className="cab">{s}</div>)}
            {Array.from({ length: deslocamento }, (_, i) => <div key={`v${i}`} className="dia dia-fora" aria-hidden />)}
            {dias.map((d) => {
              const x = porData.get(d);
              const cls = `dia${x ? (x.situacao === "assinado" ? " dia-assinado" : " dia-rascunho") : pend.has(d) ? " dia-pendente" : ""}${d === r.hoje ? " dia-hoje" : ""}`;
              const corpo = (
                <>
                  <b className="num">{Number(d.slice(8))}</b>
                  {x && <span>nº {x.numero}{x.visto ? " · visto" : ""}</span>}
                  {x && (
                    <span className="dia-marcas">
                      {x.efetivo > 0 && <i>{x.efetivo} pess.</i>}
                      {x.chuva && <i>chuva</i>}
                      {x.horasParadas > 0 && <i>{numero(x.horasParadas, 1)} h parada</i>}
                    </span>
                  )}
                </>
              );
              if (x) return <Link key={d} href={`/diario/${x.id}`} className={cls}>{corpo}</Link>;
              if (pend.has(d) && r.podeLancar) {
                return (
                  <FormAcao key={d} acao={acaoAbrirDiario.bind(null, id)} style={{ display: "contents" }} mostrarOk={false}>
                    <input type="hidden" name="data" value={d} />
                    <button className={`${cls} dia-abrir`} title={`Abrir o diário de ${dataCurta(d)}`}>{corpo}</button>
                  </FormAcao>
                );
              }
              return <div key={d} className={cls}>{corpo}</div>;
            })}
          </div>
          <div className="legenda-calendario">
            <span style={{ ["--c" as string]: "rgba(23,131,74,0.25)" }}>Assinado</span>
            <span style={{ ["--c" as string]: "rgba(242,140,40,0.3)" }}>Em elaboração</span>
            <span style={{ ["--c" as string]: "transparent", ["--b" as string]: "#c23a3a" }}>Dia útil sem diário{r.podeLancar ? " (clique para abrir)" : ""}</span>
          </div>
          <p className="calendario-resumo">Neste mês: <b className="num">{r.pendentes.length}</b> {r.pendentes.length === 1 ? "dia útil sem diário" : "dias úteis sem diário"}, de <b className="num">{r.totalPendentes}</b> no total da obra.</p>
        </section>

        <div className="grade">
          {r.podeLancar && (
            <section className="cartao">
              <h2 className="cartao-titulo">Diário de outra data</h2>
              <p className="cartao-sub" style={{ marginTop: 4 }}>Para registrar um dia que ficou para trás.</p>
              <FormAcao acao={acaoAbrirDiario.bind(null, id)} className="form-linha form-base" style={{ marginTop: 12 }}>
                <div className="campo"><label htmlFor="dt">Data</label><input id="dt" name="data" type="date" className="entrada-texto" max={r.hoje} defaultValue={r.pendentes.at(-1) ?? ""} required /></div>
                <BotaoEnviar className="botao botao-neutro" enviando="Abrindo…"><Plus /> Abrir</BotaoEnviar>
              </FormAcao>
            </section>
          )}

          <section className="cartao">
            <h2 className="cartao-titulo">Dias parados por motivo</h2>
            {r.paradas.length === 0 ? <p className="cartao-sub">Nenhuma paralisação registrada.</p> : (
              <table className="tabela tabela-compacta" style={{ marginTop: 8 }}>
                <thead><tr><th>Motivo</th><th className="dir">Dias</th><th className="dir">Horas</th></tr></thead>
                <tbody>
                  {r.paradas.map((p) => <tr key={p.motivo}><td>{ROTULO_MOTIVO[p.motivo]}</td><td className="dir num">{p.dias}</td><td className="dir num">{numero(p.horas, 1)}</td></tr>)}
                  <tr className="linha-total"><td>Total</td><td className="dir num">{r.paradas.reduce((s, p) => s + p.dias, 0)}</td><td className="dir num">{numero(horasParadas, 1)}</td></tr>
                </tbody>
              </table>
            )}
            <p className="cartao-sub" style={{ marginTop: 10 }}>Base para justificar prorrogação de prazo em aditivo.</p>
          </section>

          <section className="cartao">
            <h2 className="cartao-titulo">Relatório do período</h2>
            <form action={`/obras/${id}/diario/relatorio`} className="form-linha form-base" style={{ marginTop: 10 }}>
              <div className="campo"><label htmlFor="de">De</label><input id="de" name="de" type="date" className="entrada-texto" defaultValue={primeiro} required /></div>
              <div className="campo"><label htmlFor="ate">Até</label><input id="ate" name="ate" type="date" className="entrada-texto" defaultValue={fim < r.hoje ? fim : r.hoje} required /></div>
              <button className="botao botao-neutro"><FileText /> Gerar</button>
            </form>
            {r.pendentes.length > 0 && (
              <p className="cartao-sub" style={{ marginTop: 10 }}>Sem diário no mês: {r.pendentes.slice(0, 8).map((d) => dataCurta(d).slice(0, 5)).join(", ")}{r.pendentes.length > 8 ? ` e mais ${r.pendentes.length - 8}` : ""}.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
