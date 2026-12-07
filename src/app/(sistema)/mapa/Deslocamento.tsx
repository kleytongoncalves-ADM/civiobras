"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { dataCurta, moeda, quantidade } from "@/lib/formato";
import type { Local, Rota, PostoAnp } from "@/servicos/deslocamento";
import { acaoPostos, acaoRota } from "./acoes";

export function Deslocamento({ obra, sede, destino, codigo }: { obra: string; codigo: string; sede: Local; destino: Local }) {
  const [resultado, setResultado] = useState<{ rota?: Rota; postos?: PostoAnp[]; erro?: string } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [consumo, setConsumo] = useState("");
  const [preco, setPreco] = useState("");
  const [posto, setPosto] = useState<PostoAnp | null>(null);
  const [modoManual, setModoManual] = useState(false);
  const [kmManual, setKmManual] = useState("");
  const [retorno, setRetorno] = useState(false);
  const rota = resultado?.rota;
  const consumoLido = Number(consumo.replace(",", "."));
  const precoLido = Number(preco.replace(",", "."));
  const informado = Number(kmManual.replace(",", "."));
  const km = modoManual ? Number.isFinite(informado) && informado > 0 ? informado : null
    : rota ? rota.km + (retorno ? rota.voltaKm ?? 0 : 0) : null;
  const minutos = rota ? rota.minutos + (retorno ? rota.voltaMinutos ?? 0 : 0) : null;
  const litros = km != null && Number.isFinite(consumoLido) && consumoLido > 0 ? km / consumoLido : null;
  const custo = litros != null && Number.isFinite(precoLido) && precoLido > 0 ? litros * precoLido : null;
  const direcoes = new URLSearchParams({ api: "1", origin: `${sede.latitude},${sede.longitude}`, destination: `${destino.latitude},${destino.longitude}`, travelmode: "driving" });

  async function consultar() {
    setModoManual(false);
    setResultado(null);
    setRetorno(false);
    setPosto(null);
    setCarregando(true);
    try { setResultado(await acaoRota(obra)); }
    catch { setResultado({ erro: "O cálculo falhou. Tente novamente." }); }
    finally { setCarregando(false); }
  }

  async function informarDistancia() {
    const ligar = !modoManual;
    setModoManual(ligar);
    if (!ligar || resultado?.postos) return;
    setCarregando(true);
    try { const { postos } = await acaoPostos(obra); setResultado((r) => ({ ...r, postos })); }
    catch { setResultado((r) => ({ ...r, postos: [] })); }
    finally { setCarregando(false); }
  }

  return <section className="grade mapa-deslocamento">
    <h3 className="cartao-titulo">Deslocamento da sede à obra</h3>
    <div className="form-linha nao-imprimir">
      <button type="button" className="botao botao-neutro" onClick={consultar} disabled={carregando}>{carregando ? "Buscando rota…" : "Calcular trajeto"}</button>
      <button type="button" className="botao botao-neutro" aria-pressed={modoManual} onClick={informarDistancia}>Informar distância</button>
      <a href={`https://www.google.com/maps/dir/?${direcoes}`} target="_blank" rel="noreferrer">Abrir rota no mapa</a>
    </div>
    {!modoManual && resultado?.erro && <p className="aviso aviso-erro" role="alert">{resultado.erro}</p>}
    {(rota || modoManual) && <div className="grade">
      {modoManual && <label className="campo">Distância total informada (km)
        <input className="entrada-texto" inputMode="decimal" value={kmManual} onChange={(e) => setKmManual(e.target.value)} />
        <small>Some ida e volta se quiser calcular o custo do trajeto completo.</small>
      </label>}
      {!modoManual && rota?.voltaKm != null && <label><input type="checkbox" checked={retorno} onChange={(e) => setRetorno(e.target.checked)} /> Incluir retorno à sede</label>}
      <label>Consumo do veículo (km/L)<input className="entrada-texto" inputMode="decimal" value={consumo} onChange={(e) => setConsumo(e.target.value)} /></label>
      <label>Gasolina comum (R$/L)<input className="entrada-texto" inputMode="decimal" value={preco} onChange={(e) => { setPreco(e.target.value); setPosto(null); }} /></label>
      {!!resultado?.postos?.length && <label className="campo nao-imprimir">Usar preço de um posto pesquisado pela ANP
        <select className="entrada-texto" value={posto?.cnpj ?? ""} onChange={(e) => {
          const escolhido = resultado?.postos?.find((p) => p.cnpj === e.target.value) ?? null;
          setPosto(escolhido); setPreco(escolhido ? String(escolhido.preco) : "");
        }}>
          <option value="">Digitar outro preço</option>
          {resultado.postos.map((p) => <option key={p.cnpj} value={p.cnpj}>{p.municipio} · {p.posto} · {moeda(p.preco)} · {dataCurta(p.coleta)}{p.distanciaKm != null ? ` · ${quantidade(p.distanciaKm)} km da rota` : " · sem coordenadas"}</option>)}
        </select>
      </label>}
      {posto && <p className="cartao-sub">ANP · {posto.posto}, {posto.endereco}, {posto.municipio} · preço coletado em {dataCurta(posto.coleta)}.{posto.distanciaKm != null && ` Distância aproximada em linha reta até a rota: ${quantidade(posto.distanciaKm)} km.`} <a href={posto.fonte} target="_blank" rel="noreferrer">Ver fonte</a></p>}
      {resultado?.postos && !resultado.postos.length && <p className="cartao-sub">Sem preços recentes da ANP para os municípios da sede e da obra. Informe o valor que você encontrou.</p>}
      {km != null && <div aria-live="polite">
        <p><b>{codigo} · {modoManual ? "Distância informada" : retorno ? "Ida e volta" : "Ida"}</b></p>
        <p>{quantidade(km)} km{!modoManual && minutos != null ? ` · ${Math.round(minutos)} min estimados por rota rodoviária` : ""}.</p>
        <p>{litros == null ? "Informe o consumo para estimar os litros." : `${quantidade(litros)} L`}{custo == null ? "" : ` · ${moeda(custo)} em gasolina`}</p>
      </div>}
      <button type="button" disabled={km == null} className="botao botao-neutro nao-imprimir" onClick={() => {
        document.body.classList.add("imprimindo-deslocamento");
        try { window.print(); }
        finally { document.body.classList.remove("imprimindo-deslocamento"); }
      }}><Printer /> Imprimir medição do trajeto</button>
    </div>}
  </section>;
}
