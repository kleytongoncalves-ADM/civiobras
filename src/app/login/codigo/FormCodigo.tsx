"use client";

import { useActionState } from "react";
import { ArrowRight, CircleAlert } from "lucide-react";
import { acaoConferirCodigo, type EstadoCodigo } from "../acoes";

export function FormCodigo() {
  const [estado, acao, enviando] = useActionState<EstadoCodigo, FormData>(acaoConferirCodigo, {});
  return (
    <form action={acao} style={{ display: "grid", gap: 16 }}>
      {estado.erro && (
        <div className="aviso aviso-erro" role="alert" style={{ color: "#ffc2c2" }}>
          <CircleAlert />
          {estado.erro}
        </div>
      )}
      <div className="campo">
        <label htmlFor="codigo">Código de 6 dígitos</label>
        <input id="codigo" name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus
          className="entrada-texto num" placeholder="000000" style={{ fontSize: 22, letterSpacing: "0.3em", textAlign: "center" }} />
      </div>
      <button className="botao botao-primario" disabled={enviando} style={{ height: 46, marginTop: 4 }}>
        {enviando ? "Conferindo…" : "Confirmar"}
        <ArrowRight />
      </button>
    </form>
  );
}
