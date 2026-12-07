import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FUNCOES, funcaoDoItem, mesesDoPrazo, porteSugerido, type ChaveFuncao } from "@/servicos/equipe-tecnica";
import { precosDaEquipe } from "@/servicos/equipe-tecnica-orcamento";
import { carregarOrcamento } from "../carregar";
import { EquipeTecnica } from "./EquipeTecnica";

export const metadata: Metadata = { title: "Equipe técnica" };

export default async function Equipe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, orcamento: o, editavel } = await carregarOrcamento(id);
  if (!editavel) redirect(`/orcamentos/${id}`);
  const { tabelaId, precos } = await precosDaEquipe(ator, id, o.arredondamento);
  const custos = Object.fromEntries(FUNCOES.map((f) => [f.chave, precos[f.chave]?.custo ?? null])) as Partial<Record<ChaveFuncao, number | null>>;
  const noOrcamento: Partial<Record<ChaveFuncao, string[]>> = {};
  const comSalario: Partial<Record<ChaveFuncao, boolean>> = {};
  for (const e of o.etapas) for (const i of e.itens) {
    const f = funcaoDoItem(i);
    if (!f) continue;
    // Função com salário informado em Dados do orçamento: o custo é o do item, e não o da base.
    if (f.salarioInformado && !noOrcamento[f.funcao.chave]) { comSalario[f.funcao.chave] = true; custos[f.funcao.chave] = i.custoUnitario == null ? null : Number(i.custoUnitario); }
    noOrcamento[f.funcao.chave] = [...(noOrcamento[f.funcao.chave] ?? []), i.numero];
  }
  // O porte sai do valor sem a própria equipe já lançada.
  const valorSemEquipe = Number(o.totais.total) - o.etapas.flatMap((e) => e.itens).filter((i) => funcaoDoItem(i)).reduce((s, i) => s + Number(i.total), 0);
  return (
    <div className="grade">
      <div>
        <Link href={`/orcamentos/${id}/montar`} className="botao botao-texto" style={{ paddingLeft: 0 }}><ArrowLeft /> Serviços</Link>
      </div>
      {!tabelaId
        ? <div className="cartao vazio"><b>Base SINAPI não escolhida</b>As funções da equipe técnica têm preço no SINAPI. Inclua a base em <Link href={`/orcamentos/${id}/montar?escolher=1`} className="botao-texto">Bases de preços</Link>.</div>
        : <EquipeTecnica id={id} custos={custos} mesesPadrao={mesesDoPrazo(o.periodos, o.unidadePeriodo)} sugerido={porteSugerido(valorSemEquipe)} noOrcamento={noOrcamento} comSalario={comSalario} />}
    </div>
  );
}
