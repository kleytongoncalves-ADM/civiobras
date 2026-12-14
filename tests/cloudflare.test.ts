import { afterAll, afterEach, describe, expect, it } from "vitest";
import { arquivoPublicoNaCloudflare, fecharPool, naCloudflare, pool } from "../src/lib/db";
import { redeDosCabecalhos } from "../src/lib/protecao-entrada";

// O adaptador OpenNext guarda o contexto de cada requisição neste símbolo (env, ctx).
const SIMBOLO = Symbol.for("__cloudflare-context__");
const global = globalThis as unknown as Record<symbol, unknown>;
function naRequisicao<T>(contexto: object, fn: () => T): T {
  global[SIMBOLO] = contexto;
  try { return fn(); } finally { delete global[SIMBOLO]; }
}

afterEach(() => { delete global[SIMBOLO]; });
afterAll(fecharPool);

describe("rede de quem fez a requisição", () => {
  const cabecalhos = (h: Record<string, string>) => new Headers(h);
  it("na Vercel, usa x-real-ip e x-forwarded-for", () => {
    expect(redeDosCabecalhos(cabecalhos({ "x-real-ip": "1.1.1.1" }), false)).toBe("1.1.1.1");
    expect(redeDosCabecalhos(cabecalhos({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" }), false)).toBe("2.2.2.2");
  });
  it("na Cloudflare, usa só cf-connecting-ip e ignora cabeçalhos que o visitante pode forjar", () => {
    const h = cabecalhos({ "cf-connecting-ip": "9.9.9.9", "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" });
    expect(redeDosCabecalhos(h, true)).toBe("9.9.9.9");
    expect(redeDosCabecalhos(cabecalhos({ "x-real-ip": "1.1.1.1" }), true)).toBeNull();
  });
});

describe("banco na Cloudflare", () => {
  const url = process.env.DATABASE_URL!;
  it("fora da Cloudflare, usa o pool único de sempre", () => {
    expect(naCloudflare()).toBe(false);
    expect(pool()).toBe(pool());
  });
  it("cada requisição ganha um pool próprio pelo Hyperdrive, que responde consultas", async () => {
    const r1 = { env: { HYPERDRIVE: { connectionString: url } } };
    const r2 = { env: { HYPERDRIVE: { connectionString: url } } };
    const global1 = pool();
    const a = naRequisicao(r1, () => pool());
    const a2 = naRequisicao(r1, () => pool());
    const b = naRequisicao(r2, () => pool());
    expect(a).toBe(a2);
    expect(a).not.toBe(b);
    expect(a).not.toBe(global1);
    expect((await a.query("select 1 as n")).rows[0].n).toBe(1);
    await Promise.all([a.end(), b.end()]);
  });
});

describe("arquivos de public/ na Cloudflare", () => {
  it("lê pelos arquivos estáticos do Worker", async () => {
    const pedidos: string[] = [];
    const ASSETS = { fetch: async (r: Request) => { pedidos.push(new URL(r.url).pathname); return new Response(new Uint8Array([1, 2, 3])); } };
    const bytes = await naRequisicao({ env: { ASSETS } }, () => arquivoPublicoNaCloudflare("/marca/logo.png"));
    expect(pedidos).toEqual(["/marca/logo.png"]);
    expect([...bytes!]).toEqual([1, 2, 3]);
  });
  it("devolve nada quando o arquivo não existe ou fora da Cloudflare", async () => {
    const ASSETS = { fetch: async () => new Response("não", { status: 404 }) };
    expect(await naRequisicao({ env: { ASSETS } }, () => arquivoPublicoNaCloudflare("marca/x.png"))).toBeNull();
    expect(await arquivoPublicoNaCloudflare("marca/logo.png")).toBeNull();
  });
});

describe("tarefa agendada na Cloudflare", () => {
  it("o Worker calcula a mesma chave que a rota dos lembretes confere", async () => {
    const { chaveDeTarefa: chaveDoWorker } = await import("../cloudflare/chave-tarefa.mjs");
    const { chaveDeTarefa } = await import("../src/servicos/cotacoes");
    const antes = process.env.COTACAO_SEGREDO;
    process.env.COTACAO_SEGREDO = "segredo-de-teste";
    try {
      expect(chaveDoWorker({ COTACAO_SEGREDO: "segredo-de-teste" }, "lembretes")).toBe(chaveDeTarefa("lembretes"));
      expect(chaveDoWorker({ COTACAO_SEGREDO: "outro" }, "lembretes")).not.toBe(chaveDeTarefa("lembretes"));
      expect(() => chaveDoWorker({}, "lembretes")).toThrow();
    } finally {
      if (antes === undefined) delete process.env.COTACAO_SEGREDO; else process.env.COTACAO_SEGREDO = antes;
    }
  });
});
