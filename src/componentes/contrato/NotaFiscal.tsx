"use client";

import { useState } from "react";
import { FileText, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { Janela } from "@/componentes/Janela";

type Estado = { erro?: string; ok?: string };

/** Nota fiscal registrada no contrato, ligada a uma medição aprovada ou sem medição. */
export function BotaoNotaFiscal({ acao, hoje, medicoes }: {
  acao: (e: Estado, f: FormData) => Promise<Estado>; hoje: string;
  medicoes: { id: string; numero: number; ajuste: boolean; competencia: string }[];
}) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" className="botao botao-neutro" onClick={() => setAberta(true)}><FileText /> Registrar nota fiscal</button>
      <Janela titulo="Registrar nota fiscal" aberta={aberta} aoFechar={() => setAberta(false)} largura={560}>
        <FormAcao acao={acao} className="grade-form" confirmar="Registrar a nota fiscal? Confira número, data e valor antes de continuar.">
          <div className="campo c12">
            <label htmlFor="nf-medicao">Medição</label>
            <select id="nf-medicao" name="medicaoId" className="entrada-texto" defaultValue="">
              <option value="">Sem medição</option>
              {medicoes.map((m) => <option key={m.id} value={m.id}>Medição {String(m.numero).padStart(2, "0")}{m.ajuste ? " (ajuste)" : ""} · {m.competencia.slice(5, 7)}/{m.competencia.slice(0, 4)}</option>)}
            </select>
          </div>
          <div className="campo c4"><label htmlFor="nf-numero">Número</label><input id="nf-numero" name="numero" className="entrada-texto" required /></div>
          <div className="campo c4"><label htmlFor="nf-data">Data</label><input id="nf-data" name="data" type="date" className="entrada-texto" required defaultValue={hoje} max={hoje} /></div>
          <div className="campo c4"><label htmlFor="nf-valor">Valor (R$)</label><input id="nf-valor" name="valor" className="entrada-texto num" inputMode="decimal" required /></div>
          <div className="campo c12"><label htmlFor="nf-obs">Observação</label><input id="nf-obs" name="observacao" className="entrada-texto" maxLength={500} /></div>
          <div className="c12 rodape-form"><BotaoEnviar className="botao botao-primario" enviando="Registrando…"><Plus /> Registrar nota fiscal</BotaoEnviar></div>
        </FormAcao>
      </Janela>
    </>
  );
}
