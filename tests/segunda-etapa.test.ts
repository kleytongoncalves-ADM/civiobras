import { afterAll, describe, expect, it } from "vitest";
import { ErroDeRegra, fecharPool, pool } from "../src/lib/db";
import { entrar, usuarioDaSessao } from "../src/servicos/auth";
import {
  abrirEntradaPendente, ativarSegundoFator, base32, codigoDoContador, concluirEntradaComCodigo, contadorDe, contadorDoCodigo,
  desativarSegundoFator, prepararSegundoFator, removerSegundoFator, situacaoSegundoFator, trocarMinhaSenha,
} from "../src/servicos/segundo-fator";
import { novoOrgao, novoUsuario, SENHA } from "./apoio";

afterAll(fecharPool);

// Segredo dos exemplos da RFC 6238 ("12345678901234567890").
const SEGREDO_RFC = base32(Buffer.from("12345678901234567890"));

async function comSegundaEtapa() {
  const u = await novoUsuario(await novoOrgao(), "engenheiro");
  const { chave } = await prepararSegundoFator(u.id, u.email);
  // Ativa com o código do intervalo anterior, para o atual continuar valendo na entrada.
  await ativarSegundoFator(u.id, codigoDoContador(chave, contadorDe() - 1));
  return { u, chave };
}

describe("código do aplicativo autenticador", () => {
  it("gera os códigos dos exemplos oficiais", () => {
    expect(codigoDoContador(SEGREDO_RFC, Math.floor(59 / 30))).toBe("287082");
    expect(codigoDoContador(SEGREDO_RFC, Math.floor(1111111109 / 30))).toBe("081804");
    expect(codigoDoContador(SEGREDO_RFC, Math.floor(1234567890 / 30))).toBe("005924");
  });

  it("aceita o intervalo atual e os vizinhos, e não aceita o mesmo código duas vezes", () => {
    const agora = new Date(1_700_000_000_000);
    const c = contadorDe(agora);
    expect(contadorDoCodigo(SEGREDO_RFC, codigoDoContador(SEGREDO_RFC, c), null, agora)).toBe(c);
    expect(contadorDoCodigo(SEGREDO_RFC, codigoDoContador(SEGREDO_RFC, c - 1), null, agora)).toBe(c - 1);
    expect(contadorDoCodigo(SEGREDO_RFC, codigoDoContador(SEGREDO_RFC, c + 1), null, agora)).toBe(c + 1);
    expect(contadorDoCodigo(SEGREDO_RFC, codigoDoContador(SEGREDO_RFC, c - 2), null, agora)).toBeNull();
    expect(contadorDoCodigo(SEGREDO_RFC, codigoDoContador(SEGREDO_RFC, c), c, agora)).toBeNull();
    expect(contadorDoCodigo(SEGREDO_RFC, "12", null, agora)).toBeNull();
    expect(contadorDoCodigo(SEGREDO_RFC, "abcdef", null, agora)).toBeNull();
  });
});

describe("verificação em duas etapas", () => {
  it("só liga depois de um código certo e passa a pedir o código na entrada", async () => {
    const u = await novoUsuario(await novoOrgao(), "fiscal");
    const { chave, endereco } = await prepararSegundoFator(u.id, u.email);
    expect(endereco).toContain(`secret=${chave}`);
    expect((await prepararSegundoFator(u.id, u.email)).chave).toBe(chave);
    await expect(ativarSegundoFator(u.id, "000000")).rejects.toBeInstanceOf(ErroDeRegra);
    expect((await situacaoSegundoFator(u.id)).ativo).toBe(false);
    expect((await entrar(u.email, SENHA)).ok).toBe(true);

    await ativarSegundoFator(u.id, codigoDoContador(chave, contadorDe() - 1));
    expect((await situacaoSegundoFator(u.id)).ativo).toBe(true);
    expect(await entrar(u.email, SENHA)).toEqual({ ok: false, motivo: "codigo", usuarioId: u.id });
    expect(await entrar(u.email, "errada")).toEqual({ ok: false, motivo: "credenciais" });
  });

  it("abre a sessão com o código certo e não aceita o mesmo código de novo", async () => {
    const { u, chave } = await comSegundaEtapa();
    const codigo = codigoDoContador(chave, contadorDe());
    const p = await abrirEntradaPendente(u.id);
    const r = await concluirEntradaComCodigo(p.token, codigo);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await usuarioDaSessao(r.token))?.id).toBe(u.id);
    expect((await concluirEntradaComCodigo(p.token, codigo)).ok).toBe(false);
    const outra = await abrirEntradaPendente(u.id);
    expect(await concluirEntradaComCodigo(outra.token, codigo)).toMatchObject({ ok: false, motivo: "codigo" });
  });

  it("encerra a tentativa depois de cinco códigos errados", async () => {
    const { u, chave } = await comSegundaEtapa();
    const p = await abrirEntradaPendente(u.id);
    for (let i = 0; i < 4; i++) expect(await concluirEntradaComCodigo(p.token, "000000")).toMatchObject({ ok: false, motivo: "codigo" });
    expect(await concluirEntradaComCodigo(p.token, "000000")).toMatchObject({ ok: false, motivo: "expirada" });
    expect(await concluirEntradaComCodigo(p.token, codigoDoContador(chave, contadorDe()))).toEqual({ ok: false, motivo: "expirada" });
  });

  it("recusa entrada sem pedido, vencida ou de usuário desativado", async () => {
    const { u, chave } = await comSegundaEtapa();
    expect(await concluirEntradaComCodigo(undefined, "123456")).toEqual({ ok: false, motivo: "expirada" });
    expect(await concluirEntradaComCodigo("inventado", "123456")).toEqual({ ok: false, motivo: "expirada" });
    const p = await abrirEntradaPendente(u.id);
    await pool().query("update entrada_pendente set expira_em = now() - interval '1 minute' where usuario_id = $1", [u.id]);
    expect(await concluirEntradaComCodigo(p.token, codigoDoContador(chave, contadorDe()))).toEqual({ ok: false, motivo: "expirada" });
  });

  it("desliga só com a senha e um código válido", async () => {
    const { u, chave } = await comSegundaEtapa();
    const codigo = codigoDoContador(chave, contadorDe());
    await expect(desativarSegundoFator(u.id, "errada", codigo)).rejects.toThrow("Senha incorreta");
    await expect(desativarSegundoFator(u.id, SENHA, "000000")).rejects.toThrow("Código incorreto");
    await desativarSegundoFator(u.id, SENHA, codigo);
    expect((await situacaoSegundoFator(u.id)).ativo).toBe(false);
    expect((await entrar(u.email, SENHA)).ok).toBe(true);
  });

  it("a remoção pela administração libera a entrada só com a senha", async () => {
    const { u } = await comSegundaEtapa();
    await abrirEntradaPendente(u.id);
    await removerSegundoFator(u.id);
    expect((await entrar(u.email, SENHA)).ok).toBe(true);
    expect((await pool().query("select 1 from entrada_pendente where usuario_id = $1", [u.id])).rowCount).toBe(0);
  });

  it("não deixa o segredo no histórico de alterações", async () => {
    const { u, chave } = await comSegundaEtapa();
    const r = await pool().query("select count(*)::int as n from auditoria where position($1 in coalesce(valor_anterior, '') || coalesce(valor_novo, '')) > 0", [chave]);
    expect(r.rows[0].n).toBe(0);
    expect(u.id).toBeTruthy();
  });
});

describe("troca da própria senha", () => {
  it("exige a senha atual, a regra de senha e uma senha diferente", async () => {
    const u = await novoUsuario(await novoOrgao(), "financeiro");
    await expect(trocarMinhaSenha(u, "errada", "Nova#123", undefined)).rejects.toThrow("senha atual");
    await expect(trocarMinhaSenha(u, SENHA, "curta", undefined)).rejects.toBeInstanceOf(ErroDeRegra);
    await expect(trocarMinhaSenha(u, SENHA, SENHA, undefined)).rejects.toThrow("diferente");
    expect((await entrar(u.email, SENHA)).ok).toBe(true);
  });

  it("troca a senha, mantém a sessão atual e encerra as outras", async () => {
    const u = await novoUsuario(await novoOrgao(), "engenheiro");
    const a = await entrar(u.email, SENHA);
    const b = await entrar(u.email, SENHA);
    if (!a.ok || !b.ok) throw new Error("entrada de teste falhou");
    await trocarMinhaSenha(u, SENHA, "Nova#123", a.token);
    expect((await usuarioDaSessao(a.token))?.id).toBe(u.id);
    expect(await usuarioDaSessao(b.token)).toBeNull();
    expect((await entrar(u.email, SENHA)).ok).toBe(false);
    expect((await entrar(u.email, "Nova#123")).ok).toBe(true);
  });
});
