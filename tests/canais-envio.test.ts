import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ErroDeRegra, fecharPool } from "../src/lib/db";
import { faltando, itensDoEmail, itensDoWhatsapp, motivoSemTesteEmail, motivoSemTesteWhatsapp, resumoDoCanal } from "../src/lib/canais-envio";
import { obterConfig, testarEmail, testarWhatsapp } from "../src/servicos/comunicacao";
import type { Ator } from "../src/servicos/obras";
import { SemPermissao } from "../src/servicos/permissoes";
import { novoOrgao, novoUsuario } from "./apoio";

const nada = { chaveResend: false, remetente: false, emailCorporativo: null, emailValidado: false, codigoPendente: false, emailAutomatico: false };

describe("o que falta para ligar cada canal", () => {
  it("e-mail: lista os cinco itens e quem resolve cada um", () => {
    const itens = itensDoEmail(nada);
    expect(itens.map((i) => i.chave)).toEqual(["chave", "remetente", "corporativo", "validacao", "automatico"]);
    expect(faltando(itens)).toHaveLength(5);
    expect(itens.filter((i) => i.quem === "plataforma").map((i) => i.chave)).toEqual(["chave", "remetente"]);
    expect(itens[0].detalhe).toContain("RESEND_API_KEY");
    expect(resumoDoCanal(itens)).toBe("Faltam 5 itens para ligar.");
  });

  it("e-mail: some da lista o que já foi feito, até não faltar nada", () => {
    const quase = itensDoEmail({ chaveResend: true, remetente: true, emailCorporativo: "compras@orgao.gov.br", emailValidado: true, codigoPendente: false, emailAutomatico: false });
    expect(faltando(quase).map((i) => i.chave)).toEqual(["automatico"]);
    expect(resumoDoCanal(quase)).toBe("Falta 1 item para ligar.");
    const tudo = itensDoEmail({ chaveResend: true, remetente: true, emailCorporativo: "compras@orgao.gov.br", emailValidado: true, codigoPendente: false, emailAutomatico: true });
    expect(faltando(tudo)).toHaveLength(0);
    expect(resumoDoCanal(tudo)).toBe("Canal ligado. Nada falta.");
  });

  it("WhatsApp: identificador, chave, modelo e envio ligado", () => {
    const itens = itensDoWhatsapp({ numeroId: "109876543210987", comChave: false, modelo: null, ligado: false });
    expect(faltando(itens).map((i) => i.chave)).toEqual(["chave", "modelo", "automatico"]);
    expect(motivoSemTesteWhatsapp({ numeroId: "109876543210987", comChave: false, modelo: null, ligado: false })).toBe("O teste fica disponível depois de salvar a chave de acesso e o modelo.");
    expect(motivoSemTesteWhatsapp({ numeroId: "1", comChave: true, modelo: "convite_cotacao", ligado: false })).toBeNull();
  });

  it("o teste de e-mail só depende da chave e do remetente da plataforma", () => {
    expect(motivoSemTesteEmail({ chaveResend: false, remetente: true })).toBe("O teste fica disponível quando a chave do Resend estiver cadastrada na hospedagem.");
    expect(motivoSemTesteEmail({ chaveResend: false, remetente: false })).toBe("O teste fica disponível quando a chave do Resend e o remetente estiverem cadastrados na hospedagem.");
    expect(motivoSemTesteEmail({ chaveResend: true, remetente: true })).toBeNull();
  });
});

describe("envio de teste", () => {
  let admin: Ator, fiscal: Ator;
  const antes = { chave: process.env.RESEND_API_KEY, remetente: process.env.EMAIL_REMETENTE };
  beforeAll(async () => {
    const orgao = await novoOrgao("Prefeitura do Envio de Teste");
    admin = await novoUsuario(orgao, "engenheiro", { administrador: true });
    fiscal = await novoUsuario(orgao, "fiscal");
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (antes.chave === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = antes.chave;
    if (antes.remetente === undefined) delete process.env.EMAIL_REMETENTE; else process.env.EMAIL_REMETENTE = antes.remetente;
    await fecharPool();
  });

  it("sem a chave do Resend, a tela informa o que falta e o teste é recusado com o motivo", async () => {
    delete process.env.RESEND_API_KEY; delete process.env.EMAIL_REMETENTE;
    const c = await obterConfig(admin);
    expect(c.servicoChave).toBe(false);
    expect(c.servicoRemetente).toBe(false);
    await expect(testarEmail(admin, "teste@orgao.gov.br")).rejects.toThrow(/falta a chave do Resend ou o remetente/);
  });

  it("com o serviço ligado, o teste vai para o e-mail informado", async () => {
    process.env.RESEND_API_KEY = "chave-de-teste"; process.env.EMAIL_REMETENTE = "CiviObras <cotacao@exemplo.com.br>";
    const chamadas: { url: string; corpo: { to: string[]; subject: string } }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
      chamadas.push({ url, corpo: JSON.parse(init.body) });
      return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
    }));
    expect((await obterConfig(admin)).servicoEmail).toBe(true);
    await testarEmail(admin, " Fiscal@Orgao.gov.br ");
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].url).toBe("https://api.resend.com/emails");
    expect(chamadas[0].corpo.to).toEqual(["fiscal@orgao.gov.br"]);
    expect(chamadas[0].corpo.subject).toBe("Teste de envio do CiviObras");
  });

  it("recusa do Resend aparece na mensagem; e-mail inválido e quem não administra são barrados", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "The domain is not verified" }), { status: 403 })));
    await expect(testarEmail(admin, "fiscal@orgao.gov.br")).rejects.toThrow("O Resend recusou: The domain is not verified");
    await expect(testarEmail(admin, "sem-arroba")).rejects.toBeInstanceOf(ErroDeRegra);
    await expect(testarEmail(fiscal, "fiscal@orgao.gov.br")).rejects.toBeInstanceOf(SemPermissao);
  });

  it("WhatsApp sem os dados da Meta: o teste é recusado dizendo o que preencher", async () => {
    await expect(testarWhatsapp(admin, "(21) 99999-0000")).rejects.toThrow("Preencha o identificador do número, a chave de acesso e o modelo.");
    await expect(testarWhatsapp(admin, "123")).rejects.toThrow("Informe o celular com DDD.");
  });
});
