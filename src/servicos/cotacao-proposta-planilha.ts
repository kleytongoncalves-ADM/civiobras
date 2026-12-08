/**
 * Proposta de um fornecedor para baixar: itens, preço do fornecedor e preço de referência.
 * Só lê o que a solicitação já entrega a quem tem acesso; com o sigilo ligado e a cotação aberta,
 * os preços não vêm e não há o que baixar.
 */
import type { PropostaVigente, SolicitacaoCompleta } from "./cotacoes";

export type BotaoDaProposta = { estado: "baixar" | "aguardando" | "fechada" | "declinou"; texto: string };

/** Estado do botão "Baixar proposta" no cartão do fornecedor. */
export function botaoDaProposta(s: Pick<SolicitacaoCompleta, "precosVisiveis" | "propostas">, convite: { id: string; situacao: string }): BotaoDaProposta {
  if (convite.situacao === "declinou") return { estado: "declinou", texto: "Declinou, sem proposta" };
  if (convite.situacao !== "respondeu") return { estado: "aguardando", texto: "Aguardando proposta" };
  if (!s.precosVisiveis || !s.propostas.some((p) => p.conviteId === convite.id)) return { estado: "fechada", texto: "Proposta recebida, fechada até o fim do prazo" };
  return { estado: "baixar", texto: "Baixar proposta" };
}

export type ItemDaProposta = {
  item: number; codigo: string; descricao: string; unidade: string; quantidade: number;
  refUnitario: number | null; refTotal: number | null; precoUnitario: number | null; total: number | null;
  diferenca: number | null; diferencaPct: number | null; marca: string; modelo: string; situacao: string; observacao: string;
};
export type PlanilhaDaProposta = {
  proposta: PropostaVigente; itens: ItemDaProposta[];
  /** Somas das colunas. `refCotados` soma a referência só dos itens que o fornecedor cotou e que têm referência. */
  totalReferencia: number; totalFornecedor: number; refCotados: number; fornecedorComReferencia: number; diferenca: number; frete: number; totalComFrete: number;
};

const centavos = (v: number) => Math.round(v * 100) / 100;

export function planilhaDaProposta(s: SolicitacaoCompleta, conviteId: string): PlanilhaDaProposta | null {
  const proposta = s.propostas.find((p) => p.conviteId === conviteId);
  const mapa = s.mapaTodos ?? s.mapa;
  if (!s.precosVisiveis || !proposta || !mapa) return null;
  const itens = mapa.linhas.map((l, i): ItemDaProposta => {
    const o = l.ofertas.find((x) => x.conviteId === conviteId);
    const quantidade = Number(l.material.quantidade);
    const semRef = l.material.semSinapi || l.material.precoReferencia == null;
    const refUnitario = semRef ? null : Number(l.material.precoReferencia);
    const refTotal = semRef || l.refTotal == null ? null : Number(l.refTotal);
    const precoUnitario = o?.precoSemFrete == null ? null : Number(o.precoSemFrete);
    const total = precoUnitario == null ? null : centavos(quantidade * precoUnitario);
    const diferenca = total == null || refTotal == null ? null : centavos(total - refTotal);
    return {
      item: i + 1, codigo: l.material.semSinapi ? "" : l.material.codigo, descricao: l.material.descricao, unidade: l.material.unidade, quantidade,
      refUnitario, refTotal, precoUnitario, total, diferenca,
      diferencaPct: diferenca == null || !refTotal ? null : Math.round((diferenca / refTotal) * 10000) / 10000,
      marca: o?.marca ?? "", modelo: o?.modelo ?? "",
      situacao: !o || o.preco == null ? (o?.indisponivel ? "Indisponível" : "Sem preço") : o.excluida === "nao_atende" ? "Não atende à especificação" : o.excluida ? "Desconsiderado" : "",
      observacao: o?.justificativa ?? o?.observacao ?? "",
    };
  });
  const soma = (f: (i: ItemDaProposta) => number | null) => centavos(itens.reduce((t, i) => t + (f(i) ?? 0), 0));
  const totalFornecedor = soma((i) => i.total);
  const frete = Number(proposta.frete) || 0;
  const comparaveis = itens.filter((i) => i.total != null && i.refTotal != null);
  return {
    proposta, itens, totalReferencia: soma((i) => i.refTotal), totalFornecedor,
    refCotados: centavos(comparaveis.reduce((t, i) => t + i.refTotal!, 0)), fornecedorComReferencia: centavos(comparaveis.reduce((t, i) => t + i.total!, 0)),
    diferenca: soma((i) => i.diferenca), frete, totalComFrete: centavos(totalFornecedor + frete),
  };
}
