import { describe, expect, it, vi } from "vitest";
import { usuarioAtual } from "../src/lib/sessao";
import { registrarAvancoSemanal } from "../src/servicos/acompanhamento-semanal";
import { acaoRegistrarSemana } from "../src/app/(sistema)/obras/[id]/cronograma/acoes";

vi.mock("../src/lib/sessao", () => ({ usuarioAtual: vi.fn() }));
vi.mock("../src/servicos/acompanhamento-semanal", () => ({ registrarAvancoSemanal: vi.fn() }));

describe("Sessão do registro semanal", () => {
  it.each([null, { id: "outro" }])("impede gravar dados da sessão anterior com usuário %j", async (usuario) => {
    vi.mocked(usuarioAtual).mockResolvedValueOnce(usuario as Awaited<ReturnType<typeof usuarioAtual>>);
    const resposta = await acaoRegistrarSemana("original", "obra", "versao", "2026-12-14", {}, new FormData());
    expect(resposta.erro).toContain("Sessão expirada ou alterada");
    expect(registrarAvancoSemanal).not.toHaveBeenCalled();
  });
});
