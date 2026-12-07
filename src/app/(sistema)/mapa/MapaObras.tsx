"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/componentes/Ligacao";
import { Building2, Calculator, Copy, Crosshair, ExternalLink, FileText, Landmark, LocateFixed, MapPin, Navigation, ScanEye, Search, Wrench, X } from "lucide-react";
import type { Circle, LayerGroup, Map as MapaLeaflet, Marker, TileLayer } from "leaflet";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import type { FichaObra, ObraNoMapa, SemaforoObra } from "@/servicos/mapa";
import { ROTULO_SITUACAO, type Situacao } from "@/servicos/rotulos";
import { Deslocamento } from "./Deslocamento";
import type { Local } from "@/servicos/deslocamento";
import type { ImovelNoMapa } from "@/servicos/imoveis";
import { acaoDefinirLocal, acaoEnderecoDaSede, acaoSedeNoPonto } from "./acoes";

/** Imagem de satélite (Esri World Imagery) com ruas e nomes por cima; mapa de ruas da Esri como alternativa. */
const SATELITE = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const RUAS_SOBRE = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";
const NOMES_SOBRE = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const RUAS = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const ATRIB_SATELITE = "Imagens &copy; Esri, Maxar, Earthstar Geographics";
const ATRIB_RUAS = "Mapa &copy; Esri, HERE, Garmin, OpenStreetMap";
const CENTRO_RJ: [number, number] = [-22.6, -43.0];
/** Mapa de disponibilidade das imagens: diz em que aproximação a Esri tem foto de verdade para cada trecho. */
const SATELITE_DISPONIVEL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tilemap";
/** Aproximação com imagem em quase todo o território; acima disso a cobertura varia por região. */
const SATELITE_GARANTIDO = 17;
const SATELITE_MAXIMO = 19;
const ZOOM_MAXIMO = 20;
/** Opções comuns das camadas: não pede imagens a cada passo da animação de zoom, só quando para. */
const OPCOES_CAMADA = { maxZoom: ZOOM_MAXIMO, updateWhenZooming: false, keepBuffer: 3 } as const;

// O Leaflet começa a baixar assim que esta tela é carregada no navegador, sem esperar a montagem.
let leafletCarregando: Promise<typeof import("leaflet")> | null = null;
const carregarLeaflet = () => (leafletCarregando ??= import("leaflet"));
if (typeof window !== "undefined") void carregarLeaflet();

const COR_SITUACAO: Record<Situacao, string> = {
  em_estudo: "#7b8c93", orcada: "#0b7d8a", licitada: "#7a5cc2", contratada: "#7a5cc2", em_execucao: "#f28c28",
  paralisada: "#c23a3a", concluida: "#17834a", recebida_provisoriamente: "#17834a", recebida_definitivamente: "#17834a", cancelada: "#7b8c93",
};
const COR_NIVEL = { verde: "#17834a", amarelo: "#d99a00", vermelho: "#c23a3a" } as const;
const ROTULO_NIVEL = { verde: "Em dia", amarelo: "Atenção", vermelho: "Crítica" } as const;
const SEM_SEMAFORO = "#7b8c93";

const dataBr = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
const dataHora = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(",", "");
const pct = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (v: number, casas = 0) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
const coord = (v: number) => v.toFixed(6).replace(".", ",");

const ROTULO_TIPO_IMOVEL = { sede: "Sede", unidade: "Unidade", inspetoria: "Inspetoria", posto: "Posto" } as const;
const COR_IMOVEL = "#0e5a66";
/** Ícone de prédio (traço do lucide "Landmark") para o marcador do imóvel, sem depender de React no Leaflet. */
const SVG_IMOVEL = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4z"/></svg>';

type Props = {
  obras: ObraNoMapa[]; sede: (Local & { nome?: string }) | null; imoveis: ImovelNoMapa[];
  /** Semáforo de cada obra; chega depois da página, sem atrasar o mapa. */
  semaforo: Promise<Record<string, SemaforoObra> | null> | null;
  comSemaforo: boolean; podeEditar: boolean; camadas: string | null;
  /** Quem pode marcar a sede do órgão (clicando no mapa ou pelo endereço). */
  podeSede?: boolean;
};
type Fundo = "satelite" | "ruas";

export function MapaObras({ obras: obrasBase, semaforo, comSemaforo, podeEditar, camadas, sede, imoveis, podeSede }: Props) {
  const router = useRouter();
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaLeaflet | null>(null);
  const grupo = useRef<LayerGroup | null>(null);
  const grupoImoveis = useRef<LayerGroup | null>(null);
  const [mostrarImoveis, setMostrarImoveis] = useState(true);
  const [imovelSel, setImovelSel] = useState<string | null>(null);
  const destaque = useRef<LayerGroup | null>(null);
  const fundos = useRef<{ satelite: TileLayer[]; ruas: TileLayer[] }>({ satelite: [], ruas: [] });
  const marcadores = useRef(new Map<string, Marker>());
  const novoPonto = useRef<Marker | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const [pronto, setPronto] = useState(false);
  const [fundo, setFundo] = useState<Fundo>("satelite");
  const [situacao, setSituacao] = useState<Situacao | "">("");
  const [nivel, setNivel] = useState<"" | "verde" | "amarelo" | "vermelho">("");
  const [corPor, setCorPor] = useState<"situacao" | "semaforo">(comSemaforo ? "semaforo" : "situacao");
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [ficha, setFicha] = useState<FichaObra | null>(null);
  const [carregandoFicha, setCarregandoFicha] = useState(false);
  const [marcando, setMarcando] = useState<ObraNoMapa | null>(null);
  // Marcação da sede: clique no mapa ou endereço buscado; o ponto só vale depois de Salvar sede.
  const [marcandoSede, setMarcandoSede] = useState(false);
  const [termoSede, setTermoSede] = useState("");
  const [achadosSede, setAchadosSede] = useState<{ nome: string; lat: number; lon: number }[] | null>(null);
  const [buscandoSede, setBuscandoSede] = useState(false);
  const [ponto, setPonto] = useState<{ lat: number; lng: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const [sinais, setSinais] = useState<Record<string, SemaforoObra> | null>(null);
  const fichaPedida = useRef<string | null>(null);
  const enquadrado = useRef<string | null>(null);

  useEffect(() => {
    let vivo = true;
    semaforo?.then((r) => { if (vivo) setSinais(r ?? {}); }, () => { if (vivo) setSinais({}); });
    return () => { vivo = false; };
  }, [semaforo]);

  const obras = useMemo(() => (sinais ? obrasBase.map((o) => (sinais[o.id] ? { ...o, ...sinais[o.id] } : o)) : obrasBase), [obrasBase, sinais]);
  const semaforoPronto = comSemaforo && sinais != null;

  const situacoes = useMemo(() => [...new Set(obras.map((o) => o.situacao))], [obras]);
  const filtradas = useMemo(() => obras.filter((o) => (!situacao || o.situacao === situacao) && (!nivel || o.nivel === nivel)), [obras, situacao, nivel]);
  const localizadas = useMemo(() => filtradas.filter((o) => o.latitude != null && o.longitude != null), [filtradas]);
  const semLocal = obras.filter((o) => o.latitude == null || o.longitude == null);
  const cor = (o: ObraNoMapa) => (corPor === "semaforo" && semaforoPronto ? (o.nivel ? COR_NIVEL[o.nivel] : SEM_SEMAFORO) : COR_SITUACAO[o.situacao]);
  const obraSel = obras.find((o) => o.id === selecionada) ?? null;
  const imoveisLocalizados = useMemo(() => imoveis.filter((i) => i.latitude != null && i.longitude != null), [imoveis]);
  const imoveisSemLocal = imoveis.filter((i) => i.latitude == null || i.longitude == null);
  const imovelAberto = imoveis.find((i) => i.id === imovelSel) ?? null;

  // Monta o mapa uma vez.
  useEffect(() => {
    let vivo = true;
    carregarLeaflet().then((mod) => {
      if (!vivo || !caixa.current || mapa.current) return;
      L.current = mod;
      const m = mod.map(caixa.current, { zoomControl: true, attributionControl: true, maxZoom: ZOOM_MAXIMO, zoomSnap: 1 }).setView(CENTRO_RJ, 8);
      m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
      fundos.current.satelite = [
        mod.tileLayer(SATELITE, { ...OPCOES_CAMADA, maxNativeZoom: SATELITE_GARANTIDO, attribution: ATRIB_SATELITE }),
        mod.tileLayer(RUAS_SOBRE, { ...OPCOES_CAMADA, maxNativeZoom: SATELITE_MAXIMO, opacity: 0.85 }),
        mod.tileLayer(NOMES_SOBRE, { ...OPCOES_CAMADA, maxNativeZoom: SATELITE_MAXIMO }),
      ];
      fundos.current.ruas = [mod.tileLayer(camadas || RUAS, { ...OPCOES_CAMADA, maxNativeZoom: SATELITE_MAXIMO, attribution: ATRIB_RUAS })];
      fundos.current.satelite.forEach((t) => t.addTo(m));
      grupoImoveis.current = mod.layerGroup().addTo(m);
      grupo.current = mod.layerGroup().addTo(m);
      destaque.current = mod.layerGroup().addTo(m);
      // Onde a Esri não tem foto na aproximação pedida, ela devolve o quadro "Map data not yet available".
      // Antes de pedir imagens acima do nível garantido, confere se existem ali; se não, amplia a melhor que houver.
      const imagem = fundos.current.satelite[0];
      const ajustar = () => {
        if (!m.hasLayer(imagem)) return;
        nivelDeImagem(mod, m).then((nivel) => {
          if (!vivo || imagem.options.maxNativeZoom === nivel) return;
          imagem.options.maxNativeZoom = nivel;
          imagem.redraw();
        });
      };
      m.on("moveend", ajustar);
      ajustar();
      mapa.current = m;
      setPronto(true);
    }).catch(() => { if (vivo) setErro("Não foi possível carregar o mapa. Recarregue a página."); });
    return () => { vivo = false; mapa.current?.remove(); mapa.current = null; };
  }, [camadas]);

  // Troca entre satélite e mapa de ruas.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const [liga, desliga] = fundo === "satelite" ? [fundos.current.satelite, fundos.current.ruas] : [fundos.current.ruas, fundos.current.satelite];
    desliga.forEach((t) => t.remove());
    liga.forEach((t) => { if (!m.hasLayer(t)) t.addTo(m); t.bringToBack(); });
    fundos.current.satelite[0]?.bringToBack();
    m.getContainer().dataset.fundo = fundo;
  }, [fundo, pronto]);

  // Marcadores das obras filtradas. A escolha de uma obra só troca o destaque, sem refazer os marcadores.
  useEffect(() => {
    const mod = L.current, m = mapa.current, g = grupo.current;
    if (!pronto || !mod || !m || !g) return;
    g.clearLayers();
    marcadores.current.clear();
    for (const o of localizadas) {
      const icone = mod.divIcon({
        className: `marcador-obra${o.id === selecionada ? " marcador-ativo" : ""}`, iconSize: [26, 26], iconAnchor: [13, 13],
        html: `<span style="--c:${cor(o)}"></span>`,
      });
      const mk = mod.marker([o.latitude!, o.longitude!], { icon: icone, riseOnHover: true, keyboard: true, alt: `${o.codigo} ${o.nome}` })
        .bindTooltip(rotuloMarcador(o), { direction: "top", offset: [0, -14], className: "mapa-dica" });
      mk.on("click", () => abrir(o));
      mk.addTo(g);
      marcadores.current.set(o.id, mk);
    }
    // Enquadra as obras na primeira vez e quando o filtro muda; a chegada do semáforo não mexe na vista.
    const chave = `${situacao}|${nivel}`;
    const pontos = [...localizadas, ...(mostrarImoveis ? imoveisLocalizados : [])];
    if (pontos.length && !selecionada && !imovelSel && enquadrado.current !== chave) {
      enquadrado.current = chave;
      m.fitBounds(limites(mod, pontos), { maxZoom: 16, animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, localizadas, corPor, semaforoPronto]);

  // Marcadores dos imóveis: quadrado com o prédio, separado das obras.
  useEffect(() => {
    const mod = L.current, g = grupoImoveis.current;
    if (!pronto || !mod || !g) return;
    g.clearLayers();
    if (!mostrarImoveis) return;
    for (const i of imoveisLocalizados) {
      const icone = mod.divIcon({
        className: `marcador-imovel${i.id === imovelSel ? " marcador-ativo" : ""}${i.situacao === "inativo" ? " marcador-inativo" : ""}`,
        iconSize: [30, 30], iconAnchor: [15, 15], html: `<span>${SVG_IMOVEL}</span>`,
      });
      mod.marker([i.latitude!, i.longitude!], { icon: icone, riseOnHover: true, keyboard: true, alt: i.nome, zIndexOffset: -100 })
        .bindTooltip(rotuloImovel(i), { direction: "top", offset: [0, -16], className: "mapa-dica" })
        .on("click", () => abrirImovel(i))
        .addTo(g);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, imoveisLocalizados, mostrarImoveis, imovelSel]);

  useEffect(() => {
    const mod = L.current, m = mapa.current;
    if (!pronto || !sede || !mod || !m) return;
    const pontoSede = mod.circleMarker([sede.latitude, sede.longitude], { radius: 9, color: "#fff", weight: 2, fillColor: "#502c83", fillOpacity: 1 })
      .bindTooltip(sede.nome ? `Sede · ${sede.nome}` : "Sede administrativa", { permanent: true, direction: "top" }).addTo(m);
    if (!localizadas.length) m.setView([sede.latitude, sede.longitude], 14);
    return () => { pontoSede.remove(); };
  }, [pronto, sede, localizadas.length]);

  // Destaque do marcador da obra escolhida.
  useEffect(() => {
    for (const [id, mk] of marcadores.current) mk.getElement()?.classList.toggle("marcador-ativo", id === selecionada);
  }, [selecionada, localizadas, pronto]);

  // Destaque da obra escolhida: área aproximada e pontos das fotos com GPS.
  useEffect(() => {
    const mod = L.current, d = destaque.current;
    if (!mod || !d) return;
    d.clearLayers();
    if (!obraSel || obraSel.latitude == null || obraSel.longitude == null) return;
    const raio = obraSel.areaM2 ? Math.max(12, Math.sqrt(obraSel.areaM2 / Math.PI)) : 25;
    const area: Circle = mod.circle([obraSel.latitude, obraSel.longitude], { radius: raio, color: "#f28c28", weight: 2, dashArray: "6 6", fillColor: "#f28c28", fillOpacity: 0.12, interactive: false });
    area.addTo(d);
    for (const f of ficha?.id === obraSel.id ? ficha.fotos : []) {
      if (f.latitude == null || f.longitude == null) continue;
      mod.marker([f.latitude, f.longitude], {
        icon: mod.divIcon({ className: "marcador-foto", iconSize: [34, 34], iconAnchor: [17, 17], html: `<img src="/fotos/${encodeURIComponent(f.id)}?mini" alt="">` }),
      }).bindTooltip(textoSeguro(`${f.legenda ?? "Foto"} · ${dataHora(f.em)}`), { direction: "top", offset: [0, -16], className: "mapa-dica" })
        .on("click", () => window.open(`/fotos/${f.id}`, "_blank", "noopener"))
        .addTo(d);
    }
  }, [obraSel, ficha]);

  // Modo de marcar o local de uma obra.
  useEffect(() => {
    const mod = L.current, m = mapa.current;
    if (!mod || !m) return;
    const el = m.getContainer();
    if (!marcando && !marcandoSede) { el.classList.remove("mapa-marcando"); novoPonto.current?.remove(); novoPonto.current = null; return; }
    el.classList.add("mapa-marcando");
    const clicar = (e: { latlng: { lat: number; lng: number } }) => colocarPonto(e.latlng);
    m.on("click", clicar);
    return () => { m.off("click", clicar); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcando, marcandoSede, pronto]);

  function colocarPonto(ll: { lat: number; lng: number }) {
    const mod = L.current, m = mapa.current;
    if (!mod || !m) return;
    setPonto(ll);
    if (novoPonto.current) { novoPonto.current.setLatLng(ll); return; }
    novoPonto.current = mod.marker(ll, {
      draggable: true, icon: mod.divIcon({ className: "marcador-obra marcador-novo", iconSize: [30, 30], iconAnchor: [15, 15], html: "<span></span>" }),
    }).addTo(m);
    novoPonto.current.on("dragend", () => setPonto(novoPonto.current!.getLatLng()));
  }

  function abrirImovel(i: ImovelNoMapa) {
    if (marcando || marcandoSede) return;
    setSelecionada(null); setFicha(null); fichaPedida.current = null;
    setImovelSel(i.id);
    if (i.latitude != null && i.longitude != null) mapa.current?.flyTo([i.latitude, i.longitude], 17, { duration: 0.8 });
  }

  async function abrir(o: ObraNoMapa) {
    if (marcando || marcandoSede) return;
    setImovelSel(null);
    setSelecionada(o.id);
    setErro(null);
    if (o.latitude != null && o.longitude != null) mapa.current?.flyTo([o.latitude, o.longitude], 18, { duration: 0.8 });
    if (ficha?.id === o.id) return;
    fichaPedida.current = o.id;
    setFicha(null);
    setCarregandoFicha(true);
    try {
      const r = await fetch(`/mapa/obra/${o.id}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (fichaPedida.current !== o.id) return; // outra obra foi escolhida enquanto esta carregava
      if (!r.ok) setErro(j.erro ?? "Não foi possível abrir a ficha da obra.");
      else setFicha(j as FichaObra);
    } catch {
      if (fichaPedida.current === o.id) setErro("Sem conexão para abrir a ficha da obra.");
    } finally {
      if (fichaPedida.current === o.id) setCarregandoFicha(false);
    }
  }

  function fechar() {
    fichaPedida.current = null;
    setSelecionada(null);
    setImovelSel(null);
    setFicha(null);
    setCarregandoFicha(false);
    const mod = L.current;
    const pontos = [...localizadas, ...(mostrarImoveis ? imoveisLocalizados : [])];
    if (mod && mapa.current && pontos.length) mapa.current.flyToBounds(limites(mod, pontos), { maxZoom: 16, duration: 0.7 });
  }

  function comecarMarcacao(o: ObraNoMapa) {
    setErro(null); setPonto(null); setMarcando(o);
    if (o.latitude != null && o.longitude != null) mapa.current?.flyTo([o.latitude, o.longitude], 18, { duration: 0.7 });
    caixa.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function minhaLocalizacao() {
    navigator.geolocation?.getCurrentPosition(
      (p) => { const ll = { lat: p.coords.latitude, lng: p.coords.longitude }; mapa.current?.flyTo(ll, 18); if (marcando || marcandoSede) colocarPonto(ll); },
      () => setErro("Não foi possível obter a localização do aparelho."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  function comecarSede() {
    fichaPedida.current = null;
    setSelecionada(null); setImovelSel(null); setFicha(null); setCarregandoFicha(false);
    setErro(null); setPonto(null); setMarcando(null); setAchadosSede(null); setMarcandoSede(true);
    if (sede) mapa.current?.flyTo([sede.latitude, sede.longitude], 17, { duration: 0.7 });
    caixa.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function cancelarSede() { setMarcandoSede(false); setPonto(null); setErro(null); setAchadosSede(null); }
  async function buscarSede(e: React.FormEvent) {
    e.preventDefault();
    if (buscandoSede) return;
    setErro(null); setBuscandoSede(true);
    try {
      const r = await acaoEnderecoDaSede(termoSede);
      if (r.erro) { setErro(r.erro); setAchadosSede(null); return; }
      const lista = r.lista ?? [];
      setAchadosSede(lista);
      if (lista.length === 1) levarSedePara(lista[0]);
    } catch {
      setErro("Sem conexão para buscar o endereço. Marque a sede clicando no mapa.");
    } finally { setBuscandoSede(false); }
  }
  function levarSedePara(x: { lat: number; lon: number }) {
    const ll = { lat: x.lat, lng: x.lon };
    mapa.current?.flyTo(ll, 18, { duration: 0.7 });
    colocarPonto(ll);
  }
  function salvarSede() {
    if (!ponto) return;
    iniciar(async () => {
      const r = await acaoSedeNoPonto(ponto.lat, ponto.lng);
      if (r.erro) { setErro(r.erro); return; }
      cancelarSede();
      router.refresh();
    });
  }

  function salvar() {
    if (!marcando || !ponto) return;
    iniciar(async () => {
      const r = await acaoDefinirLocal(marcando.id, ponto.lat, ponto.lng);
      if (r.erro) { setErro(r.erro); return; }
      setMarcando(null); setPonto(null);
      if (ficha?.id === marcando.id) setFicha({ ...ficha, latitude: ponto.lat, longitude: ponto.lng });
      router.refresh();
    });
  }

  return (
    <div className="mapa-obras">
      <div className="mapa-filtros">
        <div className="chips">
          {imoveis.length > 0 && (
            <button className={`chip ${mostrarImoveis ? "chip-ativo" : ""}`} aria-pressed={mostrarImoveis} onClick={() => setMostrarImoveis((v) => !v)}
              title="Mostra ou esconde os imóveis do órgão no mapa">
              <i className="mapa-ponto mapa-ponto-imovel" />Imóveis <small className="num">{imoveis.length}</small>
            </button>
          )}
          <button className={`chip ${!situacao ? "chip-ativo" : ""}`} onClick={() => setSituacao("")}>Todas <small className="num">{obras.length}</small></button>
          {situacoes.map((s) => (
            <button key={s} className={`chip ${situacao === s ? "chip-ativo" : ""}`} onClick={() => setSituacao(situacao === s ? "" : s)}>
              <i className="mapa-ponto" style={{ background: COR_SITUACAO[s] }} />{ROTULO_SITUACAO[s]} <small className="num">{obras.filter((o) => o.situacao === s).length}</small>
            </button>
          ))}
        </div>
        {semaforoPronto && (
          <div className="chips">
            {(["vermelho", "amarelo", "verde"] as const).map((n) => (
              <button key={n} className={`chip ${nivel === n ? "chip-ativo" : ""}`} onClick={() => setNivel(nivel === n ? "" : n)}>
                <i className="mapa-ponto" style={{ background: COR_NIVEL[n] }} />{ROTULO_NIVEL[n]} <small className="num">{obras.filter((o) => o.nivel === n).length}</small>
              </button>
            ))}
            <span className="mapa-cor-por">
              Cor por
              <button className={`chip ${corPor === "semaforo" ? "chip-ativo" : ""}`} onClick={() => setCorPor("semaforo")}>Semáforo</button>
              <button className={`chip ${corPor === "situacao" ? "chip-ativo" : ""}`} onClick={() => setCorPor("situacao")}>Situação</button>
            </span>
          </div>
        )}
      </div>

      {podeSede && !marcandoSede && !marcando && (
        <div className="mapa-sede-acao nao-imprimir">
          <button type="button" className="botao botao-neutro botao-pequeno" onClick={comecarSede}><Landmark /> {sede && !sede.nome ? "Mudar a sede no mapa" : "Marcar a sede no mapa"}</button>
          <small className="fraco">{sede ? (sede.nome ? `Hoje a sede vem do imóvel ${sede.nome}.` : "Clique no mapa ou busque pelo endereço.") : "Clique no mapa ou busque pelo endereço, sem digitar coordenadas."}</small>
        </div>
      )}
      <div className="mapa-grade">
        <section className="cartao mapa-cartao">
          {marcando && (
            <div className="mapa-barra-marcar">
              <Crosshair />
              <span>{ponto ? <>Local de <b>{marcando.codigo}</b> marcado. Arraste o ponto para ajustar.</> : <>Toque no mapa no local de <b>{marcando.codigo} · {marcando.nome}</b>.</>}</span>
              <span style={{ flex: 1 }} />
              <button className="botao botao-neutro botao-pequeno" onClick={minhaLocalizacao}><LocateFixed /> Minha localização</button>
              <button className="botao botao-primario botao-pequeno" onClick={salvar} disabled={!ponto || salvando}>{salvando ? "Salvando…" : "Salvar local"}</button>
              <button className="botao botao-texto botao-pequeno" onClick={() => { setMarcando(null); setPonto(null); setErro(null); }} aria-label="Cancelar"><X /></button>
            </div>
          )}
          {marcandoSede && (
            <div className="mapa-barra-marcar mapa-barra-sede">
              <Crosshair />
              <span>{ponto ? <>Sede marcada. Arraste o ponto para ajustar e salve.</> : <>Toque no mapa no local da <b>sede</b> ou busque pelo endereço.</>}</span>
              <span style={{ flex: 1 }} />
              <button className="botao botao-primario botao-pequeno" onClick={salvarSede} disabled={!ponto || salvando}>{salvando ? "Salvando…" : "Salvar sede"}</button>
              <button className="botao botao-texto botao-pequeno" onClick={cancelarSede} aria-label="Cancelar"><X /></button>
              <form className="mapa-busca-sede" onSubmit={buscarSede} role="search">
                <input type="search" className="entrada-texto" value={termoSede} onChange={(e) => setTermoSede(e.target.value)} placeholder="Rua, número, bairro e cidade" aria-label="Endereço da sede" minLength={3} required />
                <button className="botao botao-neutro botao-pequeno" disabled={buscandoSede}><Search /> {buscandoSede ? "Buscando…" : "Buscar endereço"}</button>
              </form>
              {achadosSede && (achadosSede.length === 0
                ? <p className="mapa-achados-vazio">Endereço não encontrado. Tente com a cidade ou marque clicando no mapa.</p>
                : achadosSede.length > 1 && <ul className="mapa-achados" aria-label="Endereços encontrados">
                  {achadosSede.map((x, i) => <li key={i}><button type="button" onClick={() => levarSedePara(x)}><MapPin /> {x.nome}</button></li>)}
                </ul>)}
            </div>
          )}
          {erro && <div className="aviso aviso-erro" style={{ margin: "0 0 10px" }}>{erro}</div>}
          <div className="mapa-moldura">
            <div ref={caixa} className="mapa-tela" role="region" aria-label="Mapa das obras" />
            <div className="mapa-fundos" role="group" aria-label="Fundo do mapa">
              <button className={fundo === "satelite" ? "ativo" : ""} onClick={() => setFundo("satelite")} aria-pressed={fundo === "satelite"}>Satélite</button>
              <button className={fundo === "ruas" ? "ativo" : ""} onClick={() => setFundo("ruas")} aria-pressed={fundo === "ruas"}>Mapa</button>
            </div>
          </div>
          <div className="mapa-legenda">
            {corPor === "semaforo" && semaforoPronto
              ? <>{(["verde", "amarelo", "vermelho"] as const).map((n) => <span key={n}><i className="mapa-ponto" style={{ background: COR_NIVEL[n] }} />{ROTULO_NIVEL[n]}</span>)}<span><i className="mapa-ponto" style={{ background: SEM_SEMAFORO }} />Fora do painel gerencial</span></>
              : situacoes.map((s) => <span key={s}><i className="mapa-ponto" style={{ background: COR_SITUACAO[s] }} />{ROTULO_SITUACAO[s]}</span>)}
            {mostrarImoveis && imoveisLocalizados.length > 0 && <span><i className="mapa-ponto mapa-ponto-imovel" />Imóvel</span>}
            {sede && <span><i className="mapa-ponto" style={{ background: "#502c83" }} />Sede</span>}
            {obraSel && <span><i className="mapa-area" />Área aproximada da obra</span>}
          </div>
        </section>

        {imovelAberto ? (
          <FichaImovel imovel={imovelAberto} aoFechar={fechar} aoAbrirObra={(id) => { const o = obras.find((x) => x.id === id); if (o) abrir(o); }} />
        ) : obraSel ? (
          <div className="grade">
            <Ficha obra={obraSel} ficha={ficha?.id === obraSel.id ? ficha : null} carregando={carregandoFicha} podeEditar={podeEditar}
              aoFechar={fechar} aoCorrigirLocal={() => comecarMarcacao(obraSel)} />
            {sede && obraSel.latitude != null && obraSel.longitude != null && <div className="cartao">
              <Deslocamento key={obraSel.id} obra={obraSel.id} codigo={obraSel.codigo} sede={sede} destino={{ latitude: obraSel.latitude, longitude: obraSel.longitude }} />
            </div>}
          </div>
        ) : (
          <aside className="cartao mapa-lista">
            <h2 className="cartao-titulo">Obras no mapa <span className="fraco num">{localizadas.length}</span></h2>
            {localizadas.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma obra localizada com este filtro.</p> : (
              <ul>
                {localizadas.map((o) => (
                  <li key={o.id}>
                    <button className="mapa-item" onClick={() => abrir(o)}>
                      <i className="mapa-ponto" style={{ background: cor(o) }} />
                      <span style={{ minWidth: 0 }}>
                        <b>{o.codigo} · {o.nome}</b>
                        <small>{[o.municipio, ROTULO_SITUACAO[o.situacao], o.executadoPct != null ? `${pct(o.executadoPct)} medido` : null].filter(Boolean).join(" · ")}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {imoveis.length > 0 && (
              <>
                <h3 className="subtitulo-secao">Imóveis <span className="fraco num">{imoveisLocalizados.length}</span></h3>
                {imoveisLocalizados.length === 0 && <p className="cartao-sub">Nenhum imóvel localizado ainda.</p>}
                <ul>
                  {imoveisLocalizados.map((i) => (
                    <li key={i.id}>
                      <button className="mapa-item" onClick={() => abrirImovel(i)}>
                        <i className="mapa-ponto mapa-ponto-imovel" />
                        <span style={{ minWidth: 0 }}>
                          <b>{i.nome}</b>
                          <small>{[ROTULO_TIPO_IMOVEL[i.tipo], i.municipio, i.emAndamento ? `${i.emAndamento} em andamento` : null, i.manutencoes ? `${i.manutencoes} em manutenção` : null].filter(Boolean).join(" · ")}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {imoveisSemLocal.length > 0 && (
                  <>
                    <h3 className="subtitulo-secao">Imóveis sem localização <span className="fraco num">{imoveisSemLocal.length}</span></h3>
                    <ul>
                      {imoveisSemLocal.map((i) => (
                        <li key={i.id}>
                          <div className="mapa-item mapa-item-sem">
                            <span style={{ minWidth: 0 }}>
                              <Link href={`/imoveis/${i.id}`}><b>{i.nome}</b></Link>
                              <small>{[i.endereco, i.municipio].filter(Boolean).join(" · ") || "Sem endereço"}</small>
                            </span>
                          </div>
                          {podeEditar && <Link href={`/imoveis/${i.id}/editar`} className="botao botao-neutro botao-pequeno"><MapPin /> Endereço</Link>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
            {semLocal.length > 0 && (
              <>
                <h3 className="subtitulo-secao">Obras sem localização <span className="fraco num">{semLocal.length}</span></h3>
                <ul>
                  {semLocal.map((o) => (
                    <li key={o.id}>
                      <div className="mapa-item mapa-item-sem">
                        <span style={{ minWidth: 0 }}>
                          <Link href={`/obras/${o.id}`}><b>{o.codigo} · {o.nome}</b></Link>
                          <small><EtiquetaSituacao situacao={o.situacao} /></small>
                        </span>
                      </div>
                      {podeEditar && <button className="botao botao-neutro botao-pequeno" onClick={() => comecarMarcacao(o)}><MapPin /> Marcar</button>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ficha da obra
// ---------------------------------------------------------------------------
function Ficha({ obra, ficha, carregando, podeEditar, aoFechar, aoCorrigirLocal }: {
  obra: ObraNoMapa; ficha: FichaObra | null; carregando: boolean; podeEditar: boolean; aoFechar: () => void; aoCorrigirLocal: () => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const lat = ficha?.latitude ?? obra.latitude, lon = ficha?.longitude ?? obra.longitude;
  const temLocal = lat != null && lon != null;
  const copiar = async () => {
    if (!temLocal) return;
    try { await navigator.clipboard.writeText(`${lat!.toFixed(6)}, ${lon!.toFixed(6)}`); setCopiado(true); setTimeout(() => setCopiado(false), 1800); } catch { /* sem permissão */ }
  };
  const linha = (k: string, v: React.ReactNode) => (v == null || v === "" ? null : <><dt>{k}</dt><dd>{v}</dd></>);

  return (
    <aside className="cartao mapa-ficha" aria-label={`Ficha da obra ${obra.codigo}`}>
      <div className="ficha-topo">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo num">{obra.codigo}</div>
          <h2 className="ficha-titulo">{obra.nome}</h2>
          <div className="ficha-etiquetas">
            <EtiquetaSituacao situacao={obra.situacao} />
            {obra.nivel && <span className={`etiqueta ${obra.nivel === "vermelho" ? "et-vermelha" : obra.nivel === "amarelo" ? "et-laranja" : "et-verde"}`}>{ROTULO_NIVEL[obra.nivel]}</span>}
          </div>
        </div>
        <button className="redondo-claro" onClick={aoFechar} aria-label="Fechar ficha" title="Fechar"><X /></button>
      </div>

      <div className="ficha-acoes">
        <Link href={`/obras/${obra.id}`} className="botao botao-primario botao-pequeno"><ExternalLink /> Abrir obra</Link>
        {temLocal && <>
          <a href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`} target="_blank" rel="noreferrer" className="botao botao-neutro botao-pequeno"><ScanEye /> Street View</a>
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`} target="_blank" rel="noreferrer" className="botao botao-neutro botao-pequeno"><Navigation /> Rota</a>
        </>}
        {podeEditar && <button className="botao botao-texto botao-pequeno" onClick={aoCorrigirLocal}><MapPin /> Corrigir local</button>}
      </div>

      {carregando && !ficha && <div className="esqueleto" style={{ marginTop: 16 }}><span className="esq esq-linha" /><span className="esq esq-cartao" style={{ height: 120 }} /><span className="esq esq-linha" /></div>}

      {ficha && (
        <div className="ficha-corpo">
          <section>
            <h3>Localização</h3>
            <dl>
              {linha("Endereço", ficha.endereco)}
              {linha("Município", [ficha.municipio, ficha.uf].filter(Boolean).join(" / "))}
              {temLocal && linha("Coordenadas", <span className="ficha-coord num">{coord(lat!)}, {coord(lon!)} <button onClick={copiar} aria-label="Copiar coordenadas" title="Copiar"><Copy /></button>{copiado && <small>copiado</small>}</span>)}
            </dl>
          </section>

          {(obra.previstoPct != null || obra.executadoPct != null) && (
            <section>
              <h3>Andamento</h3>
              {obra.previstoPct != null && <Barra rotulo="Previsto até hoje" valor={obra.previstoPct} cor="#7b8c93" />}
              {obra.realizadoPct != null && <Barra rotulo="Executado (físico)" valor={obra.realizadoPct} cor="#f28c28" />}
              {obra.executadoPct != null && <Barra rotulo="Medido (financeiro)" valor={obra.executadoPct} cor="#0b7d8a" />}
            </section>
          )}

          {obra.motivos.length > 0 && (
            <section>
              <h3>Alertas</h3>
              <ul className="ficha-alertas">
                {obra.motivos.map((m, i) => <li key={i} className={m.nivel === "vermelho" ? "motivo-vermelho" : "motivo-amarelo"}><Link href={m.href}>{m.texto}</Link></li>)}
              </ul>
            </section>
          )}

          {ficha.contratos && ficha.contratos.length > 0 && (
            <section>
              <h3>{ficha.contratos.length === 1 ? "Contrato" : "Contratos"}</h3>
              {ficha.contratos.map((k) => (
                <div key={k.id} className="ficha-bloco">
                  <Link href={`/contratos/${k.id}`} className="forte">Contrato {k.numero}</Link>
                  <dl>
                    {linha("Executor", k.empresa ? `${k.empresa}${k.cnpj ? ` · ${k.cnpj}` : ""}` : "Execução direta")}
                    {linha("Valor atual", <span className="num">{moeda(k.valor)}</span>)}
                    {linha("Medido", <span className="num">{moeda(k.medido)} ({pct(k.executadoPct)})</span>)}
                    {linha("Pago", <span className="num">{moeda(k.pago)}</span>)}
                    {linha("Saldo", <span className="num">{moeda(k.saldo)}</span>)}
                    {linha("Término previsto", dataBr(k.terminoPrevisto))}
                    {linha("Vigência", k.vigenciaFim ? `${dataBr(k.vigenciaFim)}${k.diasParaVencer != null ? (k.diasParaVencer < 0 ? ` · encerrada há ${-k.diasParaVencer} dias` : ` · ${k.diasParaVencer} dias`) : ""}` : null)}
                    {linha("Aditivos", k.aditivos ? String(k.aditivos) : null)}
                    {linha("Gestor", k.gestor)}
                    {linha("Fiscal", k.fiscal)}
                  </dl>
                </div>
              ))}
            </section>
          )}

          {ficha.diario && (
            <section>
              <h3>Campo</h3>
              {ficha.diario.ultimo ? (
                <div className="ficha-bloco">
                  <Link href={`/diario/${ficha.diario.ultimo.id}`} className="forte">Diário nº {ficha.diario.ultimo.numero} · {dataBr(ficha.diario.ultimo.data)}</Link>
                  <dl>
                    {linha("Situação", `${ficha.diario.ultimo.situacao}${ficha.diario.ultimo.visto ? " · com visto" : ""}`)}
                    {linha("Clima", ficha.diario.ultimo.clima)}
                    {linha("Condição", ficha.diario.ultimo.condicao)}
                    {linha("Efetivo", ficha.diario.ultimo.efetivo ? `${ficha.diario.ultimo.efetivo} ${ficha.diario.ultimo.efetivo === 1 ? "pessoa" : "pessoas"}` : null)}
                  </dl>
                  {ficha.diario.ultimo.relato && <p className="ficha-relato">{ficha.diario.ultimo.relato}</p>}
                </div>
              ) : <p className="cartao-sub">Nenhum diário registrado.</p>}
              <div className="ficha-numeros">
                <div><b className="num">{ficha.diario.noMes}</b><span>diários no mês</span></div>
                <div><b className="num">{ficha.diario.semVisto}</b><span>sem visto</span></div>
                <div><b className="num">{num(ficha.diario.horasParadas, 1)} h</b><span>paradas</span></div>
                <div><b className="num">{ficha.diario.diasChuva}</b><span>dias de chuva</span></div>
              </div>
            </section>
          )}

          {(ficha.equipeHoje || ficha.qualidade || ficha.seguranca) && (
            <section>
              <h3>Hoje na obra</h3>
              <div className="ficha-numeros">
                {ficha.equipeHoje && <><div><b className="num">{ficha.equipeHoje.pessoas}</b><span>pessoas alocadas</span></div><div><b className="num">{ficha.equipeHoje.equipamentos}</b><span>equipamentos</span></div></>}
                {ficha.qualidade && <div className={ficha.qualidade.graves ? "ficha-alerta" : ""}><b className="num">{ficha.qualidade.abertas}</b><span>não conformidades abertas{ficha.qualidade.graves ? ` · ${ficha.qualidade.graves} graves` : ""}</span></div>}
                {ficha.seguranca && <div><b className="num">{ficha.seguranca.diasSemAcidente ?? "—"}</b><span>dias sem acidente</span></div>}
                {ficha.seguranca && ficha.seguranca.abertas > 0 && <div className="ficha-alerta"><b className="num">{ficha.seguranca.abertas}</b><span>ocorrências de segurança abertas</span></div>}
              </div>
            </section>
          )}

          {ficha.fotos.length > 0 && (
            <section>
              <h3>Fotos recentes</h3>
              <div className="ficha-fotos">
                {ficha.fotos.map((f) => (
                  <a key={f.id} href={`/fotos/${f.id}`} target="_blank" rel="noreferrer" title={`${f.legenda ?? "Foto"} · ${dataHora(f.em)}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/fotos/${f.id}?mini`} alt={f.legenda ?? "Foto da obra"} loading="lazy" />
                    <span>{dataHora(f.em).slice(0, 5)}{f.latitude != null ? " · GPS" : ""}</span>
                  </a>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3>Identificação</h3>
            <dl>
              {linha("Tipo", ficha.tipo)}
              {linha("Execução", ficha.forma)}
              {linha("Área", ficha.areaM2 != null ? `${num(ficha.areaM2, 2)} m²` : null)}
              {linha("Extensão", ficha.extensaoM != null ? `${num(ficha.extensaoM, 2)} m` : null)}
              {linha("Fonte de recurso", ficha.fonteRecurso)}
              {linha("Convênio", ficha.convenio)}
              {linha("Processo", ficha.processo)}
              {linha("Licitação", ficha.licitacao)}
              {linha("ART/RRT", ficha.art)}
              {linha("Ordem de serviço", ficha.ordemServico ? `${ficha.ordemServico}${ficha.ordemServicoData ? ` · ${dataBr(ficha.ordemServicoData)}` : ""}` : null)}
              {linha("Início previsto", ficha.inicioPrevisto ? dataBr(ficha.inicioPrevisto) : null)}
              {linha("Fim previsto", ficha.fimPrevisto ? dataBr(ficha.fimPrevisto) : null)}
            </dl>
          </section>

          {ficha.responsaveis.length > 0 && (
            <section>
              <h3>Equipe da obra no sistema</h3>
              <dl>{ficha.responsaveis.map((r, i) => <span key={i} style={{ display: "contents" }}>{linha(r.papel, r.nome)}</span>)}</dl>
            </section>
          )}
        </div>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Resumo do imóvel
// ---------------------------------------------------------------------------
function FichaImovel({ imovel: i, aoFechar, aoAbrirObra }: { imovel: ImovelNoMapa; aoFechar: () => void; aoAbrirObra: (id: string) => void }) {
  const local = [i.endereco, i.cep ? `CEP ${i.cep.slice(0, 5)}-${i.cep.slice(5)}` : null, `${i.municipio} / ${i.uf}`].filter(Boolean).join(" · ");
  return (
    <aside className="cartao mapa-ficha" aria-label={`Resumo do imóvel ${i.nome}`}>
      <div className="ficha-topo">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">{ROTULO_TIPO_IMOVEL[i.tipo]}{i.codigo ? ` · ${i.codigo}` : ""}</div>
          <h2 className="ficha-titulo">{i.nome}</h2>
          <div className="ficha-etiquetas">
            <span className={`etiqueta ${i.situacao === "ativo" ? "et-verde" : "et-neutra"}`}>{i.situacao === "ativo" ? "Ativo" : "Inativo"}</span>
          </div>
        </div>
        <button className="redondo-claro" onClick={aoFechar} aria-label="Fechar resumo" title="Fechar"><X /></button>
      </div>
      <div className="ficha-acoes">
        <Link href={`/imoveis/${i.id}`} className="botao botao-primario botao-pequeno"><Landmark /> Abrir imóvel</Link>
        <Link href={`/imoveis/${i.id}/relatorio`} className="botao botao-neutro botao-pequeno"><FileText /> Relatório</Link>
        {i.latitude != null && <a href={`https://www.google.com/maps/dir/?api=1&destination=${i.latitude},${i.longitude}`} target="_blank" rel="noreferrer" className="botao botao-neutro botao-pequeno"><Navigation /> Rota</a>}
      </div>
      <div className="ficha-corpo">
        <section>
          <h3>Localização</h3>
          <p className="cartao-sub">{local}</p>
        </section>
        <section>
          <h3>Resumo</h3>
          <div className="ficha-numeros">
            <div title="Obras contratadas, em execução ou paralisadas"><b className="num">{i.emAndamento}</b><span><Building2 aria-hidden="true" /> obras em andamento</span></div>
            <div title="Obras do tipo reforma e manutenção predial que ainda não terminaram"><b className="num">{i.manutencoes}</b><span><Wrench aria-hidden="true" /> manutenções</span></div>
            <div title="Orçamentos ativos do imóvel, com e sem obra"><b className="num">{i.orcamentos}</b><span><Calculator aria-hidden="true" /> orçamentos{i.orcamentosSemObra ? ` · ${i.orcamentosSemObra} sem obra` : ""}</span></div>
            <div title="Obras concluídas ou recebidas"><b className="num">{i.concluidas}</b><span>obras concluídas</span></div>
          </div>
          {i.orcadoAprovado > 0 && <p className="cartao-sub" style={{ marginTop: 8 }}>Orçado em orçamentos aprovados: <b className="num">{moeda(i.orcadoAprovado)}</b></p>}
        </section>
        {i.obrasEmAndamento.length > 0 && (
          <section>
            <h3>Obras em andamento</h3>
            <ul className="ficha-lista">
              {i.obrasEmAndamento.map((o) => (
                <li key={o.id}>
                  <button type="button" className="mapa-item" onClick={() => aoAbrirObra(o.id)}>
                    <i className="mapa-ponto" style={{ background: COR_SITUACAO[o.situacao as Situacao] ?? SEM_SEMAFORO }} />
                    <span style={{ minWidth: 0 }}><b>{o.codigo} · {o.nome}</b><small>{ROTULO_SITUACAO[o.situacao as Situacao] ?? o.situacao}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {i.obras === 0 && i.orcamentos === 0 && <p className="cartao-sub">Nenhuma obra ou orçamento neste imóvel.</p>}
      </div>
    </aside>
  );
}

function rotuloImovel(i: ImovelNoMapa): HTMLElement {
  const el = document.createElement("div");
  const b = document.createElement("b");
  b.textContent = i.nome;
  const s = document.createElement("span");
  s.textContent = [ROTULO_TIPO_IMOVEL[i.tipo], `${i.emAndamento} em andamento`, `${i.orcamentos} orçamentos`].join(" · ");
  el.append(b, s);
  return el;
}

function Barra({ rotulo, valor, cor }: { rotulo: string; valor: number; cor: string }) {
  const v = Math.max(0, Math.min(100, valor));
  return (
    <div className="ficha-barra">
      <div><span>{rotulo}</span><b className="num">{pct(valor)}</b></div>
      <i><em style={{ width: `${v}%`, background: cor }} /></i>
    </div>
  );
}

/** Texto do marcador, montado com nós de texto: o nome da obra nunca vira HTML. */
function rotuloMarcador(o: ObraNoMapa): HTMLElement {
  const el = document.createElement("div");
  const b = document.createElement("b");
  b.textContent = `${o.codigo} · ${o.nome}`;
  const s = document.createElement("span");
  s.textContent = [ROTULO_SITUACAO[o.situacao], o.municipio].filter(Boolean).join(" · ");
  el.append(b, s);
  return el;
}

function textoSeguro(t: string): HTMLElement {
  const el = document.createElement("span");
  el.textContent = t;
  return el;
}

function limites(mod: typeof import("leaflet"), pontos: { latitude: number | null; longitude: number | null }[]) {
  return mod.latLngBounds(pontos.map((o) => [o.latitude!, o.longitude!] as [number, number])).pad(0.25);
}

/** Respostas já conferidas: quadro (nível/linha/coluna) -> tem imagem. */
const disponibilidade = new Map<string, Promise<boolean>>();

/** Se todos os quadros que cobrem a vista têm imagem de satélite no nível pedido. Na dúvida, responde que não. */
function temImagem(mod: typeof import("leaflet"), m: MapaLeaflet, nivel: number): Promise<boolean> {
  const centro = m.project(m.getCenter(), nivel);
  const meia = m.getSize().multiplyBy(Math.pow(2, nivel - m.getZoom()) / 2);
  const min = centro.subtract(meia).divideBy(256).floor(), max = centro.add(meia).divideBy(256).floor();
  // Confere no máximo uma janela de 8 x 8 quadros em volta do centro.
  const meio = mod.point((min.x + max.x) >> 1, (min.y + max.y) >> 1);
  const x0 = Math.max(min.x, meio.x - 4), y0 = Math.max(min.y, meio.y - 4);
  const w = Math.min(max.x - x0 + 1, 8), h = Math.min(max.y - y0 + 1, 8);
  const chave = `${nivel}/${y0}/${x0}/${w}/${h}`;
  let p = disponibilidade.get(chave);
  if (!p) {
    p = fetch(`${SATELITE_DISPONIVEL}/${nivel}/${y0}/${x0}/${w}/${h}?f=json`, { referrerPolicy: "no-referrer" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { valid?: boolean; data?: number[] } | null) => !!j?.valid && Array.isArray(j.data) && j.data.length > 0 && j.data.every((v) => v === 1))
      .catch(() => false);
    disponibilidade.set(chave, p);
  }
  return p;
}

/** Maior aproximação com imagem real para a vista atual (entre o nível garantido e o máximo da Esri). */
async function nivelDeImagem(mod: typeof import("leaflet"), m: MapaLeaflet): Promise<number> {
  const z = Math.round(m.getZoom());
  if (z <= SATELITE_GARANTIDO) return SATELITE_GARANTIDO;
  for (let nivel = Math.min(z, SATELITE_MAXIMO); nivel > SATELITE_GARANTIDO; nivel--)
    if (await temImagem(mod, m, nivel)) return nivel;
  return SATELITE_GARANTIDO;
}
