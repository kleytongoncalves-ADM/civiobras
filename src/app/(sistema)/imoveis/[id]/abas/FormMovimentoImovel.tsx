"use client";

import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";

type Estado = { erro?: string; ok?: string };

const TIPOS = [
  ["ajuste_entrada", "Entrada por inventário ou doação"],
  ["saida", "Consumo no imóvel"],
  ["transferencia_saida", "Transferência para obra ou outro imóvel"],
  ["perda", "Perda ou avaria"],
  ["ajuste_saida", "Ajuste de inventário (saída)"],
] as const;

type Props = {
  acao: (e: Estado, f: FormData) => Promise<Estado>;
  materiais: { id: string; descricao: string; unidade: string; saldo: number | null }[];
  destinos: { id: string; rotulo: string }[];
};

/** Movimento manual do estoque próprio do imóvel. Destino só na transferência; custo só na entrada. */
export function FormMovimentoImovel({ acao, materiais, destinos }: Props) {
  const [tipo, setTipo] = useState<string>("ajuste_entrada");
  const entrada = tipo === "ajuste_entrada";
  const lista = entrada ? materiais : materiais.filter((m) => (m.saldo ?? 0) > 0);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return (
    <FormAcao acao={acao} className="grade-form" mostrarOk limpar>
      <div className="campo c4">
        <label htmlFor="mov-tipo">Movimento</label>
        <select id="mov-tipo" name="tipo" className="entrada-texto" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {TIPOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
      </div>
      <div className="campo c5">
        <label htmlFor="mov-material">Material</label>
        <select id="mov-material" name="materialId" className="entrada-texto" required defaultValue="">
          <option value="" disabled>{lista.length ? "Escolha o material" : entrada ? "Cadastre materiais em Suprimentos" : "Nenhum material com saldo"}</option>
          {lista.map((m) => <option key={m.id} value={m.id}>{m.descricao} ({m.unidade}){m.saldo != null && m.saldo > 0 ? ` · saldo ${m.saldo.toLocaleString("pt-BR")}` : ""}</option>)}
        </select>
      </div>
      <div className="campo c3"><label htmlFor="mov-qtd">Quantidade</label><input id="mov-qtd" name="quantidade" className="entrada-texto" inputMode="decimal" required /></div>
      <div className="campo c3"><label htmlFor="mov-data">Data</label><input id="mov-data" name="data" type="date" className="entrada-texto" defaultValue={hoje} max={hoje} required /></div>
      {entrada && <div className="campo c3"><label htmlFor="mov-custo">Custo unitário</label><input id="mov-custo" name="custoUnitario" className="entrada-texto" inputMode="decimal" placeholder="Opcional" /></div>}
      {tipo === "transferencia_saida" && (
        <div className="campo c6">
          <label htmlFor="mov-destino">Destino</label>
          <select id="mov-destino" name="destino" className="entrada-texto" required defaultValue="">
            <option value="" disabled>Escolha a obra ou o imóvel</option>
            {destinos.map((d) => <option key={d.id} value={d.id}>{d.rotulo}</option>)}
          </select>
        </div>
      )}
      <div className={`campo ${entrada ? "c6" : tipo === "transferencia_saida" ? "c12" : "c9"}`}>
        <label htmlFor="mov-obs">{tipo === "saida" ? "Onde foi usado" : "Justificativa"}</label>
        <input id="mov-obs" name="observacao" className="entrada-texto" required maxLength={500} placeholder={tipo === "saida" ? "Troca de lâmpadas do 2º andar" : tipo === "transferencia_saida" ? "Responsável e motivo" : ""} />
      </div>
      <div className="c12"><BotaoEnviar enviando="Registrando…"><ArrowRightLeft /> Registrar movimento</BotaoEnviar></div>
    </FormAcao>
  );
}
