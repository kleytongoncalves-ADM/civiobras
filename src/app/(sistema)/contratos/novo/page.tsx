import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { CircleAlert, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { moeda, percentual } from "@/lib/formato";
import {
  INDICES, listarEmpresas, orcamentosParaContratar, pessoasDesignaveis, REGIMES, ROTULO_ACOMPANHAMENTO, ROTULO_ORIGEM, ROTULO_REGIME_EXECUCAO,
  ROTULO_TIPO_CONTRATO, TIPOS_CONTRATO,
} from "@/servicos/contratos";
import { listarObras } from "@/servicos/obras";
import { listarOrcamentos } from "@/servicos/orcamentos";
import { FormContratoExistente } from "./FormContratoExistente";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { pode } from "@/servicos/permissoes";
import { acaoCriarContrato } from "../acoes";
import { CamposContrato } from "../CamposContrato";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";

export const metadata: Metadata = { title: "Novo contrato" };

export default async function NovoContrato({ searchParams }: { searchParams: Promise<{ orcamento?: string; proposta?: string; forma?: string; obra?: string; voltar?: string }> }) {
  const { orcamento, proposta, forma, obra, voltar } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "contrato.editar")) {
    return <div className="cartao vazio"><b>Seu perfil não cadastra contratos</b>Quem pode: direção, gestor de contrato e administrativo.</div>;
  }
  const [orcamentos, empresas, pessoas] = await Promise.all([orcamentosParaContratar(ator), listarEmpresas(ator), pessoasDesignaveis(ator)]);
  const escolhido = orcamentos.find((o) => o.id === orcamento) ?? orcamentos[0];
  const t = escolhido?.contratacao ?? null;
  // Por lote ou item, cada empresa vencedora tem o seu contrato, só com o que venceu.
  const porLote = t?.situacao === "autorizada" && t.julgamento !== "global";
  const vencedoras = porLote ? escolhido!.vencedoras : [];
  const vencedora = vencedoras.find((v) => v.propostaId === proposta) ?? vencedoras[0];
  const aceita = t?.situacao !== "autorizada" ? null
    : porLote ? (vencedora ? { ...t, empresaId: vencedora.empresaId, empresa: vencedora.empresa, valor: vencedora.valor, desconto: vencedora.desconto, prazo: vencedora.prazo } : null)
      : t;
  const emAnalise = !!t && !aceita;
  const contratada = escolhido?.formaExecucao !== "direta";
  const existente = forma === "existente" || (forma !== "orcamento" && orcamentos.length === 0);
  const [obras, todosOrcamentos] = existente
    ? await Promise.all([listarObras(ator), pode(ator, "orcamento.ver") ? listarOrcamentos(ator) : Promise.resolve([])])
    : [[], []];
  const abas = (
    <nav className="abas" aria-label="Forma de cadastro">
      <Link href="/contratos/novo?forma=orcamento" className={`aba ${!existente ? "aba-ativa" : ""}`} aria-current={!existente ? "page" : undefined}>Do orçamento aprovado</Link>
      <Link href={`/contratos/novo?forma=existente${obra ? `&obra=${obra}` : ""}`} className={`aba ${existente ? "aba-ativa" : ""}`} aria-current={existente ? "page" : undefined}>Contrato já existente</Link>
    </nav>
  );
  if (existente) {
    return (
      <>
        <div className="cabecalho">
          <div>
            <div className="sobretitulo"><Link href="/contratos">Contratos</Link><span>/</span><span>Novo</span></div>
            <h1 className="titulo">Novo contrato</h1>
            <p className="subtitulo">Registre um contrato assinado fora do sistema. Orçamento e planilha são opcionais.</p>
          </div>
        </div>
        {abas}
        <FormContratoExistente
          rotuloEmpresa={vocabulario(await perfilDaEmpresa(ator)).empresa}
          obraInicial={obra}
          voltar={voltar?.startsWith("/comecar") ? voltar : undefined}
          obras={obras.map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}` }))}
          orcamentos={todosOrcamentos.map((o) => ({ id: o.id, obraId: o.obraId, total: o.total, rotulo: `${o.obraCodigo ? `${o.obraCodigo} · ` : ""}${String(o.numero).padStart(3, "0")} v${o.versao} ${o.nome}` }))}
          empresas={empresas.filter((e) => e.ativa).map((e) => ({ id: e.id, razaoSocial: e.razaoSocial, cnpj: e.cnpj }))}
          pessoas={pessoas.map((p) => ({ id: p.id, nome: p.nome }))}
          rotulos={{
            tipos: TIPOS_CONTRATO.map((t) => ({ id: t, rotulo: ROTULO_TIPO_CONTRATO[t] })),
            regimes: REGIMES.map((r) => ({ id: r, rotulo: ROTULO_REGIME_EXECUCAO[r] })),
            indices: INDICES, acompanhamento: ROTULO_ACOMPANHAMENTO,
          }}
        />
      </>
    );
  }

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/contratos">Contratos</Link><span>/</span><span>Novo</span></div>
          <h1 className="titulo">Novo contrato</h1>
        </div>
      </div>
      {abas}
      {orcamentos.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum orçamento aprovado sem contrato</b><Link href="/orcamentos" className="botao botao-texto">Ver orçamentos</Link></div>
      ) : (
        <FormAcao key={`${escolhido?.id}-${vencedora?.propostaId ?? ""}`} acao={acaoCriarContrato} className="cartao grade-form" style={{ maxWidth: 980 }} rascunho={`contrato-novo:${escolhido?.id}:${vencedora?.propostaId ?? ""}`}>
          <div className="campo c12">
            <label htmlFor="orcamentoId">Orçamento aprovado</label>
            <SelecaoQueNavega id="orcamentoId" name="orcamentoId" className="entrada-texto" valor={escolhido?.id} required parametro="orcamento"
              opcoes={orcamentos.map((o) => ({ valor: o.id, rotulo: `${o.obraCodigo} · ${o.obraNome} · ${o.rotulo} ${o.nome}` }))} />
          </div>
          {porLote && vencedora && (
            <div className="campo c12">
              <label htmlFor="propostaId">Empresa vencedora</label>
              <SelecaoQueNavega id="propostaId" name="propostaId" className="entrada-texto" valor={vencedora.propostaId} required parametro="proposta"
                opcoes={vencedoras.map((v) => ({ valor: v.propostaId, rotulo: `${v.empresa} · ${v.lotes} ${t!.julgamento === "lote" ? (v.lotes === 1 ? "lote" : "lotes") : v.lotes === 1 ? "item" : "itens"} · ${moeda(v.valor)}` }))} />
              <small className="ajuda">A planilha do contrato leva só {t!.julgamento === "lote" ? "os lotes" : "os itens"} que esta empresa venceu.</small>
            </div>
          )}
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
