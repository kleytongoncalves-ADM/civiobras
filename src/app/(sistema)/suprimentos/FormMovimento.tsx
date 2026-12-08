"use client";

import { useState } from "react";
import { ArrowRightLeft, Info } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { acaoMovimento } from "./acoes";

type Opcao = { id: string; rotulo: string };
export type MaterialMovimento = { id: string; rotulo: string; saldo: number; unidade: string };
const TIPOS: { valor: string; rotulo: string; ajuda: string; botao: string }[] = [
  { valor: "saida", rotulo: "Saída para serviço", ajuda: "Baixa do material aplicado em um serviço da planilha.", botao: "Registrar saída" },
  { valor: "perda", rotulo: "Perda", ajuda: "Baixa por quebra, sobra inutilizada ou furto.", botao: "Registrar perda" },
  { valor: "transferencia_saida", rotulo: "Transferência", ajuda: "Envio para outra obra ou imóvel, que recebe o material com o mesmo custo.", botao: "Registrar transferência" },
  { valor: "ajuste_entrada", rotulo: "Ajuste de entrada", ajuda: "Contagem física maior que o saldo do sistema.", botao: "Registrar ajuste" },
  { valor: "ajuste_saida", rotulo: "Ajuste de saída", ajuda: "Contagem física menor que o saldo do sistema.", botao: "Registrar ajuste" },
];
const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

/** Movimento de estoque: cada tipo mostra só os seus campos. Entradas de compra entram pelo recebimento do pedido. */
export function FormMovimento({ obraId, materiais, itens, destinos, hoje, avisar }: {
  obraId: string; materiais: MaterialMovimento[]; itens: Opcao[]; destinos: Opcao[]; hoje: string; avisar?: string;
}) {
  const [tipo, setTipo] = useState("saida");
  const [materialId, setMaterialId] = useState("");
  const t = TIPOS.find((x) => x.valor === tipo)!;
  const baixa = tipo !== "ajuste_entrada";
  const lista = baixa ? materiais.filter((m) => m.saldo > 0) : materiais;
  const m = lista.find((x) => x.id === materialId);
  return (
    <FormAcao acao={acaoMovimento.bind(null, obraId)} className="form-gaveta" limpar avisar={avisar}>
      <fieldset className="campo">
        <legend>Tipo de movimentação</legend>
        <div className="opcoes-cartao" role="radiogroup">
          {TIPOS.map((x) => (
            <label key={x.valor} className={tipo === x.valor ? "ativo" : undefined}>
              <input type="radio" name="tipo" value={x.valor} checked={tipo === x.valor} onChange={() => { setTipo(x.valor); setMaterialId(""); }} />
              <span><b>{x.rotulo}</b><small>{x.ajuda}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="campo"><label htmlFor="mv-m">Material</label>
        <select id="mv-m" name="materialId" className="entrada-texto" required value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
          <option value="" disabled>{lista.length ? "Selecione o material" : baixa ? "Nenhum material com saldo" : "Nenhum material"}</option>
          {lista.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
        </select></div>
      <div className="form-gaveta-dupla">
        <div className="campo"><span className="rotulo-campo">Saldo disponível</span><div className="campo-leitura num">{m ? `${fmt(m.saldo)} ${m.unidade}` : "—"}</div></div>
        <div className="campo"><label htmlFor="mv-q">Quantidade</label>
          <div className="entrada-com-unidade"><input id="mv-q" name="quantidade" inputMode="decimal" className="entrada-texto num" required placeholder="0,00" /><span>{m?.unidade ?? ""}</span></div></div>
      </div>
      <div className="campo"><label htmlFor="mv-d">Data</label><input id="mv-d" name="data" type="date" max={hoje} defaultValue={hoje} className="entrada-texto" required style={{ maxWidth: 220 }} /></div>
      {tipo === "saida" && (
        <div className="campo"><label htmlFor="mv-i">Serviço da planilha</label>
          <select id="mv-i" name="itemServicoId" className="entrada-texto" required defaultValue="">
            <option value="" disabled>Selecione o serviço</option>
            {itens.map((i) => <option key={i.id} value={i.id}>{i.rotulo}</option>)}
          </select><small className="ajuda">Compara o consumo real com o previsto na composição.</small></div>
      )}
      {tipo === "transferencia_saida" && (
        <div className="campo"><label htmlFor="mv-o">Destino</label>
          <select id="mv-o" name="obraDestinoId" className="entrada-texto" required defaultValue="">
            <option value="" disabled>{destinos.length ? "Selecione a obra ou o imóvel" : "Nenhum destino disponível"}</option>
            {destinos.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select></div>
      )}
      {tipo === "ajuste_entrada" && (
        <div className="campo"><label htmlFor="mv-c">Custo unitário (R$)</label><input id="mv-c" name="custoUnitario" inputMode="decimal" className="entrada-texto num" style={{ maxWidth: 220 }} />
          <small className="ajuda">Em branco, usa o custo médio do material.</small></div>
      )}
      {tipo !== "saida" && <div className="campo"><label htmlFor="mv-j">Justificativa</label><input id="mv-j" name="observacao" className="entrada-texto" required /></div>}
      <p className="nota-info"><Info aria-hidden="true" /> Entradas de compra são registradas no recebimento do pedido.</p>
      <div className="rodape-gaveta">
        {avisar && <button type="button" className="botao botao-neutro" onClick={() => window.dispatchEvent(new CustomEvent(avisar))}>Cancelar</button>}
        <BotaoEnviar enviando="Registrando…"><ArrowRightLeft /> {t.botao}</BotaoEnviar>
      </div>
    </FormAcao>
  );
}
