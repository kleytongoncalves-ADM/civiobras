"use client";

// O leitor de IFC (web-ifc, vários MB) só roda no navegador. Carregado assim, fica fora do código do servidor,
// o que mantém o Worker da Cloudflare dentro do limite de tempo de partida.
import dynamic from "next/dynamic";

export const LeitorIfc = dynamic(() => import("./LeitorIfc").then((m) => m.LeitorIfc), {
  ssr: false,
  loading: () => <p className="subtitulo">Carregando o leitor de IFC…</p>,
});
