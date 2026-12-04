import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { fecharPool, pool } from "../src/lib/db";
import { cnpjValido, cpfValido, formatarDocumento, mascaraDocumento, mascaraTelefone, telefoneValido } from "../src/lib/documento";
import { cadastrarFornecedor, fornecedorDaSessao } from "../src/servicos/fornecedores";
import { DadosInvalidos } from "../src/servicos/obras";
import { consultarCnpj, cpfDaRazaoSocial, responsavelNoQuadro } from "../src/servicos/receita";
import { CADASTRO_FORNECEDOR } from "./apoio";

let serie = 0;
const dvCnpj = (d: string) => { const p = d.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const r = p.reduce((t, x, i) => t + x * Number(d[i]), 0) % 11; return r < 2 ? 0 : 11 - r; };
function cnpj() {
  serie += 1;
  const base = `${String(Date.now()).slice(-5)}7${String(serie).padStart(2, "0")}0001`;
  const d1 = dvCnpj(base);
  return `${base}${d1}${dvCnpj(base + d1)}`;
}
function cpf() {
  serie += 1;
  const base = `${String(Date.now()).slice(-6)}${String(serie).padStart(3, "0")}`;
  const dv = (d: string) => { const r = (d.split("").reduce((t, x, i) => t + Number(x) * (d.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(base);
  return `${base}${d1}${dv(base + d1)}`;
}
const email = () => `cad${Date.now()}${++serie}@fornecedor.exemplo`;

function receitaFalsa(dados: Record<string, Record<string, unknown> | number>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const doc = String(url).split("/").pop()!;
    const d = dados[doc];
    if (d === undefined) return new Response("{}", { status: 404 });
    if (typeof d === "number") return new Response("{}", { status: d });
    return new Response(JSON.stringify(d), { status: 200, headers: { "content-type": "application/json" } });
  }));
}
const ativa = (extra: Record<string, unknown> = {}) => ({
  razao_social: "CONSTRUMAT MATERIAIS LTDA", nome_fantasia: "CONSTRUMAT", descricao_situacao_cadastral: "ATIVA", situacao_cadastral: 2, opcao_pelo_mei: false,
  cep: "28890000", descricao_tipo_de_logradouro: "RUA", logradouro: "DAS PALMEIRAS", numero: "45", complemento: "", bairro: "CENTRO", municipio: "RIO DAS OSTRAS", uf: "RJ",
  qsa: [{ nome_socio: "JOÃO DA SILVA SANTOS", cnpj_cpf_do_socio: "***982247**" }], ...extra,
});

afterEach(() => { vi.unstubAllGlobals(); });
afterAll(async () => { await fecharPool(); });

describe("documento", () => {
  it("valida CPF e CNPJ pelos dígitos", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("11.222.333/0001-81")).toBe(true);
    expect(cnpjValido("11.222.333/0001-80")).toBe(false);
    expect(cnpjValido("00000000000000")).toBe(false);
  });
  it("formata e mascara", () => {
    expect(formatarDocumento("52998224725")).toBe("529.982.247-25");
    expect(formatarDocumento("11222333000181")).toBe("11.222.333/0001-81");
    expect(mascaraDocumento("5299822", "cpf")).toBe("529.982.2");
    expect(mascaraTelefone("22998765432")).toBe("(22) 99876-5432");
    expect(mascaraTelefone("2133334444")).toBe("(21) 3333-4444");
    expect(telefoneValido("(22) 99876-5432")).toBe(true);
    expect(telefoneValido("(21) 3333-4444")).toBe(true);
    expect(telefoneValido("(21) 8876-5432")).toBe(false);
    expect(telefoneValido("(01) 99876-5432")).toBe(false);
  });
});

describe("Receita (base pública do CNPJ)", () => {
  it("lê situação, endereço e quadro de sócios", async () => {
    const c = cnpj();
    receitaFalsa({ [c]: ativa() });
    const d = await consultarCnpj(c);
    expect(d && d !== "nao_existe" && d.ativa).toBe(true);
    if (!d || d === "nao_existe") return;
    expect(d.logradouro).toBe("RUA DAS PALMEIRAS");
    expect(d.socios[0].cpfMeio).toBe("982247");
    expect(responsavelNoQuadro(d, "Joao da Silva Santos", "52998224725")).toBe(true);
    expect(responsavelNoQuadro(d, "Joao da Silva", "52998224725")).toBe(false);
    expect(responsavelNoQuadro(d, "Joao da Silva Santos", "11144477735")).toBe(false);
  });
  it("diferencia número inexistente de serviço fora do ar", async () => {
    const a = cnpj(), b = cnpj();
    receitaFalsa({ [b]: 503 });
    expect(await consultarCnpj(a)).toBe("nao_existe");
    expect(await consultarCnpj(b)).toBeNull();
  });
  it("tira o CPF da razão social do MEI", () => {
    expect(cpfDaRazaoSocial({ razaoSocial: "MARIA SOUZA 52998224725", mei: true })).toBe("52998224725");
    expect(cpfDaRazaoSocial({ razaoSocial: "MARIA SOUZA 52998224725", mei: false })).toBeNull();
  });
});

describe("cadastro do fornecedor por CPF ou CNPJ", () => {
  const conta = async (token: string) => (await fornecedorDaSessao(token))!;
  const linha = async (doc: string) => (await pool().query("select tipo_pessoa, conferencia, razao_social, nome_fantasia, cep from conta_fornecedor where cnpj = $1", [doc])).rows[0];

  it("pessoa física cadastra com o próprio CPF", async () => {
    const doc = cpf();
    const s = await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, tipo: "fisica", documento: doc, cpf: undefined, razaoSocial: "", nome: "Carlos Pereira Lima", email: email(), senha: "Forn@123", repetirSenha: "Forn@123" }, null);
    expect((await conta(s.token)).cnpj).toBe(doc);
    const l = await linha(doc);
    expect(l.tipo_pessoa).toBe("fisica");
    expect(l.conferencia).toBe("nao_conferido");
    expect(l.razao_social).toBe("Carlos Pereira Lima");
  });

  it("empresa exige o CPF do responsável e senhas iguais", async () => {
    const base = { ...CADASTRO_FORNECEDOR, documento: cnpj(), razaoSocial: "Loja X", nome: "Ana Paula Reis", email: email(), senha: "Forn@123" };
    await expect(cadastrarFornecedor({ ...base, cpf: "" }, null)).rejects.toMatchObject({ erros: { cpf: expect.any(String) } });
    await expect(cadastrarFornecedor({ ...base, repetirSenha: "Forn@124" }, null)).rejects.toMatchObject({ erros: { repetirSenha: expect.any(String) } });
    await expect(cadastrarFornecedor({ ...base, cep: "123" }, null)).rejects.toBeInstanceOf(DadosInvalidos);
    await expect(cadastrarFornecedor({ ...base, telefone: "" }, null)).rejects.toMatchObject({ erros: { telefone: expect.any(String) } });
    await expect(cadastrarFornecedor({ ...base, telefone: "9999-9999" }, null)).rejects.toMatchObject({ erros: { telefone: expect.any(String) } });
  });

  it("recusa CNPJ baixado ou inexistente na Receita", async () => {
    const baixado = cnpj(), inexistente = cnpj();
    receitaFalsa({ [baixado]: ativa({ descricao_situacao_cadastral: "BAIXADA", situacao_cadastral: 8 }) });
    const base = { ...CADASTRO_FORNECEDOR, razaoSocial: "Loja X", nome: "Ana Paula Reis", senha: "Forn@123" };
    await expect(cadastrarFornecedor({ ...base, documento: baixado, email: email() }, null)).rejects.toMatchObject({ erros: { documento: expect.stringMatching(/baixada/i) } });
    await expect(cadastrarFornecedor({ ...base, documento: inexistente, email: email() }, null)).rejects.toMatchObject({ erros: { documento: expect.any(String) } });
  });

  it("CNPJ ativo: usa a razão social oficial e confere o sócio", async () => {
    const doc = cnpj();
    receitaFalsa({ [doc]: ativa() });
    await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, documento: doc, razaoSocial: "Construmat", nome: "João da Silva Santos", cpf: "529.982.247-25", email: email(), senha: "Forn@123" }, null);
    const l = await linha(doc);
    expect(l.razao_social).toBe("CONSTRUMAT MATERIAIS LTDA");
    expect(l.conferencia).toBe("socio_conferido");
  });

  it("CNPJ ativo com responsável fora do quadro fica como CNPJ ativo", async () => {
    const doc = cnpj();
    receitaFalsa({ [doc]: ativa() });
    await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, documento: doc, razaoSocial: "Construmat", nome: "Pedro Alves Costa", cpf: "111.444.777-35", email: email(), senha: "Forn@123" }, null);
    expect((await linha(doc)).conferencia).toBe("cnpj_ativo");
  });

  it("MEI com CPF na razão social dispensa o campo CPF", async () => {
    const doc = cnpj();
    receitaFalsa({ [doc]: ativa({ razao_social: "MARIA SOUZA 52998224725", opcao_pelo_mei: true, qsa: [] }) });
    await cadastrarFornecedor({ ...CADASTRO_FORNECEDOR, documento: doc, razaoSocial: "Maria Souza", nome: "Maria Souza", cpf: "", email: email(), senha: "Forn@123" }, null);
    expect((await linha(doc)).conferencia).toBe("socio_conferido");
  });
});
