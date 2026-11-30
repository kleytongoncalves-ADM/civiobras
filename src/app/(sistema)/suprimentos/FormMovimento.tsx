"use client";

import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { acaoMovimento } from "./acoes";

type Opcao = { id: string; rotulo: string };
const TIPOS: { valor: string; rotulo: string; ajuda: string }[] = [
  { valor: "saida", rotulo: "Saída para serviço", ajuda: "Material aplicado na obra. Informe o serviço que recebeu." },
  { valor: "perda", rotulo: "Perda", ajuda: "Quebra, sobra inutilizada ou furto. Explique o motivo." },
  { valor: "transferencia_saida", rotulo: "Transferência", ajuda: "Envio para outra obra. A outra obra recebe o material com o mesmo custo." },
  { valor: "ajuste_entrada", rotulo: "Ajuste (+)", ajuda: "Contagem física maior que o saldo do sistema." },
  { valor: "ajuste_saida", rotulo: "Ajuste (−)", ajuda: "Contagem física menor que o saldo do sistema." },
];

/** Movimento de estoque: cada tipo mostra só os seus campos. */
export function FormMovimento({ obraId, materiais, itens, destinos, hoje }: { obraId: string; materiais: Opcao[]; itens: Opcao[]; destinos: Opcao[]; hoje: string }) {
  const [tipo, setTipo] = useState("saida");
  const t = TIPOS.find((x) => x.valor === tipo)!;
  return (
    <FormAcao acao={acaoMovimento.bind(null, obraId)} className="grade-form" style={{ marginTop: 10 }} limpar>
      <div className="campo c12">
        <div className="seletor-tipo" role="radiogroup" aria-label="Tipo de movimento">
          {TIPOS.map((x) => (
            <label key={x.valor} className={tipo === x.valor ? "ativo" : undefined}>
              <input type="radio" name="tipo" value={x.valor} checked={tipo === x.valor} onChange={() => setTipo(x.valor)} /> {x.rotulo}
            </label>
          ))}
        </div>
        <small className="ajuda">{t.ajuda}</small>
      </div>
      <div className="campo c6"><label htmlFor="mv-m">Material</label>
        <select id="mv-m" name="materialId" className="entrada-texto" required defaultValue="">
          <option value="" disabled>Escolha</option>
          {materiais.map((m) => <option key={m.id} value={m.id}>{m.rotulo}</option>)}
        </select><small className="ajuda">Entre parênteses, o saldo atual.</small></div>
      <div className="campo c3"><label htmlFor="mv-q">Quantidade</label><input id="mv-q" name="quantidade" inputMode="decimal" className="entrada-texto num" required /></div>
      <div className="campo c3"><label htmlFor="mv-d">Data</label><input id="mv-d" name="data" type="date" max={hoje} defaultValue={hoje} className="entrada-texto" required /></div>
      {tipo === "saida" && (
        <div className="campo c12"><label htmlFor="mv-i">Serviço que recebeu o material</label>
          <select id="mv-i" name="itemServicoId" className="entrada-texto" required defaultValue="">
            <option value="" disabled>Escolha o item da planilha</option>
            {itens.map((i) => <option key={i.id} value={i.id}>{i.rotulo}</option>)}
          </select><small className="ajuda">Serve para comparar o consumo real com o previsto na composição.</small></div>
      )}
      {tipo === "transferencia_saida" && (
        <div className="campo c6"><label htmlFor="mv-o">Obra de destino</label>
          <select id="mv-o" name="obraDestinoId" className="entrada-texto" required defaultValue="">
            <option value="" disabled>Escolha</option>
            {destinos.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select></div>
      )}
      {tipo === "ajuste_entrada" && (
        <div className="campo c6"><label htmlFor="mv-c">Custo unitário (R$)</label><input id="mv-c" name="custoUnitario" inputMode="decimal" className="entrada-texto num" />
          <small className="ajuda">Em branco, usa o custo médio do material.</small></div>
      )}
      {tipo !== "saida" && <div className="campo c12"><label htmlFor="mv-j">Justificativa</label><input id="mv-j" name="observacao" className="entrada-texto" required /></div>}
      <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><ArrowRightLeft /> Registrar {t.rotulo.toLowerCase()}</BotaoEnviar></div>
    </FormAcao>
  );
}
