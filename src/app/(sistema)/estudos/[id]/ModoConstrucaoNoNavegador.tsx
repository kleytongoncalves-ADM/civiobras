"use client";

// O modo construção (desenho, 3D, leitura de PDF/DXF e OCR) só roda no navegador. Carregado assim, fica fora
// do código do servidor, o que mantém o Worker da Cloudflare dentro do limite de tempo de partida.
import dynamic from "next/dynamic";

export const ModoConstrucao = dynamic(() => import("./ModoConstrucao").then((m) => m.ModoConstrucao), {
  ssr: false,
  loading: () => <div className="mc-3d-carregando">Abrindo o modo construção…</div>,
});
