"use client";

import Link from "@/componentes/Ligacao";
import { useActionState } from "react";
import { Save } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoCriarVeiculo, acaoEditarVeiculo, type Estado } from "./acoes";

const TIPOS = [
  ["automovel", "Automóvel"], ["utilitario", "Utilitário"], ["caminhonete", "Caminhonete"], ["caminhao", "Caminhão"],
  ["motocicleta", "Motocicleta"], ["maquina", "Máquina"], ["outro", "Outro"],
] as const;
const SITUACOES = [["ativo", "Em uso"], ["manutencao", "Em manutenção"], ["baixado", "Baixado"]] as const;

type Props = {
  id: string | null;
  iniciais: Record<string, string>;
  imoveis?: { id: string; nome: string }[];
  imovelFixo?: string | null;
  voltar: string;
};

/** Cadastro e edição do veículo. No cadastro, a lotação inicial é opcional. */
export function FormVeiculo({ id, iniciais, imoveis = [], imovelFixo, voltar }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(id ? acaoEditarVeiculo.bind(null, id) : acaoCriarVeiculo, {});
  const e = (k: string) => estado.erros?.[k];
  const campo = (nome: string, rotulo: string, cls: string, extra: React.InputHTMLAttributes<HTMLInputElement> & { dica?: string } = {}) => {
    const { dica, ...resto } = extra;
    return (
      <div className={`campo ${cls}`}>
        <label htmlFor={nome}>{rotulo}</label>
        <input id={nome} name={nome} className="entrada-texto" defaultValue={iniciais[nome] ?? ""} aria-invalid={!!e(nome)} aria-describedby={e(nome) ? `${nome}-erro` : undefined} {...resto} />
        {e(nome) ? <span className="erro" id={`${nome}-erro`}>{e(nome)}</span> : dica ? <span className="dica">{dica}</span> : null}
      </div>
    );
  };
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <form action={acao} style={{ display: "grid", gap: 18, maxWidth: 1000 }}>
      <Avisos erro={estado.erro} ok={estado.ok} />
      <input type="hidden" name="voltar" value={voltar} />
      <section className="cartao">
        <h2 className="cartao-titulo">Veículo</h2>
        <div className="grade-form">
          {campo("placa", "Placa", "c3", { required: true, maxLength: 8, placeholder: "ABC1D23", style: { textTransform: "uppercase" } })}
          <div className="campo c3">
            <label htmlFor="tipo">Tipo</label>
            <select id="tipo" name="tipo" className="entrada-texto" defaultValue={iniciais.tipo || "automovel"}>
              {TIPOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </div>
          {campo("marca", "Marca", "c3", { maxLength: 60, placeholder: "Toyota" })}
          {campo("modelo", "Modelo", "c3", { required: true, maxLength: 80, placeholder: "Hilux CD 4x4" })}
          {campo("anoFabricacao", "Ano de fabricação", "c3", { inputMode: "numeric", maxLength: 4, placeholder: "2023" })}
          {campo("anoModelo", "Ano do modelo", "c3", { inputMode: "numeric", maxLength: 4, placeholder: "2024" })}
          {campo("renavam", "Renavam", "c3", { inputMode: "numeric", maxLength: 11 })}
          {campo("patrimonio", "Patrimônio", "c3", { maxLength: 40 })}
          {id && (
            <div className="campo c4">
              <label htmlFor="situacao">Situação</label>
              <select id="situacao" name="situacao" className="entrada-texto" defaultValue={iniciais.situacao || "ativo"}>
                {SITUACOES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
              </select>
              <span className="dica">Baixado encerra a lotação atual.</span>
            </div>
          )}
          <div className={`campo ${id ? "c8" : "c12"}`}>
            <label htmlFor="observacao">Observação</label>
            <input id="observacao" name="observacao" className="entrada-texto" defaultValue={iniciais.observacao ?? ""} maxLength={500} />
          </div>
        </div>
      </section>
      {!id && (
        <section className="cartao">
          <h2 className="cartao-titulo">Lotação</h2>
          <p className="cartao-sub">Onde o veículo fica a partir de agora. Pode ficar em branco e ser lotado depois.</p>
          <div className="grade-form" style={{ marginTop: 10 }}>
            {imovelFixo ? <input type="hidden" name="imovelId" value={imovelFixo} /> : (
              <div className="campo c6">
                <label htmlFor="imovelId">Imóvel</label>
                <select id="imovelId" name="imovelId" className="entrada-texto" defaultValue="">
                  <option value="">Sem lotação</option>
                  {imoveis.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                </select>
              </div>
            )}
            {campo("inicio", "Desde", imovelFixo ? "c4" : "c3", { type: "date", max: hoje, defaultValue: hoje })}
            {campo("responsavel", "Responsável", imovelFixo ? "c8" : "c3", { maxLength: 120, placeholder: "Quem responde pelo veículo" })}
          </div>
        </section>
      )}
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Link href={voltar} className="botao botao-neutro">{id ? "Voltar" : "Cancelar"}</Link>
        <button className="botao botao-primario" disabled={enviando}><Save />{enviando ? "Salvando…" : id ? "Salvar alterações" : "Cadastrar veículo"}</button>
      </div>
    </form>
  );
}
