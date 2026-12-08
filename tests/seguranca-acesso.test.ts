import { afterAll, describe, expect, it } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { conteudoConfere, tipoDaImagem } from "../src/lib/assinatura-arquivo";
import {
  emailComMuitasRecusas, MAX_RECUSAS_POR_EMAIL, MAX_RECUSAS_POR_REDE, pedidosDemais, redeTravada, registrarAcesso, resumoDaRede,
} from "../src/servicos/registro-acesso";

afterAll(fecharPool);

const unico = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

describe("assinatura dos arquivos", () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBPVP8 ")]);
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
  const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

  it("aceita o conteúdo que corresponde à extensão", () => {
    expect(conteudoConfere("pdf", Buffer.from("%PDF-1.7\n"))).toBe(true);
    expect(conteudoConfere("JPG", jpg)).toBe(true);
    expect(conteudoConfere("jpeg", jpg)).toBe(true);
    expect(conteudoConfere("png", png)).toBe(true);
    expect(conteudoConfere("webp", webp)).toBe(true);
    for (const e of ["zip", "xlsx", "docx"]) expect(conteudoConfere(e, zip)).toBe(true);
    for (const e of ["xls", "doc"]) expect(conteudoConfere(e, ole)).toBe(true);
    expect(conteudoConfere("dwg", Buffer.from("AC1032\0\0\0"))).toBe(true);
    expect(conteudoConfere("ifc", Buffer.from("ISO-10303-21;\nHEADER;"))).toBe(true);
    expect(conteudoConfere("dxf", Buffer.from("  0\r\nSECTION\r\n  2\r\nHEADER\r\n"))).toBe(true);
    expect(conteudoConfere("dxf", Buffer.from("999\nGerado por CAD\n  0\nSECTION\n"))).toBe(true);
  });

  it("recusa conteúdo de outro tipo, mesmo com a extensão certa", () => {
    const html = Buffer.from("<html><script>alert(1)</script></html>");
    for (const e of ["pdf", "jpg", "png", "webp", "zip", "xlsx", "docx", "xls", "doc", "dwg", "ifc", "dxf"]) expect(conteudoConfere(e, html)).toBe(false);
    expect(conteudoConfere("png", jpg)).toBe(false);
    expect(conteudoConfere("xlsx", ole)).toBe(false);
    expect(conteudoConfere("exe", Buffer.from("MZ"))).toBe(false);
    expect(conteudoConfere("pdf", Buffer.alloc(0))).toBe(false);
  });

  it("descobre o tipo da imagem pelo conteúdo", () => {
    expect(tipoDaImagem(jpg)).toBe("image/jpeg");
    expect(tipoDaImagem(png)).toBe("image/png");
    expect(tipoDaImagem(webp)).toBe("image/webp");
    expect(tipoDaImagem(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("registro de acessos e limite de tentativas", () => {
  it("não guarda o endereço de rede, só um resumo estável", () => {
    const r = resumoDaRede("203.0.113.9");
    expect(r).toMatch(/^[0-9a-f]{32}$/);
    expect(r).toBe(resumoDaRede(" 203.0.113.9 "));
    expect(r).not.toContain("203");
    expect(resumoDaRede(null)).toBeNull();
    expect(resumoDaRede("")).toBeNull();
  });

  it("anota o evento sem senha e com o e-mail em minúsculas", async () => {
    const email = `Pessoa-${unico()}@Exemplo.Teste`;
    await registrarAcesso("sistema", "entrada", { email, rede: "198.51.100.7" });
    const r = await pool().query("select area, evento, email, rede_hash from registro_acesso where email = $1", [email.toLowerCase()]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ area: "sistema", evento: "entrada", rede_hash: resumoDaRede("198.51.100.7") });
    const colunas = (await pool().query("select column_name from information_schema.columns where table_name = 'registro_acesso'")).rows.map((c) => c.column_name);
    expect(colunas.some((c: string) => /senha|token|cookie/.test(c))).toBe(false);
  });

  it("trava a rede só depois de muitas recusas, e só na área onde aconteceram", async () => {
    const rede = `rede-${unico()}`;
    for (let i = 0; i < MAX_RECUSAS_POR_REDE - 1; i++) await registrarAcesso("sistema", "entrada_recusada", { email: `x${i}@teste.exemplo`, rede });
    expect(await redeTravada("sistema", rede)).toBe(false);
    await registrarAcesso("sistema", "entrada_recusada", { email: "ultimo@teste.exemplo", rede });
    expect(await redeTravada("sistema", rede)).toBe(true);
    expect(await redeTravada("fornecedor", rede)).toBe(false);
    expect(await redeTravada("sistema", `outra-${unico()}`)).toBe(false);
  });

  it("sem endereço de rede o limite vale do mesmo jeito", async () => {
    expect(await redeTravada("plataforma", null)).toBe(false);
    for (let i = 0; i < MAX_RECUSAS_POR_REDE; i++) await registrarAcesso("plataforma", "entrada_recusada", { email: `sem${i}@teste.exemplo`, rede: null });
    expect(await redeTravada("plataforma", null)).toBe(true);
    expect(await redeTravada("plataforma", `com-${unico()}`)).toBe(false);
  });

  it("entradas aceitas não contam para o limite", async () => {
    const rede = `rede-${unico()}`;
    for (let i = 0; i < MAX_RECUSAS_POR_REDE + 5; i++) await registrarAcesso("sistema", "entrada", { email: "ok@teste.exemplo", rede });
    expect(await redeTravada("sistema", rede)).toBe(false);
  });

  it("conta recusas por e-mail, exista o cadastro ou não", async () => {
    const email = `ninguem-${unico()}@teste.exemplo`;
    for (let i = 0; i < MAX_RECUSAS_POR_EMAIL - 1; i++) await registrarAcesso("fornecedor", "entrada_recusada", { email, rede: null });
    expect(await emailComMuitasRecusas("fornecedor", email)).toBe(false);
    await registrarAcesso("fornecedor", "entrada_recusada", { email: email.toUpperCase(), rede: null });
    expect(await emailComMuitasRecusas("fornecedor", email)).toBe(true);
    expect(await emailComMuitasRecusas("sistema", email)).toBe(false);
  });

  it("segura cadastros e pedidos de senha em série da mesma rede", async () => {
    const rede = `rede-${unico()}`;
    for (let i = 0; i < 9; i++) await registrarAcesso("fornecedor", i % 2 ? "cadastro" : "senha_pedida", { rede });
    expect(await pedidosDemais("fornecedor", rede)).toBe(false);
    await registrarAcesso("fornecedor", "senha_pedida", { rede });
    expect(await pedidosDemais("fornecedor", rede)).toBe(true);
  });
});
