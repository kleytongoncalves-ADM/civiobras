"use client";

// O mapa (Leaflet) só roda no navegador. Carregado assim, fica fora do código do servidor,
// o que mantém o Worker da Cloudflare dentro do limite de tempo de partida.
import dynamic from "next/dynamic";

export const MapaObras = dynamic(() => import("./MapaObras").then((m) => m.MapaObras), {
  ssr: false,
  loading: () => <div className="nv-mapa carregando">Carregando o mapa…</div>,
});
