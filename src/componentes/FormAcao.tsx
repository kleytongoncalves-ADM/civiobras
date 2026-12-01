"use client";

import { useActionState, useEffect, useRef, useState } from "react";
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

export function FormAcao({ acao, children, className, style, confirmar, mostrarOk = true, limpar, id, rascunho }: Props & {
  id?: string;
  /** Guarda o preenchimento neste navegador até o envio dar certo. Use um nome único por formulário e registro. */
  rascunho?: string;
}) {
  const [estado, enviar] = useActionState<Estado, FormData>(acao, {});
  const ref = useRef<HTMLFormElement>(null);
  const [recuperado, setRecuperado] = useState(false);
  const enviado = useRef(false);
  const chave = rascunho ? PREFIXO + rascunho : null;
  useEffect(() => {
    if (limpar && estado.ok) ref.current?.reset();
    if (chave && estado.ok) { try { localStorage.removeItem(chave); } catch {} }
    if (estado.erro) enviado.current = false;
  }, [estado, limpar, chave]);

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
      onSubmit={(e) => { if (confirmar && !window.confirm(confirmar)) { e.preventDefault(); return; } enviado.current = true; }}
    >
      <Avisos erro={estado.erro} ok={mostrarOk ? estado.ok : undefined} />
      {recuperado && !estado.ok && (
        <div className="aviso aviso-info rascunho-aviso" role="status">
          <span>Recuperamos o que você tinha preenchido e ainda não foi salvo.</span>
          <button type="button" className="botao botao-texto" onClick={descartar}>Descartar</button>
        </div>
      )}
      {children}
    </form>
  );
}

export function BotaoEnviar({ children, enviando, className = "botao botao-primario", name, value, title, ariaLabel, confirmar, desativado }: {
  children: React.ReactNode; enviando?: string; className?: string; name?: string; value?: string; title?: string; ariaLabel?: string;
  /** Desliga o botão quando ainda falta algo (o motivo vai no title). */
  desativado?: boolean;
  /** Pergunta antes de enviar, para ações que não têm volta. */
  confirmar?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending || desativado} name={name} value={value} title={title} aria-label={ariaLabel}
      onClick={confirmar ? (e) => { if (e.currentTarget.form?.checkValidity() !== false && !window.confirm(confirmar)) e.preventDefault(); } : undefined}>
      {pending && enviando ? enviando : children}
    </button>
  );
}
