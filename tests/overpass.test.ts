import { afterEach, describe, expect, it, vi } from "vitest";
import { buscarViasOverpass, conferirCaixa, SERVIDORES_OVERPASS } from "../src/servicos/planta/overpass";

const via = { type: "way", id: 1, tags: { name: "Rua A", highway: "residential" }, geometry: [{ lat: -22.9, lon: -43.1 }, { lat: -22.901, lon: -43.101 }] };
const caixa: [number, number, number, number] = [-22.91, -43.11, -22.9, -43.1];

afterEach(() => vi.unstubAllGlobals());

describe("busca de ruas no Overpass", () => {
  it("passa para o próximo servidor quando o primeiro recusa ou não responde", async () => {
    const chamados: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      chamados.push(url);
      if (url === SERVIDORES_OVERPASS[0]) throw new Error("bloqueado");
      if (url === SERVIDORES_OVERPASS[1]) return new Response("", { status: 429 });
      return Response.json({ osm3s: { timestamp_osm_base: "2026-12-08T00:00:00Z" }, elements: [via] });
    }));
    const r = await buscarViasOverpass(caixa);
    expect(chamados).toEqual(SERVIDORES_OVERPASS);
    expect(r?.vias[0].nome).toBe("Rua A");
    expect(r?.dataOrigem).toBe("2026-12-08T00:00:00Z");
  });
  it("resposta com erro do servidor e sem vias conta como falha", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ remark: "runtime error: Query timed out", elements: [] })));
    expect(await buscarViasOverpass(caixa)).toBeNull();
  });
  it("área sem ruas devolve lista vazia, não erro", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ elements: [] })));
    expect((await buscarViasOverpass(caixa))?.vias).toEqual([]);
  });
  it("confere o tamanho do recorte", () => {
    expect("erro" in conferirCaixa([-22.95, -43.2, -22.9, -43.1])).toBe(true);
    expect(conferirCaixa(caixa)).toEqual({ caixa });
  });
});
