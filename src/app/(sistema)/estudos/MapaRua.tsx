"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, MapPin, Search, Undo2 } from "lucide-react";
import type { LatLng, LayerGroup, Map as MapaLeaflet, Rectangle } from "leaflet";
import type { AreaReferencia } from "@/servicos/planta/quantitativos";
import { gruposDeRuas, comprimentoLinha, contornoRetangular, montarReferencia, type LatLon, type ViaOsm } from "@/servicos/planta/rua-mapa";
import { numeroDigitado } from "@/lib/decimal";
import { linkSemMapa } from "@/servicos/planta/roteiro-tipo";
import { buscarViasOverpass, conferirCaixa, type RespostaVias } from "@/servicos/planta/overpass";
import { acaoBuscarEndereco, acaoViasDaArea } from "./acoes";

/**
 * Busca as vias primeiro pelo navegador (o Overpass bloqueia os IPs de nuvem onde o servidor roda)
 * e, se nenhum servidor público responder, pede ao servidor do sistema.
 */
async function viasDaArea(limites: [number, number, number, number]): Promise<RespostaVias | { erro: string }> {
  const c = conferirCaixa(limites);
  if ("erro" in c) return c;
  const direto = await buscarViasOverpass(c.caixa, { tempo: 15000 });
  return direto ?? acaoViasDaArea(c.caixa);
}

const SATELITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const RUAS = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const NOMES = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";
const CENTRO_RJ: [number, number] = [-22.9068, -43.1729];
/** Abaixo desta aproximação a área visível passa do limite da busca de ruas. */
const ZOOM_RUAS = 16;

type Endereco = { nome: string; lat: number; lon: number; caixa?: [number, number, number, number] };

const fmt = (n: number, c = 1) => n.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });

/**
 * Importação da rua pelo mapa: procurar o endereço, recortar a área (arrastando ou tocando em dois cantos),
 * revisar as vias encontradas e as larguras. Nada disso cria orçamento.
 *
 * As classes do recorte ficam na moldura, nunca no elemento do mapa: o Leaflet põe as dele (leaflet-container...)
 * nesse elemento, e o React, ao trocar o className, apagava todas. Sem `.leaflet-container img { max-width: none }`
 * as imagens encolhiam e o mapa ficava todo escuro ao escolher o recorte.
 */
export function MapaRua({ aoImportar, importada, tipo, obraId }: { aoImportar: (r: AreaReferencia | null) => void; importada: AreaReferencia | null; tipo: string; obraId?: string | null }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaLeaflet | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const camadaVias = useRef<LayerGroup | null>(null);
  const camadaSel = useRef<LayerGroup | null>(null);
  const [pronto, setPronto] = useState(false);
  const [zoom, setZoom] = useState(12);
  const [termo, setTermo] = useState("");
  const [enderecos, setEnderecos] = useState<Endereco[] | null>(null);
  const [vias, setVias] = useState<ViaOsm[] | null>(null);
  const [dataOrigem, setDataOrigem] = useState("");
  const [pontos, setPontos] = useState<LatLon[]>([]);
  const [fechada, setFechada] = useState(false);
  const [larguras, setLarguras] = useState<Record<string, number>>({});
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [avisoFundo, setAvisoFundo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [local, setLocal] = useState("");
  const [ocupado, iniciar] = useTransition();
  const clique = useRef<(p: LatLon) => void>(() => {});
  const gestoRecorte = useRef<{ ativo: boolean; concluir: (a: LatLon, b: LatLon) => void }>({ ativo: false, concluir: () => {} });
  const toque = useRef(false);

  // Prévia da referência a partir da seleção.
  const previa = useMemo<{ ref: AreaReferencia | null; erro?: string }>(() => {
    if (!vias) return { ref: null };
    if (!fechada || pontos.length < 3) return { ref: null };
    try {
      const ref = montarReferencia({ modo: "area", contorno: pontos }, vias, { dataOrigem, agora: new Date().toISOString() });
      return ref.ruas.length ? { ref } : { ref: null, erro: "Nenhuma rua mapeada dentro da área. Refaça o recorte sobre as ruas desejadas." };
    }
    catch (e) { return { ref: null, erro: e instanceof Error ? e.message : String(e) }; }
  }, [vias, pontos, fechada, dataOrigem]);

  const final = useMemo<AreaReferencia | null>(() => {
    if (!previa.ref) return null;
    return { ...previa.ref, ruas: previa.ref.ruas.map((r) => {
      const l = larguras[r.id];
      const base = l && l !== r.largura ? { ...r, largura: l, origemLargura: "campo" as const } : r;
      return desmarcadas.has(r.id) ? { ...base, selecionada: undefined } : { ...base, selecionada: true };
    }) };
  }, [previa.ref, larguras, desmarcadas]);

  const redes = useMemo(() => gruposDeRuas(final?.ruas.filter(r => r.selecionada) ?? []), [final]);

  // Monta o mapa uma vez.
  useEffect(() => {
    let vivo = true;
    import("leaflet").then((mod) => {
      if (!vivo || !caixa.current || mapa.current) return;
      L.current = mod;
      // No celular o dedo move o mapa; o recorte sai de dois toques. Com mouse, arrastar desenha o recorte.
      toque.current = window.matchMedia?.("(pointer: coarse)").matches ?? false;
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
        if (gestoRecorte.current.ativo && !toque.current && e.originalEvent.button === 0) {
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

  function consultarVias(limites: [number, number, number, number]): Promise<ViaOsm[] | null> {
    return viasDaArea(limites).then((r) => {
      if ("erro" in r) { setErro(r.erro); return null; }
      if (!r.vias.length) {
        setVias(null);
        setErro("Nenhuma rua do OpenStreetMap nesta área. Recomece e recorte sobre as ruas.");
        return null;
      }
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
    // Busca as ruas do recorte na hora: um passo a menos para quem está marcando.
    const lat = contorno.map(([x]) => x), lon = contorno.map(([, y]) => y);
    iniciar(async () => { await consultarVias([Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)]); });
  }

  const podeRecortar = !fechada && !importada && zoom >= ZOOM_RUAS;
  gestoRecorte.current = { ativo: podeRecortar, concluir: concluirRecorte };
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    if (podeRecortar && !toque.current) m.dragging.disable();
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
    if (importada || ocupado || fechada) return;
    setErro(null);
    if (zoom < ZOOM_RUAS) { setErro("Aproxime o mapa até ver as quadras para recortar a área."); return; }
    if (pontos.length === 1) concluirRecorte(pontos[0], p);
    else setPontos([p]);
  };

  function recomecar() {
    setPontos([]); setFechada(false); setLarguras({}); setDesmarcadas(new Set()); setErro(null); setVias(null);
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
    setLocal(e.nome.split(",")[0].trim());
    m.setView([e.lat, e.lon], 17);
  }

  // Desenha as vias carregadas, a seleção e a prévia.
  useEffect(() => {
    const mod = L.current, gv = camadaVias.current, gs = camadaSel.current;
    if (!pronto || !mod || !gv || !gs) return;
    gv.clearLayers(); gs.clearLayers();
    if (!final) for (const v of vias ?? []) mod.polyline(v.geometria, { color: "#ffffff", weight: 2, opacity: 0.75, interactive: false }).addTo(gv);
    if (fechada && pontos.length) mod.polygon(pontos, { className: "nv-recorte-borda", color: "#f08c2e", weight: 2, fillOpacity: 0.12, interactive: false }).addTo(gs);
    pontos.forEach((p) => mod.circleMarker(p, { radius: 6, color: "#fff", weight: 2, fillColor: "#f08c2e", fillOpacity: 1, interactive: false }).addTo(gs));
    if (final) {
      const o = final.origem;
      const geo = (q: [number, number]): LatLon => [o.lat - q[1] / 111320, o.lon + q[0] / (111320 * Math.cos(o.lat * Math.PI / 180))];
      for (const r of [...final.ruas].sort((a, b) => Number(!!a.selecionada) - Number(!!b.selecionada))) {
        const texto = document.createElement("span");
        texto.textContent = `${r.nome} · ${fmt(r.largura, 2)} m`;
        const linha = mod.polyline(r.eixo.map(geo), { color: r.selecionada ? "#f08c2e" : "#94a3b8", weight: r.selecionada ? 6 : 3, opacity: 0.9 })
        .bindTooltip(texto).addTo(gs);
        if (!importada) linha.on("click", () => setDesmarcadas(s => {
          const novo = new Set(s);
          if (novo.has(r.id)) novo.delete(r.id); else novo.add(r.id);
          return novo;
        }));
      }
    }
  }, [pronto, vias, pontos, fechada, final, importada]);

  const comp = (r: AreaReferencia["ruas"][number]) => comprimentoLinha(r.eixo);
  const semMapa = linkSemMapa({ tipo, obraId, local, ruas: (final ?? importada)?.ruas.filter((r) => r.selecionada).map((r) => ({ nome: r.nome, comprimento: comp(r), largura: r.largura })) ?? [] });
  const falhou = !!(erro || previa.erro || avisoFundo);
  const aviso = importada ? null
    : zoom < ZOOM_RUAS ? "Procure o endereço ou aproxime o mapa até ver as quadras."
    : fechada ? null
    : pontos.length ? "Toque no canto oposto."
    : toque.current ? "Toque em dois cantos opostos da área." : "Arraste sobre o mapa para recortar a área ou clique em dois cantos opostos.";

  return (
    <div className="nv-mapa-bloco">
      <div className="nv-mapa-barra">
        <div className="nv-busca">
          <input className="entrada-texto" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Endereço, bairro e cidade"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buscar(); } }} aria-label="Endereço" />
          <button type="button" className="botao secundario" onClick={buscar} disabled={ocupado || termo.trim().length < 3}><Search aria-hidden="true" /> Buscar</button>
        </div>
      </div>
      {enderecos && enderecos.length > 1 && (
        <ul className="nv-enderecos">
          {enderecos.map((e, i) => <li key={i}><button type="button" onClick={() => irPara(e)}><MapPin aria-hidden="true" /> {e.nome}</button></li>)}
        </ul>
      )}
      <div className={`nv-mapa-moldura ${podeRecortar ? "nv-mapa-recorte" : ""}`}>
        <div ref={caixa} className="nv-mapa" data-testid="mapa-rua" />
        {aviso && <p className="nv-mapa-aviso">{ocupado ? "Carregando as ruas…" : aviso}</p>}
      </div>
      {avisoFundo && <p className="nv-aviso-categoria" role="status">{avisoFundo}</p>}
      <div className="nv-mapa-acoes">
        {pontos.length === 1 && !importada && !fechada && <button type="button" className="botao secundario" onClick={() => setPontos([])} disabled={ocupado}><Undo2 aria-hidden="true" /> Desfazer canto</button>}
        {fechada && !final && !importada && (
          <button type="button" className="botao" disabled={ocupado} onClick={buscarRuasNaArea}><Search aria-hidden="true" />{ocupado ? "Buscando ruas…" : erro ? "Tentar buscar ruas de novo" : "Buscar ruas na área"}</button>
        )}
        {(pontos.length > 0 || importada) && <button type="button" className="botao secundario" onClick={recomecar} disabled={ocupado}>Recomeçar</button>}
      </div>
      {erro && <p className="erro-campo" role="alert">{erro}</p>}
      {previa.erro && <p className="erro-campo" role="alert">{previa.erro}</p>}
      <p className={falhou ? "nv-sem-mapa destaque" : "nv-sem-mapa"}>
        {falhou ? "O mapa não é obrigatório para orçar." : "Prefere digitar as medidas?"}{" "}
        <a href={semMapa}>Orçar sem o mapa</a>{final || importada ? ", com as ruas marcadas como trechos." : "."}
      </p>

      {final && !importada && (
        <div className="nv-ruas">
          <h4>{final.ruas.filter(r => r.selecionada).length} de {final.ruas.length} trechos marcados</h4>
          <div className="barra-acoes">
            <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setDesmarcadas(new Set())}>Marcar todos</button>
            <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setDesmarcadas(new Set(final.ruas.map(r => r.id)))}>Desmarcar todos</button>
          </div>
          <p className="ajuda">Toque na rua ou marque na lista. Só os trechos em laranja aparecem na planta e no 3D. Confira a largura sem as calçadas.</p>
          {redes.length > 1 && <div className="aviso aviso-info" role="status">
            <span>Há {redes.length} grupos sem ligação identificada no recorte. Confira as ruas destacadas.</span>
            <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => {
              const principal = new Set(redes[0]);
              setDesmarcadas(new Set(final.ruas.filter(r => !principal.has(r.id)).map(r => r.id)));
            }}>Manter maior grupo ({redes[0].length})</button>
          </div>}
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
