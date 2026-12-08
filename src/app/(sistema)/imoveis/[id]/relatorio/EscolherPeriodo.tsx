"use client";

import { useState } from "react";
import { Filter } from "lucide-react";

type Modo = "tudo" | "mes" | "ano" | "intervalo";

/** Período do relatório: desde o primeiro contrato, um mês, um ano ou um intervalo de datas. */
export function EscolherPeriodo({ inicial, valores, hoje }: {
  inicial: Modo; valores: { mes: string; ano: string; de: string; ate: string }; hoje: string;
}) {
  const [modo, setModo] = useState<Modo>(inicial);
  return (
    <form className="cartao form-linha nao-imprimir periodo-relatorio" method="get" style={{ alignItems: "end" }}>
      <label className="campo">Período
        <select className="entrada-texto" value={modo} onChange={(e) => setModo(e.target.value as Modo)} aria-label="Tipo de período">
          <option value="tudo">Desde o primeiro contrato</option>
          <option value="mes">Um mês</option>
          <option value="ano">Um ano</option>
          <option value="intervalo">Intervalo de datas</option>
        </select>
      </label>
      {modo === "mes" && (
        <label className="campo">Mês <input type="month" name="mes" className="entrada-texto" defaultValue={valores.mes || hoje.slice(0, 7)} max={hoje.slice(0, 7)} required /></label>
      )}
      {modo === "ano" && (
        <label className="campo">Ano <input type="number" name="ano" className="entrada-texto" defaultValue={valores.ano || hoje.slice(0, 4)} min={1990} max={Number(hoje.slice(0, 4))} step={1} required style={{ width: 110 }} /></label>
      )}
      {modo === "intervalo" && (
        <>
          <label className="campo">De <input type="date" name="de" className="entrada-texto" defaultValue={valores.de} max={hoje} /></label>
          <label className="campo">Até <input type="date" name="ate" className="entrada-texto" defaultValue={valores.ate} max={hoje} /></label>
        </>
      )}
      <button className="botao botao-neutro"><Filter /> Aplicar período</button>
    </form>
  );
}
