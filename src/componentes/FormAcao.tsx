"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Avisos } from "./Avisos";

type Estado = { erro?: string; ok?: string };

type Props = {
  acao: (estado: Estado, f: FormData) => Promise<Estado>;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** Pergunta antes de enviar (ações que não se desfazem). */
  confirmar?: string;
  /** Mostra a mensagem de sucesso. Formulários pequenos mostram só o erro. */
  mostrarOk?: boolean;
  /** Limpa os campos depois de enviar com sucesso. */
  limpar?: boolean;
};

const PREFIXO = "civiobras:rascunho:";
/** Envio em andamento no FormAcao mais próximo (o botão fica desligado até a resposta). */
const Enviando = createContext(false);
const VALIDADE_MS = 7 * 24 * 3600 * 1000;
type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** Campos que entram no rascunho: o que a pessoa digita ou escolhe. Senhas, arquivos e campos ocultos ficam de fora. */
function camposDoRascunho(form: HTMLFormElement): Campo[] {
  return ([...form.elements] as Campo[]).filter((e) => {
    if (!e.name || e.disabled || (e as HTMLInputElement).readOnly) return false;
    if (e instanceof HTMLInputElement) return !["hidden", "password", "file", "submit", "button", "checkbox", "radio"].includes(e.type);
    return e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement;
  });
}
const chaveDoCampo = (e: Campo, i: number) => `${e.name}#${i}`;

/** Apaga os rascunhos guardados neste navegador (usado ao sair). */
export function limparRascunhos() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIXO)) localStorage.removeItem(k);
  } catch {}
}

export function FormAcao({ acao, children, className, style, confirmar, mostrarOk = true, limpar, id, rascunho, avisar }: Props & {
  id?: string;
  /** Nome de um evento disparado na janela quando o envio dá certo (para a tela reagir, por exemplo voltando à lista). */
  avisar?: string;
  /** Guarda o preenchimento neste navegador até o envio dar certo. Use um nome único por formulário e registro. */
  rascunho?: string;
}) {
  const [estado, enviar, pendente] = useActionState<Estado, FormData>(acao, {});
  const ref = useRef<HTMLFormElement>(null);
  const [recuperado, setRecuperado] = useState(false);
  const enviado = useRef(false);
  const chave = rascunho ? PREFIXO + rascunho : null;
  useEffect(() => {
    if (limpar && estado.ok) ref.current?.reset();
    if (chave && estado.ok) { try { localStorage.removeItem(chave); } catch {} }
    if (avisar && estado.ok) window.dispatchEvent(new CustomEvent(avisar));
    if (estado.erro) {
      enviado.current = false;
      // Leva a pessoa ao aviso e, se o servidor citar um campo pelo rótulo, ao campo.
      const form = ref.current;
      const aviso = form?.querySelector<HTMLElement>(".aviso-erro");
      aviso?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      const campo = form ? campoCitado(form, estado.erro) : null;
      if (campo) { campo.setAttribute("aria-invalid", "true"); campo.focus({ preventScroll: true }); }
    }
  }, [estado, limpar, chave, avisar]);

  // Ao abrir, devolve o que ficou guardado e difere do que veio do servidor.
  useEffect(() => {
    const form = ref.current;
    if (!chave || !form) return;
    const origem = window.location.pathname;
    try {
      const guardado = JSON.parse(localStorage.getItem(chave) ?? "null") as { em: number; valores: Record<string, string> } | null;
      if (guardado && Date.now() - guardado.em < VALIDADE_MS) {
        let mudou = false;
        camposDoRascunho(form).forEach((e, i) => {
          const v = guardado.valores[chaveDoCampo(e, i)];
          if (v != null && v !== e.value) { e.value = v; mudou = mudou || e.value === v; }
        });
        // O aviso aparece depois de os campos receberem os valores guardados.
        if (mudou) requestAnimationFrame(() => setRecuperado(true));
      } else if (guardado) localStorage.removeItem(chave);
    } catch {}
    return () => {
      // Envio que levou a outra página deu certo: o rascunho não é mais necessário.
      if (enviado.current && window.location.pathname !== origem) { try { localStorage.removeItem(chave); } catch {} }
    };
  }, [chave]);

  function guardar() {
    const form = ref.current;
    if (!chave || !form) return;
    try {
      const valores: Record<string, string> = {};
      camposDoRascunho(form).forEach((e, i) => { valores[chaveDoCampo(e, i)] = e.value; });
      localStorage.setItem(chave, JSON.stringify({ em: Date.now(), valores }));
    } catch {}
  }
  function descartar() {
    if (chave) { try { localStorage.removeItem(chave); } catch {} }
    ref.current?.reset();
    setRecuperado(false);
  }

  return (
    <form
      ref={ref}
      id={id}
      action={enviar}
      className={className}
      style={style}
      onInput={chave ? guardar : undefined}
      onSubmit={(e) => {
        // O envio é feito aqui, e não pela ação do formulário, para que os campos não se apaguem quando o servidor recusa.
        e.preventDefault();
        if (pendente) return;
        if (confirmar && !window.confirm(confirmar)) return;
        enviado.current = true;
        const form = e.currentTarget;
        form.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid"));
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const dados = new FormData(form, submitter && form.contains(submitter) ? submitter : undefined);
        startTransition(() => enviar(dados));
      }}
    >
      <Avisos erro={estado.erro} ok={mostrarOk ? estado.ok : undefined} />
      {recuperado && !estado.ok && (
        <div className="aviso aviso-info rascunho-aviso" role="status">
          <span>Recuperamos o que você tinha preenchido e ainda não foi salvo.</span>
          <button type="button" className="botao botao-texto" onClick={descartar}>Descartar</button>
        </div>
      )}
      <Enviando.Provider value={pendente}>{children}</Enviando.Provider>
    </form>
  );
}

const normal = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Campo cujo rótulo aparece na mensagem de erro (ex.: "Informe o título." aponta o campo Título). */
function campoCitado(form: HTMLFormElement, erro: string): HTMLElement | null {
  const msg = normal(erro);
  let melhor: { campo: HTMLElement; tam: number } | null = null;
  for (const l of form.querySelectorAll("label[for]")) {
    const rotulo = normal((l.textContent ?? "").replace(/\(.*?\)/g, "").trim());
    if (rotulo.length < 3 || !msg.includes(rotulo)) continue;
    const campo = form.querySelector<HTMLElement>(`#${CSS.escape(l.getAttribute("for")!)}`);
    if (campo && (!melhor || rotulo.length > melhor.tam)) melhor = { campo, tam: rotulo.length };
  }
  if (melhor) return melhor.campo;
  // Em tabelas sem rótulo visível (boletim, propostas), "Item 1.3: ..." aponta o campo cujo aria-label cita o item.
  const item = msg.match(/\bitem (\d+(?:\.\d+)*)/)?.[1];
  if (!item) return null;
  const exato = new RegExp(`\\bitem ${item.replace(/\./g, "\\.")}(?![.\\d])`);
  for (const e of form.querySelectorAll<HTMLElement>("input[aria-label]:not([type=hidden]), select[aria-label], textarea[aria-label]")) {
    if (exato.test(normal(e.getAttribute("aria-label") ?? ""))) return e;
  }
  return null;
}

export function BotaoEnviar({ children, enviando, className = "botao botao-primario", name, value, title, ariaLabel, confirmar, desativado }: {
  children: React.ReactNode; enviando?: string; className?: string; name?: string; value?: string; title?: string; ariaLabel?: string;
  /** Desliga o botão quando ainda falta algo (o motivo vai no title). */
  desativado?: boolean;
  /** Pergunta antes de enviar, para ações que não têm volta. */
  confirmar?: string;
}) {
  const status = useFormStatus();
  const emEnvio = useContext(Enviando);
  const pending = status.pending || emEnvio;
  return (
    <button className={className} disabled={pending || desativado} name={name} value={value} title={title} aria-label={ariaLabel}
      onClick={confirmar ? (e) => { if (e.currentTarget.form?.checkValidity() !== false && !window.confirm(confirmar)) e.preventDefault(); } : undefined}>
      {pending && enviando ? enviando : children}
    </button>
  );
}
