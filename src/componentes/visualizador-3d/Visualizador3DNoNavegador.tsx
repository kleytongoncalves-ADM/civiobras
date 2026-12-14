"use client";

// A vista 3D (three.js e física) só roda no navegador. Carregada assim, fica fora do código do servidor,
// o que mantém o Worker da Cloudflare dentro do limite de tempo de partida.
import dynamic from "next/dynamic";

export const Visualizador3D = dynamic(() => import("./Visualizador3D").then((m) => m.Visualizador3D), {
  ssr: false,
  loading: () => <div className="mc-3d-carregando">Montando a vista 3D…</div>,
});
