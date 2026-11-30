"use client";

import { useState } from "react";
import { HardHat, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { acaoEpi, acaoOcorrencia } from "./acoes";

export type PessoaDaObra = { nome: string; funcao: string | null; empresa: string | null };
type Tipo = { valor: string; rotulo: string };

const somar = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10);

/** Campos do trabalhador: escolher da equipe alocada já traz função e empresa. Nome fora da lista também vale. */
function Trabalhador({ pessoas, prefixo, rotulo, nome, obrigatorio, comFuncao }: { pessoas: PessoaDaObra[]; prefixo: string; rotulo: string; nome: string; obrigatorio?: boolean; comFuncao?: boolean }) {
  const [funcao, setFuncao] = useState("");
  const [empresa, setEmpresa] = useState("");
  const escolher = (v: string) => {
    const p = pessoas.find((x) => x.nome.toLowerCase() === v.trim().toLowerCase());
    if (p) { setFuncao(p.funcao ?? ""); setEmpresa(p.empresa ?? ""); }
  };
  return (
    <>
      <div className={`campo ${comFuncao ? "c4" : "c4"}`}><label htmlFor={`${prefixo}-t`}>{rotulo}</label>
        <input id={`${prefixo}-t`} name={nome} list={`${prefixo}-pessoas`} className="entrada-texto" required={obrigatorio} onChange={(e) => escolher(e.target.value)} autoComplete="off" />
        <datalist id={`${prefixo}-pessoas`}>{pessoas.map((p) => <option key={p.nome} value={p.nome}>{[p.funcao, p.empresa].filter(Boolean).join(" · ")}</option>)}</datalist>
        {pessoas.length > 0 && <small className="ajuda">Comece a digitar para escolher da equipe da obra.</small>}</div>
      {comFuncao && <div className="campo c4"><label htmlFor={`${prefixo}-f`}>Função</label><input id={`${prefixo}-f`} name="funcao" className="entrada-texto" value={funcao} onChange={(e) => setFuncao(e.target.value)} /></div>}
      <div className="campo c4"><label htmlFor={`${prefixo}-e`}>Empresa</label><input id={`${prefixo}-e`} name="empresa" className="entrada-texto" value={empresa} onChange={(e) => setEmpresa(e.target.value)} /></div>
    </>
  );
}

/** Ocorrência de segurança: os campos mudam com o tipo (acidente pede afastamento e CAT; quase acidente, não). */
export function FormOcorrencia({ obraId, tipos, pessoas, hoje, podeParalisar }: { obraId: string; tipos: Tipo[]; pessoas: PessoaDaObra[]; hoje: string; podeParalisar: boolean }) {
  const [tipo, setTipo] = useState("quase_acidente");
  const [paralisa, setParalisa] = useState(false);
  const acidente = tipo.startsWith("acidente");
  return (
    <FormAcao acao={acaoOcorrencia.bind(null, obraId)} className="grade-form" style={{ marginTop: 10 }}>
      <div className="campo c4"><label htmlFor="os-t">Tipo</label>
        <select id="os-t" name="tipo" className="entrada-texto" value={tipo} onChange={(e) => setTipo(e.target.value)}>{tipos.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}</select>
        <small className="ajuda">{acidente ? "Acidente: informe o trabalhador e, se houver, a CAT." : tipo === "risco_grave" ? "Situação que pode causar acidente grave a qualquer momento." : "Quase acidente: ninguém se feriu, mas poderia."}</small></div>
      <div className="campo c3"><label htmlFor="os-d">Data</label><input id="os-d" name="data" type="date" max={hoje} defaultValue={hoje} className="entrada-texto" required /></div>
      <div className="campo c2"><label htmlFor="os-h">Hora</label><input id="os-h" name="hora" type="time" className="entrada-texto" /></div>
      <div className="campo c3"><label htmlFor="os-l">Local</label><input id="os-l" name="local" className="entrada-texto" placeholder="Bloco, pavimento, frente" /></div>
      <div className="campo c12"><label htmlFor="os-ds">O que aconteceu</label><textarea id="os-ds" name="descricao" className="entrada-texto" rows={3} required /></div>
      <Trabalhador pessoas={pessoas} prefixo="os" rotulo={acidente ? "Trabalhador acidentado" : "Trabalhador envolvido (se houver)"} nome="envolvido" obrigatorio={acidente} />
      {acidente && <>
        {tipo === "acidente_com_afastamento" && <div className="campo c2"><label htmlFor="os-af">Dias de afastamento</label><input id="os-af" name="diasAfastamento" type="number" min={0} className="entrada-texto num" required /></div>}
        <div className="campo c2"><label htmlFor="os-cat">Nº da CAT</label><input id="os-cat" name="cat" className="entrada-texto" />
          <small className="ajuda">Comunicação de Acidente de Trabalho, emitida pela empresa.</small></div>
      </>}
      <div className="campo c12"><label htmlFor="os-a">Ação corretiva</label><input id="os-a" name="acaoCorretiva" className="entrada-texto" required placeholder="O que será feito para não acontecer de novo" /></div>
      <div className="campo c6"><label htmlFor="os-r">Responsável pela ação</label><input id="os-r" name="responsavel" className="entrada-texto" required /></div>
      <div className="campo c3"><label htmlFor="os-p">Prazo da ação</label><input id="os-p" name="prazo" type="date" defaultValue={somar(hoje, 3)} className="entrada-texto" required /></div>
      {podeParalisar && <>
        <div className="campo c3" style={{ justifyContent: "flex-end" }}><label className="opcao-check"><input type="checkbox" name="paralisacao" value="sim" checked={paralisa} onChange={(e) => setParalisa(e.target.checked)} /> Paralisar a frente</label></div>
        {paralisa && <div className="campo c3"><label htmlFor="os-hp">Horas paradas</label><input id="os-hp" name="horasParalisadas" inputMode="decimal" className="entrada-texto num" required /><small className="ajuda">Até 24 h. Entra no relatório de paradas.</small></div>}
      </>}
      <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><Plus /> Registrar ocorrência</BotaoEnviar></div>
    </FormAcao>
  );
}

/** Entrega de EPI com o trabalhador escolhido da equipe. */
export function FormEpi({ obraId, epis, pessoas, hoje }: { obraId: string; epis: string[]; pessoas: PessoaDaObra[]; hoje: string }) {
  return (
    <FormAcao acao={acaoEpi.bind(null, obraId)} className="grade-form form-diario" limpar>
      <Trabalhador pessoas={pessoas} prefixo="ep" rotulo="Trabalhador" nome="trabalhador" obrigatorio comFuncao />
      <div className="campo c12"><span className="rotulo-campo">EPI entregue</span>
        <div className="opcoes-epi">{epis.map((e) => <label key={e} className="opcao-check"><input type="checkbox" name="epi" value={e} /> {e}</label>)}</div></div>
      <div className="campo c4"><label htmlFor="ep-d">Data</label><input id="ep-d" name="data" type="date" max={hoje} defaultValue={hoje} className="entrada-texto" required /></div>
      <div className="campo c8"><label htmlFor="ep-ca">CA</label><input id="ep-ca" name="ca" className="entrada-texto" />
        <small className="ajuda">Certificado de Aprovação: número gravado no EPI. Confira se está válido.</small></div>
      <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Registrando…"><HardHat /> Registrar entrega</BotaoEnviar></div>
    </FormAcao>
  );
}
