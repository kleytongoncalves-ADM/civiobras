/**
 * Busca de endereço e de ruas para a importação pelo mapa, feita pelo servidor.
 * - Endereço: Nominatim (OpenStreetMap), uma busca por vez, com identificação do sistema e cache,
 *   como pede a política de uso do serviço. Sem busca automática enquanto se digita.
 * - Ruas: Overpass API, só as vias (`highway`) do retângulo da seleção, com a data da base.
 * Os endereços podem ser trocados por um serviço próprio pelas variáveis GEOCODIFICADOR_URL e OVERPASS_URL.
 */
import { readFile } from "node:fs/promises";
import { ErroDeRegra } from "../lib/db";
import type { LatLon, ViaOsm } from "./planta/rua-mapa";
import { TIPOS_DE_VIA } from "./planta/rua-mapa";

const AGENTE = "CiviObras/1.0 (orcamento de obras publicas)";
const NOMINATIM = process.env.GEOCODIFICADOR_URL || "https://nominatim.openstreetmap.org/search";
const OVERPASS = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";

export type Endereco = { nome: string; lat: number; lon: number; caixa?: [number, number, number, number] };

const cache = new Map<string, { em: number; valor: unknown }>();
const VALIDADE = 24 * 3600 * 1000;
let ultimaBusca = 0;

/** Endereço `file:` aponta um JSON local no lugar do serviço (homologação sem acesso à internet). */
async function arquivoLocal(url: string): Promise<unknown | null> {
  if (!url.startsWith("file:")) return null;
  return JSON.parse(await readFile(new URL(url), "utf8"));
}

async function guardado<T>(chave: string, f: () => Promise<T>): Promise<T> {
  const c = cache.get(chave);
  if (c && Date.now() - c.em < VALIDADE) return c.valor as T;
  const valor = await f();
  cache.set(chave, { em: Date.now(), valor });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return valor;
}

export async function buscarEndereco(termo: string): Promise<Endereco[]> {
  const q = termo.trim().slice(0, 160);
  if (q.length < 3) throw new ErroDeRegra("Digite pelo menos 3 letras do endereço.");
  return guardado(`end:${q.toLowerCase()}`, async () => {
    const local = (await arquivoLocal(NOMINATIM)) as { termo: string; resultados: Endereco[] }[] | null;
    if (local) return local.find((x) => q.toLowerCase().includes(x.termo))?.resultados ?? [];
    // Uma requisição por segundo no máximo (política do Nominatim).
    const espera = 1100 - (Date.now() - ultimaBusca);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultimaBusca = Date.now();
    const url = `${NOMINATIM}?format=jsonv2&limit=6&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, { headers: { "User-Agent": AGENTE, Accept: "application/json" }, signal: AbortSignal.timeout(12000) }).catch(() => null);
    if (!r || !r.ok) throw new ErroDeRegra("A busca de endereço não respondeu. Tente de novo ou navegue no mapa.");
    const lista = (await r.json()) as { display_name: string; lat: string; lon: string; boundingbox?: string[] }[];
    return lista.map((x) => ({ nome: x.display_name, lat: Number(x.lat), lon: Number(x.lon),
      ...(x.boundingbox ? { caixa: x.boundingbox.map(Number) as [number, number, number, number] } : {}) }));
  });
}

/** Vias do OSM dentro do retângulo (sul, oeste, norte, leste). Limite de cerca de 2 km de lado. */
export async function viasNaCaixa(caixa: [number, number, number, number]): Promise<{ vias: ViaOsm[]; dataOrigem: string }> {
  const [s, w, n, e] = caixa.map((v) => Math.round(v * 1e6) / 1e6);
  if (![s, w, n, e].every(Number.isFinite) || s >= n || w >= e) throw new ErroDeRegra("Área inválida.");
  if ((n - s) * 111 > 2.5 || (e - w) * 111 * Math.cos(s * Math.PI / 180) > 2.5) throw new ErroDeRegra("A área passou de 2,5 km de lado. Selecione um trecho menor.");
  return guardado(`vias:${s},${w},${n},${e}`, async () => {
    const local = await arquivoLocal(OVERPASS);
    if (local) return lerOverpass(local as Parameters<typeof lerOverpass>[0]);
    const filtro = TIPOS_DE_VIA.join("|");
    const consulta = `[out:json][timeout:25];way["highway"~"^(${filtro})$"](${s},${w},${n},${e});out tags geom;`;
    const r = await fetch(OVERPASS, { method: "POST", headers: { "User-Agent": AGENTE, "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(consulta)}`, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!r || !r.ok) throw new ErroDeRegra("O serviço de ruas do OpenStreetMap não respondeu. Tente de novo ou desenhe a rua à mão na planta.");
    return lerOverpass(await r.json());
  });
}

/** Converte a resposta do Overpass nas vias usadas pela importação. */
export function lerOverpass(j: { osm3s?: { timestamp_osm_base?: string }; elements?: { type: string; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[] }) {
  const num = (v?: string) => { const n = Number(String(v ?? "").replace(",", ".").replace(/\s*m$/, "")); return Number.isFinite(n) && n > 0 ? n : undefined; };
  const vias: ViaOsm[] = (j.elements ?? []).filter((x) => x.type === "way" && x.geometry && x.geometry.length >= 2).map((x) => ({
    id: x.id, nome: x.tags?.name ?? "", highway: x.tags?.highway ?? "road",
    geometria: x.geometry!.map((g) => [g.lat, g.lon] as LatLon),
    largura: num(x.tags?.width), faixas: num(x.tags?.lanes), sentidoUnico: x.tags?.oneway === "yes",
  }));
  return { vias, dataOrigem: j.osm3s?.timestamp_osm_base ?? "" };
}
