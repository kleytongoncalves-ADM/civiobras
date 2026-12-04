"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowRight, Check } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import {
  CATEGORIAS_OBRA, ROTULO_INICIO, TIPOS_OBRA, liberado, tiposDaCategoria, tipoObra, type Inicio,
} from "@/servicos/planta/tipos-obra";
import type { AreaReferencia } from "@/servicos/planta/quantitativos";
import { acaoCriarEstudo } from "./acoes";

const MapaRua = dynamic(() => import("./MapaRua").then((m) => m.MapaRua), { ssr: false, loading: () => <div className="nv-mapa carregando">Carregando o mapa…</div> });

type Props = {
  tabelas: { id: string; rotulo: string }[];
  estudos: { id: string; nome: string; tipo: string }[];
  obra?: { id: string; codigo: string; nome: string; tipo: string } | null;
};

/** Tipo de obra sugerido a partir do cadastro da obra (quando o estudo nasce de uma obra). */
const DO_CADASTRO: Record<string, string> = { edificacao: "casa", reforma: "reforma-geral", pavimentacao: "pavimentacao", saneamento: "drenagem-viaria", urbanizacao: "praca", outro: "area-externa" };

/** Novo estudo: Categoria → Tipo de obra → Forma de começar → Modo construção. */
export function NovoEstudo({ tabelas, estudos, obra }: Props) {
  const inicial = tipoObra(obra ? DO_CADASTRO[obra.tipo] : "casa")!;
  const [categoria, setCategoria] = useState(inicial.categoria);
  const [tipo, setTipo] = useState(inicial.id);
  const t = tipoObra(tipo)!;
  const [inicio, setInicio] = useState<Inicio>(t.inicios[0]);
  const [referencia, setReferencia] = useState<AreaReferencia | null>(null);
  const tipos = useMemo(() => tiposDaCategoria(categoria), [categoria]);

  const escolherCategoria = (c: string) => {
    setCategoria(c);
    const primeiro = tiposDaCategoria(c).find(liberado);
    if (primeiro) { setTipo(primeiro.id); setInicio(primeiro.inicios[0]); setReferencia(null); }
  };
  const escolherTipo = (id: string) => {
    const n = tipoObra(id)!;
    setTipo(id);
    if (!n.inicios.includes(inicio)) setInicio(n.inicios[0]);
    setReferencia(null);
  };
  const medidas = inicio === "terreno" || inicio === "pdf" ? { l: "Largura do lote (m)", p: "Profundidade do lote (m)", dl: "12,5", dp: "25" }
    : inicio === "ambiente" ? { l: "Largura do ambiente (m)", p: "Comprimento do ambiente (m)", dl: "2,4", dp: "3" }
    : { l: "Largura da área (m)", p: "Profundidade da área (m)", dl: "40", dp: "60" };
  const salvas = estudos;
  const podeAbrir = inicio !== "mapa" || !!referencia;

  return (
    <FormAcao acao={acaoCriarEstudo} className="cartao nv">
      <h2 className="cartao-titulo">{obra ? `Montar planta de ${obra.codigo}` : "Novo estudo no modo construção"}</h2>
      <p className="cartao-sub">{obra ? "A planta fica ligada a esta obra." : "Não precisa de obra cadastrada. A obra e o orçamento só são criados quando você pedir."}</p>

      <ol className="nv-passos">
        <li>
          <h3><span>1</span> Categoria</h3>
          <div className="nv-categorias" role="radiogroup" aria-label="Categoria">
            {CATEGORIAS_OBRA.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={c.id === categoria} className={`nv-categoria ${c.id === categoria ? "ativo" : ""}`} onClick={() => escolherCategoria(c.id)}>
                <span className="nv-foto" style={{ backgroundImage: `url(/fotos/obra/p/${c.foto}.webp)` }} />
                <b>{c.nome}</b>
              </button>
            ))}
          </div>
        </li>
        <li>
          <h3><span>2</span> Tipo de obra</h3>
          <div className="nv-tipos" role="radiogroup" aria-label="Tipo de obra">
            {tipos.map((x) => {
              const ok = liberado(x);
              return (
                <label key={x.id} className={`nv-tipo ${x.id === tipo ? "ativo" : ""} ${ok ? "" : "preparo"}`}>
                  <input type="radio" name="tipoObra" value={x.id} checked={x.id === tipo} disabled={!ok} onChange={() => escolherTipo(x.id)} />
                  <span><b>{x.nome}</b><small>{ok ? x.resumo : "Catálogo próprio em preparação."}</small></span>
                </label>
              );
            })}
          </div>
        </li>
        <li>
          <h3><span>3</span> Forma de começar</h3>
          <div className="nv-inicios" role="radiogroup" aria-label="Forma de começar">
            {t.inicios.map((i) => (
              <label key={i} className={`nv-inicio ${i === inicio ? "ativo" : ""}`}>
                <input type="radio" name="inicio" value={i} checked={i === inicio} onChange={() => { setInicio(i); setReferencia(null); }} />
                <span><b>{ROTULO_INICIO[i].nome}</b><small>{ROTULO_INICIO[i].texto}</small></span>
              </label>
            ))}
          </div>

          {inicio === "mapa" && <MapaRua aoImportar={setReferencia} importada={referencia} />}
          {inicio === "mapa" && referencia && (
            <p className="nv-resumo-rua"><Check aria-hidden="true" /> {referencia.ruas.length} trecho{referencia.ruas.length > 1 ? "s" : ""} de rua na área. A planta abre com a área como base de trabalho, sem orçamento.</p>
          )}

          <div className="grade-form" style={{ marginTop: 12 }}>
            <div className="campo c12">
              <label htmlFor="nome">Nome do estudo</label>
              <input id="nome" name="nome" className="entrada-texto" required defaultValue={obra ? obra.nome : ""} placeholder={t.categoria === "vias" ? "Ex.: Recapeamento da Rua das Flores" : "Ex.: Casa térrea, lote 12"} />
            </div>
            {inicio === "salva" ? (
              <div className="campo c8">
                <label htmlFor="origemId">Planta salva</label>
                <select id="origemId" name="origemId" className="entrada-texto" required defaultValue="">
                  <option value="" disabled>Escolha um estudo</option>
                  {salvas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
                <small className="ajuda">O estudo de origem continua como está; a cópia abre com o tipo escolhido.</small>
              </div>
            ) : inicio !== "mapa" && (<>
              <div className="campo c4">
                <label htmlFor="largura">{medidas.l}</label>
                <input id="largura" name="largura" className="entrada-texto" inputMode="decimal" required defaultValue={medidas.dl} key={`l-${inicio}`} />
              </div>
              <div className="campo c4">
                <label htmlFor="profundidade">{medidas.p}</label>
                <input id="profundidade" name="profundidade" className="entrada-texto" inputMode="decimal" required defaultValue={medidas.dp} key={`p-${inicio}`} />
              </div>
            </>)}
            <div className="campo c4">
              <label htmlFor="tabelaId">Base de preços</label>
              <select id="tabelaId" name="tabelaId" className="entrada-texto" required defaultValue={tabelas[0]?.id}>
                {tabelas.map((x) => <option key={x.id} value={x.id}>{x.rotulo}</option>)}
              </select>
            </div>
          </div>
        </li>
      </ol>
      <input type="hidden" name="tipo" value={t.familia} />
      {inicio === "salva" && <><input type="hidden" name="largura" value="20" /><input type="hidden" name="profundidade" value="20" /></>}
      {inicio === "mapa" && <><input type="hidden" name="largura" value="20" /><input type="hidden" name="profundidade" value="20" /></>}
      {referencia && <input type="hidden" name="referencia" value={JSON.stringify(referencia)} />}
      {obra && <input type="hidden" name="obraId" value={obra.id} />}
      <div className="nav-passos" style={{ marginTop: 16 }}>
        <span className="nv-escolha">{CATEGORIAS_OBRA.find((c) => c.id === categoria)?.nome} → {t.nome} → {ROTULO_INICIO[inicio].nome}</span>
        <BotaoEnviar enviando="Abrindo…" desativado={!podeAbrir}>Abrir no modo construção <ArrowRight /></BotaoEnviar>
      </div>
      <p className="nv-total-tipos">{TIPOS_OBRA.filter(liberado).length} tipos de obra com catálogo próprio.</p>
    </FormAcao>
  );
}
