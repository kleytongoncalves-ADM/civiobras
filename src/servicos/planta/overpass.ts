/**
 * Consulta de vias no Overpass API (OpenStreetMap), usada pelo navegador e pelo servidor.
 * O servidor principal (overpass-api.de) bloqueia faixas de IP de nuvem (AWS e Azure), onde a Vercel roda;
 * por isso a busca sai primeiro do navegador de quem está usando e só depois tenta pelo servidor.
 * Cada consulta passa pelos servidores públicos em ordem até um responder.
 */
import type { LatLon, ViaOsm } from "./rua-mapa";
import { TIPOS_DE_VIA } from "./rua-mapa";

export const SERVIDORES_OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

export type Caixa = [number, number, number, number]; // sul, oeste, norte, leste
export type RespostaVias = { vias: ViaOsm[]; dataOrigem: string };

/** Arredonda e confere o retângulo. Devolve a mensagem de erro, se houver. */
export function conferirCaixa(caixa: Caixa): { caixa: Caixa } | { erro: string } {
  const [s, w, n, e] = caixa.map((v) => Math.round(Number(v) * 1e6) / 1e6) as Caixa;
  if (![s, w, n, e].every(Number.isFinite) || s >= n || w >= e) return { erro: "Área inválida." };
  if ((n - s) * 111 > 2.5 || (e - w) * 111 * Math.cos(s * Math.PI / 180) > 2.5) return { erro: "A área passou de 2,5 km de lado. Recorte uma área menor." };
  return { caixa: [s, w, n, e] };
}

export function consultaDeVias([s, w, n, e]: Caixa): string {
  return `[out:json][timeout:25];way["highway"~"^(${TIPOS_DE_VIA.join("|")})$"](${s},${w},${n},${e});out tags geom;`;
}

type JsonOverpass = { osm3s?: { timestamp_osm_base?: string }; remark?: string; elements?: { type: string; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] };

/** Converte a resposta do Overpass nas vias usadas pela importação. */
export function lerOverpass(j: JsonOverpass): RespostaVias {
  const num = (v?: string) => { const n = Number(String(v ?? "").replace(",", ".").replace(/\s*m$/, "")); return Number.isFinite(n) && n > 0 ? n : undefined; };
  const vias: ViaOsm[] = (j.elements ?? []).filter((x) => x.type === "way" && x.geometry && x.geometry.length >= 2).map((x) => ({
    id: x.id, nome: x.tags?.name ?? "", highway: x.tags?.highway ?? "road",
    geometria: x.geometry!.map((g) => [g.lat, g.lon] as LatLon),
    largura: num(x.tags?.width), faixas: num(x.tags?.lanes), sentidoUnico: x.tags?.oneway === "yes",
  }));
  return { vias, dataOrigem: j.osm3s?.timestamp_osm_base ?? "" };
}

/**
 * Tenta cada servidor até um devolver JSON válido. Resposta com "remark" de erro e sem vias
 * (tempo esgotado ou falta de memória no servidor) conta como falha e passa para o próximo.
 */
export async function buscarViasOverpass(caixa: Caixa, opcoes: { servidores?: string[]; cabecalhos?: Record<string, string>; tempo?: number } = {}): Promise<RespostaVias | null> {
  const corpo = `data=${encodeURIComponent(consultaDeVias(caixa))}`;
  for (const url of opcoes.servidores ?? SERVIDORES_OVERPASS) {
    try {
      const r = await fetch(url, { method: "POST", body: corpo, signal: AbortSignal.timeout(opcoes.tempo ?? 20000),
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", ...opcoes.cabecalhos } });
      if (!r.ok) continue;
      const j = (await r.json()) as JsonOverpass;
      if (!Array.isArray(j.elements) || (j.remark && /error|timed out|out of memory/i.test(j.remark) && !j.elements.length)) continue;
      return lerOverpass(j);
    } catch { /* próximo servidor */ }
  }
  return null;
}
