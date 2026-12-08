"use client";

import Link from "@/componentes/Ligacao";
import { useActionState, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { acaoCriarBasico, type Estado } from "./acoes";

type Linha = { descricao: string; unidade: string; quantidade: string; preco: string; referencia: string };
const vazia = (): Linha => ({ descricao: "", unidade: "", quantidade: "", preco: "", referencia: "" });

const numeroBr = (v: string) => {
  const t = v.trim().replace(/\s|R\$/g, "");
  if (!t) return 0;
  const n = /,/.test(t) ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t);
  return Number.isFinite(n) ? n : 0;
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type Props = { imovelId: string | null; obraId: string | null; voltar: string; bdiPadrao: string };

/** Orçamento básico: objeto e linhas com unidade, quantidade, preço e referência, numa tela só. */
export function FormBasico({ imovelId, obraId, voltar, bdiPadrao }: Props) {
  const [estado, acao, enviando] = useActionState<Estado, FormData>(acaoCriarBasico, {});
  const [linhas, setLinhas] = useState<Linha[]>([vazia(), vazia(), vazia()]);
  const [comBdi, setComBdi] = useState(false);
  const mudar = (i: number, k: keyof Linha, v: string) => setLinhas((ls) => ls.map((l, n) => (n === i ? { ...l, [k]: v } : l)));
  const total = linhas.reduce((s, l) => s + Math.round(numeroBr(l.quantidade) * numeroBr(l.preco) * 100) / 100, 0);

  return (
    <form action={acao} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16, maxWidth: 1200 }}>
      <Avisos erro={estado.erro} />
      {imovelId && <input type="hidden" name="imovelId" value={imovelId} />}
      {obraId && <input type="hidden" name="obraId" value={obraId} />}
      <input type="hidden" name="linhas" value={JSON.stringify(linhas)} />
      <input type="hidden" name="precoComBdi" value={comBdi ? "1" : "0"} />
      <section className="cartao">
        <div className="grade-form">
          <div className="campo c8">
            <label htmlFor="objeto">Objeto</label>
            <input id="objeto" name="objeto" className="entrada-texto" required maxLength={200} placeholder="Reparo do telhado do almoxarifado" />
          </div>
          <div className="campo c4">
            <label htmlFor="bdi">Os preços digitados</label>
            <select id="bdi" className="entrada-texto" value={comBdi ? "com" : "sem"} onChange={(e) => setComBdi(e.target.value === "com")}>
              <option value="sem">Não incluem BDI (aplica {bdiPadrao}%)</option>
              <option value="com">Já incluem BDI</option>
            </select>
          </div>
        </div>
      </section>
      <section className="cartao">
        <div className="tabela-caixa">
          <table className="tabela tabela-basico">
            <thead><tr><th style={{ minWidth: 240 }}>Serviço ou material</th><th style={{ width: 80 }}>Unidade</th><th style={{ width: 110 }} className="dir">Quantidade</th><th style={{ width: 130 }} className="dir">Preço unitário</th><th style={{ minWidth: 180 }}>Referência do preço</th><th className="dir" style={{ width: 120 }}>Total</th><th aria-label="Remover" style={{ width: 44 }} /></tr></thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={i}>
                  <td><input className="entrada-texto" value={l.descricao} onChange={(e) => mudar(i, "descricao", e.target.value)} aria-label={`Descrição da linha ${i + 1}`} placeholder={i === 0 ? "Telha de fibrocimento 6 mm" : ""} maxLength={1000} /></td>
                  <td><input className="entrada-texto" value={l.unidade} onChange={(e) => mudar(i, "unidade", e.target.value)} aria-label={`Unidade da linha ${i + 1}`} placeholder={i === 0 ? "m²" : ""} maxLength={20} /></td>
                  <td><input className="entrada-texto dir num" inputMode="decimal" value={l.quantidade} onChange={(e) => mudar(i, "quantidade", e.target.value)} aria-label={`Quantidade da linha ${i + 1}`} /></td>
                  <td><input className="entrada-texto dir num" inputMode="decimal" value={l.preco} onChange={(e) => mudar(i, "preco", e.target.value)} aria-label={`Preço unitário da linha ${i + 1}`} /></td>
                  <td><input className="entrada-texto" value={l.referencia} onChange={(e) => mudar(i, "referencia", e.target.value)} aria-label={`Referência do preço da linha ${i + 1}`} placeholder={i === 0 ? "SINAPI 94207 ou cotação de 05/12" : ""} maxLength={300} /></td>
                  <td className="dir num">{brl(Math.round(numeroBr(l.quantidade) * numeroBr(l.preco) * 100) / 100)}</td>
                  <td><button type="button" className="botao botao-texto" onClick={() => setLinhas((ls) => (ls.length > 1 ? ls.filter((_, n) => n !== i) : [vazia()]))} aria-label={`Remover linha ${i + 1}`}><Trash2 /></button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={5} className="dir forte">Total {comBdi ? "com BDI" : "sem BDI"}</td><td className="dir num forte">{brl(total)}</td><td /></tr></tfoot>
          </table>
        </div>
        <button type="button" className="botao botao-neutro" style={{ marginTop: 10 }} onClick={() => setLinhas((ls) => [...ls, vazia()])} disabled={linhas.length >= 200}><Plus /> Adicionar linha</button>
        <p className="dica" style={{ marginTop: 10 }}>Linhas em branco são ignoradas. Depois de criar, o orçamento abre para revisão, BDI e cronograma como qualquer outro.</p>
      </section>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <Link href={voltar} className="botao botao-neutro">Cancelar</Link>
        <button className="botao botao-primario" disabled={enviando}><Save />{enviando ? "Criando…" : "Criar orçamento"}</button>
      </div>
    </form>
  );
}
