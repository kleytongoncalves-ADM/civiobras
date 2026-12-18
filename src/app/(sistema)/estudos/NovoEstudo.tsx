"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { ArrowRight, Check } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import {
  CATEGORIAS_OBRA, ROTULO_INICIO, liberado, tiposDaCategoria, tipoObra, type Inicio,
} from "@/servicos/planta/tipos-obra";
import { FOTO_TIPO_OBRA, fotoDaCategoria } from "@/servicos/planta/imagens-catalogo";
import type { AreaReferencia } from "@/servicos/planta/quantitativos";
import { acaoCriarEstudo } from "./acoes";

const MapaRua = dynamic(() => import("./MapaRua").then((m) => m.MapaRua), { ssr: false, loading: () => <div className="nv-mapa carregando">Carregando o mapa…</div> });

type Props = {
  tabelas: { id: string; rotulo: string }[];
  estudos: { id: string; nome: string; tipo: string }[];
  obra?: { id: string; codigo: string; nome: string; tipo: string } | null;
  /** Tipo de obra já escolhido (vindo do novo orçamento). */
  tipoInicial?: string;
  tabelaInicial?: string;
};

/** Tipo de obra sugerido a partir do cadastro da obra (quando o estudo nasce de uma obra). */
const DO_CADASTRO: Record<string, string> = { edificacao: "casa", reforma: "reforma-geral", pavimentacao: "pavimentacao", saneamento: "drenagem-viaria", urbanizacao: "praca", outro: "area-externa" };

/** Novo estudo: Categoria → Tipo de obra → Forma de começar → Modo construção. */
export function NovoEstudo({ tabelas, estudos, obra, tipoInicial, tabelaInicial }: Props) {
  const pedido = tipoObra(tipoInicial);
  const doPedido = pedido ? (liberado(pedido) ? pedido : tiposDaCategoria(pedido.categoria).find(liberado)) : undefined;
  const inicial = doPedido ?? tipoObra(obra ? DO_CADASTRO[obra.tipo] ?? "casa" : "casa")!;
  const [categoria, setCategoria] = useState(inicial.categoria);
  const [tipo, setTipo] = useState(inicial.id);
  const t = tipoObra(tipo);
  const [inicio, setInicio] = useState<Inicio>(inicial.inicios[0]);
  const [referencia, setReferencia] = useState<AreaReferencia | null>(null);
  // "todas": a base mais recente, completada pelas outras fontes e competências quando falta preço; ou uma base só.
  const [baseEscolha, setBaseEscolha] = useState(tabelaInicial ?? "todas");
  const tipos = useMemo(() => tiposDaCategoria(categoria), [categoria]);

  const escolherCategoria = (c: string) => {
    if (c === categoria) return;
    setCategoria(c);
    const primeiro = tiposDaCategoria(c).find(liberado);
    setTipo(primeiro?.id ?? "");
    if (primeiro) setInicio(primeiro.inicios[0]);
    setReferencia(null);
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
  const quantidadeDeTrechos = referencia?.ruas.filter((r) => r.selecionada).length ?? 0;
  const iniciosDisponiveis = t?.inicios.filter((i) => i !== "salva" || salvas.length > 0) ?? [];
  const podeAbrir = !!t && iniciosDisponiveis.includes(inicio) && (inicio !== "mapa" || quantidadeDeTrechos > 0);

  return (
    <FormAcao acao={acaoCriarEstudo} className="cartao nv">
      <h2 className="cartao-titulo">{obra ? `Montar planta de ${obra.codigo}` : "Novo estudo no modo construção"}</h2>
      <p className="cartao-sub">{obra ? "A planta fica ligada a esta obra." : "Não precisa de obra cadastrada. A obra e o orçamento só são criados quando você pedir."}</p>

      <ol className="nv-passos">
        <li>
          <h3><span>1</span> Categoria</h3>
          <div className="nv-categorias" role="radiogroup" aria-label="Categoria">
            {CATEGORIAS_OBRA.map((c) => (
              <label key={c.id} className={`nv-categoria ${c.id === categoria ? "ativo" : ""}`}>
                <input type="radio" name="categoria" value={c.id} checked={c.id === categoria} onChange={() => escolherCategoria(c.id)} />
                <Image className="nv-foto" src={fotoDaCategoria(c.id)} alt="" width={480} height={360} unoptimized />
                <b>{c.nome}</b>
              </label>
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
                  <Image className="nv-tipo-foto" src={FOTO_TIPO_OBRA[x.id]} alt="" width={80} height={64} unoptimized />
                  <span><b>{x.nome}</b><small>{ok ? x.resumo : "Catálogo próprio em preparação."}</small></span>
                </label>
              );
            })}
          </div>
          {!t && <p className="nv-aviso-categoria" role="status">Os catálogos desta categoria estão em preparação. Escolha outra categoria para criar um estudo.</p>}
        </li>
        {t && <li>
          <h3><span>3</span> Forma de começar</h3>
          <div className="nv-inicios" role="radiogroup" aria-label="Forma de começar">
            {iniciosDisponiveis.map((i) => (
              <label key={i} className={`nv-inicio ${i === inicio ? "ativo" : ""}`}>
                <input type="radio" name="inicio" value={i} checked={i === inicio} onChange={() => { setInicio(i); setReferencia(null); }} />
                <span><b>{ROTULO_INICIO[i].nome}</b><small>{ROTULO_INICIO[i].texto}</small></span>
              </label>
            ))}
          </div>

          {inicio === "mapa" && <MapaRua key={t.id} aoImportar={setReferencia} importada={referencia} tipo={t.id} obraId={obra?.id} />}
          {inicio === "mapa" && referencia && (
            <p className="nv-resumo-rua"><Check aria-hidden="true" /> {quantidadeDeTrechos} trecho{quantidadeDeTrechos === 1 ? "" : "s"} selecionado{quantidadeDeTrechos === 1 ? "" : "s"}. A área será usada como base da planta.</p>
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
              <label htmlFor="baseEscolha">Base de preços</label>
              <select id="baseEscolha" className="entrada-texto" value={baseEscolha} onChange={(e) => setBaseEscolha(e.target.value)}>
                <option value="todas">Todas as bases (completa o preço que faltar)</option>
                {tabelas.map((x) => <option key={x.id} value={x.id}>Só {x.rotulo}</option>)}
              </select>
            </div>
          </div>
        </li>}
      </ol>
      {t && <input type="hidden" name="tipo" value={t.familia} />}
      {tabelas[0] && <input type="hidden" name="tabelaId" value={baseEscolha === "todas" ? tabelas[0].id : baseEscolha} />}
      <input type="hidden" name="baseModo" value={baseEscolha === "todas" ? "todas" : "unica"} />
      {inicio === "salva" && <><input type="hidden" name="largura" value="20" /><input type="hidden" name="profundidade" value="20" /></>}
      {inicio === "mapa" && <><input type="hidden" name="largura" value="20" /><input type="hidden" name="profundidade" value="20" /></>}
      {referencia && <input type="hidden" name="referencia" value={JSON.stringify(referencia)} />}
      {obra && <input type="hidden" name="obraId" value={obra.id} />}
      <div className="nav-passos" style={{ marginTop: 16 }}>
        <span className="nv-escolha">{t && `${t.nome} · ${ROTULO_INICIO[inicio].nome}`}</span>
        <BotaoEnviar enviando="Abrindo…" desativado={!podeAbrir}>Abrir no modo construção <ArrowRight /></BotaoEnviar>
      </div>
    </FormAcao>
  );
}
