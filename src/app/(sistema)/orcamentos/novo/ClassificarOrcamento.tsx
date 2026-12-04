"use client";

import { useState } from "react";

type Opcao = { id: string; nome: string };
export function ClassificarOrcamento({ categorias, tipos }: { categorias: Opcao[]; tipos: (Opcao & { categoria: string })[] }) {
  const [categoria, setCategoria] = useState("");
  const [tipo, setTipo] = useState("");
  return <>
    <div className="campo c6">
      <label htmlFor="categoriaOrcamento">Categoria da obra</label>
      <select id="categoriaOrcamento" className="entrada-texto" value={categoria} onChange={(e) => { setCategoria(e.target.value); setTipo(""); }}>
        <option value="">Sem categoria definida</option>
        {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
    </div>
    <div className="campo c6">
      <label htmlFor="tipoConstrucao">Tipo de obra</label>
      <select id="tipoConstrucao" name="tipoConstrucao" className="entrada-texto" disabled={!categoria} required={!!categoria} value={tipo} onChange={(e) => setTipo(e.target.value)}>
        <option value="">{categoria ? "Escolha o tipo" : "Escolha a categoria primeiro"}</option>
        {tipos.filter((t) => t.categoria === categoria).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
      </select>
      <small className="ajuda">Organiza os assuntos sugeridos e ajuda a definir o BDI inicial.</small>
    </div>
  </>;
}
