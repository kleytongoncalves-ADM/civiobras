import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { Ban, CheckCircle2, Play, RotateCcw } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import { SemAcesso } from "@/componentes/SemAcesso";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarImoveis } from "@/servicos/imoveis";
import { obterOrdemServico, opcoesDaOS, ROTULO_PRIORIDADE_OS, ROTULO_TIPO_OS, rotuloOS } from "@/servicos/ordens-servico";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { placaFormatada } from "@/servicos/veiculos";
import { acaoAndamentoOS } from "../acoes";
import { EtiquetaOS } from "../EtiquetaOS";
import { FormOS } from "../FormOS";

export const metadata: Metadata = { title: "Ordem de serviço" };

export default async function FichaOS({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "os.ver")) return <SemAcesso modulo="as ordens de serviço" />;
  let o: Awaited<ReturnType<typeof obterOrdemServico>>;
  try { o = await obterOrdemServico(ator, id); } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const gerencia = pode(ator, "os.gerenciar");
  const anda = gerencia || o.responsavelId === ator.id;
  const aberta = o.situacao === "aberta" || o.situacao === "em_andamento";
  const [opcoes, imoveis] = gerencia && aberta
    ? await Promise.all([opcoesDaOS(ator, o.imovelId), pode(ator, "imovel.ver") ? listarImoveis(ator, {}) : Promise.resolve([])])
    : [null, []];

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {o.imovelId ? <><Link href={`/imoveis/${o.imovelId}?aba=os`}>{o.imovelNome}</Link><span>/</span></> : <><Link href="/ordens-servico">Ordens de serviço</Link><span>/</span></>}
            <span>{ROTULO_TIPO_OS[o.tipo]}</span>
          </div>
          <h1 className="titulo"><span className="num">{rotuloOS(o)}</span> · {o.titulo}</h1>
          <p className="subtitulo"><EtiquetaOS situacao={o.situacao} /> · prioridade {ROTULO_PRIORIDADE_OS[o.prioridade].toLowerCase()}{o.prazo ? ` · prazo ${dataCurta(o.prazo)}` : ""}{o.atrasada ? " · atrasada" : ""}</p>
        </div>
        <div className="barra-acoes"><BotaoImprimir rotulo="Imprimir" /></div>
      </div>

      <section className="cartao" style={{ marginBottom: 16 }}>
        <dl className="dados">
          {o.imovelNome && <><dt>Imóvel</dt><dd><Link href={`/imoveis/${o.imovelId}`}>{o.imovelNome}</Link></dd></>}
          {o.obraNome && <><dt>Obra</dt><dd><Link href={`/obras/${o.obraId}`}>{o.obraCodigo} · {o.obraNome}</Link></dd></>}
          {o.contratoNumero && <><dt>Contrato</dt><dd><Link href={`/contratos/${o.contratoId}`}>{o.contratoNumero}</Link></dd></>}
          {o.veiculoPlaca && <><dt>Veículo</dt><dd><Link href={`/veiculos/${o.veiculoId}`} className="num">{placaFormatada(o.veiculoPlaca)}</Link></dd></>}
          <dt>Responsável</dt><dd>{o.responsavelNome ?? "A definir"}</dd>
          {o.solicitante && <><dt>Solicitante</dt><dd>{o.solicitante}</dd></>}
          {o.descricao && <><dt>Descrição</dt><dd style={{ whiteSpace: "pre-wrap" }}>{o.descricao}</dd></>}
          {o.conclusao && <><dt>O que foi feito</dt><dd style={{ whiteSpace: "pre-wrap" }}>{o.conclusao}</dd></>}
          {o.motivoCancelamento && <><dt>Motivo do cancelamento</dt><dd>{o.motivoCancelamento}</dd></>}
          <dt>Aberta</dt><dd>{dataHora(o.criadoEm)}{o.criadoPor ? ` por ${o.criadoPor}` : ""}</dd>
        </dl>
      </section>

      {anda && aberta && (
        <section className="cartao nao-imprimir" style={{ marginBottom: 16 }}>
          <h2 className="cartao-titulo">Andamento</h2>
          <div style={{ display: "grid", gap: 12, marginTop: 10 }}>
            <div className="form-linha">
              {o.situacao === "aberta" && (
                <FormAcao acao={acaoAndamentoOS.bind(null, o.id, "iniciar")}><BotaoEnviar enviando="Salvando…" className="botao botao-neutro"><Play /> Iniciar</BotaoEnviar></FormAcao>
              )}
              {o.situacao === "em_andamento" && (
                <FormAcao acao={acaoAndamentoOS.bind(null, o.id, "reabrir")}><BotaoEnviar enviando="Salvando…" className="botao botao-texto"><RotateCcw /> Voltar para aberta</BotaoEnviar></FormAcao>
              )}
            </div>
            <FormAcao acao={acaoAndamentoOS.bind(null, o.id, "concluir")} className="form-linha" confirmar="Concluir a ordem de serviço? Depois de concluída ela não se altera.">
              <input name="texto" className="entrada-texto" required maxLength={2000} placeholder="O que foi feito" aria-label="O que foi feito" style={{ flex: "1 1 260px" }} />
              <BotaoEnviar enviando="Salvando…"><CheckCircle2 /> Concluir</BotaoEnviar>
            </FormAcao>
            {gerencia && (
              <FormAcao acao={acaoAndamentoOS.bind(null, o.id, "cancelar")} className="form-linha" confirmar="Cancelar a ordem de serviço?">
                <input name="texto" className="entrada-texto" required maxLength={500} placeholder="Motivo do cancelamento" aria-label="Motivo do cancelamento" style={{ flex: "1 1 260px" }} />
                <BotaoEnviar enviando="Salvando…" className="botao botao-neutro"><Ban /> Cancelar OS</BotaoEnviar>
              </FormAcao>
            )}
          </div>
        </section>
      )}

      <section className="cartao" style={{ marginBottom: 16 }}>
        <h2 className="cartao-titulo">Histórico</h2>
        {o.historico.length === 0 ? <p className="cartao-sub">Sem registros.</p> : (
          <ol className="linha-tempo-simples">
            {o.historico.map((h) => <li key={h.id}><span className="fraco num">{dataHora(h.quando)}</span> {h.resumo}{h.autor && <span className="fraco"> · {h.autor}</span>}</li>)}
          </ol>
        )}
      </section>

      {opcoes && (
        <details className="cartao nao-imprimir">
          <summary className="cartao-titulo" style={{ cursor: "pointer" }}>Editar dados da ordem de serviço</summary>
          <div style={{ marginTop: 14 }}>
            <FormOS id={o.id} voltar="/ordens-servico" opcoes={{ ...opcoes, imoveis: imoveis.map((i) => ({ id: i.id, nome: i.nome })) }} iniciais={{
              tipo: o.tipo, titulo: o.titulo, descricao: o.descricao ?? "", solicitante: o.solicitante ?? "", imovelId: o.imovelId ?? "", obraId: o.obraId ?? "",
              contratoId: o.contratoId ?? "", veiculoId: o.veiculoId ?? "", responsavelId: o.responsavelId ?? "", prazo: o.prazo ?? "", prioridade: o.prioridade,
            }} />
          </div>
        </details>
      )}
    </>
  );
}
