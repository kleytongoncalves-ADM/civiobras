/**
 * Busca de endereço e de ruas para a importação pelo mapa, feita pelo servidor.
 * - Endereço: Nominatim (OpenStreetMap), uma busca por vez, com identificação do sistema e cache,
 *   como pede a política de uso do serviço. Sem busca automática enquanto se digita.
 * - Ruas: Overpass API, só as vias (`highway`) do retângulo da seleção, com a data da base.
 * Os endereços podem ser trocados por um serviço próprio pelas variáveis GEOCODIFICADOR_URL e OVERPASS_URL.
 */
import { readFile } from "node:fs/promises";
import { ErroDeRegra } from "../lib/db";
import type { ViaOsm } from "./planta/rua-mapa";
import { SERVIDORES_OVERPASS, buscarViasOverpass, conferirCaixa, lerOverpass, type Caixa } from "./planta/overpass";

export { lerOverpass };

const AGENTE = "CiviObras/1.0 (orcamento de obras publicas)";
const NOMINATIM = process.env.GEOCODIFICADOR_URL || "https://nominatim.openstreetmap.org/search";
const OVERPASS = process.env.OVERPASS_URL || "";
const SITE = process.env.SITE_URL || "https://civiobras.net-sistemas.workers.dev";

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

/** Vias do OSM dentro do retângulo (sul, oeste, norte, leste). Limite de cerca de 2,5 km de lado. */
export async function viasNaCaixa(caixa: Caixa): Promise<{ vias: ViaOsm[]; dataOrigem: string }> {
  const c = conferirCaixa(caixa);
  if ("erro" in c) throw new ErroDeRegra(c.erro);
  const [s, w, n, e] = c.caixa;
  return guardado(`vias:${s},${w},${n},${e}`, async () => {
    const local = await arquivoLocal(OVERPASS);
    if (local) return lerOverpass(local as Parameters<typeof lerOverpass>[0]);
    const servidores = OVERPASS ? [OVERPASS, ...SERVIDORES_OVERPASS.filter((x) => x !== OVERPASS)] : SERVIDORES_OVERPASS;
    const r = await buscarViasOverpass(c.caixa, { servidores, tempo: 15000, cabecalhos: { "User-Agent": `${AGENTE} ${SITE}`, Referer: `${SITE}/` } });
    if (!r) throw new ErroDeRegra("O serviço de ruas do OpenStreetMap não respondeu. Tente de novo em instantes ou desenhe a rua à mão na planta.");
    return r;
  });
}
