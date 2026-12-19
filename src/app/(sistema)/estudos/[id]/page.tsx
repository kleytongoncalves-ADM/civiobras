import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErroDeRegra } from "@/lib/db";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { itensDaPlanta, origemDoItem, obterEstudo, precosDoEstudo, revisoesDoEstudo } from "@/servicos/estudos-planta";
import { listarObras } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { ROTULO_FONTE, ROTULO_REGIME, type Fonte, type Regime } from "@/servicos/precos";
import { dataCurta, diaLocal, mesAno } from "@/lib/formato";
import { plantasDoImovel } from "@/servicos/imoveis";
import "@/estilos/modo-construcao.css";
import { ModoConstrucao } from "./ModoConstrucaoNoNavegador";

export const metadata: Metadata = { title: "Modo construção" };

export default async function Estudo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ item?: string; destacar?: string; vista?: string; imovel?: string }> }) {
  const { id } = await params;
  const { destacar, vista, imovel, item } = await searchParams;
  const usuario = await exigirUsuario();
  const ator = comoAtor(usuario);
  if (!pode(ator, "orcamento.ver")) {
    return <div className="cartao vazio"><b>Seu perfil não acessa orçamentos</b>Peça o acesso ao administrador do sistema.</div>;
  }
  const estudo = await obterEstudo(ator, id).catch((e) => { if (e instanceof ErroDeRegra) notFound(); throw e; });
  const origem = typeof item === "string" && estudo.orcamentoId && (await itensDaPlanta(ator, estudo.orcamentoId))[item] === estudo.id
    ? await origemDoItem(ator, item) : null;
  const daPlanilha = origem?.estudoId === estudo.id;
  const podeEditar = pode(ator, "orcamento.editar");
  const [{ precos, bdi, origemBdi, bases }, obras, revisoes] = await Promise.all([
    precosDoEstudo(ator, estudo),
    podeEditar && !estudo.obraId ? listarObras(ator) : Promise.resolve([]),
    revisoesDoEstudo(ator, id),
  ]);
  const abertas = obras.filter((o) => !["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(o.situacao));
  // Quem chega pela ficha do imóvel volta para ela e vê de qual obra é a planta e quando foi atualizada.
  const doImovel = imovel && estudo.obraId && pode(ator, "imovel.ver") ? (await plantasDoImovel(ator, imovel).catch(() => [])).find((p) => p.id === estudo.id) : undefined;
  const contexto = doImovel && estudo.obra
    ? { href: `/imoveis/${imovel}?aba=obras#projeto-3d`, rotulo: "Voltar ao imóvel", detalhe: `${estudo.obra.codigo} · ${estudo.obra.nome} · atualizada em ${dataCurta(diaLocal(estudo.alteradoEm))}` }
    : estudo.orcamentoId
      ? { href: `/orcamentos/${estudo.orcamentoId}${daPlanilha ? "#item-" + item : ""}`, rotulo: daPlanilha ? "Voltar ao item" : "Planilha", detalhe: "Desenho · " + (estudo.obra?.codigo ?? "Orçamento livre") }
      : undefined;
  const base = `${ROTULO_FONTE[estudo.tabela.fonte as Fonte]} ${estudo.tabela.uf} ${mesAno(estudo.tabela.mes)} · ${ROTULO_REGIME[estudo.tabela.regime as Regime]}`;

  return (
    <ModoConstrucao
      estudo={{
        id: estudo.id, nome: estudo.nome, tipo: estudo.tipo, revisao: estudo.revisao, geometria: estudo.geometria,
        obra: estudo.obra, orcamentoId: estudo.orcamentoId, orcamento: estudo.orcamento,
        geradoNaRevisao: estudo.geradoNaRevisao,
      }}
      precos={precos} bdi={bdi} origemBdi={origemBdi} base={base} bases={bases}
      obras={abertas.map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}` }))}
      revisoes={revisoes.map((r) => ({ revisao: r.revisao, total: Number(r.total) }))}
      podeEditar={podeEditar}
      destacar={daPlanilha && origem ? origem.elementos.slice(0, 200) : destacar ? destacar.split(",").slice(0, 200) : []}
      orgao={usuario.orgaoNome} autor={usuario.nome}
      vistaInicial={vista === "3d" ? "3d" : undefined} contexto={contexto}
    />
  );
}
