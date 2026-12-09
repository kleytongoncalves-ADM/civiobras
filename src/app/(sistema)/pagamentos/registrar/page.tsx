import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "@/componentes/Ligacao";
import { ArrowRight } from "lucide-react";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarContratos } from "@/servicos/contratos";
import { pode } from "@/servicos/permissoes";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";

export const metadata: Metadata = { title: "Registrar lançamento" };

/** Registro de um pagamento feito pela empresa, numa tela só: escolhe o contrato e informa o que foi pago. */
export default async function RegistrarPagamento({ searchParams }: { searchParams: Promise<{ contrato?: string }> }) {
  const { contrato } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  const vc = vocabulario(await perfilDaEmpresa(ator));
  if (!pode(ator, "pagamento.registrar")) {
    return <div className="cartao vazio"><b>Seu perfil não registra pagamentos</b>Quem pode: direção, administrativo e financeiro.</div>;
  }
  const contratos = (await listarContratos(ator)).filter((k) => k.regime !== "direta" && k.situacao !== "rascunho");
  const escolhido = contratos.find((k) => k.id === contrato) ?? null;
  // Um lugar só para registrar: a aba Pagamentos do contrato.
  if (escolhido) redirect(`/contratos/${escolhido.id}?aba=pagamentos#a-pagar`);
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/pagamentos">{vc.pagamentos}</Link><span>/</span><span>Registrar</span></div>
          <h1 className="titulo">{vc.registrarPagamento}</h1>
          <p className="subtitulo">{vc.pagamento === "recebimento" ? "Informe um valor recebido do cliente." : "Informe um pagamento feito nos sistemas da empresa."} Medição, nota fiscal e comprovantes são opcionais.</p>
        </div>
      </div>
      {contratos.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum contrato para registrar {vc.pagamento}</b><span>{vc.pagamentos} entram em contratos vigentes ou encerrados com {vc.empresa.toLowerCase()}.</span>
          <Link href="/contratos" className="botao botao-texto">Ver contratos <ArrowRight /></Link></div>
      ) : (
        <section className="cartao" style={{ maxWidth: 760 }}>
          <div className="grade-form">
            <div className="campo c12">
              <label htmlFor="rp-contrato">Contrato</label>
              <SelecaoQueNavega id="rp-contrato" parametro="contrato" className="entrada-texto" valor=""
                opcoes={[{ valor: "", rotulo: "Escolha o contrato" }, ...contratos.map((k) => ({
                  valor: k.id, rotulo: [k.numero, k.empresaNome, k.obraCodigo ?? "Sem obra", moeda(k.valorAtual)].filter(Boolean).join(" · "),
                }))]} />
            </div>
          </div>
          <p className="cartao-sub" style={{ marginTop: 10 }}>Ao escolher, abre a aba {vc.pagamentos} do contrato, onde ficam o registro, as notas fiscais e o histórico.</p>
        </section>
      )}
    </>
  );
}
