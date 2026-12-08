import { afterAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { caminhoSeguro, listarErros, marcarErroResolvido, registrarErro } from "../src/servicos/erros";

afterAll(fecharPool);

describe("monitor de erros", () => {
  it("guarda o caminho sem consulta, ids nem códigos individuais", () => {
    expect(caminhoSeguro("/obras/0b8854ad-38f0-a6c6-5807-928d28195609/medicoes?aba=2")).toBe("/obras/[id]/medicoes");
    expect(caminhoSeguro("/convite/AbCdEfGhIjKlMnOpQrStUvWx123")).toBe("/convite/[código]");
    expect(caminhoSeguro("https://civiobras.vercel.app/medicoes/12")).toBe("/medicoes/[n]");
    expect(caminhoSeguro(null)).toBeNull();
  });

  it("junta erros iguais na mesma linha e reabre quando volta a acontecer", async () => {
    const mensagem = `Falha de teste ${Date.now()}`;
    await registrarErro({ origem: "navegador", mensagem, pagina: "/obras/0b8854ad-38f0-a6c6-5807-928d28195609", pilha: "at x (/a.js?token=segredo:1:2)" });
    await registrarErro({ origem: "navegador", mensagem, pagina: "/obras/11111111-2222-3333-4444-555555555555" });
    let e = (await listarErros()).find((x) => x.mensagem === mensagem)!;
    expect(e.ocorrencias).toBe(2);
    expect(e.pagina).toBe("/obras/[id]");
    expect(e.pilha).not.toContain("segredo");
    await marcarErroResolvido(e.id, true);
    expect((await listarErros()).some((x) => x.id === e.id)).toBe(false);
    await registrarErro({ origem: "navegador", mensagem, pagina: "/obras/[id]" });
    e = (await listarErros()).find((x) => x.id === e.id)!;
    expect(e.ocorrencias).toBe(3);
    expect(e.resolvido_em).toBeNull();
  });

  it("separa erros do servidor e do navegador", async () => {
    const mensagem = `Mesmo texto ${Date.now()}`;
    await registrarErro({ origem: "navegador", mensagem, pagina: "/inicio" });
    await registrarErro({ origem: "servidor", mensagem, pagina: "/inicio" });
    const r = await pool().query("select count(*)::int as n from erro_registrado where mensagem = $1", [mensagem]);
    expect(r.rows[0].n).toBe(2);
  });
});
