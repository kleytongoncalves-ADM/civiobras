import { Download, Handshake, Paperclip, Trash2 } from "lucide-react";
import { dataHoraCurta, prazoDaqui } from "@/componentes/cotacao/Pecas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { moeda } from "@/lib/formato";
import { EXTENSOES_ACEITAS } from "@/servicos/documentos";
import type { SolicitacaoCompleta } from "@/servicos/cotacoes";
import { acaoAbrirRodada, acaoAnexar, acaoRemoverAnexo } from "../acoes";

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * Anexos (da equipe para os fornecedores e de cada fornecedor com a proposta) e rodadas de
 * negociação, na página de resumo da cotação.
 */
export function AnexosENegociacao({ s }: { s: SolicitacaoCompleta }) {
  const id = s.id;
  const daEquipe = s.anexos.filter((x) => !x.conviteId);
  const dosFornecedores = s.anexos.filter((x) => x.conviteId);
  const podeAnexar = s.podeSolicitar && !["cancelada", "apurada"].includes(s.situacao);
  const responderam = s.convites.filter((c) => c.situacao === "respondeu");
  const totais = new Map((s.mapa?.fornecedores ?? []).map((f) => [f.conviteId, f]));
  const podeNegociar = s.podeSolicitar && s.situacao === "encerrada" && responderam.length > 0;
  const emCurso = s.rodadas.find((r) => !r.encerradaEm);
  const link = (anexoId: string) => `/cotacoes/${id}/anexos/${anexoId}`;

  return (
    <div className="cot-duas">
      <section className="cartao surgir" id="anexos">
        <h2 className="cartao-titulo"><Paperclip /> Anexos</h2>
        <p className="cartao-sub">Projeto, especificação ou memorial para os fornecedores, e o que cada um enviou com a proposta.</p>
        <h3 className="subtitulo-secao" style={{ marginTop: 12 }}>Da equipe ({daEquipe.length})</h3>
        {daEquipe.length === 0 ? <p className="cartao-sub" style={{ margin: "4px 0 0" }}>Nenhum anexo enviado aos fornecedores.</p> : (
          <ul className="lista-anexos">
            {daEquipe.map((x) => (
              <li key={x.id}>
                <a href={link(x.id)}><Download /> {x.nome}</a>
                <small className="fraco">{x.descricao ? `${x.descricao} · ` : ""}{kb(x.tamanho)} · {x.enviadoPor ?? "equipe"} · {dataHoraCurta(x.enviadoEm)}</small>
                {s.podeSolicitar && s.situacao === "rascunho" && (
                  <FormAcao acao={acaoRemoverAnexo.bind(null, id, x.id)} confirmar={`Retirar ${x.nome}?`} mostrarOk={false}>
                    <BotaoEnviar className="botao botao-texto botao-pequeno" enviando="…" ariaLabel={`Retirar ${x.nome}`}><Trash2 /></BotaoEnviar>
                  </FormAcao>
                )}
              </li>
            ))}
          </ul>
        )}
        {podeAnexar && (
          <FormAcao acao={acaoAnexar.bind(null, id)} className="grade-form" limpar>
            <div className="campo c6"><label htmlFor="ax-arquivo">Arquivo (até 4 MB)</label><input id="ax-arquivo" name="arquivo" type="file" className="entrada-texto" accept={EXTENSOES_ACEITAS} required /></div>
            <div className="campo c6"><label htmlFor="ax-desc">Descrição</label><input id="ax-desc" name="descricao" className="entrada-texto" maxLength={200} placeholder="Ex.: especificação técnica dos revestimentos" /></div>
            <div className="c12"><BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="Enviando…"><Paperclip /> Anexar para os fornecedores</BotaoEnviar></div>
          </FormAcao>
        )}
        <h3 className="subtitulo-secao" style={{ marginTop: 14 }}>Dos fornecedores ({dosFornecedores.length})</h3>
        {dosFornecedores.length === 0 ? <p className="cartao-sub" style={{ margin: "4px 0 0" }}>Nenhum fornecedor anexou arquivos.</p> : (
          <ul className="lista-anexos">
            {dosFornecedores.map((x) => (
              <li key={x.id}>
                <a href={link(x.id)}><Download /> {x.nome}</a>
                <small className="fraco"><b>{x.fornecedor}</b>{x.descricao ? ` · ${x.descricao}` : ""} · {kb(x.tamanho)} · {dataHoraCurta(x.enviadoEm)}</small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao surgir" id="negociacao">
        <h2 className="cartao-titulo"><Handshake /> Negociação</h2>
        <p className="cartao-sub">Depois do encerramento, chame os fornecedores que responderam para melhorar a oferta. As versões anteriores ficam guardadas e a apuração usa a última.</p>
        {s.rodadas.length > 0 && (
          <ol className="lista-rodadas">
            {s.rodadas.map((r) => (
              <li key={r.id}>
                <b>Rodada {r.numero}</b> · {r.fornecedores.join(", ")}
                <small className="fraco"> · {r.encerradaEm ? `encerrada em ${dataHoraCurta(r.encerradaEm)}` : `em andamento até ${dataHoraCurta(r.prazo)}`} · aberta por {r.abertaPor ?? "—"}</small>
                <p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{r.mensagem}</p>
              </li>
            ))}
          </ol>
        )}
        {emCurso && <p className="aviso aviso-info" style={{ marginTop: 10 }}><span>Rodada {emCurso.numero} em andamento. {s.sigilo ? "Com propostas fechadas, os novos preços aparecem quando ela terminar." : "As novas versões aparecem no mapa assim que chegam."}</span></p>}
        {podeNegociar ? (
          <FormAcao acao={acaoAbrirRodada.bind(null, id)} className="grade-form" style={{ marginTop: 10 }}
            confirmar="Abrir a rodada? Só os fornecedores marcados poderão enviar nova oferta até o prazo.">
            <fieldset className="campo c12" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend>Fornecedores chamados</legend>
              {responderam.map((c) => {
                const t = totais.get(c.id);
                return (
                  <label key={c.id} className="caixa-marcar">
                    <input type="checkbox" name="convite" value={c.id} defaultChecked />
                    <span>{c.razaoSocial}{t ? <small className="fraco"> · {moeda(t.total)}{t.completa ? "" : `, ${t.itensCotados} de ${t.itens} itens`}</small> : null}</span>
                  </label>
                );
              })}
            </fieldset>
            <div className="campo c6"><label htmlFor="rn-prazo">Nova oferta até</label><input id="rn-prazo" name="prazo" type="datetime-local" className="entrada-texto" required min={prazoDaqui(3600000)} defaultValue={prazoDaqui(2 * 86400000)} /></div>
            <div className="campo c12"><label htmlFor="rn-msg">Mensagem aos fornecedores</label>
              <textarea id="rn-msg" name="mensagem" className="entrada-texto" rows={3} required minLength={10}
                placeholder="Ex.: o menor total recebido foi R$ 48.300,00. Pedimos revisão dos itens 3 e 7 e confirmação do prazo de entrega." /></div>
            <div className="c12"><BotaoEnviar enviando="Abrindo…"><Handshake /> Abrir rodada de negociação</BotaoEnviar></div>
          </FormAcao>
        ) : !emCurso && (
          <p className="cartao-sub" style={{ marginTop: 8 }}>
            {s.situacao === "aberta" ? "Disponível depois do encerramento do recebimento." : s.situacao === "apurada" ? "A cotação já foi homologada." : s.situacao === "rascunho" ? "Disponível depois do envio e do encerramento." : responderam.length === 0 ? "Nenhum fornecedor enviou proposta." : "Seu perfil acompanha a negociação."}
          </p>
        )}
      </section>
    </div>
  );
}
