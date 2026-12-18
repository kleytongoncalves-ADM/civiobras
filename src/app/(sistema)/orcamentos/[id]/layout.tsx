import { listarEstudos } from "@/servicos/estudos-planta";
import Link from "@/componentes/Ligacao";
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { mesAno, moeda, percentual } from "@/lib/formato";
import { rotuloOrcamento } from "@/servicos/orcamentos";
import { ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";
import { AbasOrcamento } from "./AbasOrcamento";
import { carregarOrcamento } from "./carregar";

export default async function LayoutOrcamento({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { orcamento: o, ator } = await carregarOrcamento(id);
  const estudos = await listarEstudos(ator, { obraId: o.obraId ?? undefined });
  const desenhos = estudos.filter(e => e.orcamentoId === id).map(e => ({ id: e.id, nome: e.nome }));
  return (
    <>
      <div className="cabecalho orc-faixa nao-imprimir">
        <span className="orc-faixa-foto" aria-hidden="true" />
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/orcamentos">Orçamentos</Link><span>/</span>
            {o.obraId ? <Link href={`/obras/${o.obraId}`} className="num">{o.obraCodigo}</Link> : <span>Sem obra vinculada</span>}<span>/</span>
            <span className="num">{rotuloOrcamento(o)}</span>
          </div>
          <h1 className="titulo">{o.nome}</h1>
          <p className="subtitulo" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <EtiquetaOrcamento situacao={o.situacao} />
            {o.obraId && <span>{o.obraNome}</span>}
            <span className="cabecalho-bases">{o.bases.map((b) => `${ROTULO_FONTE[b.fonte]} ${mesAno(b.mes)}`).join(" + ")} · {o.uf} ·{o.bases.some((b) => b.mes !== o.mes) && ` Data-base ${mesAno(o.mes)} ·`} {ROTULO_REGIME[o.regime]} · {o.arredondamento === "truncar" ? "Trunca" : "Arredonda"} em 2 casas</span>
          </p>
        </div>
        <div className="cabecalho-total">
          <span>Total com BDI</span>
          <b className="num">{moeda(o.totais.total)}</b>
          <small className="num">Custo {moeda(o.totais.custo)} · BDI {percentual(o.bdiObraPct)}</small>
        </div>
      </div>

      {!o.obraId && <p className="faixa-livre faixa-livre-orcamento" role="note">Orçamento livre sem obra vinculada{o.imovelNome ? ` · imóvel ${o.imovelNome}` : ""}</p>}
      <AbasOrcamento desenhos={desenhos} id={id} servicos={o.etapas.reduce((n, e) => n + e.itens.length, 0)} modo={o.modoMontagem} vinculado={!!o.obraId} />
      {children}
    </>
  );
}
