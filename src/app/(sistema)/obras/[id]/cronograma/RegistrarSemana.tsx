"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Check, CircleAlert, CircleCheck, FileSpreadsheet, FileText, Image as Imagem, Info, Paperclip, PencilLine, Target, Upload, X, Zap } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { reduzir } from "@/componentes/Fotos";
import { numeroDigitado } from "@/lib/decimal";
import { dataCurta, numero, unidadeMedida } from "@/lib/formato";
import { checagensDoRegistro, igualAoSugerido, sugerirAvanco } from "@/servicos/avanco-semanal";

type Estado = { erro?: string; ok?: string };
export type OpcaoDaTela = {
  id: string; codigo: string; nome: string; inicio: string | null; fim: string | null; anterior: number; unidade: string | null; prevista: number | null;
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
 * Blocos "Registrar avanço da semana" e "Sugestão de avanço". Com a quantidade executada, o percentual acumulado
 * aparece sugerido (acumulado ÷ previsto); quem altera o sugerido justifica. O registro é gravado no diário de obra.
 */
export function RegistrarSemana({ acao, opcoes, semana, podeRegistrar, motivo, children }: {
  acao: (estado: Estado, f: FormData) => Promise<Estado>;
  opcoes: OpcaoDaTela[]; semana: { inicio: string; fim: string };
  podeRegistrar: boolean; motivo: string | null;
  /** Registros já feitos na semana, num quadro próprio logo depois do formulário. */
  children?: React.ReactNode;
}) {
  const inicial = opcoes.find((o) => o.grupo === "semana")?.id ?? opcoes.find((o) => o.grupo === "andamento")?.id ?? "";
  const [atividadeId, setAtividadeId] = useState(inicial);
  const [local, setLocal] = useState("");
  const [descricao, setDescricao] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [digitado, setDigitado] = useState<string | null>(null);
  const [justificativa, setJustificativa] = useState("");
  const [evidencias, setEvidencias] = useState<Evidencia[]>([]);
  const [estado, setEstado] = useState<Estado>({});
  const [sobre, setSobre] = useState(false);
  const [pendente, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);

  const atividade = useMemo(() => opcoes.find((o) => o.id === atividadeId) ?? null, [opcoes, atividadeId]);
  const anterior = atividade?.anterior ?? 0;
  const qtd = numeroDigitado(quantidade);
  const sugerido = atividade ? sugerirAvanco({ anterior, quantidade: Number.isFinite(qtd) ? qtd : null, prevista: atividade.prevista }) : null;
  const informado = digitado != null ? numeroDigitado(digitado) : NaN;
  const valor = digitado != null && Number.isFinite(informado) ? informado : sugerido;
  const alterou = sugerido != null && digitado != null && Number.isFinite(informado) && !igualAoSugerido(informado, sugerido);
  const recuo = valor != null && valor < anterior;
  const justificar = alterou || recuo || !!atividade?.registrada;
  const motivoDaJustificativa = recuo ? "O valor é menor que o anterior." : alterou ? "O percentual difere do sugerido." : atividade?.registrada ? "Esta atividade já tem registro nesta semana." : null;
  const checagens = checagensDoRegistro({
    descricao, evidencias: evidencias.length, quantidade: Number.isFinite(qtd) ? qtd : null, prevista: atividade?.prevista ?? null, anterior, semana,
    atividade: atividade ? { inicio: atividade.inicio, fim: atividade.fim, pendentes: atividade.pendentes } : null,
  });
  const dia = atividade ? atividade.dia : null;
  const bloqueio = !podeRegistrar ? motivo : atividade && !dia ? "O registro desta atividade na semana já está em diário assinado. Corrija por complemento no diário ou no registro da próxima semana." : null;

  function escolher(lista: FileList | File[] | null) {
    if (!lista?.length) return;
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
    if (pendente || !atividade) return;
    setEstado({});
    iniciar(async () => {
      const f = new FormData();
      f.set("atividadeId", atividade.id);
      f.set("local", local);
      f.set("descricao", descricao);
      f.set("quantidade", quantidade);
      f.set("percentual", digitado ?? "");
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
      const r = await acao({}, f);
      setEstado(r);
      if (r.ok) {
        setLocal(""); setDescricao(""); setQuantidade(""); setDigitado(null); setJustificativa(""); setEvidencias([]);
      }
    });
  }

  const sugestaoTexto = !atividade ? "Escolha a atividade."
    : atividade.prevista == null ? "Atividade sem item do contrato: informe o percentual acumulado."
    : sugerido == null ? "Informe a quantidade executada para o sistema sugerir o percentual."
    : `${numero(qtd, 2)} ${unidadeMedida(atividade.unidade)} nesta semana, de ${numero(atividade.prevista, 2)} ${unidadeMedida(atividade.unidade)} previstos, sobre ${pct(anterior)} já executados.`;

  return (
    <>
      <section className="cartao surgir as-bloco as-registrar" id="acompanhar">
        <h2 className="as-titulo"><PencilLine aria-hidden="true" /> Registrar avanço da semana</h2>
        {!podeRegistrar ? (
          <p className="cartao-sub as-sem-registro">{motivo}</p>
        ) : (
          <form className="as-form" onSubmit={enviar}>
            <div className="campo"><label htmlFor="as-atividade">Atividade do cronograma</label>
              <select id="as-atividade" name="atividadeId" className="entrada-texto" value={atividadeId} required
                onChange={(e) => { setAtividadeId(e.target.value); setDigitado(null); setQuantidade(""); }}>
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
                <input id="as-quantidade" name="quantidade" className="entrada-texto num" inputMode="decimal" value={quantidade} disabled={!atividade || atividade.prevista == null}
                  onChange={(e) => setQuantidade(e.target.value)} placeholder={atividade?.prevista == null ? "—" : "0,00"} aria-describedby="as-quantidade-ajuda" />
              </div>
              <div className="campo"><label htmlFor="as-unidade">Unidade de medida</label>
                <input id="as-unidade" className="entrada-texto" value={atividade?.unidade ? unidadeMedida(atividade.unidade) : "—"} readOnly tabIndex={-1} />
              </div>
            </div>
            <small className="ajuda as-ajuda-par" id="as-quantidade-ajuda">
              {!atividade ? "A unidade é a do item do contrato." : atividade.prevista == null ? "Esta atividade não tem item do contrato."
                : `Previsto para a atividade: ${numero(atividade.prevista, 2)} ${unidadeMedida(atividade.unidade)}. A unidade é a do item do contrato.`}
            </small>
            <div className="as-par as-par-pct">
              <div className="campo"><label htmlFor="as-pct">Executado acumulado (%)</label>
                <input id="as-pct" name="percentual" className="entrada-texto num" inputMode="decimal" required={sugerido == null}
                  value={digitado ?? (sugerido != null ? String(sugerido).replace(".", ",") : "")} onChange={(e) => setDigitado(e.target.value)} placeholder="0,00" />
              </div>
              <p className="as-nota-pct">
                <Zap aria-hidden="true" />
                <span>
                  {sugerido != null && !alterou ? "Percentual sugerido pelo sistema. Você pode alterar, com justificativa."
                    : sugerido != null ? <>Sugerido: <b className="num">{pct(sugerido)}</b>. <button type="button" className="botao-texto as-usar" onClick={() => setDigitado(null)}>Usar o sugerido</button></>
                    : `Anterior: ${pct(anterior)}. Com a quantidade, o sistema sugere o percentual.`}
                </span>
              </p>
            </div>
            <div className="campo"><label htmlFor="as-justificativa">Justificativa ou observações{justificar ? "" : " (opcional)"}</label>
              <textarea id="as-justificativa" name="justificativa" className="entrada-texto" rows={2} maxLength={400} minLength={10} required={justificar}
                value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Ex.: avanço conforme previsto, sem impedimentos na semana" />
              {motivoDaJustificativa && <small className="ajuda as-obrigatoria">{motivoDaJustificativa} Informe a justificativa (pelo menos 10 caracteres).</small>}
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
                <input ref={entrada} type="file" multiple hidden accept="image/*,.pdf,.xlsx,.xls" onChange={(e) => escolher(e.target.files)} />
              </label>
            </div>
            <Avisos erro={estado.erro} ok={estado.ok} />
            {bloqueio ? <p className="aviso aviso-info"><Info aria-hidden="true" /><span>{bloqueio}</span></p> : (
              <>
                <button className="botao botao-primario as-enviar" disabled={pendente || !atividade}><Check aria-hidden="true" /> {pendente ? "Registrando…" : "Registrar avanço"}</button>
                {dia && <small className="ajuda as-destino">Vai para o diário de obra de {dataCurta(dia)}. O avanço vale no cronograma quando o diário for assinado.</small>}
              </>
            )}
          </form>
        )}
      </section>
      {children}

      <section className="cartao surgir as-bloco as-sugestao" aria-live="polite">
        <h2 className="as-titulo"><Target aria-hidden="true" /> Sugestão de avanço</h2>
        <p className="cartao-sub">Com base no que você informou, o sistema sugere:</p>
        <b className={`as-numero num${sugerido == null ? " as-numero-vazio" : ""}`}>{sugerido != null ? pct(sugerido) : "—"}</b>
        <div className="as-trilho" role="img" aria-label={sugerido != null ? `Anterior ${pct(anterior)}, sugerido ${pct(sugerido)}` : `Executado anterior ${pct(anterior)}`}>
          <i className="as-trilho-anterior" style={{ width: `${Math.min(100, anterior)}%` }} />
          {sugerido != null && sugerido > anterior && <i className="as-trilho-semana" style={{ left: `${Math.min(100, anterior)}%`, width: `${Math.min(100, sugerido) - Math.min(100, anterior)}%` }} />}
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
        <p className="as-rodape"><Info aria-hidden="true" /><span>A sugestão é a quantidade executada acumulada dividida pela quantidade prevista da atividade. As checagens orientam o registro e não o impedem.</span></p>
      </section>
    </>
  );
}
