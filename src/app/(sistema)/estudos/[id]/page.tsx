import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { obterEstudo, precosDoEstudo, revisoesDoEstudo } from "@/servicos/estudos-planta";
import { listarObras } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { ROTULO_FONTE, ROTULO_REGIME, type Fonte, type Regime } from "@/servicos/precos";
import { mesAno } from "@/lib/formato";
import "@/estilos/modo-construcao.css";
import { ModoConstrucao } from "./ModoConstrucao";

export const metadata: Metadata = { title: "Modo construção" };

export default async function Estudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ destacar?: string }> }) {
  const { id } = await params;
  const { destacar } = await searchParams;
  const usuario = await exigirUsuario();
  const ator = comoAtor(usuario);
  if (!pode(ator, "orcamento.ver")) {
    return <div className="cartao vazio"><b>Seu perfil não acessa orçamentos</b>Peça o acesso ao administrador do sistema.</div>;
  }
  const estudo = await obterEstudo(ator, id).catch((e) => { if (e instanceof ErroDeRegra) notFound(); throw e; });
  const podeEditar = pode(ator, "orcamento.editar");
  const [{ precos, bdi, origemBdi }, obras, revisoes] = await Promise.all([
    precosDoEstudo(ator, estudo),
    podeEditar && !estudo.obraId ? listarObras(ator) : Promise.resolve([]),
    revisoesDoEstudo(ator, id),
  ]);
  const abertas = obras.filter((o) => !["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(o.situacao));
  const base = `${ROTULO_FONTE[estudo.tabela.fonte as Fonte]} ${estudo.tabela.uf} ${mesAno(estudo.tabela.mes)} · ${ROTULO_REGIME[estudo.tabela.regime as Regime]}`;

  return (
    <ModoConstrucao
      estudo={{
        id: estudo.id, nome: estudo.nome, tipo: estudo.tipo, revisao: estudo.revisao, geometria: estudo.geometria,
        obra: estudo.obra, orcamentoId: estudo.orcamentoId, orcamento: estudo.orcamento,
        geradoNaRevisao: estudo.geradoNaRevisao,
      }}
      precos={precos} bdi={bdi} origemBdi={origemBdi} base={base} fonteBase={estudo.tabela.fonte}
      obras={abertas.map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}` }))}
      revisoes={revisoes.map((r) => ({ revisao: r.revisao, total: Number(r.total) }))}
      podeEditar={podeEditar}
      destacar={destacar ? destacar.split(",").slice(0, 200) : []}
      orgao={usuario.orgaoNome} autor={usuario.nome}
    />
  );
}
