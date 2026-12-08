"use client";

import { useState } from "react";
import { Plus, Route, Trash2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";

type Trecho = { id: string; nome: string; comprimento: number; largura: number | null };
type Estado = { erro?: string; ok?: string };
const br = (v: number | null) => (v == null ? "" : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));

/** Trechos do orçamento: informados uma vez e oferecidos em cada serviço (cada um pode mudar a largura). */
export function TrechosDoOrcamento({ acao, trechos, aberto, exemplo }: { acao: (e: Estado, f: FormData) => Promise<Estado>; trechos: Trecho[]; aberto: boolean; exemplo: string }) {
  const [linhas, setLinhas] = useState(() => (trechos.length ? trechos : [{ id: "", nome: "", comprimento: null as unknown as number, largura: null }])
    .map((t) => ({ id: t.id, nome: t.nome, comprimento: br(t.comprimento), largura: br(t.largura) })));
  const resumo = trechos.length
    ? `${trechos.length} ${trechos.length === 1 ? "trecho" : "trechos"} · ${br(trechos.reduce((s, t) => s + t.comprimento, 0))} m`
    : "Nenhum trecho ainda";
  return (
    <details className="cartao trechos-caixa" open={aberto || !trechos.length}>
      <summary>
        <span className="passo-icone"><Route /></span>
        <span><b>Trechos</b><small>{resumo}</small></span>
      </summary>
      <FormAcao acao={acao}>
        <p className="cartao-sub">Cadastre cada trecho com o nome, o comprimento e a largura. Eles aparecem em todos os serviços, e cada serviço mostra a conta de cada trecho. Exemplo: {exemplo}.</p>
        <table className="tabela tabela-compacta">
          <thead><tr><th>Nome do trecho</th><th className="num">Comprimento (m)</th><th className="num">Largura (m)</th><th aria-label="Retirar" /></tr></thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i}>
                <td><input type="hidden" name="trecho_id" value={l.id} /><input name="trecho_nome" className="entrada-texto" value={l.nome} maxLength={80} placeholder="Rua das Flores, do nº 10 ao 200" aria-label="Nome do trecho"
                  onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} /></td>
                <td><input name="trecho_comprimento" className="entrada-texto num" inputMode="decimal" value={l.comprimento} aria-label="Comprimento"
                  onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, comprimento: e.target.value } : x)))} /></td>
                <td><input name="trecho_largura" className="entrada-texto num" inputMode="decimal" value={l.largura} aria-label="Largura"
                  onChange={(e) => setLinhas(linhas.map((x, j) => (j === i ? { ...x, largura: e.target.value } : x)))} /></td>
                <td>{linhas.length > 1 && <button type="button" className="botao botao-texto botao-pequeno" aria-label="Retirar trecho" onClick={() => setLinhas(linhas.filter((_, j) => j !== i))}><Trash2 /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="nav-passos">
          <button type="button" className="botao botao-texto botao-pequeno" onClick={() => setLinhas([...linhas, { id: "", nome: "", comprimento: "", largura: linhas[linhas.length - 1]?.largura ?? "" }])}><Plus /> Outro trecho</button>
          <BotaoEnviar enviando="Salvando…">Salvar trechos</BotaoEnviar>
        </div>
      </FormAcao>
    </details>
  );
}
