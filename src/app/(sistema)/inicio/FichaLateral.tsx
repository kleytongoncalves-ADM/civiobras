import { ExternalLink, Printer, X } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { Dica } from "@/componentes/Dica";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { dataCurta, moeda, numero } from "@/lib/formato";
import { rotuloContrato } from "@/servicos/contratos";
import { nomeDoMes, type DetalheContrato } from "@/servicos/painel-contratos";
import { AbasFicha } from "./AbasFicha";
import { NoCorpo } from "./NoCorpo";

const Linha = ({ rotulo, valor, forte, dica }: { rotulo: string; valor: React.ReactNode; forte?: boolean; dica?: string }) => (
  <div className={`fl-linha${forte ? " forte" : ""}`}><span>{rotulo}{dica && <Dica texto={dica} lado="esquerda" />}</span><b className="num">{valor}</b></div>
);

/** Ficha do contrato em painel lateral, aberta pelo quadro de contratos do Início. */
export function FichaLateral({ d, fechar, hoje }: { d: DetalheContrato; fechar: string; hoje: string }) {
  const { linha: l } = d;
  const k = l.contrato;
  const ano = hoje.slice(0, 4);
  const vigAtual = d.vigencias.find((v) => v.atual);
  const vigente = k.situacao === "vigente";
  const decorrido = vigAtual ? Math.min(100, Math.max(0, ((Date.parse(hoje) - Date.parse(vigAtual.de)) / (Date.parse(vigAtual.ate) - Date.parse(vigAtual.de) + 86_400_000)) * 100)) : null;
  const medido = Number(k.medido);
  const saldoMedir = l.valor - medido;
  const gastoPrevisto = l.previsto != null ? l.saldoHoje - l.previsto : null;

  const saldo = (
    <>
      <h4>Saldo e previsão</h4>
      {vigente ? (
        <>
          <Linha rotulo="Saldo hoje" valor={moeda(l.saldoHoje)} />
          <Linha rotulo="Dias até o término" valor={l.diasTermino != null ? numero(Math.max(0, l.diasTermino), 0) : "—"} />
          <Linha rotulo="Ritmo médio de pagamento" valor={l.ritmoDia != null ? `${moeda(l.ritmoDia * 30.436875)} por mês` : "—"} dica="Pago nos últimos 180 dias (ou desde o início do contrato, se mais recente) dividido pelos dias do período." />
          <Linha rotulo="Gasto previsto até o fim" valor={gastoPrevisto != null ? moeda(gastoPrevisto) : "—"} />
          <Linha rotulo="Saldo previsto no fim" valor={l.previsto != null ? <span className={l.previsto < 0 ? "qc-negativo" : undefined}>{moeda(l.previsto)}</span> : "—"} forte />
          {l.fisico && <Linha rotulo="Físico realizado e previsto hoje" valor={`${numero(l.fisico.realizado, 1)}% de ${numero(l.fisico.previsto, 1)}%`} dica="Avanço lançado no cronograma comparado com a linha de base." />}
          <p className="fl-texto">
            {l.previsto == null ? "Ainda não há pagamentos há pelo menos 30 dias nem cronograma com linha de base para projetar o saldo."
              : l.acabaEm ? `No ritmo atual, o saldo acaba em ${nomeDoMes(l.acabaEm, hoje)}, antes do término em ${dataCurta(l.termino)}. Avalie aditivo de valor ou reprogramação.`
                : l.origemPrevisto === "cronograma" ? "Sem histórico de pagamentos: a projeção usa o que falta executar pelo cronograma."
                  : "No ritmo atual, o saldo é suficiente até o término."}
          </p>
        </>
      ) : <p className="fl-texto">Contrato {k.situacao === "rascunho" ? "em elaboração" : "encerrado"}: sem projeção.</p>}
    </>
  );

  const pagamentos = (
    <>
      <h4>Medições</h4>
      {d.medicoes.length === 0 ? <p className="fl-texto">Nenhuma medição registrada.</p> : (
        <table className="fl-tabela">
          <thead><tr><th>Nº</th><th>Período</th><th className="dir">Bruto</th><th className="dir">Pago</th><th>Situação</th></tr></thead>
          <tbody>{d.medicoes.map((m) => (
            <tr key={m.numero}><td>{m.numero}</td><td className="num">{dataCurta(m.inicio)} a {dataCurta(m.fim)}</td><td className="dir num">{moeda(m.bruto)}</td><td className="dir num">{moeda(m.pago)}</td>
              <td>{m.situacao === "aprovada" ? "Aprovada" : m.situacao === "atestada" ? "Atestada" : "Em elaboração"}</td></tr>
          ))}</tbody>
        </table>
      )}
      <h4>Pagamentos</h4>
      {d.pagamentos.length === 0 ? <p className="fl-texto">Nenhum pagamento registrado.</p> : (
        <table className="fl-tabela">
          <thead><tr><th>Data</th><th>Medição</th><th>Empenho</th><th className="dir">Valor</th></tr></thead>
          <tbody>{d.pagamentos.map((p, i) => <tr key={i}><td className="num">{dataCurta(p.data)}</td><td>{p.medicao ? `${p.medicao}ª` : "—"}</td><td>{p.empenho ?? "—"}</td><td className="dir num">{moeda(p.valor)}</td></tr>)}</tbody>
        </table>
      )}
    </>
  );

  const vigencias = (
    <>
      <h4>Vigências</h4>
      {d.vigencias.length === 0 ? <p className="fl-texto">Vigência não informada.</p> : (
        <table className="fl-tabela">
          <thead><tr><th>Período</th><th>Origem</th></tr></thead>
          <tbody>{d.vigencias.map((v) => <tr key={v.de} className={v.atual ? "fl-atual" : undefined}><td className="num">{dataCurta(v.de)} a {dataCurta(v.ate)}</td><td>{v.rotulo}{v.atual ? " · atual" : ""}</td></tr>)}</tbody>
        </table>
      )}
      <h4>Aditivos</h4>
      {d.aditivos.length === 0 ? <p className="fl-texto">Nenhum aditivo.</p> : (
        <ul className="fl-aditivos">{d.aditivos.map((ad) => (
          <li key={ad.numero}>
            <b>{ad.numero}º aditivo</b> · {ad.situacao === "assinado" ? `assinado em ${dataCurta(ad.dataAssinatura)}` : "em tramitação"}
            <span>{ad.objeto}</span>
            <small>{[ad.acrescimo ? `acréscimo ${moeda(ad.acrescimo)}` : "", ad.supressao ? `supressão ${moeda(ad.supressao)}` : "", ad.prazoDias ? `${ad.prazoDias} dias de prazo` : "", ad.novaVigencia ? `vigência até ${dataCurta(ad.novaVigencia)}` : ""].filter(Boolean).join(" · ")}</small>
          </li>
        ))}</ul>
      )}
    </>
  );

  return (
    <NoCorpo>
      <Link href={fechar} className="fl-fundo" aria-label="Fechar a ficha do contrato" />
      <aside className="fl" role="dialog" aria-modal="false" aria-labelledby="fl-titulo">
        <header className="fl-topo">
          <div>
            <small>{rotuloContrato(k)}{k.processo ? ` · Processo ${k.processo}` : ""}</small>
            <h3 id="fl-titulo">{k.empresaNome ?? "Equipe própria"}</h3>
            <div className="fl-etiquetas">
              {vigente && (l.alertas.length ? l.alertas.map((a) => <span key={a.texto} className={`etiqueta ${a.nivel === "alto" ? "et-vermelha" : "et-laranja"}`}>{a.texto}</span>) : <span className="etiqueta et-verde">Sem risco</span>)}
              <EtiquetaContrato situacao={k.situacao} />
            </div>
          </div>
          <div className="fl-botoes">
            <a href={`/contratos/${k.id}/ficha`} target="_blank" rel="noopener" className="botao fl-imprimir"><Printer /> Imprimir ficha do contrato</a>
            <Link href={fechar} className="fl-fechar" aria-label="Fechar"><X /></Link>
          </div>
        </header>
        <div className="fl-rolagem">
        <div className="fl-corpo">
          <section className="fl-cartao fl-pago">
            <h4>Pago no contrato</h4>
            <div className="fl-pago-linha"><b className="num">{moeda(l.pago)} pagos</b><b className="num">{numero(l.pctPago, 1)}%</b></div>
            <div className="qc-barra"><span><i style={{ width: `${l.pctPago}%` }} /></span></div>
            <small>de {moeda(l.valor)}{vigAtual ? ` · vigência ${dataCurta(vigAtual.de)} a ${dataCurta(vigAtual.ate)}` : ""}{decorrido != null ? ` · ${numero(decorrido, 1)}% do tempo decorrido` : ""}</small>
          </section>
          <section className="fl-cartao">
            <h4>Quanto vale</h4>
            <Linha rotulo="Valor original" valor={moeda(k.valorInicial)} />
            <Linha rotulo="Acréscimos por aditivo" valor={moeda(k.acrescimos)} />
            <Linha rotulo="Supressões por aditivo" valor={Number(k.supressoes) ? `− ${moeda(k.supressoes)}` : moeda(0)} />
            <Linha rotulo="Reajuste" valor={moeda(d.reajuste)} dica="Reajuste já pago nas medições mais o reajuste do saldo pelo índice do contrato." />
            <Linha rotulo="Valor do contrato (com aditivos)" valor={moeda(l.valor)} forte />
          </section>
          <section className="fl-cartao">
            <h4>Quanto já foi medido e pago</h4>
            <Linha rotulo="Medido e aprovado" valor={moeda(medido)} />
            {d.glosas > 0 && <Linha rotulo="Glosas" valor={`− ${moeda(d.glosas)}`} />}
            {d.retencoes > 0 && <Linha rotulo="Retenções" valor={`− ${moeda(d.retencoes)}`} />}
            <Linha rotulo="Pago" valor={moeda(l.pago)} forte />
            {d.aPagar > 0 && <Linha rotulo="Aprovado aguardando pagamento" valor={moeda(d.aPagar)} />}
          </section>
          {d.porAssunto.length > 0 && (
            <section className="fl-cartao">
              <h4>Medido em {ano} por assunto <Dica texto="Valor medido e aprovado por etapa da planilha contratual, pelo mês de fim do período da medição." lado="esquerda" /></h4>
              {d.porAssunto.filter((x) => x.noAno > 0).map((x) => <Linha key={x.assunto} rotulo={x.assunto} valor={moeda(x.noAno)} />)}
              {!d.porAssunto.some((x) => x.noAno > 0) && <p className="fl-texto">Nada medido em {ano}.</p>}
            </section>
          )}
          <section className="fl-cartao">
            <h4>Gasto por ano (pagamentos)</h4>
            {d.porAno.length ? d.porAno.map((x) => <Linha key={x.ano} rotulo={x.ano} valor={`${moeda(x.valor)} · ${x.pagamentos} ${x.pagamentos === 1 ? "pagamento" : "pagamentos"}`} />) : <p className="fl-texto">Nenhum pagamento registrado.</p>}
          </section>
          <section className="fl-cartao">
            <h4>Quanto sobra hoje</h4>
            <Linha rotulo="Saldo a medir" valor={moeda(saldoMedir)} dica="Valor do contrato menos o que já foi medido e aprovado." />
            <Linha rotulo="Saldo hoje (a pagar)" valor={moeda(l.saldoHoje)} forte dica="Valor do contrato menos o que já foi pago." />
          </section>
          <Link href={`/contratos/${k.id}`} className="botao-texto fl-abrir">Abrir o contrato completo <ExternalLink aria-hidden="true" /></Link>
        </div>
        <AbasFicha abas={[
          { id: "saldo", rotulo: "Saldo e previsão", conteudo: saldo },
          { id: "pagamentos", rotulo: "Medições e pagamentos", conteudo: pagamentos },
          { id: "vigencias", rotulo: "Vigências e aditivos", conteudo: vigencias },
        ]} />
        </div>
      </aside>
    </NoCorpo>
  );
}
