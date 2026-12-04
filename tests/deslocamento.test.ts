import { afterAll, describe, expect, it, vi } from "vitest";
import { fecharPool } from "../src/lib/db";
import { definirSede, distanciaDoCorredor, rotaDaObra, sedeDoOrgao } from "../src/servicos/deslocamento";
import { definirLocal } from "../src/servicos/mapa";
import { criarObra } from "../src/servicos/obras";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

afterAll(fecharPool);

describe("deslocamento entre sede e obra", () => {
  it("mede até o segmento mais próximo do trajeto", () => {
    expect(distanciaDoCorredor({ latitude: -22.99, longitude: -43 }, [
      { latitude: -23, longitude: -43.1 },
      { latitude: -23, longitude: -42.9 },
    ])).toBeCloseTo(1.1057);
  });
  it("restringe o cadastro, respeita o órgão e usa rotas separadas para ida e volta", async () => {
    const orgao = await novoOrgao();
    const direcao = await novoUsuario(orgao, "direcao");
    const engenheiro = await novoUsuario(orgao, "engenheiro");
    const outro = await novoUsuario(await novoOrgao("Outro órgão"), "direcao");
    const sede = { latitude: -22.9, longitude: -43.2 };
    const obra = await criarObra(direcao, dadosObra());
    await definirLocal(direcao, obra, -22.95, -43.18);
    await expect(definirSede(engenheiro, sede)).rejects.toBeInstanceOf(SemPermissao);
    await expect(rotaDaObra(direcao, obra)).rejects.toThrow(/Cadastre a sede/);
    await definirSede(direcao, sede);
    expect(await sedeDoOrgao(direcao)).toEqual(sede);
    expect(await sedeDoOrgao(outro)).toBeNull();

    vi.stubEnv("ROTAS_OSRM_URL", "https://rotas.example");
    const buscar = vi.fn()
      .mockResolvedValueOnce(Response.json({ code: "Ok", routes: [{ distance: 8500, duration: 900 }] }))
      .mockResolvedValueOnce(Response.json({ code: "Ok", routes: [{ distance: 9100, duration: 960 }] }));
    vi.stubGlobal("fetch", buscar);
    try {
      await expect(rotaDaObra(outro, obra)).rejects.toThrow();
      expect(buscar).not.toHaveBeenCalled();
      expect(await rotaDaObra(direcao, obra)).toEqual({ km: 8.5, minutos: 15, voltaKm: 9.1, voltaMinutos: 16 });
      expect(buscar.mock.calls.map(([link]) => link)).toEqual([
        "https://rotas.example/route/v1/driving/-43.2,-22.9;-43.18,-22.95?overview=simplified&geometries=geojson",
        "https://rotas.example/route/v1/driving/-43.18,-22.95;-43.2,-22.9?overview=simplified&geometries=geojson",
      ]);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
