"use client";

import { startTransition, useActionState, useMemo, useRef, useState } from "react";
import { Lock, Save } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { texto } from "@/lib/decimal";
import {
  bdiPadrao, calcularBdi, FAIXAS_TCU, origemBdi, PARCELAS_BDI, ROTULO_PARCELA, ROTULO_TIPO_BDI, TIPOS_OBRA_BDI,
  type Bdi, type EncargosDaBase, type TipoObraBdi,
} from "@/servicos/calculo";
import type { Estado } from "../../acoes";

type Valores = {
  nome: string; arredondamento: "arredondar" | "truncar"; tipoObraBdi: TipoObraBdi; bdiObra: Bdi; bdiFornecimento: Bdi;
  responsavelTecnico: string; registroProfissional: string; art: string;
};
type Base = { desonerado: boolean; ano: number; encargos: EncargosDaBase; rotulo: string };

const pct = (v: string) => `${Number(v).toFixed(2).replace(".", ",")}%`;
const iguais = (a: Bdi, b: Bdi) => PARCELAS_BDI.every((p) => Number(a[p]) === Number(b[p]));

function Parcelas({ titulo, tipo, base }: { titulo: string; tipo: TipoObraBdi; base: Base }) {
  const valores = useMemo(() => bdiPadrao(tipo, base.desonerado, base.ano), [tipo, base.desonerado, base.ano]);
  const origem = useMemo(() => origemBdi(tipo, base.desonerado, base.ano), [tipo, base.desonerado, base.ano]);
  const bdi = calcularBdi(valores);
  const faixa = FAIXAS_TCU[tipo].bdi;
  return (
    <section className="cartao">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
        <h3 className="cartao-titulo">{titulo}</h3>
        <span className="numero-bdi num">{pct(texto(bdi))}</span>
      </div>
      <p className="cartao-sub" style={{ marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}><Lock size={13} /> Definido pela tabela de referência. Não pode ser editado.</p>
      <table className="tabela tabela-compacta">
        <thead><tr><th>Parcela</th><th className="dir">%</th><th>Origem</th></tr></thead>
        <tbody>
          {PARCELAS_BDI.map((p) => (
            <tr key={p}>
              <td>{ROTULO_PARCELA[p]}</td>
              <td className="dir num">{pct(valores[p])}</td>
              <td className="cartao-sub">{origem[p]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cartao-sub" style={{ marginTop: 12 }}>
        Fórmula do Acórdão TCU 2.622/2013: [(1+AC+S+G+R)(1+DF)(1+L)/(1−tributos)] − 1.
        {faixa && <> Faixa de referência do TCU para {ROTULO_TIPO_BDI[tipo].toLowerCase()}, sem CPRB: {pct(faixa[0])} a {pct(faixa[2])}.</>}
      </p>
    </section>
  );
}

export function FormDados({ acao, iniciais, editavel, base }: { acao: (s: Estado, f: FormData) => Promise<Estado>; iniciais: Valores; editavel: boolean; base: Base }) {
  const [estado, enviar, enviando] = useActionState<Estado, FormData>(acao, {});
  const [tipo, setTipo] = useState<TipoObraBdi>(iniciais.tipoObraBdi);
  const form = useRef<HTMLFormElement>(null);
  // Orçamentos antigos podem ter BDI digitado à mão: ao salvar, passam a seguir a tabela.
  const divergente = editavel && tipo === iniciais.tipoObraBdi && (
    !iguais(iniciais.bdiObra, bdiPadrao(tipo, base.desonerado, base.ano)) ||
    !iguais(iniciais.bdiFornecimento, bdiPadrao("fornecimento", base.desonerado, base.ano)));
  const c = (nome: keyof Valores, rotulo: string, cls: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className={`campo ${cls}`}>
      <label htmlFor={nome}>{rotulo}</label>
      <input id={nome} name={nome} className="entrada-texto" defaultValue={iniciais[nome] as string} disabled={!editavel} {...extra} />
    </div>
  );
  const fixo = (rotulo: string, valor: string, origem: string) => (
    <div className="campo c3">
      <label style={{ display: "flex", alignItems: "center", gap: 6 }}>{rotulo} <Lock size={12} /></label>
      <div className="entrada-texto num" aria-readonly="true" style={{ background: "var(--chip)" }}>{valor}</div>
      <span className="dica">{origem}</span>
    </div>
  );
  const enc = base.encargos;
  return (
    // Envio manual: o formulário não volta aos valores iniciais depois de salvar.
    <form ref={form} className="grade" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => enviar(f)); }}>
      <Avisos erro={estado.erro} ok={estado.ok} />
      {divergente && <div className="aviso" role="status">Este orçamento tem BDI diferente da tabela. Ao salvar, ele passa a usar os valores abaixo e os preços dos itens são recalculados.</div>}
      <section className="cartao">
        <h3 className="cartao-titulo" style={{ marginBottom: 14 }}>Dados gerais</h3>
        <div className="grade-form">
          {c("nome", "Nome do orçamento", "c6", { required: true })}
          <div className="campo c3">
            <label htmlFor="arredondamento">Casas decimais</label>
            <select id="arredondamento" name="arredondamento" className="entrada-texto" defaultValue={iniciais.arredondamento} disabled={!editavel}>
              <option value="arredondar">Arredondar em 2 casas</option><option value="truncar">Truncar em 2 casas</option>
            </select>
          </div>
          <div className="campo c3">
            <label htmlFor="tipoObraBdi">Tipo de obra (BDI)</label>
            <select id="tipoObraBdi" name="tipoObraBdi" className="entrada-texto" value={tipo} disabled={!editavel || enviando}
              onChange={(e) => { setTipo(e.target.value as TipoObraBdi); setTimeout(() => form.current?.requestSubmit(), 0); }}>
              {TIPOS_OBRA_BDI.filter((t) => t !== "fornecimento").map((t) => <option key={t} value={t}>{ROTULO_TIPO_BDI[t]}</option>)}
            </select>
            <span className="dica">Ao trocar, o BDI e os preços dos itens são atualizados.</span>
          </div>
          {c("responsavelTecnico", "Responsável técnico", "c6")}
          {c("registroProfissional", "CREA ou CAU", "c3")}
          {c("art", "ART ou RRT", "c3")}
          {enc ? (
            <>
              {fixo("Encargos sociais, horista", pct(enc.horista), enc.origem)}
              {fixo("Encargos sociais, mensalista", pct(enc.mensalista), enc.origem)}
            </>
          ) : (
            <>
              {fixo("Encargos sociais, horista", "Conforme a base", `Já incluídos nos preços de mão de obra de ${base.rotulo}`)}
              {fixo("Encargos sociais, mensalista", "Conforme a base", `Já incluídos nos preços de mão de obra de ${base.rotulo}`)}
            </>
          )}
        </div>
        {enc && <p className="cartao-sub" style={{ marginTop: 10 }}>Os preços de mão de obra do SINAPI já incluem estes encargos. Eles aparecem aqui só para conferência.</p>}
      </section>
      <div className="grade duas-colunas" style={{ gridTemplateColumns: "1fr 1fr", alignItems: "start" }}>
        <Parcelas titulo="BDI da obra" tipo={tipo} base={base} />
        <Parcelas titulo="BDI de fornecimento de materiais e equipamentos" tipo="fornecimento" base={base} />
      </div>
      {editavel && <button className="botao botao-primario" disabled={enviando} style={{ justifySelf: "start" }}><Save />{enviando ? "Salvando…" : "Salvar"}</button>}
    </form>
  );
}
