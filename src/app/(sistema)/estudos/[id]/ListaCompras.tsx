"use client";

/**
 * Lista de compras do modo construção: materiais que os serviços do desenho consomem (decomposição analítica)
 * somados aos materiais lançados avulsos, contando uma vez só o que já vem dentro de um serviço.
 */
import { useState } from "react";
import { moeda, unidadeMedida } from "@/lib/formato";
import type { ListaDeCompras } from "@/servicos/catalogo-bases";
import { ROTULO_FONTE_REF, ROTULO_NATUREZA, rotuloRef } from "@/servicos/planta/referencias";
import { n2, type BasesDoEstudo } from "@/servicos/planta/quantitativos";
import { acaoListaDeCompras } from "../acoes";

type Item = { codigo: string | null; quantidade: number; nome: string; unidade: string; unidadeDiferente?: boolean };

const VISIVEIS = 40;

export function ListaCompras({ estudoId, itens, escolhidas, fontePrincipal, salvo }: {
  estudoId: string; itens: Item[]; escolhidas?: BasesDoEstudo; fontePrincipal: string; salvo: boolean;
}) {
  const [lista, setLista] = useState<ListaDeCompras | null>(null);
  const [assinatura, setAssinatura] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [todas, setTodas] = useState(false);
  const pedido = itens.filter((l) => l.codigo && !l.unidadeDiferente && l.quantidade > 0)
    .map((l) => ({ ref: l.codigo as string, quantidade: l.quantidade, nome: l.nome, unidade: l.unidade }));
  const atual = JSON.stringify(pedido);
  const desatualizada = !!lista && assinatura !== atual;

  const montar = async () => {
    setCarregando(true); setErro("");
    const r = await acaoListaDeCompras(estudoId, pedido, escolhidas);
    setCarregando(false);
    if ("lista" in r && r.lista) { setLista(r.lista); setAssinatura(atual); } else if ("erro" in r && r.erro) setErro(r.erro);
  };

  if (!pedido.length) return null;
  const linhas = lista ? (todas ? lista.linhas : lista.linhas.slice(0, VISIVEIS)) : [];
  return (
    <div className="mc-compras">
      <div className="mc-compras-topo">
        <h4>Lista de compras</h4>
        <div>
          <button type="button" className="mc-cat-link" onClick={montar} disabled={carregando}>
            {carregando ? "Montando…" : lista ? (desatualizada ? "Atualizar" : "Montar de novo") : "Montar lista"}
          </button>
          {salvo
            ? <a className="mc-cat-link" href={`/estudos/${estudoId}/compras`} download>Exportar Excel</a>
            : <span className="mc-compras-aviso" title="A planilha usa a versão salva do desenho.">Excel após salvar</span>}
        </div>
      </div>
      {!lista && !erro && <p className="mc-nota">Materiais que cada serviço consome, pela composição analítica, mais os materiais lançados avulsos. Mão de obra, equipamento e encargos ficam fora.</p>}
      {erro && <p className="mc-compras-erro" role="alert">{erro}</p>}
      {lista && (
        <>
          {desatualizada && <p className="mc-compras-aviso">O desenho mudou desde a última montagem.</p>}
          <div className="mc-compras-resumo">
            <span><b className="num">{lista.linhas.length}</b> materiais de {lista.servicos} {lista.servicos === 1 ? "serviço" : "serviços"}</span>
            <span>Total sem BDI <b className="num">{moeda(lista.total)}</b></span>
          </div>
          {lista.duplicado > 0 && (
            <p className="mc-compras-dobro" role="alert">
              {moeda(lista.duplicado)} lançados em dobro: materiais avulsos que já vêm dentro de um serviço. Na lista entram uma vez só; retire o avulso do orçamento.
            </p>
          )}
          {lista.semPreco > 0 && <p className="mc-compras-aviso">{lista.semPreco} {lista.semPreco === 1 ? "material sem preço" : "materiais sem preço"} nesta competência.</p>}
          {lista.semEstrutura.length > 0 && <p className="mc-compras-aviso">Sem composição analítica na base: {lista.semEstrutura.map((r) => rotuloRef(r, fontePrincipal)).join(", ")}.</p>}
          <div className="mc-compras-tabela" role="table" aria-label="Lista de compras">
            {linhas.map((l) => (
              <div key={`${l.fonte}|${l.codigo}`} role="row" className={`mc-compra ${l.duplicado ? "dobro" : ""}`}
                title={l.origens.map((o) => `${o.nome}${o.via === "direto" ? " (avulso)" : ""}: ${n2(o.quantidade)} ${unidadeMedida(l.unidade)}`).join("\n")}>
                <span role="cell" className="mc-compra-nome">
                  <span className="mc-compra-desc">{l.descricao}</span>
                  <small className="codigo"> {ROTULO_FONTE_REF[l.fonte] ?? l.fonte} {l.codigo}{l.natureza !== "material" ? ` · ${ROTULO_NATUREZA[l.natureza as keyof typeof ROTULO_NATUREZA] ?? l.natureza}` : ""}</small>
                  {l.duplicado && <small className="mc-compra-dobro">Também lançado avulso: {n2(l.duplicado.quantidade)} {unidadeMedida(l.unidade)}{l.duplicado.valor != null ? ` (${moeda(l.duplicado.valor)})` : ""} a mais no orçamento</small>}
                </span>
                <span role="cell" className="num">{n2(l.quantidade)} {unidadeMedida(l.unidade)}</span>
                <span role="cell" className="num">{l.total != null ? moeda(l.total) : "sem preço"}</span>
              </div>
            ))}
          </div>
          {lista.linhas.length > VISIVEIS && (
            <button type="button" className="mc-cat-link" onClick={() => setTodas(!todas)}>{todas ? "Mostrar menos" : `Mostrar todos os ${lista.linhas.length}`}</button>
          )}
        </>
      )}
    </div>
  );
}
