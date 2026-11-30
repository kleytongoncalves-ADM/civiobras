"use client";

import { useActionState } from "react";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import { acaoEntrar, type EstadoLogin } from "./acoes";

export function FormLogin({ aviso }: { aviso?: string }) {
  const [estado, acao, enviando] = useActionState<EstadoLogin, FormData>(acaoEntrar, {});
  return (
    <form action={acao} style={{ display: "grid", gap: 16 }}>
      {aviso && !estado.erro && <div className="aviso aviso-ok" role="status" style={{ color: "#c9f2dc" }}><CircleCheck />{aviso}</div>}
      {estado.erro && (
        <div className="aviso aviso-erro" role="alert" style={{ color: "#ffc2c2" }}>
          <CircleAlert />
          {estado.erro}
        </div>
      )}
      <div className="campo">
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={estado.email} className="entrada-texto" placeholder="voce@empresa.com.br" />
      </div>
      <div className="campo">
        <label htmlFor="senha">Senha</label>
        <input id="senha" name="senha" type="password" autoComplete="current-password" required className="entrada-texto" />
      </div>
      <button className="botao botao-primario" disabled={enviando} style={{ height: 46, marginTop: 4 }}>
        {enviando ? "Entrando…" : "Entrar"}
        <ArrowRight />
      </button>
    </form>
  );
}
