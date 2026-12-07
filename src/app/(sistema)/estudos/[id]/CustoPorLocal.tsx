"use client";

import { X } from "lucide-react";
import { moeda, unidadeMedida } from "@/lib/formato";
import type { CartaoDeCusto, CustosDoEstudo } from "@/servicos/planta/custo-por-local";
import { n2 } from "@/servicos/planta/quantitativos";

/** Cartão do elemento clicado na vista 3D: cada serviço com quantidade, valor unitário e total. */
export function CartaoDoElemento({ cartao, nome, rotuloRef, aoFechar }: {
  cartao: CartaoDeCusto | null; nome: string; rotuloRef: (codigo: string) => string; aoFechar: () => void;
}) {
  const local = cartao ? [cartao.pavimento, cartao.comodo].filter(Boolean).join(" · ") : "";
  return (
    <aside className="mc-cartao-custo" aria-label={`Custo de ${cartao?.nome ?? nome}`} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <header>
        <div><b>{cartao?.nome ?? nome}</b>{local && <small>{local}</small>}</div>
        <button type="button" className="mc-icone pequeno" onClick={aoFechar} aria-label="Fechar o cartão" title="Fechar"><X /></button>
      </header>
      {!cartao ? <p className="mc-cartao-vazio">Nenhum serviço a executar neste elemento.</p> : (
        <>
          <table>
            <thead><tr><th>Serviço</th><th className="dir">Quantidade</th><th className="dir">Unitário</th><th className="dir">Total</th></tr></thead>
            <tbody>
              {cartao.servicos.map((s) => (
                <tr key={s.chave}>
                  <td>{s.nome}{s.codigo && <small> {rotuloRef(s.codigo)}</small>}</td>
                  <td className="dir num" data-unitario={s.unitario != null ? moeda(s.unitario) : undefined}>{n2(s.quantidade)} {unidadeMedida(s.unidade)}</td>
                  <td className="dir num">{s.unitario != null ? moeda(s.unitario) : "—"}</td>
                  <td className="dir num">{s.total != null ? moeda(s.total) : <span className="mc-precificar">Sem preço</span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={3}>Total do elemento</td><td className="dir num">{moeda(cartao.total)}</td></tr></tfoot>
          </table>
          <p className="mc-cartao-vazio">Parte deste elemento no total do orçamento do estudo.</p>
          {cartao.semPreco > 0 && <p className="mc-cartao-vazio">{cartao.semPreco === 1 ? "1 serviço sem preço fica" : `${cartao.semPreco} serviços sem preço ficam`} fora do total.</p>}
        </>
      )}
    </aside>
  );
}

/** Resumo do orçamento do estudo por pavimento e, dentro de cada um, por cômodo. */
export function ResumoPorLocal({ custos, destacados, aoDestacar }: {
  custos: CustosDoEstudo; destacados: Set<string>; aoDestacar: (ids: string[]) => void;
}) {
  if (!custos.pavimentos.length) return null;
  const maior = Math.max(1, ...custos.pavimentos.map((p) => p.total));
  const ativo = (ids: string[]) => ids.length > 0 && ids.every((id) => destacados.has(id));
  return (
    <div className="mc-grafico mc-por-local" aria-label="Custo por pavimento e cômodo">
      <div className="mc-grafico-topo"><span>Custo por pavimento e cômodo</span><b className="num">{moeda(custos.total)}</b></div>
      {custos.pavimentos.map((p) => (
        <details key={p.id ?? "avulsos"} className="mc-local" open={custos.pavimentos.length === 1}>
          <summary>
            <span className="mc-barra-rotulo"><span>{p.nome}</span><span className="num">{moeda(p.total)}{custos.total > 0 ? ` · ${Math.round((p.total / custos.total) * 100)}%` : ""}</span></span>
            <span className="mc-barra-trilho"><i style={{ width: `${Math.max(2, (p.total / maior) * 100)}%` }} /></span>
          </summary>
          {p.comodos.length === 0 ? <p className="mc-local-nota">Quantidades digitadas, sem elemento no desenho.</p> : (
            <ul>
              {p.comodos.map((c) => (
                <li key={c.id ?? "fora"}>
                  <button type="button" className={ativo(c.elementos) ? "ativo" : ""} onClick={() => aoDestacar(ativo(c.elementos) ? [] : c.elementos)} title="Mostrar na planta">
                    <span>{c.nome}</span><span className="num">{moeda(c.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </details>
      ))}
      <small className="mc-gantt-nota">A soma dos cômodos fecha com o pavimento, e a dos pavimentos com o total do orçamento. Clique num cômodo para ver as peças na planta.</small>
    </div>
  );
}
