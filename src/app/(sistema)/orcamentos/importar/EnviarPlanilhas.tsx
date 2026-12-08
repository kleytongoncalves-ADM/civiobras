"use client";

import Link from "@/componentes/Ligacao";
import { useActionState, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoEnviarPlanilhas, type Estado } from "./acoes";

type Props = {
  imovelId: string | null; obraId: string | null; orcamentoBaseId: string | null;
  obras: { id: string; rotulo: string }[];
  voltar: string;
};

const LIMITE = 4.5 * 1024 * 1024;

/** Envio das planilhas. Nada vira orçamento aqui: a próxima tela mostra a conferência. */
export function EnviarPlanilhas({ imovelId, obraId, orcamentoBaseId, obras, voltar }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(acaoEnviarPlanilhas, {});
  const [nomes, setNomes] = useState<string[]>([]);
  const [grande, setGrande] = useState(false);
  return (
    <form action={acao} style={{ display: "grid", gap: 16, maxWidth: 900 }}>
      <Avisos erro={estado.repetida ? undefined : estado.erro} />
      {estado.repetida && (
        <div className="aviso aviso-info" role="alert">
          <span>
            {estado.erro}{" "}
            {estado.repetida.orcamentoId ? <Link href={`/orcamentos/${estado.repetida.orcamentoId}`}>Abrir o orçamento</Link>
              : <Link href={`/orcamentos/importar/${estado.repetida.id}`}>Abrir a conferência</Link>}
            . Para importar de novo mesmo assim, marque a opção abaixo e envie.
          </span>
        </div>
      )}
      {imovelId && <input type="hidden" name="imovelId" value={imovelId} />}
      {orcamentoBaseId && <input type="hidden" name="orcamentoBaseId" value={orcamentoBaseId} />}
      <section className="cartao">
        <h2 className="cartao-titulo"><FileSpreadsheet aria-hidden="true" /> Planilhas</h2>
        <p className="cartao-sub">A sintética (itens, quantidades e preços) e a analítica (composições), em dois arquivos ou em abas do mesmo arquivo. Excel (.xlsx) ou CSV.</p>
        <label className="campo" style={{ marginTop: 12 }}>
          <span className="rotulo-campo">Arquivos</span>
          <input type="file" name="arquivos" multiple required accept=".xlsx,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="entrada-texto"
            onChange={(e) => {
              const fs = [...(e.target.files ?? [])];
              setNomes(fs.map((f) => `${f.name} (${(f.size / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} KB)`));
              setGrande(fs.reduce((s, f) => s + f.size, 0) > LIMITE);
            }} />
          <span className={grande ? "erro" : "dica"}>{grande ? "Os arquivos passam de 4,5 MB juntos. Apague abas que não são do orçamento." : "Até 4 arquivos e 4,5 MB juntos. Arquivo .xls antigo: salve como .xlsx antes."}</span>
        </label>
        {nomes.length > 0 && <ul className="lista-simples" style={{ marginTop: 8 }}>{nomes.map((n) => <li key={n}>{n}</li>)}</ul>}
      </section>
      {!imovelId && !orcamentoBaseId && obras.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo">Obra</h2>
          <div className="campo" style={{ marginTop: 8 }}>
            <label htmlFor="obraId">Vincular a uma obra</label>
            <select id="obraId" name="obraId" className="entrada-texto" defaultValue={obraId ?? ""}>
              <option value="">Orçamento livre, sem obra</option>
              {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
            </select>
          </div>
        </section>
      )}
      {(imovelId || orcamentoBaseId) && obraId && <input type="hidden" name="obraId" value={obraId} />}
      {estado.repetida && (
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" name="repetir" value="1" /> Importar de novo mesmo assim</label>
      )}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Link href={voltar} className="botao botao-neutro">Cancelar</Link>
        <button className="botao botao-primario" disabled={enviando || grande}><Upload />{enviando ? "Lendo planilhas…" : "Enviar e conferir"}</button>
      </div>
    </form>
  );
}
