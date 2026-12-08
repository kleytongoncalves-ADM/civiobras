import { afterAll, describe, expect, it, vi } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { definirSede, distanciaDoCorredor, enderecosParaSede, postosDaObra, rotaDaObra, sedeDoOrgao } from "../src/servicos/deslocamento";

vi.mock("../src/servicos/mapa-ruas", () => ({
  buscarEndereco: async (termo: string) => {
    if (termo.trim().length < 3) throw new (await import("../src/lib/db")).ErroDeRegra("Digite pelo menos 3 letras do endereço.");
    if (/buenos aires/i.test(termo)) return [
      { nome: "Rua Buenos Aires, Centro, Rio de Janeiro", lat: -22.9032178, lon: -43.1786421 },
      { nome: "Buenos Aires, Argentina", lat: -34.61, lon: -58.38 },
    ];
    return [];
  },
}));
import { definirLocal } from "../src/servicos/mapa";
import { criarObra } from "../src/servicos/obras";
import { SemPermissao } from "../src/servicos/permissoes";
import { dadosObra, novoOrgao, novoUsuario } from "./apoio";

afterAll(fecharPool);

describe("sede marcada pelo endereço ou por um ponto do mapa", () => {
  it("busca o endereço só para quem pode marcar a sede, descarta ponto fora do Brasil e grava o ponto escolhido", async () => {
    const orgao = await novoOrgao();
    const direcao = await novoUsuario(orgao, "direcao");
    const fiscal = await novoUsuario(orgao, "fiscal");
    await expect(enderecosParaSede(fiscal, "Rua Buenos Aires, 40")).rejects.toBeInstanceOf(SemPermissao);
    await expect(enderecosParaSede(direcao, "ab")).rejects.toThrow(/3 letras/);
    expect(await enderecosParaSede(direcao, "Rua Sem Registro, 1")).toEqual([]);
    const achados = await enderecosParaSede(direcao, "Rua Buenos Aires, 40, Rio de Janeiro");
    expect(achados).toEqual([{ nome: "Rua Buenos Aires, Centro, Rio de Janeiro", latitude: -22.903218, longitude: -43.178642 }]);
    // O ponto escolhido (pelo endereço ou clicando) vira a sede, sem digitar coordenadas.
    await definirSede(direcao, { latitude: achados[0].latitude, longitude: achados[0].longitude });
    expect(await sedeDoOrgao(fiscal)).toEqual({ latitude: -22.903218, longitude: -43.178642 });
    await expect(definirSede(direcao, { latitude: 38.72, longitude: -9.14 })).rejects.toThrow(/no Brasil/);
  });
});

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
  it("sem rota, lista primeiro os postos do município da obra, depois a coleta mais recente", async () => {
    const orgao = await novoOrgao();
    const direcao = await novoUsuario(orgao, "direcao");
    const obra = await criarObra(direcao, dadosObra({ municipio: "Macaé", uf: "RJ" }));
    const base = String(Date.now()).slice(-10);
    const cnpj = (n: number) => `${base}${String(n).padStart(4, "0")}`;
    const linhas: [string, number, string, string, number][] = [
      [cnpj(1), 30, "Macaé", "MACAE", 6.19],
      [cnpj(2), 5, "Macaé", "MACAE", 6.49],
      [cnpj(3), 2, "Vila Exemplo", "VILA EXEMPLO", 5.99],
    ];
    try {
      for (const [c, dias, municipio, busca, preco] of linhas) {
        await pool().query(
          `insert into anp_gasolina (cnpj, coleta, uf, municipio, municipio_busca, posto, endereco, preco, fonte)
           values ($1, current_date - $2::int, 'RJ', $3, $4, $5, 'Rua A, 1', $6, 'https://www.gov.br/anp')`,
          [c, dias, municipio, busca, `Posto ${c}`, preco]);
      }
      const postos = (await postosDaObra(direcao, obra)).filter((p) => p.cnpj.startsWith(base));
      expect(postos.map((p) => p.cnpj)).toEqual([cnpj(2), cnpj(1), cnpj(3)]);
      expect(postos.every((p) => p.distanciaKm === undefined)).toBe(true);
    } finally {
      await pool().query("delete from anp_gasolina where cnpj like $1", [`${base}%`]);
    }
  });
});
