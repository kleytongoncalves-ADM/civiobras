import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { CircleAlert, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { moeda, percentual } from "@/lib/formato";
import { listarEmpresas, orcamentosParaContratar, pessoasDesignaveis, ROTULO_ORIGEM } from "@/servicos/contratos";
import { pode } from "@/servicos/permissoes";
import { acaoCriarContrato } from "../acoes";
import { CamposContrato } from "../CamposContrato";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";

export const metadata: Metadata = { title: "Novo contrato" };

export default async function NovoContrato({ searchParams }: { searchParams: Promise<{ orcamento?: string }> }) {
  const { orcamento } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "contrato.editar")) {
    return <div className="cartao vazio"><b>Seu perfil não cadastra contratos</b>Quem pode: direção, gestor de contrato e administrativo.</div>;
  }
  const [orcamentos, empresas, pessoas] = await Promise.all([orcamentosParaContratar(ator), listarEmpresas(ator), pessoasDesignaveis(ator)]);
  const escolhido = orcamentos.find((o) => o.id === orcamento) ?? orcamentos[0];
  const t = escolhido?.contratacao ?? null;
  const aceita = t?.situacao === "autorizada" ? t : null;
  const emAnalise = !!t && !aceita;
  const contratada = escolhido?.formaExecucao !== "direta";

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/contratos">Contratos</Link><span>/</span><span>Novo</span></div>
          <h1 className="titulo">Novo contrato</h1>
        </div>
      </div>
      {orcamentos.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum orçamento aprovado sem contrato</b><Link href="/orcamentos" className="botao botao-texto">Ver orçamentos</Link></div>
      ) : (
        <FormAcao key={escolhido?.id} acao={acaoCriarContrato} className="cartao grade-form" style={{ maxWidth: 980 }} rascunho={`contrato-novo:${escolhido?.id}`}>
          <div className="campo c12">
            <label htmlFor="orcamentoId">Orçamento aprovado</label>
            <SelecaoQueNavega id="orcamentoId" name="orcamentoId" className="entrada-texto" valor={escolhido?.id} required parametro="orcamento"
              opcoes={orcamentos.map((o) => ({ valor: o.id, rotulo: `${o.obraCodigo} · ${o.obraNome} · ${o.rotulo} ${o.nome}` }))} />
          </div>
          {aceita && (
            <div className="c12 aviso aviso-info"><CircleAlert />
              <span>{ROTULO_ORIGEM[aceita.caminho]} {String(aceita.numero).padStart(3, "0")} autorizada: <b>{aceita.empresa}</b>, {moeda(aceita.valor)} (desconto de {percentual(aceita.desconto)}){aceita.prazo ? `, ${aceita.prazo} dias` : ""}. Empresa, preços e prazo vêm da proposta. <Link href={`/orcamentos/${escolhido!.id}/contratacao`}>Ver resultado</Link></span>
            </div>
          )}
          {emAnalise && (
            <div className="c12 aviso aviso-erro"><CircleAlert />
              <span>A escolha da contratada deste orçamento ainda não foi autorizada. <Link href={`/orcamentos/${escolhido!.id}/contratacao`}>Concluir a escolha</Link></span>
            </div>
          )}
          {!t && contratada && (
            <p className="c12 ajuda" style={{ margin: 0 }}>Para trazer empresa, preços e prazo de uma proposta, <Link href={`/orcamentos/${escolhido!.id}/contratacao`}>registre antes a escolha da contratada</Link>.</p>
          )}
          <CamposContrato empresas={empresas} pessoas={pessoas} aceita={aceita ? { empresa: aceita.empresa ?? "", desconto: aceita.desconto ?? "0", valor: aceita.valor } : null} sugestao={{
            objeto: escolhido?.obraNome,
            regime: escolhido?.formaExecucao === "direta" ? "direta" : "preco_unitario",
            natureza: escolhido?.tipoObra === "reforma" ? "reforma" : "obra_nova",
            processo: escolhido?.processo ?? undefined, dataBase: escolhido?.dataBase ?? undefined,
            prazoDias: aceita?.prazo ?? escolhido?.prazoDias ?? undefined, gestorId: escolhido?.gestorId ?? undefined, fiscalId: escolhido?.fiscalId ?? undefined,
            exigeEmpresa: escolhido?.formaExecucao !== "direta",
          }} />
          <p className="c12 ajuda" style={{ margin: 0 }}>Processo, data-base (mês do orçamento), prazo (datas previstas da obra), gestor e fiscal já vêm da obra. Confira antes de cadastrar.</p>
          <div className="c12 rodape-form">
            {empresas.length === 0 && <Link href="/contratos/empresas" className="botao botao-texto">Cadastrar empresa</Link>}
            <Link href="/contratos" className="botao botao-texto">Cancelar</Link>
            <BotaoEnviar enviando="Gerando planilha…" desativado={emAnalise}><Plus /> Cadastrar contrato</BotaoEnviar>
          </div>
        </FormAcao>
      )}
    </>
  );
}
