import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { Ruler } from "lucide-react";
import { MedicoesDoContrato } from "@/componentes/contrato/MedicoesDoContrato";
import { moeda, percentual } from "@/lib/formato";
import { listarContratos, rotuloContrato } from "@/servicos/contratos";
import { extratoDoContrato, sugestaoPeriodo } from "@/servicos/medicoes";
import { pode } from "@/servicos/permissoes";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Medições da obra" };

export default async function MedicoesDaObra({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="medicoes" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "medicao.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa medições</b></div></>;
  const contratos = (await listarContratos(ator, { obraId: id })).filter((k) => k.situacao !== "rascunho");
  const extratos = await Promise.all(contratos.map(async (k) => ({
    k, e: await extratoDoContrato(ator, k.id),
    sugestao: k.situacao === "vigente" && pode(ator, "medicao.elaborar") ? await sugestaoPeriodo(ator, k.id) : null,
  })));

  return (
    <>
      {cab}
      <ComoFunciona area="medicoes" />
      {extratos.length === 0 ? (
        <div className="vazio-guia">
          <Ruler aria-hidden="true" />
          <b>Ainda não há contrato assinado</b>
          <span>A medição é lançada sobre a planilha do contrato. Assim que o contrato for assinado, esta aba sugere o período de cada medição.</span>
          <Link href={`/obras/${id}/contrato`} className="botao botao-neutro">Ir para o contrato</Link>
        </div>
      ) : (
        <div className="grade">
          {extratos.map(({ k, e, sugestao }) => {
            return (
              <section key={k.id} className="grade surgir">
                <div className="barra-acoes">
                  <div>
                    <h2 className="cartao-titulo"><Link href={`/contratos/${k.id}`}>{rotuloContrato(k)}</Link></h2>
                    <span className="cartao-sub">{k.empresaNome ?? "Equipe própria"} · {k.objeto}</span>
                  </div>
                </div>
                <div className="indicadores">
                  <div className="indicador"><span>Valor do contrato</span><b className="num">{moeda(e.valorContrato)}</b></div>
                  <div className="indicador"><span>Medido</span><b className="num">{moeda(e.medido)}</b><small className="num">{percentual(e.executadoPct, 1)} do contrato</small>
                    <div className="trilho-progresso" aria-hidden><i style={{ width: `${Math.min(100, Math.max(0, e.executadoPct))}%` }} /></div></div>
                  <div className="indicador"><span>{k.regime === "direta" ? "Apropriado" : "Pago"}</span><b className="num">{moeda(k.regime === "direta" ? e.liquido : e.pago)}</b>
                    {k.regime !== "direta" && <small className="num">A pagar {moeda(e.aPagar)} · retido {moeda(e.retido)}</small>}</div>
                  <div className="indicador indicador-destaque"><span>Saldo do contrato</span><b className="num">{moeda(e.saldo)}</b></div>
                </div>

                <MedicoesDoContrato k={k} e={e} sugestao={sugestao} podeElaborar={pode(ator, "medicao.elaborar")} explicar={false} />
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
