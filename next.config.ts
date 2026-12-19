import { abasCivi } from "./src/lib/areas-civi";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Sistema interno e autenticado: todas as páginas são renderizadas a cada requisição.
  serverExternalPackages: ["pg"],
  poweredByHeader: false,
  // Documentos da obra chegam por formulário, com arquivos de até 4 MB.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  // A logo entra nas planilhas exportadas: o arquivo precisa ir junto com as rotas de exportação.
  outputFileTracingIncludes: { "/**/excel": ["./public/marca/logo.png"] },
  async rewrites() {
    return {
      beforeFiles: abasCivi.map(({ source, destination, secao }) => ({
        source: source.replace(":id", ":id([0-9a-fA-F-]{36})"),
        has: [{ type: "query" as const, key: "secao", value: secao }],
        destination,
      })),
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          // Câmera e localização ficam só para o próprio sistema (fotos e posição no diário de campo).
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), browsing-topics=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
