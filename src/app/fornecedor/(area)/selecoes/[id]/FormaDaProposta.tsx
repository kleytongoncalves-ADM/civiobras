"use client";

import { useState } from "react";

type Item = { id: string; numero: string; descricao: string; quantidade: string; referencia: string; preco: string };

/** A empresa escolhe entre um desconto único sobre o orçamento e o preço de cada item. */
export function FormaDaProposta({ inicial, desconto, etapas, permiteBranco }: {
  inicial: "desconto" | "itens"; desconto: string; etapas: { nome: string; itens: Item[] }[]; permiteBranco: boolean;
}) {
  const [forma, setForma] = useState(inicial);
  return (
    <>
      <fieldset className="opcoes-forma" style={{ marginTop: 12 }}>
        <legend>Como informar o preço</legend>
        <label><input type="radio" name="forma" value="desconto" checked={forma === "desconto"} onChange={() => setForma("desconto")} /> Desconto único sobre o orçamento de referência</label>
        <label><input type="radio" name="forma" value="itens" checked={forma === "itens"} onChange={() => setForma("itens")} /> Preço unitário de cada item</label>
      </fieldset>
      {forma === "desconto" ? (
        <div className="grade-form" style={{ marginTop: 12 }}>
          <div className="campo c4"><label htmlFor="desconto">Desconto (%)</label>
            <input id="desconto" name="desconto" className="entrada-texto num" inputMode="decimal" defaultValue={desconto} placeholder="0,00" required />
            <small className="ajuda">O mesmo percentual vale para todos os itens.</small></div>
        </div>
      ) : (
        <div className="rolagem-x" tabIndex={0} style={{ marginTop: 12 }}>
          <table className="tabela tabela-compacta">
            <thead><tr><th>Item</th><th>Serviço</th><th className="dir">Quantidade</th><th className="dir">Preço de referência</th><th className="dir">Seu preço unitário</th></tr></thead>
            {etapas.map((e) => (
              <tbody key={e.nome}>
                <tr className="linha-grupo"><td colSpan={5}><b>{e.nome}</b></td></tr>
                {e.itens.map((i) => (
                  <tr key={i.id}>
                    <td className="num">{i.numero}</td>
                    <td>{i.descricao}</td>
                    <td className="dir num sem-quebra">{i.quantidade}</td>
                    <td className="dir num sem-quebra">{i.referencia}</td>
                    <td className="dir"><input name={`p_${i.id}`} className="entrada-texto num" inputMode="decimal" defaultValue={i.preco} aria-label={`Preço do item ${i.numero}`}
                      style={{ maxWidth: 140, marginLeft: "auto" }} required={!permiteBranco} placeholder={permiteBranco ? "não cotar" : ""} /></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </>
  );
}
