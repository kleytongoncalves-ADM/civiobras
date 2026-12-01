"use client";

import { useState } from "react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { Janela } from "@/componentes/Janela";
import { acaoRecolhimento } from "./acoes";

/** Botão que abre a janela para registrar o recolhimento do tributo (ou a devolução da caução). */
export function Recolher({ retencaoId, caucao, resumo, hoje }: { retencaoId: string; caucao: boolean; resumo: string; hoje: string }) {
  const [aberta, setAberta] = useState(false);
  const verbo = caucao ? "Registrar devolução" : "Registrar recolhimento";
  return (
    <>
      <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setAberta(true)}>{verbo}</button>
      <Janela titulo={verbo} aberta={aberta} aoFechar={() => setAberta(false)} largura={440}>
        <FormAcao acao={acaoRecolhimento.bind(null, retencaoId)} className="formulario">
          <p className="fraco" style={{ marginTop: 0 }}>{resumo}</p>
          <div className="campo">
            <label htmlFor={`rd-${retencaoId}`}>{caucao ? "Data da devolução" : "Data do recolhimento"}</label>
            <input id={`rd-${retencaoId}`} name="data" type="date" className="entrada-texto" defaultValue={hoje} max={hoje} required />
          </div>
          <div className="campo">
            <label htmlFor={`rn-${retencaoId}`}>{caucao ? "Documento da devolução" : "Número da guia ou do documento"}</label>
            <input id={`rn-${retencaoId}`} name="documento" className="entrada-texto" maxLength={80} required />
          </div>
          <div className="filtros-acoes">
            <BotaoEnviar enviando="Salvando…" confirmar="Depois de registrado, este lançamento não pode ser alterado. Confirma?">Registrar</BotaoEnviar>
          </div>
        </FormAcao>
      </Janela>
    </>
  );
}
