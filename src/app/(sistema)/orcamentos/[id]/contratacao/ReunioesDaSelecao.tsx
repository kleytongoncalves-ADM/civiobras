import { CalendarClock, CalendarPlus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import Link from "@/componentes/Ligacao";
import { dataCurta } from "@/lib/formato";
import { diaDaSemana, ROTULO_SITUACAO_REUNIAO, type ReuniaoComMensagem } from "@/servicos/reuniao-selecao";
import { acaoCancelarReuniao, acaoConcluirReuniao, acaoMarcarReuniao } from "./acoes";
import { AvisoDaReuniao } from "./AvisoDaReuniao";

export type Selecionado = { propostaId: string; empresaId: string; empresaNome: string; contratoId: string | null };

const COR = { marcada: "et-azul", realizada: "et-verde", cancelada: "et-neutra" } as const;

function Campos({ r, chave }: { r?: ReuniaoComMensagem; chave: string }) {
  return (
    <>
      <div className="campo c3"><label htmlFor={`data-${chave}`}>Data</label><input id={`data-${chave}`} name="data" type="date" className="entrada-texto" defaultValue={r?.data} required /></div>
      <div className="campo c3"><label htmlFor={`hora-${chave}`}>Hora</label><input id={`hora-${chave}`} name="hora" type="time" className="entrada-texto" defaultValue={r?.hora} required /></div>
      <div className="campo c6"><label htmlFor={`local-${chave}`}>Local</label><input id={`local-${chave}`} name="local" className="entrada-texto" maxLength={200} defaultValue={r?.local ?? ""} placeholder="Sala de reuniões da Secretaria de Obras" /></div>
      <div className="campo c12"><label htmlFor={`link-${chave}`}>Link da reunião on-line</label><input id={`link-${chave}`} name="link" type="url" className="entrada-texto" defaultValue={r?.link ?? ""} placeholder="https://" />
        <small className="ajuda">Informe o local, o link ou os dois.</small></div>
      <div className="campo c12"><label htmlFor={`pauta-${chave}`}>Pauta (opcional)</label><textarea id={`pauta-${chave}`} name="observacao" className="entrada-texto" rows={2} maxLength={500} defaultValue={r?.observacao ?? ""} /></div>
    </>
  );
}

/** Reunião com cada fornecedor selecionado: marcar, enviar a mensagem pronta, remarcar, concluir ou cancelar. */
export function ReunioesDaSelecao({ orcamentoId, contratacaoId, selecionados, reunioes, edita, emailAutomatico }: {
  orcamentoId: string; contratacaoId: string; selecionados: Selecionado[]; reunioes: ReuniaoComMensagem[]; edita: boolean; emailAutomatico: boolean;
}) {
  const encerradas = reunioes.filter((r) => r.situacao !== "marcada");
  return (
    <section className="cartao" style={{ marginTop: 18 }} id="reuniao">
      <h2 className="cartao-titulo">Reunião com {selecionados.length === 1 ? "o fornecedor selecionado" : "os fornecedores selecionados"}</h2>
      <p className="cartao-sub">
        {emailAutomatico ? "O aviso sai por e-mail ao marcar, para a empresa com e-mail cadastrado. A mensagem pronta também pode ser enviada pelo WhatsApp."
          : "Depois de marcar, envie a mensagem pronta por e-mail ou WhatsApp."} A reunião aparece na área do fornecedor e nas pendências da obra.
      </p>
      <ul className="reuniao-lista">
        {selecionados.map((s) => {
          const r = reunioes.find((x) => x.empresaId === s.empresaId && x.situacao === "marcada");
          return (
            <li key={s.propostaId} className="reuniao-item" data-reuniao={r ? "marcada" : "sem"}>
              <div className="reuniao-topo">
                <b>{s.empresaNome}</b>
                {r ? <span className="etiqueta et-azul">Marcada</span> : <span className="fraco">Nenhuma reunião marcada</span>}
              </div>
              {r && (
                <>
                  <dl className="dados" style={{ marginTop: 8 }}>
                    <div><dt>Data e hora</dt><dd className="num">{dataCurta(r.data)} ({diaDaSemana(r.data)}), às {r.hora}</dd></div>
                    {r.local && <div><dt>Local</dt><dd>{r.local}</dd></div>}
                    {r.link && <div><dt>Link</dt><dd><a href={r.link} target="_blank" rel="noopener noreferrer">{r.link}</a></dd></div>}
                    {r.observacao && <div><dt>Pauta</dt><dd>{r.observacao}</dd></div>}
                    <div><dt>Aviso</dt><dd>{r.avisoEmail === "enviado" ? `Enviado por e-mail para ${r.empresaEmail}` : r.avisoEmail === "falhou" ? "O e-mail automático falhou. Envie a mensagem pronta." : "Envio pela equipe, com a mensagem pronta"}</dd></div>
                  </dl>
                  <AvisoDaReuniao reuniaoId={r.id} assunto={r.mensagem.assunto} texto={r.mensagem.texto} email={r.empresaEmail} telefone={r.empresaTelefone} empresa={s.empresaNome} />
                </>
              )}
              {s.contratoId && <p className="ajuda" style={{ marginTop: 8 }}>Depois da reunião, registre a ata em <Link href={`/contratos/${s.contratoId}/formalizacao`} className="botao-texto">Formalização do contrato</Link>.</p>}
              {edita && (
                <div className="reuniao-acoes">
                  <details className="detalhe-acao">
                    <summary className={r ? undefined : "botao botao-primario botao-pequeno"}>{r ? "Remarcar" : <><CalendarPlus /> Marcar reunião</>}</summary>
                    <FormAcao acao={acaoMarcarReuniao.bind(null, orcamentoId, contratacaoId, s.propostaId)} className="grade-form" style={{ marginTop: 10 }}>
                      <Campos r={r} chave={s.propostaId} />
                      <div className="c12 rodape-form"><BotaoEnviar enviando="Salvando…"><CalendarClock /> {r ? "Salvar nova data" : "Marcar reunião"}</BotaoEnviar></div>
                    </FormAcao>
                  </details>
                  {r && (
                    <>
                      <FormAcao acao={acaoConcluirReuniao.bind(null, orcamentoId, r.id)} mostrarOk={false}>
                        <BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="Registrando…" confirmar="Registrar esta reunião como realizada?">Registrar como realizada</BotaoEnviar>
                      </FormAcao>
                      <details className="detalhe-acao">
                        <summary>Cancelar reunião</summary>
                        <FormAcao acao={acaoCancelarReuniao.bind(null, orcamentoId, r.id)} className="grade-form" style={{ marginTop: 10 }}>
                          <div className="campo c12"><label htmlFor={`motivo-${r.id}`}>Motivo</label><input id={`motivo-${r.id}`} name="motivo" className="entrada-texto" maxLength={300} required /></div>
                          <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Cancelando…">Cancelar reunião</BotaoEnviar></div>
                        </FormAcao>
                      </details>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!edita && <p className="ajuda" style={{ marginTop: 10 }}>Quem marca: direção, gestor de contrato, engenheiro e administrativo.</p>}
      {encerradas.length > 0 && (
        <details className="detalhe-acao">
          <summary>Reuniões anteriores ({encerradas.length})</summary>
          <ul className="lista-simples" style={{ marginTop: 8 }}>
            {encerradas.map((r) => (
              <li key={r.id}>
                <span className={`etiqueta etiqueta-mini ${COR[r.situacao]}`}>{ROTULO_SITUACAO_REUNIAO[r.situacao]}</span>{" "}
                <b>{r.empresaNome}</b> · <span className="num">{dataCurta(r.data)} às {r.hora}</span>{r.local ? ` · ${r.local}` : ""}{r.motivoCancelamento ? ` · ${r.motivoCancelamento}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
