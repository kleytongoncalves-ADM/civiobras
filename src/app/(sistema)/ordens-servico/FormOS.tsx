"use client";

import Link from "@/componentes/Ligacao";
import { useActionState, useState } from "react";
import { Save } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoAbrirOS, acaoEditarOS, type Estado } from "./acoes";

export type OpcoesOS = {
  imoveis: { id: string; nome: string }[];
  obras: { id: string; codigo: string; nome: string; imovelId: string | null }[];
  contratos: { id: string; numero: string; objeto: string; obraId: string; obraCodigo: string; empresa: string | null }[];
  veiculos: { id: string; placa: string; modelo: string; imovelId: string | null }[];
  responsaveis: { id: string; nome: string }[];
};

const AJUDA = {
  manutencao: "Reparo ou serviço feito pela equipe própria, sem contrato.",
  execucao: "Autoriza a contratada a executar um serviço de um contrato vigente.",
};

type Props = { id: string | null; iniciais: Record<string, string>; opcoes: OpcoesOS; voltar: string };

export function FormOS({ id, iniciais, opcoes, voltar }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(id ? acaoEditarOS.bind(null, id) : acaoAbrirOS, {});
  const [tipo, setTipo] = useState(iniciais.tipo === "execucao" ? "execucao" : "manutencao");
  const [imovel, setImovel] = useState(iniciais.imovelId ?? "");
  const [obra, setObra] = useState(iniciais.obraId ?? "");
  const obras = imovel ? opcoes.obras.filter((o) => o.imovelId === imovel) : opcoes.obras;
  const contratos = opcoes.contratos.filter((k) => !obra || k.obraId === obra);
  const veiculos = imovel ? [...opcoes.veiculos].sort((a, b) => Number(b.imovelId === imovel) - Number(a.imovelId === imovel)) : opcoes.veiculos;
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  return (
    <form action={acao} style={{ display: "grid", gap: 18, maxWidth: 1000 }}>
      <Avisos erro={estado.erro} ok={estado.ok} />
      <section className="cartao">
        <h2 className="cartao-titulo">Natureza</h2>
        {id ? (
          <><input type="hidden" name="tipo" value={tipo} /><p className="cartao-sub">{tipo === "execucao" ? "Execução por contrato" : "Manutenção interna"}. {AJUDA[tipo as keyof typeof AJUDA]}</p></>
        ) : (
          <div className="opcoes-cartao" role="radiogroup" aria-label="Natureza da ordem de serviço" style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", marginTop: 8 }}>
            {(["manutencao", "execucao"] as const).map((t) => (
              <label key={t} className={`cartao ${tipo === t ? "cartao-escolhido" : ""}`} style={{ cursor: "pointer", display: "flex", gap: 10, alignItems: "flex-start", padding: 14 }}>
                <input type="radio" name="tipo" value={t} checked={tipo === t} onChange={() => setTipo(t)} />
                <span><b>{t === "execucao" ? "Execução por contrato" : "Manutenção interna"}</b><br /><span className="fraco">{AJUDA[t]}</span></span>
              </label>
            ))}
          </div>
        )}
      </section>
      <section className="cartao">
        <h2 className="cartao-titulo">Serviço</h2>
        <div className="grade-form">
          <div className="campo c8"><label htmlFor="titulo">Título</label><input id="titulo" name="titulo" className="entrada-texto" required maxLength={160} defaultValue={iniciais.titulo ?? ""} placeholder="Trocar disjuntor do quadro do 2º andar" /></div>
          <div className="campo c4">
            <label htmlFor="prioridade">Prioridade</label>
            <select id="prioridade" name="prioridade" className="entrada-texto" defaultValue={iniciais.prioridade || "normal"}>
              <option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option>
            </select>
          </div>
          <div className="campo c12"><label htmlFor="descricao">Descrição</label><textarea id="descricao" name="descricao" className="entrada-texto" rows={3} maxLength={4000} defaultValue={iniciais.descricao ?? ""} /></div>
          <div className="campo c4"><label htmlFor="solicitante">Solicitante</label><input id="solicitante" name="solicitante" className="entrada-texto" maxLength={120} defaultValue={iniciais.solicitante ?? ""} /></div>
          <div className="campo c4">
            <label htmlFor="responsavelId">Responsável</label>
            <select id="responsavelId" name="responsavelId" className="entrada-texto" defaultValue={iniciais.responsavelId ?? ""}>
              <option value="">A definir</option>
              {opcoes.responsaveis.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
            </select>
          </div>
          <div className="campo c4"><label htmlFor="prazo">Prazo</label><input id="prazo" name="prazo" type="date" className="entrada-texto" min={id ? undefined : hoje} defaultValue={iniciais.prazo ?? ""} /></div>
        </div>
      </section>
      <section className="cartao">
        <h2 className="cartao-titulo">Onde</h2>
        <div className="grade-form">
          <div className="campo c6">
            <label htmlFor="imovelId">Imóvel</label>
            <select id="imovelId" name="imovelId" className="entrada-texto" value={imovel} onChange={(e) => { setImovel(e.target.value); setObra(""); }}>
              <option value="">Nenhum</option>
              {opcoes.imoveis.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
            </select>
          </div>
          <div className="campo c6">
            <label htmlFor="obraId">Obra {tipo === "manutencao" && <span className="fraco">(opcional)</span>}</label>
            <select id="obraId" name="obraId" className="entrada-texto" value={obra} onChange={(e) => setObra(e.target.value)}>
              <option value="">{obras.length ? "Nenhuma" : "Nenhuma obra disponível"}</option>
              {obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
            </select>
          </div>
          {tipo === "execucao" && (
            <div className="campo c12">
              <label htmlFor="contratoId">Contrato</label>
              <select id="contratoId" name="contratoId" className="entrada-texto" required defaultValue={iniciais.contratoId ?? ""}>
                <option value="" disabled>{contratos.length ? "Escolha o contrato vigente" : "Nenhum contrato vigente"}</option>
                {contratos.map((k) => <option key={k.id} value={k.id}>{k.numero} · {k.obraCodigo} · {k.empresa ?? "Equipe própria"}</option>)}
              </select>
              <span className="dica">A obra do contrato passa a ser a obra da OS.</span>
            </div>
          )}
          {veiculos.length > 0 && (
            <div className="campo c6">
              <label htmlFor="veiculoId">Veículo <span className="fraco">(opcional)</span></label>
              <select id="veiculoId" name="veiculoId" className="entrada-texto" defaultValue={iniciais.veiculoId ?? ""}>
                <option value="">Nenhum</option>
                {veiculos.map((v) => <option key={v.id} value={v.id}>{v.placa} · {v.modelo}</option>)}
              </select>
            </div>
          )}
        </div>
      </section>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Link href={voltar} className="botao botao-neutro">{id ? "Voltar" : "Cancelar"}</Link>
        <button className="botao botao-primario" disabled={enviando}><Save />{enviando ? "Salvando…" : id ? "Salvar alterações" : "Abrir ordem de serviço"}</button>
      </div>
    </form>
  );
}
