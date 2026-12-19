import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { itensDaPlanta, listarEstudos, obterEstudo } from "@/servicos/estudos-planta";
import { obterOrcamento } from "@/servicos/orcamentos";
import { pode, SemPermissao } from "@/servicos/permissoes";

/** Orçamento da requisição, carregado uma vez e usado pelo layout e pelas páginas. */
export const carregarOrcamento = cache(async (id: string) => {
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  try {
    const orcamento = await obterOrcamento(ator, id);
    const editavel = orcamento.situacao === "rascunho" && pode(ator, "orcamento.editar");
    return { ator, usuario: u, orcamento, editavel, podeAprovar: pode(ator, "orcamento.aprovar") };
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
});

/** Uma consulta compartilhada entre a planilha e a navegação, limitada à sessão atual. */
export const desenhosDoOrcamento = cache(async (id: string) => {
  const { ator, orcamento } = await carregarOrcamento(id);
  const [lista, itens] = await Promise.all([
    listarEstudos(ator, { obraId: orcamento.obraId ?? undefined }),
    itensDaPlanta(ator, id),
  ]);
  const desenhos = lista.filter(e => e.orcamentoId === id).map(e => ({ id: e.id, nome: e.nome }));
  // A listagem só traz os 200 mais recentes. Reconferir a origem dos itens antigos
  // pelo serviço autorizado antes de oferecer o desenho, inclusive após uma nova versão.
  const vistos = new Set(lista.map(e => e.id));
  for (const origem of new Set(Object.values(itens))) {
    if (vistos.has(origem)) continue;
    try {
      const e = await obterEstudo(ator, origem);
      if (e.orcamentoId === id) desenhos.push({ id: e.id, nome: e.nome });
    } catch (e) {
      if (!(e instanceof ErroDeRegra || e instanceof SemPermissao)) throw e;
    }
  }
  const permitidos = new Set(desenhos.map(e => e.id));
  return { desenhos, porItem: new Map(Object.entries(itens).filter(([, estudo]) => permitidos.has(estudo))) };
});
