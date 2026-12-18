"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, CircleAlert, CircleCheck, FileSpreadsheet, FileText, Image as Imagem, Info, Paperclip, PencilLine, Target, Upload, X, Zap } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { reduzir } from "@/componentes/Fotos";
import { numeroDigitado } from "@/lib/decimal";
import { dataCurta, numero, unidadeMedida } from "@/lib/formato";
import { avancoCalculado, cabeNoSaldo, checagensDoRegistro, saldoDaAtividade } from "@/servicos/avanco-semanal";

type Estado = { erro?: string; ok?: string };
export type OpcaoDaTela = {
  id: string; codigo: string; nome: string; inicio: string | null; fim: string | null; anterior: number; unidade: string | null; prevista: number | null;
  base: number; acumulada: number;
  pendentes: string[]; grupo: "semana" | "andamento" | "a_comecar" | "concluida"; registrada: boolean; dia: string | null;
};
type Evidencia = { chave: string; arquivo: File; foto: boolean };

const GRUPOS: [OpcaoDaTela["grupo"], string][] = [["semana", "Previstas para esta semana"], ["andamento", "Em andamento"], ["a_comecar", "A começar"], ["concluida", "Concluídas"]];
const MAXIMO = 6;
const LIMITE_ARQUIVO = 4 * 1024 * 1024;
/** O envio inteiro (fotos já reduzidas e arquivos) precisa caber no limite do formulário. */
const LIMITE_ENVIO = 4.5 * 1024 * 1024;
const ACEITOS = /\.(pdf|xlsx|xls)$/i;
const pct = (v: number) => `${numero(v, Number.isInteger(v) ? 0 : 2)}%`;
/** "07 a 13/12/2026" no mesmo mês; "30/11 a 06/12/2026" quando a semana cruza o mês. */
const periodoDaSemana = (ini: string, fim: string) => `${ini.slice(0, 7) === fim.slice(0, 7) ? ini.slice(8, 10) : dataCurta(ini).slice(0, 5)} a ${dataCurta(fim)}`;
const tamanho = (b: number) => (b >= 1024 * 1024 ? `${numero(b / 1024 / 1024, 1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Blocos "Registrar avanço da semana" e "Avanço calculado". Atividade com item do contrato recebe só a quantidade executada
 * e o sistema calcula o percentual (acumulado ÷ previsto). Atividade sem item, e o ajuste da direção ou do fiscal, recebem
 * o percentual com justificativa. O registro é gravado no diário de obra.
 */
export function RegistrarSemana({ acao, opcoes, semana, podeRegistrar, podeAjustar, motivo, children }: {
  acao: (estado: Estado, f: FormData) => Promise<Estado>;
  opcoes: OpcaoDaTela[]; semana: { inicio: string; fim: string };
  podeRegistrar: boolean; podeAjustar: boolean; motivo: string | null;
  /** Registros já feitos na semana, num quadro próprio logo depois do formulário. */
  children?: React.ReactNode;
}) {
  const disponiveis = opcoes.filter(o => o.dia && o.grupo !== "concluida");
  const inicial = disponiveis.length === 1 ? disponiveis[0].id : "";
  const [atividadeId, setAtividadeId] = useState(inicial);
  const [local, setLocal] = useState("");
  const [descricao, setDescricao] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [digitado, setDigitado] = useState<string | null>(null);
  const [ajuste, setAjuste] = useState(false);
  const [justificativa, setJustificativa] = useState("");
  const [evidencias, setEvidencias] = useState<Evidencia[]>([]);
  const [estado, setEstado] = useState<Estado>({});
  const [sobre, setSobre] = useState(false);
  const [pendente, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);

  const atividade = useMemo(() => opcoes.find((o) => o.id === atividadeId) ?? null, [opcoes, atividadeId]);
  const anterior = atividade?.anterior ?? 0;
  const qtd = numeroDigitado(quantidade);
  // Com item do contrato, o percentual sai da conta. Sem item, ou no ajuste, é informado com justificativa.
  const comItem = atividade?.prevista != null;
  const porQuantidade = comItem && !ajuste;
  const conta = comItem ? { base: atividade.base, acumulada: atividade.acumulada, prevista: atividade.prevista! } : null;
  const saldo = conta ? saldoDaAtividade(conta) : null;
  const passa = !!conta && porQuantidade && Number.isFinite(qtd) && qtd > 0 && !cabeNoSaldo(conta, qtd);
  const sugerido = conta && porQuantidade && Number.isFinite(qtd) && qtd > 0 && !passa ? avancoCalculado({ ...conta, quantidade: qtd }) : null;
  const informado = !porQuantidade && digitado != null ? numeroDigitado(digitado) : NaN;
  const valor = porQuantidade ? sugerido : Number.isFinite(informado) && informado >= 0 && informado <= 100 ? informado : null;
  const recuo = valor != null && valor < anterior;
  const justificar = !porQuantidade || !!atividade?.registrada;
  const motivoDaJustificativa = !atividade ? null : ajuste ? "O ajuste troca o avanço calculado por um valor informado."
    : !comItem ? (recuo ? "O valor é menor que o anterior." : "Atividade sem item do contrato: o percentual é informado à mão.")
    : atividade.registrada ? "Esta atividade já tem registro nesta semana." : null;
  const checagens = checagensDoRegistro({
    descricao, evidencias: evidencias.length, quantidade: porQuantidade && Number.isFinite(qtd) ? qtd : null, prevista: atividade?.prevista ?? null, anterior, semana,
    atividade: atividade ? { inicio: atividade.inicio, fim: atividade.fim, pendentes: atividade.pendentes } : null,
  });
  const dia = atividade ? atividade.dia : null;
  const bloqueio = !podeRegistrar ? motivo : atividade && !dia ? "O registro desta atividade na semana já está em diário assinado. Corrija por complemento no diário ou no registro da próxima semana." : null;

  const alterado = !!(local || descricao || quantidade || digitado || justificativa || evidencias.length);
  const erroValor = porQuantidade
    ? quantidade && (!Number.isFinite(qtd) || qtd <= 0) ? "Informe uma quantidade maior que zero." : passa ? "A quantidade ultrapassa o saldo disponível." : ""
    : digitado && (!Number.isFinite(informado) || informado < 0 || informado > 100) ? "Informe um percentual de 0 a 100." : "";

  useEffect(() => {
    if (!alterado && !pendente) return;
    function sair(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    function navegar(e: MouseEvent) {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (!link || link.target === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const destino = new URL(link.href, location.href);
      const atual = new URL(location.href);
      for (const url of [atual, destino]) {
        url.hash = "";
        url.searchParams.delete("todas");
        url.searchParams.sort();
      }
      if (destino.href === atual.href) return;
      if (pendente || !window.confirm("O avanço ainda não foi registrado. Descartar o preenchimento e sair?")) e.preventDefault();
    }
    window.addEventListener("beforeunload", sair);
    document.addEventListener("click", navegar, true);
    return () => {
      window.removeEventListener("beforeunload", sair);
      document.removeEventListener("click", navegar, true);
    };
  }, [alterado, pendente]);

  function escolher(lista: FileList | File[] | null) {
    if (pendente || !lista?.length) return;
    const novos: Evidencia[] = [];
    for (const arquivo of Array.from(lista)) {
      const foto = arquivo.type.startsWith("image/");
      if (!foto && !ACEITOS.test(arquivo.name)) { setEstado({ erro: `${arquivo.name}: envie foto, PDF ou planilha.` }); continue; }
      if (!foto && arquivo.size > LIMITE_ARQUIVO) { setEstado({ erro: `${arquivo.name} passa de 4 MB.` }); continue; }
      novos.push({ chave: `${arquivo.name}-${arquivo.size}-${arquivo.lastModified}`, arquivo, foto });
    }
    setEvidencias((atuais) => {
      const juntos = [...atuais, ...novos.filter((n) => !atuais.some((a) => a.chave === n.chave))];
      if (juntos.length > MAXIMO) setEstado({ erro: `Envie até ${MAXIMO} evidências por registro.` });
      return juntos.slice(0, MAXIMO);
    });
    if (entrada.current) entrada.current.value = "";
  }

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pendente || !atividade || bloqueio) return;
    if (erroValor) {
      document.getElementById(porQuantidade ? "as-quantidade" : "as-pct")?.focus();
      return;
    }
    if (!navigator.onLine) {
      setEstado({ erro: "Sem conexão. Os dados estão nesta tela. Reconecte e tente novamente." });
      return;
    }
    setEstado({});
    iniciar(async () => {
      const f = new FormData();
      f.set("atividadeId", atividade.id);
      f.set("local", local);
      f.set("descricao", descricao);
      f.set("quantidade", porQuantidade ? quantidade : "");
      f.set("percentual", porQuantidade ? "" : digitado ?? "");
      if (ajuste) f.set("ajuste", "1");
      f.set("justificativa", justificativa);
      f.set("legendaFoto", `${atividade.codigo} ${descricao.trim() || atividade.nome}`);
      let total = 0;
      try {
        for (const ev of evidencias) {
          if (!ev.foto) { f.append("anexo", ev.arquivo, ev.arquivo.name); total += ev.arquivo.size; continue; }
          const grande = await reduzir(ev.arquivo, 1600, 0.82);
          const mini = await reduzir(ev.arquivo, 360, 0.7);
          f.append("foto", grande.blob, "foto.jpg");
          f.append("miniatura", mini.blob, "mini.jpg");
          f.append("fotoLargura", String(grande.w));
          f.append("fotoAltura", String(grande.h));
          f.append("fotoData", new Date(ev.arquivo.lastModified || Date.now()).toISOString());
          total += grande.blob.size + mini.blob.size;
        }
      } catch {
        setEstado({ erro: "Não foi possível ler uma das fotos. Retire e escolha de novo." });
        return;
      }
      if (total > LIMITE_ENVIO) { setEstado({ erro: "As evidências passam de 4,5 MB no total. Envie parte agora e o restante pelo diário." }); return; }
      let r: Estado;
      try {
        r = await acao({}, f);
      } catch {
        setEstado({ erro: "Não foi possível confirmar o envio. Os dados continuam nesta tela. Confira o diário em outra aba antes de tentar novamente." });
        return;
      }
      setEstado(r);
      if (r.ok) {
        setLocal(""); setDescricao(""); setQuantidade(""); setDigitado(null); setAjuste(false); setJustificativa(""); setEvidencias([]);
      }
    });
  }

  const un = unidadeMedida(atividade?.unidade);
  const sugestaoTexto = !atividade ? "Escolha a atividade."
    : ajuste ? "Ajuste do avanço: o valor informado substitui o calculado e fica no histórico com a justificativa."
    : !conta ? "Atividade sem item do contrato: informe o percentual acumulado, com a justificativa."
    : passa ? (saldo! > 0 ? `A quantidade passa do previsto. Ainda cabem ${numero(saldo!, 2)} ${un}.` : "A quantidade prevista desta atividade já foi toda lançada.")
    : sugerido == null ? "Informe a quantidade executada para o sistema calcular o percentual."
    : `${numero(conta.acumulada + qtd, 2)} ${un} executados de ${numero((conta.prevista * (100 - conta.base)) / 100, 2)} ${un}${conta.base > 0 ? `, sobre ${pct(conta.base)} informados antes` : " previstos"}.`;

  return (
    <>
      <section className="cartao surgir as-bloco as-registrar" id="acompanhar">
        <h2 className="as-titulo"><PencilLine aria-hidden="true" /> Registrar avanço da semana</h2>
        {!podeRegistrar ? (
          <p className="cartao-sub as-sem-registro">{motivo}</p>
        ) : (
          <form onSubmit={enviar} onChange={() => { if (estado.ok) setEstado({}); }} data-edicao={alterado} aria-busy={pendente}>
            <fieldset className="as-form" disabled={pendente}>
              <div className="campo"><label htmlFor="as-atividade">Atividade do cronograma</label>
                <select id="as-atividade" name="atividadeId" className="entrada-texto" value={atividadeId} required
                  onChange={(e) => { if (alterado && !window.confirm("Descartar os dados e anexos desta atividade para escolher outra?")) return;
                    if (entrada.current) entrada.current.value = "";
                    setEstado({}); setLocal(""); setDescricao(""); setJustificativa(""); setEvidencias([]);
                    setAtividadeId(e.target.value); setDigitado(null); setQuantidade(""); setAjuste(false); }}>
                  <option value="" disabled>Escolha a atividade</option>
                  {GRUPOS.map(([g, rotulo]) => {
                    const lista = opcoes.filter((o) => o.grupo === g);
                    return lista.length > 0 && (
                      <optgroup key={g} label={rotulo}>
                        {lista.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome} ({numero(o.anterior, 0)}%)</option>)}
                      </optgroup>
                    );
                  })}
                </select>
              </div>
              {!atividade && <p className="ajuda">{opcoes.length ? "Escolha o serviço para informar o avanço." : "Sem atividades para registrar. Confira a versão do cronograma com o responsável pela obra."}</p>}
              {atividade && <>
              <div className="as-par">
                <div className="campo"><label htmlFor="as-periodo">Período da semana</label>
                  <input id="as-periodo" className="entrada-texto num" value={periodoDaSemana(semana.inicio, semana.fim)} title={`${dataCurta(semana.inicio)} a ${dataCurta(semana.fim)}`} readOnly tabIndex={-1} />
                </div>
                <div className="campo"><label htmlFor="as-local">Local ou frente de serviço</label>
                  <input id="as-local" name="local" className="entrada-texto" value={local} onChange={(e) => setLocal(e.target.value)} maxLength={120} placeholder="Bloco, eixo, trecho" />
                </div>
              </div>
              <div className="campo"><label htmlFor="as-descricao">O que foi executado nesta semana?</label>
                <textarea id="as-descricao" name="descricao" className="entrada-texto" rows={3} maxLength={500} value={descricao} onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Ex.: execução da base, montagem das formas e concretagem de 3 trechos da fundação" />
                <small className="ajuda">Descreva o serviço com clareza. Em branco, vale o nome da atividade.</small>
              </div>
              <div className="as-par">
                <div className="campo"><label htmlFor="as-quantidade">Quantidade executada</label>
                  <input id="as-quantidade" name="quantidade" className="entrada-texto num" inputMode="decimal" value={porQuantidade ? quantidade : ""} disabled={!porQuantidade}
                    required={porQuantidade} aria-invalid={!!erroValor} onChange={(e) => setQuantidade(e.target.value)} placeholder={porQuantidade ? "0,00" : "—"} aria-describedby="as-quantidade-ajuda" />
                </div>
                <div className="campo"><label htmlFor="as-unidade">Unidade de medida</label>
                  <input id="as-unidade" className="entrada-texto" value={atividade?.unidade ? unidadeMedida(atividade.unidade) : "—"} readOnly tabIndex={-1} />
                </div>
              </div>
              <small className="ajuda as-ajuda-par" id="as-quantidade-ajuda">
                {porQuantidade && erroValor && <strong role="alert">{erroValor} </strong>}
                {!atividade ? "A unidade é a do item do contrato." : atividade.prevista == null ? "Esta atividade não tem item do contrato."
                  : `Previsto para a atividade: ${numero(atividade.prevista, 2)} ${un}. Ainda cabem ${numero(saldo ?? 0, 2)} ${un}.`}
              </small>
              <div className="as-par as-par-pct">
                <div className="campo"><label htmlFor="as-pct">{ajuste ? "Avanço ajustado (%)" : "Executado acumulado (%)"}</label>
                  {porQuantidade
                    ? <input id="as-pct" className="entrada-texto num" value={sugerido != null ? String(sugerido).replace(".", ",") : ""} readOnly tabIndex={-1} placeholder="Calculado" aria-describedby="as-pct-nota" />
                    : <input id="as-pct" name="percentual" aria-invalid={!!erroValor} className="entrada-texto num" inputMode="decimal" required value={digitado ?? ""} onChange={(e) => setDigitado(e.target.value)} placeholder="0,00" aria-describedby="as-pct-nota" />}
                </div>
                <p className="as-nota-pct" id="as-pct-nota">
                  <Zap aria-hidden="true" />
                  {!porQuantidade && erroValor && <strong role="alert">{erroValor}</strong>}
                  <span>
                    {porQuantidade ? <>Calculado pelo sistema: quantidade executada dividida pela prevista. Anterior: <b className="num">{pct(anterior)}</b>.</>
                      : ajuste ? <>Calculado hoje: <b className="num">{pct(anterior)}</b>. O ajuste fica marcado como Informado.</>
                      : <>Anterior: <b className="num">{pct(anterior)}</b>. Sem item do contrato, o percentual é informado à mão.</>}
                    {comItem && podeAjustar && (
                      <> <button type="button" className="botao-texto as-usar" onClick={() => { setAjuste(!ajuste); }}>{ajuste ? "Voltar para a quantidade" : "Ajustar o avanço"}</button></>
                    )}
                  </span>
                </p>
              </div>
              <div className="campo"><label htmlFor="as-justificativa">Justificativa ou observações{justificar ? "" : " (opcional)"}</label>
                <textarea id="as-justificativa" name="justificativa" className="entrada-texto" rows={2} maxLength={400} minLength={10} required={justificar}
                  value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Ex.: avanço conforme previsto, sem impedimentos na semana" />
                {justificar && motivoDaJustificativa && <small className="ajuda as-obrigatoria">{motivoDaJustificativa} Informe a justificativa (pelo menos 10 caracteres).</small>}
              </div>
              <div className="campo">
                <span className="as-rotulo"><Paperclip aria-hidden="true" /> Evidências anexadas</span>
                <small className="ajuda">Fotos, boletim, diário ou medição física que comprovam o registro.</small>
                {evidencias.length > 0 && (
                  <ul className="as-arquivos">
                    {evidencias.map((ev) => (
                      <li key={ev.chave}>
                        {ev.foto ? <Imagem aria-hidden="true" /> : /\.pdf$/i.test(ev.arquivo.name) ? <FileText aria-hidden="true" /> : <FileSpreadsheet aria-hidden="true" />}
                        <span><b>{ev.arquivo.name}</b><small className="num">{tamanho(ev.arquivo.size)}</small></span>
                        <button type="button" className="as-retirar" aria-label={`Retirar ${ev.arquivo.name}`} onClick={() => setEvidencias((l) => l.filter((x) => x.chave !== ev.chave))}><X /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <label className={`as-soltar${sobre ? " as-soltar-sobre" : ""}`} onDragOver={(e) => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)}
                  onDrop={(e) => { e.preventDefault(); setSobre(false); escolher(e.dataTransfer.files); }}>
                  <Upload aria-hidden="true" />
                  <b>Anexar arquivos</b>
                  <small>Arraste ou toque para escolher fotos, PDF ou planilhas</small>
                  <input ref={entrada} type="file" multiple className="sr-only" aria-label="Anexar arquivos" accept="image/*,.pdf,.xlsx,.xls" onChange={(e) => escolher(e.target.files)} />
                </label>
              </div>
              <Avisos erro={estado.erro} ok={estado.ok} />
              {bloqueio ? <p className="aviso aviso-info"><Info aria-hidden="true" /><span>{bloqueio}</span></p> : (
                <>
                  <button className="botao botao-primario as-enviar" disabled={pendente || !atividade || !!erroValor}><Check aria-hidden="true" /> {pendente ? "Registrando…" : "Registrar avanço"}</button>
                  {dia && <small className="ajuda as-destino">Vai para o diário de obra de {dataCurta(dia)}. O avanço vale no cronograma quando o diário for assinado.</small>}
                </>
              )}
              </>}
            </fieldset>
          </form>
        )}
      </section>
      {children}

      <section className="cartao surgir as-bloco as-sugestao" aria-live="polite">
        <h2 className="as-titulo"><Target aria-hidden="true" /> {porQuantidade || !atividade ? "Avanço calculado" : "Avanço informado"}</h2>
        <p className="cartao-sub">{porQuantidade || !atividade ? "Com a quantidade informada, o executado acumulado da atividade fica em:" : "Valor informado à mão, com justificativa:"}</p>
        <b className={`as-numero num${valor == null ? " as-numero-vazio" : ""}`} data-avanco={porQuantidade ? "calculado" : "informado"}>{valor != null ? pct(valor) : "—"}</b>
        <div className="as-trilho" role="img" aria-label={valor != null ? `Anterior ${pct(anterior)}, novo ${pct(valor)}` : `Executado anterior ${pct(anterior)}`}>
          <i className="as-trilho-anterior" style={{ width: `${Math.min(100, anterior)}%` }} />
          {valor != null && valor > anterior && <i className="as-trilho-semana" style={{ left: `${Math.min(100, anterior)}%`, width: `${Math.min(100, valor) - Math.min(100, anterior)}%` }} />}
        </div>
        <p className="as-conta">{sugestaoTexto}</p>
        <ul className="as-checagens">
          {checagens.map((c) => {
            const pendenteDeDado = !atividade || (c.chave === "quantidade" && !quantidade && atividade.prevista != null) || (c.chave === "descricao" && !descricao) || (c.chave === "evidencia" && !evidencias.length);
            const cls = c.ok ? "as-ok" : pendenteDeDado ? "as-espera" : "as-falta";
            return (
              <li key={c.chave} className={cls}>
                {c.ok ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
                <span><b>{c.rotulo}</b>{c.detalhe && <small>{c.detalhe}</small>}</span>
              </li>
            );
          })}
        </ul>
        <p className="as-rodape"><Info aria-hidden="true" /><span>O avanço é a quantidade executada acumulada dividida pela quantidade prevista da atividade no contrato. Vale no cronograma quando o diário for assinado. As checagens orientam o registro e não o impedem.</span></p>
      </section>
    </>
  );
}
