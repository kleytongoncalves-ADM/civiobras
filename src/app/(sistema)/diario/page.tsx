import "./lista-diarios.css";
import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { Smartphone, Stamp } from "lucide-react";
import { dataCurta } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { diariosSemVisto, painelDiarios } from "@/servicos/campo";
import { pode } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Diário de obra" };

export default async function Diarios() {
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "diario.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa o diário de obra</b></div>;
  const [p, aVistar] = await Promise.all([painelDiarios(ator), diariosSemVisto(ator)]);
  const semHoje = p.linhas.filter((l) => l.obra.situacao === "em_execucao" && !l.hoje).length;
  const pend = p.linhas.reduce((s, l) => s + l.pendentes, 0);
  const visto = p.linhas.reduce((s, l) => s + l.semVisto, 0);
  const calendario = (l: (typeof p.linhas)[number]) => `/obras/${l.obra.id}/diario?mes=${(l.primeiraPendente ?? p.hoje).slice(0, 7)}#calendario`;
  const comPendencia = p.linhas.filter((l) => l.pendentes > 0);
  const calendarioUnico = comPendencia.length === 1 ? calendario(comPendencia[0]) : null;

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Executar</div>
          <h1 className="titulo">Diário de obra</h1>
        </div>
        {p.podeLancar && <a href="/campo" className="botao botao-primario"><Smartphone /> Diário em campo</a>}
      </div>
      <ComoFunciona area="diario" />
      <div className="indicadores">
        <div className="indicador surgir"><span>Obras em execução</span><b className="num">{p.linhas.length}</b></div>
        <div className="indicador surgir"><span>Sem diário hoje</span><b className="num">{semHoje}</b></div>
        <div className={`indicador surgir${pend ? " indicador-destaque" : ""}`}>
          <span>Dias úteis sem diário</span>
          <b className="num">{calendarioUnico ? <Link href={calendarioUnico} className="diarios-pendentes" title="Ver no calendário da obra">{pend}</Link> : pend ? <a className="diarios-pendentes" href="#obras" title="Ver por obra">{pend}</a> : pend}</b>
          <small>Do início de cada obra até ontem, sem fins de semana e feriados.</small>
        </div>
        <div className="indicador surgir"><span>Aguardando visto</span><b className="num">{visto}</b></div>
      </div>
      {aVistar.length > 0 && (
        <section className="cartao surgir" id="sem-visto" style={{ marginBottom: 16 }}>
          <h2 className="cartao-titulo">Aguardando o seu visto</h2>
          <p className="cartao-sub">Do mais antigo para o mais novo. Depois de cada visto, o próximo abre em um clique.</p>
          <div className="tabela-caixa" style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
            <thead><tr><th>Obra</th><th>Diário</th><th>Assinado por</th><th /></tr></thead>
            <tbody>{aVistar.map((d) => (
              <tr key={d.id}>
                <td>{d.obraNome}<div className="fraco num">{d.obraCodigo}</div></td>
                <td className="num">nº {d.numero} · {dataCurta(d.data)}</td>
                <td>{d.assinadoPor ?? "—"}</td>
                <td className="dir"><Link href={`/diario/${d.id}#assinaturas`} className="botao botao-neutro botao-pequeno"><Stamp /> Conferir e dar visto</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      {p.linhas.length === 0 ? (
        <div className="cartao vazio"><b>Nenhuma obra em execução</b>O diário é aberto nas obras em execução.</div>
      ) : (
        <div className="tabela-caixa surgir diarios-obras" id="obras">
          <table className="tabela">
            <thead><tr><th>Obra</th><th>Hoje</th><th>Último diário</th><th className="dir">Dias úteis sem diário</th><th className="dir">Sem visto</th><th /></tr></thead>
            <tbody>
              {p.linhas.map((l) => (
                <tr key={l.obra.id}>
                  <td><Link href={`/obras/${l.obra.id}/diario`} className="forte">{l.obra.nome}</Link><div className="fraco num">{l.obra.codigo}</div></td>
                  <td data-campo="Hoje">{l.hoje ? <span className={`etiqueta ${l.hoje.situacao === "assinado" ? "et-verde" : "et-laranja"}`}>{l.hoje.situacao === "assinado" ? "Assinado" : "Em elaboração"}</span>
                    : <span className="etiqueta et-neutra">Não aberto</span>}</td>
                  <td data-campo="Último diário" className="num">{l.ultimo ? <Link href={`/diario/${l.ultimo.id}`}>nº {l.ultimo.numero} · {dataCurta(l.ultimo.data)}</Link> : "—"}</td>
                  <td data-campo="Dias úteis sem diário" className="dir num">
                    {l.pendentes ? <Link href={calendario(l)} className="etiqueta et-vermelha" title="Ver os dias no calendário da obra">{l.pendentes}</Link> : "0"}
                    {l.pendentes > 0 && l.obra.inicio && <div className="fraco" style={{ fontSize: 12 }}>desde {dataCurta(l.obra.inicio)}</div>}
                  </td>
                  <td data-campo="Sem visto" className="dir num">{l.semVisto}</td>
                  <td className="dir">{l.hoje
                    ? <Link href={`/diario/${l.hoje.id}`} className="botao botao-neutro botao-pequeno">Abrir</Link>
                    : <Link href={`/obras/${l.obra.id}/diario`} className="botao botao-neutro botao-pequeno">Calendário</Link>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
