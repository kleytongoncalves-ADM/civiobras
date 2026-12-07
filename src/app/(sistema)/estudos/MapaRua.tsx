"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, Crop, MapPin, Route, Search, SquareDashed, Undo2, X } from "lucide-react";
import type { LatLng, LayerGroup, Map as MapaLeaflet, Rectangle } from "leaflet";
import type { AreaReferencia } from "@/servicos/planta/quantitativos";
import { comprimentoLinha, contornoRetangular, encaixarNaVia, montarReferencia, paraLocal, viasPerto, type LatLon, type Selecao, type ViaOsm } from "@/servicos/planta/rua-mapa";
import { numeroDigitado } from "@/lib/decimal";
import { acaoBuscarEndereco, acaoViasDaArea } from "./acoes";

const SATELITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const RUAS = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const NOMES = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";
const CENTRO_RJ: [number, number] = [-22.9068, -43.1729];
/** Abaixo desta aproximação a área visível passa do limite da busca de ruas. */
const ZOOM_RUAS = 16;

type Endereco = { nome: string; lat: number; lon: number; caixa?: [number, number, number, number] };
type Modo = "trecho" | "area" | "recorte";
type Escolha = { ponto: LatLon; opcoes: { id: number; nome: string }[]; qual: "inicio" | "fim" };

const fmt = (n: number, c = 1) => n.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });

/**
 * Importação da rua pelo mapa: procurar o endereço, marcar o trecho (início e fim acompanhando a rua)
 * ou o contorno de várias quadras, revisar as vias encontradas e as larguras. Nada disso cria orçamento.
 */
export function MapaRua({ aoImportar, importada }: { aoImportar: (r: AreaReferencia | null) => void; importada: AreaReferencia | null }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaLeaflet | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const camadaVias = useRef<LayerGroup | null>(null);
  const camadaSel = useRef<LayerGroup | null>(null);
  const [pronto, setPronto] = useState(false);
  const [zoom, setZoom] = useState(12);
  const [termo, setTermo] = useState("");
  const [enderecos, setEnderecos] = useState<Endereco[] | null>(null);
  const [modo, setModo] = useState<Modo>("trecho");
  const [vias, setVias] = useState<ViaOsm[] | null>(null);
  const [dataOrigem, setDataOrigem] = useState("");
  const [pontos, setPontos] = useState<LatLon[]>([]);
  const [viaIni, setViaIni] = useState<number | undefined>();
  const [viaFim, setViaFim] = useState<number | undefined>();
  const [escolha, setEscolha] = useState<Escolha | null>(null);
  const [fechada, setFechada] = useState(false);
  const [larguras, setLarguras] = useState<Record<string, number>>({});
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [avisoFundo, setAvisoFundo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const clique = useRef<(p: LatLon) => void>(() => {});
  const gestoRecorte = useRef<{ ativo: boolean; concluir: (a: LatLon, b: LatLon) => void }>({ ativo: false, concluir: () => {} });
  const areaCarregada = useRef<[number, number, number, number] | null>(null);

  // Prévia da referência a partir da seleção.
  const previa = useMemo<{ ref: AreaReferencia | null; erro?: string }>(() => {
    if (!vias) return { ref: null };
    let sel: Selecao | null = null;
    if (modo === "trecho" && pontos.length === 2) sel = { modo: "trecho", inicio: pontos[0], fim: pontos[1], viaInicio: viaIni, viaFim: viaFim };
    if (modo !== "trecho" && fechada && pontos.length >= 3) sel = { modo: "area", contorno: pontos };
    if (!sel) return { ref: null };
    try {
      const ref = montarReferencia(sel, vias, { dataOrigem, agora: new Date().toISOString() });
      return ref.ruas.length ? { ref } : { ref: null, erro: "Nenhuma rua mapeada dentro da área. Refaça o recorte sobre as ruas desejadas." };
    }
    catch (e) { return { ref: null, erro: e instanceof Error ? e.message : String(e) }; }
  }, [vias, modo, pontos, viaIni, viaFim, fechada, dataOrigem]);

  const final = useMemo<AreaReferencia | null>(() => {
    if (!previa.ref) return null;
    return { ...previa.ref, ruas: previa.ref.ruas.map((r) => {
      const l = larguras[r.id];
      const base = l && l !== r.largura ? { ...r, largura: l, origemLargura: "campo" as const } : r;
      return desmarcadas.has(r.id) ? { ...base, selecionada: undefined } : { ...base, selecionada: true };
    }) };
  }, [previa.ref, larguras, desmarcadas]);

  // Monta o mapa uma vez.
  useEffect(() => {
    let vivo = true;
    import("leaflet").then((mod) => {
      if (!vivo || !caixa.current || mapa.current) return;
      L.current = mod;
      const m = mod.map(caixa.current, { maxZoom: 20, zoomSnap: 1, tapTolerance: 20 }).setView(CENTRO_RJ, 12);
      m.attributionControl.setPrefix(false);
      const fotos = mod.tileLayer(SATELITE, { maxZoom: 20, maxNativeZoom: 17, attribution: "Imagens &copy; Esri, Maxar" });
      const satelite = mod.layerGroup([fotos, mod.tileLayer(NOMES, { maxZoom: 20, maxNativeZoom: 19, opacity: 0.8 })]);
      const ruas = mod.tileLayer(RUAS, { maxZoom: 20, maxNativeZoom: 17, referrerPolicy: "strict-origin-when-cross-origin", attribution: 'Mapa &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
      mod.control.layers({ "Satélite": satelite, "Mapa de ruas": ruas }, {}, { collapsed: false }).addTo(m);

      let esperaFundo: ReturnType<typeof setTimeout> | undefined;
      const trocarParaRuas = () => {
        if (!m.hasLayer(satelite)) return;
        m.removeLayer(satelite);
        ruas.addTo(m);
        setAvisoFundo("Imagem de satélite indisponível. Exibindo o mapa de ruas.");
      };
      fotos.on("loading", () => {
        clearTimeout(esperaFundo);
        esperaFundo = setTimeout(trocarParaRuas, 6500);
      });
      fotos.on("load remove", () => clearTimeout(esperaFundo));
      fotos.on("tileerror", trocarParaRuas);
      ruas.on("tileerror", () => setAvisoFundo("O fundo do mapa está indisponível. Tente trocar a visualização ou aproximar o mapa."));
      ruas.on("tileload", () => setAvisoFundo((atual) => atual?.startsWith("O fundo") ? null : atual));
      m.on("baselayerchange", () => setAvisoFundo(null));
      m.on("unload", () => clearTimeout(esperaFundo));
      satelite.addTo(m);
      m.attributionControl.addAttribution("Ruas &copy; colaboradores do OpenStreetMap");
      camadaVias.current = mod.layerGroup().addTo(m);
      camadaSel.current = mod.layerGroup().addTo(m);
      let inicioArraste: LatLng | null = null;
      let caixaArraste: Rectangle | null = null;
      let ignorarClique = false;
      const limparArraste = () => {
        if (inicioArraste) { mod.DomUtil.enableTextSelection(); mod.DomUtil.enableImageDrag(); }
        inicioArraste = null;
        caixaArraste?.remove();
        caixaArraste = null;
      };
      m.on("mousedown", (e) => {
        ignorarClique = false;
        if (gestoRecorte.current.ativo && e.originalEvent.button === 0) {
          // Com o arraste do mapa desligado, o navegador passaria a selecionar as imagens e o texto do mapa,
          // pintando tudo com a cor de seleção (o mapa "fica preto"). O recorte segura a seleção enquanto dura.
          e.originalEvent.preventDefault();
          window.getSelection()?.removeAllRanges();
          mod.DomUtil.disableTextSelection(); mod.DomUtil.disableImageDrag();
          inicioArraste = e.latlng;
        }
      });
      m.on("mousemove", (e) => {
        if (!inicioArraste || !gestoRecorte.current.ativo) return;
        const bounds = mod.latLngBounds(inicioArraste, e.latlng);
        if (caixaArraste) caixaArraste.setBounds(bounds);
        else caixaArraste = mod.rectangle(bounds, { className: "nv-recorte-borda", color: "#f08c2e", weight: 2, fillOpacity: 0.17, interactive: false }).addTo(m);
      });
      m.on("mouseup", (e) => {
        const a = inicioArraste;
        limparArraste();
        if (!a || !gestoRecorte.current.ativo || m.latLngToContainerPoint(a).distanceTo(e.containerPoint) < 6) return;
        ignorarClique = true;
        gestoRecorte.current.concluir([a.lat, a.lng], [e.latlng.lat, e.latlng.lng]);
      });
      mod.DomEvent.on(m.getContainer(), "mouseleave", limparArraste);
      m.on("unload", () => { mod.DomEvent.off(m.getContainer(), "mouseleave", limparArraste); limparArraste(); });
      m.on("click", (e) => { if (!ignorarClique) clique.current([e.latlng.lat, e.latlng.lng]); ignorarClique = false; });
      m.on("zoomend", () => setZoom(m.getZoom()));
      mapa.current = m;
      setPronto(true);
    });
    return () => { vivo = false; mapa.current?.remove(); mapa.current = null; };
  }, []);

  /** Ao mover o mapa, mantenha também os pontos já marcados na área consultada. */
  function carregarVias(p: LatLon): Promise<ViaOsm[] | null> {
    const m = mapa.current;
    if (!m) return Promise.resolve(null);
    const marcados = [...pontos, p];
    const coberta = areaCarregada.current;
    if (vias && coberta && marcados.every(([lat, lon]) =>
      lat >= coberta[0] && lon >= coberta[1] && lat <= coberta[2] && lon <= coberta[3])) return Promise.resolve(vias);

    const b = m.getBounds();
    const limites: [number, number, number, number] = [
      Math.min(b.getSouth(), ...marcados.map(([lat]) => lat)),
      Math.min(b.getWest(), ...marcados.map(([, lon]) => lon)),
      Math.max(b.getNorth(), ...marcados.map(([lat]) => lat)),
      Math.max(b.getEast(), ...marcados.map(([, lon]) => lon)),
    ];
    return consultarVias(limites);
  }

  function consultarVias(limites: [number, number, number, number]): Promise<ViaOsm[] | null> {
    return acaoViasDaArea(limites).then((r) => {
      if ("erro" in r) { setErro(r.erro); return null; }
      if (!r.vias.length) {
        areaCarregada.current = null;
        setVias(null);
        setErro("Nenhuma rua do OpenStreetMap nesta área. Aproxime em outro trecho.");
        return null;
      }
      areaCarregada.current = limites;
      setVias(r.vias); setDataOrigem(r.dataOrigem);
      return r.vias;
    }).catch(() => {
      setErro("A consulta de ruas foi interrompida. Tente buscar de novo.");
      return null;
    });
  }

  function concluirRecorte(a: LatLon, b: LatLon) {
    const contorno = contornoRetangular(a, b);
    if (!contorno.length) { setErro("Marque dois cantos opostos para criar o recorte."); return; }
    setErro(null);
    setPontos(contorno);
    setFechada(true);
  }

  const podeRecortar = modo === "recorte" && !fechada && !importada && zoom >= ZOOM_RUAS;
  gestoRecorte.current = { ativo: podeRecortar, concluir: concluirRecorte };
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    if (podeRecortar) m.dragging.disable();
    else m.dragging.enable();
  }, [podeRecortar, pronto]);

  function buscarRuasNaArea() {
    if (!fechada || pontos.length < 3 || ocupado) return;
    const lat = pontos.map(([a]) => a);
    const lon = pontos.map(([, b]) => b);
    setErro(null);
    iniciar(async () => { await consultarVias([Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)]); });
  }

  clique.current = (p) => {
    if (importada || escolha || ocupado) return;
    setErro(null);
    if (zoom < ZOOM_RUAS) { setErro("Aproxime o mapa até ver as quadras para marcar a rua."); return; }
    if (modo !== "trecho") {
      if (fechada) return;
      if (modo === "recorte" && pontos.length === 1) concluirRecorte(pontos[0], p);
      else setPontos((l) => [...l, p]);
      return;
    }
    if (pontos.length >= 2) return;
    iniciar(async () => {
      const lista = await carregarVias(p);
      if (!lista) return;
      const o = { lat: p[0], lon: p[1] };
      const eixos = lista.map((v) => ({ id: v.id, eixo: v.geometria.map((g) => paraLocal(o, g)) }));
      const perto = viasPerto(eixos, [0, 0], 14);
      const qual = pontos.length === 0 ? "inicio" : "fim";
      const nomes = new Map<string, number>();
      for (const id of perto) { const v = lista.find((x) => x.id === id)!; const n = v.nome || "Via sem nome"; if (!nomes.has(n)) nomes.set(n, id); }
      if (nomes.size > 1) { setEscolha({ ponto: p, qual, opcoes: [...nomes].map(([nome, id]) => ({ id, nome })) }); return; }
      const encaixe = encaixarNaVia(eixos, [0, 0]);
      if (!encaixe || encaixe.d > 40) { setErro("Toque sobre a rua."); return; }
      setPontos((l) => [...l, p]);
    });
  };

  function escolherVia(id: number) {
    if (!escolha) return;
    if (escolha.qual === "inicio") setViaIni(id); else setViaFim(id);
    setPontos((l) => [...l, escolha.ponto]);
    setEscolha(null);
  }

  function desfazerPonto() {
    if (modo === "trecho") {
      if (pontos.length === 1) setViaIni(undefined);
      else setViaFim(undefined);
    }
    setPontos((l) => l.slice(0, -1));
  }

  function recomecar() {
    areaCarregada.current = null;
    setPontos([]); setFechada(false); setViaIni(undefined); setViaFim(undefined); setEscolha(null); setLarguras({}); setDesmarcadas(new Set()); setErro(null); setVias(null);
    aoImportar(null);
  }

  function buscar() {
    setErro(null);
    iniciar(async () => {
      const r = await acaoBuscarEndereco(termo);
      if ("erro" in r) { setErro(r.erro); setEnderecos(null); return; }
      setEnderecos(r.lista);
      if (r.lista.length === 1) irPara(r.lista[0]);
      if (!r.lista.length) setErro("Endereço não encontrado. Tente com o bairro e a cidade.");
    });
  }
  function irPara(e: Endereco) {
    const m = mapa.current; if (!m) return;
    recomecar();
    setEnderecos(null);
    m.setView([e.lat, e.lon], 17);
  }

  // Desenha as vias carregadas, a seleção e a prévia.
  useEffect(() => {
    const mod = L.current, gv = camadaVias.current, gs = camadaSel.current;
    if (!pronto || !mod || !gv || !gs) return;
    gv.clearLayers(); gs.clearLayers();
    for (const v of vias ?? []) mod.polyline(v.geometria, { color: "#ffffff", weight: 2, opacity: 0.75, interactive: false }).addTo(gv);
    if (modo !== "trecho" && pontos.length) {
      (fechada ? mod.polygon(pontos, { className: modo === "recorte" ? "nv-recorte-borda" : undefined, color: "#f08c2e", weight: 2, fillOpacity: 0.12, interactive: false }) : mod.polyline(pontos, { color: "#f08c2e", weight: 2, dashArray: "6 4" })).addTo(gs);
    }
    pontos.forEach((p, i) => mod.circleMarker(p, { radius: 7, color: "#fff", weight: 2, fillColor: modo === "trecho" ? (i ? "#c2410c" : "#0f766e") : "#f08c2e", fillOpacity: 1 }).addTo(gs)
      .bindTooltip(modo === "trecho" ? (i ? "Fim" : "Início") : String(i + 1), { permanent: modo === "trecho", direction: "top", offset: [0, -6] }));
    if (final) {
      const o = final.origem;
      const geo = (q: [number, number]): LatLon => [o.lat - q[1] / 111320, o.lon + q[0] / (111320 * Math.cos(o.lat * Math.PI / 180))];
      for (const r of final.ruas) mod.polyline(r.eixo.map(geo), { color: r.selecionada ? "#f08c2e" : "#94a3b8", weight: r.selecionada ? 6 : 3, opacity: 0.9 })
        .bindTooltip(`${r.nome} · ${fmt(r.largura, 2)} m`).addTo(gs);
      if (final.modo === "trecho") mod.polygon(final.contorno.map(geo), { color: "#f08c2e", weight: 1, fillOpacity: 0.08, interactive: false }).addTo(gs);
    }
    if (escolha) mod.circleMarker(escolha.ponto, { radius: 9, color: "#fff", weight: 2, fillColor: "#f08c2e", fillOpacity: 1 }).addTo(gs);
  }, [pronto, vias, pontos, fechada, modo, final, escolha]);

  const comp = (r: AreaReferencia["ruas"][number]) => comprimentoLinha(r.eixo);
  const aviso = importada ? null
    : zoom < ZOOM_RUAS ? "Procure o endereço ou aproxime o mapa até ver as quadras."
    : modo === "trecho" ? (pontos.length === 0 ? "Toque no início do trecho, sobre a rua." : pontos.length === 1 ? "Agora toque no fim do trecho. O caminho acompanha a rua." : null)
    : modo === "recorte" && !fechada ? (pontos.length ? "Toque no canto oposto." : "Arraste para recortar ou toque em dois cantos opostos.")
    : !fechada ? (pontos.length < 3 ? "Toque nos cantos da área, em volta das quadras." : "Continue marcando ou conclua a área.") : null;

  return (
    <div className="nv-mapa-bloco">
      <div className="nv-mapa-barra">
        <div className="nv-busca">
          <input className="entrada-texto" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Endereço, bairro e cidade"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } }} aria-label="Endereço" />
          <button type="button" className="botao secundario" onClick={buscar} disabled={ocupado || termo.trim().length < 3}><Search aria-hidden="true" /> Buscar</button>
        </div>
        <div className="nv-modos" role="radiogroup" aria-label="Como marcar">
          <button type="button" role="radio" aria-checked={modo === "trecho"} className={modo === "trecho" ? "ativo" : ""} onClick={() => { setModo("trecho"); recomecar(); }} disabled={!!importada || ocupado}><Route aria-hidden="true" /> Trecho de rua</button>
          <button type="button" role="radio" aria-checked={modo === "area"} className={modo === "area" ? "ativo" : ""} onClick={() => { setModo("area"); recomecar(); }} disabled={!!importada || ocupado}><SquareDashed aria-hidden="true" /> Área com várias quadras</button>
          <button type="button" role="radio" aria-checked={modo === "recorte"} className={modo === "recorte" ? "ativo" : ""} onClick={() => { if (modo !== "recorte") { setModo("recorte"); recomecar(); } }} disabled={!!importada || ocupado}><Crop aria-hidden="true" /> Recortar área</button>
        </div>
      </div>
      {enderecos && enderecos.length > 1 && (
        <ul className="nv-enderecos">
          {enderecos.map((e, i) => <li key={i}><button type="button" onClick={() => irPara(e)}><MapPin aria-hidden="true" /> {e.nome}</button></li>)}
        </ul>
      )}
      <div className="nv-mapa-moldura">
        <div ref={caixa} className={`nv-mapa ${podeRecortar ? "nv-mapa-recorte" : ""}`} data-testid="mapa-rua" />
        {aviso && <p className="nv-mapa-aviso">{ocupado ? "Carregando as ruas…" : aviso}</p>}
        {escolha && (
          <div className="nv-escolha-via" role="dialog" aria-label="Qual rua?">
            <b>Qual rua?</b>
            {escolha.opcoes.map((o) => <button key={o.id} type="button" className="botao secundario" onClick={() => escolherVia(o.id)}>{o.nome}</button>)}
            <button type="button" className="botao-icone" aria-label="Cancelar" onClick={() => setEscolha(null)}><X /></button>
          </div>
        )}
      </div>
      {avisoFundo && <p className="nv-aviso-categoria" role="status">{avisoFundo}</p>}
      <div className="nv-mapa-acoes">
        {modo === "area" && !fechada && pontos.length >= 3 && <button type="button" className="botao" onClick={() => setFechada(true)}><Check aria-hidden="true" /> Concluir área</button>}
        {pontos.length > 0 && !importada && !fechada && <button type="button" className="botao secundario" onClick={desfazerPonto} disabled={ocupado}><Undo2 aria-hidden="true" /> Desfazer ponto</button>}
        {modo !== "trecho" && fechada && !final && !importada && (
          <button type="button" className="botao" disabled={ocupado} onClick={buscarRuasNaArea}><Search aria-hidden="true" />{ocupado ? "Buscando ruas…" : erro ? "Tentar buscar ruas de novo" : "Buscar ruas na área"}</button>
        )}
        {(pontos.length > 0 || importada) && <button type="button" className="botao secundario" onClick={recomecar} disabled={ocupado}>Recomeçar</button>}
      </div>
      {erro && <p className="erro-campo" role="alert">{erro}</p>}
      {previa.erro && <p className="erro-campo" role="alert">{previa.erro}</p>}

      {final && !importada && (
        <div className="nv-ruas">
          <h4>Ruas encontradas</h4>
          <p className="ajuda">Larguras da pista sem calçadas. Corrija pela medida de campo quando tiver. As vias desmarcadas ficam só como referência.</p>
          <table className="tabela compacta">
            <thead><tr><th /><th>Rua</th><th className="num">Extensão</th><th className="num">Largura (m)</th><th>Origem</th></tr></thead>
            <tbody>
              {final.ruas.map((r) => (
                <tr key={r.id}>
                  <td><input type="checkbox" aria-label={`Usar ${r.nome}`} checked={!!r.selecionada} onChange={(e) => setDesmarcadas((s) => { const n = new Set(s); if (e.target.checked) n.delete(r.id); else n.add(r.id); return n; })} /></td>
                  <td>{r.nome}</td>
                  <td className="num">{fmt(comp(r))} m</td>
                  <td className="num"><input className="entrada-texto nv-largura" inputMode="decimal" defaultValue={fmt(r.largura, 2)} aria-label={`Largura de ${r.nome}`}
                    onBlur={(e) => { const n = numeroDigitado(e.target.value); if (Number.isFinite(n) && n >= 2 && n <= 60) setLarguras((l) => ({ ...l, [r.id]: n })); }} /></td>
                  <td><small>{r.origemLargura === "osm" ? "OpenStreetMap" : r.origemLargura === "campo" ? "Medida de campo" : "Estimada"}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="botao" onClick={() => aoImportar(final)} disabled={!final.ruas.some((r) => r.selecionada)}><Check aria-hidden="true" /> Usar esta área</button>
        </div>
      )}
    </div>
  );
}
