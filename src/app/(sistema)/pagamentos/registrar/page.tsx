import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight } from "lucide-react";
import { FormPagamento } from "@/componentes/contrato/FormPagamento";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarContratos } from "@/servicos/contratos";
import { dadosParaPagar } from "@/servicos/lancamentos";
import { hoje } from "@/servicos/medicoes";
import { pode } from "@/servicos/permissoes";
import { acaoRegistrarPagamento } from "../acoes";

export const metadata: Metadata = { title: "Registrar pagamento" };

/** Registro de um pagamento feito pela empresa, numa tela só: escolhe o contrato e informa o que foi pago. */
export default async function RegistrarPagamento({ searchParams }: { searchParams: Promise<{ contrato?: string }> }) {
  const { contrato } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "pagamento.registrar")) {
    return <div className="cartao vazio"><b>Seu perfil não registra pagamentos</b>Quem pode: direção, administrativo e financeiro.</div>;
  }
  const contratos = (await listarContratos(ator)).filter((k) => k.regime !== "direta" && k.situacao !== "rascunho");
  const escolhido = contratos.find((k) => k.id === contrato) ?? null;
  const dados = escolhido ? await dadosParaPagar(ator, escolhido.id) : null;
  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/pagamentos">Pagamentos</Link><span>/</span><span>Registrar</span></div>
          <h1 className="titulo">Registrar pagamento</h1>
          <p className="subtitulo">Informe um pagamento feito nos sistemas da empresa. Medição, nota fiscal e comprovantes são opcionais.</p>
        </div>
      </div>
      {contratos.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum contrato para receber pagamento</b><span>Pagamentos entram em contratos vigentes ou encerrados com contratada.</span>
          <Link href="/contratos" className="botao botao-texto">Ver contratos <ArrowRight /></Link></div>
      ) : (
        <section className="cartao" style={{ maxWidth: 760 }}>
          <div className="grade-form">
            <div className="campo c12">
              <label htmlFor="rp-contrato">Contrato</label>
              <SelecaoQueNavega id="rp-contrato" parametro="contrato" className="entrada-texto" valor={escolhido?.id ?? ""}
                opcoes={[{ valor: "", rotulo: "Escolha o contrato" }, ...contratos.map((k) => ({
                  valor: k.id, rotulo: `${k.numero} · ${k.empresaNome ?? ""} · ${k.obraCodigo} · ${moeda(k.valorAtual)}`,
                }))]} />
            </div>
          </div>
          {dados && (
            <div style={{ marginTop: 14 }}>
              <FormPagamento key={dados.contrato.id} dados={dados} acao={acaoRegistrarPagamento.bind(null, dados.contrato.id)} hoje={hoje()} />
              <p className="cartao-sub" style={{ marginTop: 10 }}><Link href={`/contratos/${dados.contrato.id}?aba=pagamentos`}>Ver os pagamentos deste contrato</Link></p>
            </div>
          )}
        </section>
      )}
    </>
  );
}
