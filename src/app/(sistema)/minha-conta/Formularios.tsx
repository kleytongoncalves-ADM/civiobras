"use client";

import { useActionState, useEffect, useRef } from "react";
import { KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { DICA_SENHA, SENHA_MAX, SENHA_MIN } from "@/servicos/rotulos";
import { acaoAtivarSegundaEtapa, acaoDesativarSegundaEtapa, acaoTrocarMinhaSenha, type EstadoConta } from "./acoes";

function useFormulario(acaoBase: (e: EstadoConta, f: FormData) => Promise<EstadoConta>) {
  const [estado, acao, enviando] = useActionState<EstadoConta, FormData>(acaoBase, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (estado.ok) ref.current?.reset(); }, [estado]);
  return { estado, acao, enviando, ref };
}

export function FormMinhaSenha() {
  const { estado, acao, enviando, ref } = useFormulario(acaoTrocarMinhaSenha);
  return (
    <form ref={ref} action={acao} style={{ display: "grid", gap: 14 }}>
      <Avisos erro={estado.erro} ok={estado.ok} />
      <div className="campo">
        <label htmlFor="senha-atual">Senha atual</label>
        <input id="senha-atual" name="atual" type="password" autoComplete="current-password" required className="entrada-texto" />
      </div>
      <div className="campo">
        <label htmlFor="senha-nova">Nova senha</label>
        <input id="senha-nova" name="nova" type="password" autoComplete="new-password" required minLength={SENHA_MIN} maxLength={SENHA_MAX} className="entrada-texto" aria-describedby="senha-dica" />
        <span className="dica" id="senha-dica">{DICA_SENHA}</span>
      </div>
      <div className="campo">
        <label htmlFor="senha-confirmar">Repita a nova senha</label>
        <input id="senha-confirmar" name="confirmar" type="password" autoComplete="new-password" required minLength={SENHA_MIN} maxLength={SENHA_MAX} className="entrada-texto" />
      </div>
      <div><button className="botao botao-primario" disabled={enviando}><KeyRound />{enviando ? "Salvando…" : "Trocar senha"}</button></div>
    </form>
  );
}

const campoCodigo = (id: string) => (
  <div className="campo" style={{ maxWidth: 220 }}>
    <label htmlFor={id}>Código do aplicativo</label>
    <input id={id} name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required className="entrada-texto num" placeholder="000000" />
  </div>
);

export function FormAtivarSegundaEtapa() {
  const { estado, acao, enviando } = useFormulario(acaoAtivarSegundaEtapa);
  return (
    <form action={acao} style={{ display: "grid", gap: 14 }}>
      <Avisos erro={estado.erro} ok={estado.ok} />
      {campoCodigo("codigo-ativar")}
      <div><button className="botao botao-primario" disabled={enviando}><ShieldCheck />{enviando ? "Conferindo…" : "Ligar verificação"}</button></div>
    </form>
  );
}

export function FormDesativarSegundaEtapa() {
  const { estado, acao, enviando, ref } = useFormulario(acaoDesativarSegundaEtapa);
  return (
    <form ref={ref} action={acao} style={{ display: "grid", gap: 14 }}>
      <Avisos erro={estado.erro} ok={estado.ok} />
      <div className="campo" style={{ maxWidth: 320 }}>
        <label htmlFor="senha-desligar">Sua senha</label>
        <input id="senha-desligar" name="senha" type="password" autoComplete="current-password" required className="entrada-texto" />
      </div>
      {campoCodigo("codigo-desligar")}
      <div><button className="botao botao-neutro" disabled={enviando}><ShieldOff />{enviando ? "Conferindo…" : "Desligar verificação"}</button></div>
    </form>
  );
}
