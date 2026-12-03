"use client";

import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { acaoEnsaio } from "./acoes";
import { numeroDigitado } from "@/lib/decimal";

type Tipo = { tipo: string; unidade: string; criterio: "minimo" | "maximo" };
type Item = { id: string; numero: string; descricao: string };

const num = (v: string) => numeroDigitado(v);
/** fck escrito na descrição do item ("fck 25 MPa", "FCK=30MPA"), para sugerir o especificado. */
const fckDe = (descricao: string) => descricao.match(/fck\s*[=>≥]*\s*(\d+(?:[.,]\d+)?)\s*mpa/i)?.[1] ?? "";

/** Registro de ensaio: escolher o ensaio já preenche critério e unidade; no concreto, o fck do item vira o especificado. */
export function FormEnsaio({ obraId, tipos, itens, hoje }: { obraId: string; tipos: Tipo[]; itens: Item[]; hoje: string }) {
  const [tipo, setTipo] = useState(tipos[0].tipo);
  const [criterio, setCriterio] = useState<"minimo" | "maximo">(tipos[0].criterio);
  const [unidade, setUnidade] = useState(tipos[0].unidade);
  const [especificado, setEspecificado] = useState("");
  const [resultado, setResultado] = useState("");
  const escolherTipo = (v: string) => {
    setTipo(v);
    const t = tipos.find((x) => x.tipo === v);
    if (t) { setCriterio(t.criterio); setUnidade(t.unidade); }
  };
  const escolherItem = (id: string) => {
    const i = itens.find((x) => x.id === id);
    const fck = i && /compress/i.test(tipo) ? fckDe(i.descricao) : "";
    if (fck && !especificado) setEspecificado(fck);
  };
  const e = num(especificado), r = num(resultado);
  const avaliado = especificado.trim() !== "" && resultado.trim() !== "" && Number.isFinite(e) && Number.isFinite(r);
  const aprovado = avaliado && (criterio === "minimo" ? r >= e : r <= e);

  return (
    <FormAcao acao={acaoEnsaio.bind(null, obraId)} className="grade-form" style={{ marginTop: 10 }} limpar>
      <div className="campo c12"><label htmlFor="en-t">Ensaio</label>
        <input id="en-t" name="tipo" list="tipos-ensaio" className="entrada-texto" required value={tipo} onChange={(ev) => escolherTipo(ev.target.value)} />
        <datalist id="tipos-ensaio">{tipos.map((t) => <option key={t.tipo} value={t.tipo} />)}</datalist>
        <small className="ajuda">Escolha da lista para o sistema preencher critério e unidade, ou escreva outro ensaio.</small></div>
      <div className="campo c6"><label htmlFor="en-i">Item da planilha</label>
        <select id="en-i" name="itemServicoId" className="entrada-texto" defaultValue="" onChange={(ev) => escolherItem(ev.target.value)}><option value="">Sem item</option>
          {itens.map((i) => <option key={i.id} value={i.id}>{i.numero} {i.descricao.length > 60 ? `${i.descricao.slice(0, 59)}…` : i.descricao}</option>)}</select>
        <small className="ajuda">Ligando ao item, um ensaio reprovado trava a medição dele até a correção.</small></div>
      <div className="campo c6"><label htmlFor="en-l">Local ou lote</label><input id="en-l" name="local" className="entrada-texto" placeholder="Pilares do térreo, lote 3" /></div>
      <div className="campo c6"><label htmlFor="en-c">Data da coleta</label><input id="en-c" name="dataColeta" type="date" max={hoje} className="entrada-texto" required /></div>
      <div className="campo c6"><label htmlFor="en-r">Data do resultado</label><input id="en-r" name="dataResultado" type="date" max={hoje} className="entrada-texto" required defaultValue={hoje} /></div>
      <div className="campo c4"><label htmlFor="en-cr">Critério de aceitação</label>
        <select id="en-cr" name="criterio" className="entrada-texto" value={criterio} onChange={(ev) => setCriterio(ev.target.value as "minimo" | "maximo")}>
          <option value="minimo">Mínimo: resultado deve ser maior ou igual</option><option value="maximo">Máximo: resultado deve ser menor ou igual</option></select></div>
      <div className="campo c3"><label htmlFor="en-e">Especificado ({unidade || "un."})</label><input id="en-e" name="especificado" inputMode="decimal" className="entrada-texto num" required value={especificado} onChange={(ev) => setEspecificado(ev.target.value)} />
        <small className="ajuda">Valor do projeto ou da norma{/compress/i.test(tipo) ? ", como o fck" : ""}.</small></div>
      <div className="campo c3"><label htmlFor="en-v">Resultado ({unidade || "un."})</label><input id="en-v" name="resultado" inputMode="decimal" className="entrada-texto num" required value={resultado} onChange={(ev) => setResultado(ev.target.value)} />
        {avaliado && <small className="ajuda" style={{ color: aprovado ? "#17834a" : "#c23a3a", fontWeight: 600 }}>{aprovado ? "Aprovado" : "Reprovado: abre não conformidade ao registrar"}</small>}</div>
      <div className="campo c2"><label htmlFor="en-u">Unidade</label><input id="en-u" name="unidade" className="entrada-texto" required value={unidade} onChange={(ev) => setUnidade(ev.target.value)} /></div>
      <div className="campo c6"><label htmlFor="en-lab">Laboratório</label><input id="en-lab" name="laboratorio" className="entrada-texto" /></div>
      <div className="campo c6"><label htmlFor="en-ld">Número do laudo</label><input id="en-ld" name="laudo" className="entrada-texto" /></div>
      <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><FlaskConical /> Registrar ensaio</BotaoEnviar></div>
    </FormAcao>
  );
}
