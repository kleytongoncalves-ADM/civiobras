import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import { Fragment } from "react";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { ArrowRight, Building2, CalendarRange, CircleAlert, ClipboardCheck, ClipboardList, FileSignature, FileText, FolderOpen, Plus, Save, TriangleAlert, CalendarClock } from "lucide-react";
import { Exportar } from "@/componentes/Exportar";
import { MaisAcoes } from "@/componentes/MaisAcoes";
import { AbaPeloHash } from "@/componentes/AbaPeloHash";
import { MedicoesDoContrato } from "@/componentes/contrato/MedicoesDoContrato";
import { PagamentosDoContrato } from "@/componentes/contrato/PagamentosDoContrato";
import { SituacaoFinanceira } from "@/componentes/contrato/SituacaoFinanceira";
import { documentosDaObra } from "@/servicos/documentos";
import { extratoDoContrato, sugestaoPeriodo } from "@/servicos/medicoes";
import { painelPagamentos } from "@/servicos/pagamentos";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { cincoSituacoes, dadosParaPagar, pagamentosDoContrato } from "@/servicos/lancamentos";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora, moeda, percentual, quantidade, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import {
  formatarCnpj, listarEmpresas, obterContrato, pessoasDesignaveis, ROTULO_ACOMPANHAMENTO, ROTULO_EXECUTOR, ROTULO_MODALIDADE, ROTULO_NATUREZA, ROTULO_TIPO_CONTRATO,
  ROTULO_REGIME_EXECUCAO, rotuloContrato, type Executor, type Modalidade,
} from "@/servicos/contratos";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { ROTULO_FONTE } from "@/servicos/precos";
import { ROTULO_PERFIL, type Perfil } from "@/servicos/rotulos";
import { listarObras } from "@/servicos/obras";
import { saldoInicialDoContrato } from "@/servicos/saldo-inicial";
import { FormSaldoInicial } from "@/componentes/contrato/FormSaldoInicial";
import { acaoAssinar, acaoDesignar, acaoEncerrarContrato, acaoLigarObra, acaoExecutor, acaoGarantia, acaoLiberarGarantia, acaoSalvarContrato } from "../acoes";
import { situacaoDoEncerramento } from "@/servicos/encerramento";
import { hoje, medicaoPorEtapa } from "@/servicos/medicoes";

const ABAS = ["resumo", "planilha", "medicoes", "pagamentos", "alteracoes", "documentos", "garantias"] as const;
type Aba = (typeof ABAS)[number];
import { CamposContrato } from "../CamposContrato";
import { alteracoesDoContrato, rerratificacoesDoContrato } from "@/servicos/aditivos";
import { Alteracoes } from "./Alteracoes";
import { baseReoneracao } from "@/servicos/reoneracao";
import { PainelFicha } from "@/componentes/PainelFicha";
import { recortarQuadro, tarefasDaObra, ultimasMovimentacoes } from "@/servicos/tarefas-obra";

export const metadata: Metadata = { title: "Contrato" };

export default async function FichaContrato({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string; aba?: string }> }) {
  const { id } = await params;
  const { ver, aba: abaPedida } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  const vc = vocabulario(await perfilDaEmpresa(ator));
  let k;
  try {
    k = await obterContrato(ator, id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const editar = pode(ator, "contrato.editar");
  const rascunho = k.situacao === "rascunho";
  const verMedicoes = !rascunho && pode(ator, "medicao.ver");
  const verPagamentos = verMedicoes && k.regime !== "direta";
  const verDocumentos = pode(ator, "documentos.ver");
  const disponiveis = ABAS.filter((x) => (x !== "medicoes" || verMedicoes) && (x !== "pagamentos" || verPagamentos) && (x !== "alteracoes" || !rascunho) && (x !== "documentos" || verDocumentos));
  const aba: Aba = (disponiveis as readonly string[]).includes(abaPedida ?? "") ? (abaPedida as Aba) : ver === "medicao" ? "planilha" : "resumo";
  const porEtapa = aba === "planilha" && ver === "medicao" && verMedicoes ? await medicaoPorEtapa(ator, id) : null;
  const extrato = verMedicoes ? await extratoDoContrato(ator, id).catch(() => null) : null;
  const sugestao = aba === "medicoes" && k.situacao === "vigente" && pode(ator, "medicao.elaborar") ? await sugestaoPeriodo(ator, id).catch(() => null) : null;
  const financeiro = aba === "pagamentos" && verPagamentos ? await painelPagamentos(ator, { contratoId: id }).catch(() => null) : null;
  const lancamentos = financeiro ? await pagamentosDoContrato(ator, id).catch(() => null) : null;
  const paraPagar = financeiro && k.situacao !== "rascunho" && pode(ator, "pagamento.registrar") ? await dadosParaPagar(ator, id).catch(() => null) : null;
  const situacoes = aba === "resumo" && verMedicoes ? await cincoSituacoes(ator, id).catch(() => null) : null;
  const docs = aba === "documentos" && verDocumentos ? k.obraId ? await documentosDaObra(ator, k.obraId).catch(() => null) : null : null;
  const [empresas, pessoas] = editar ? await Promise.all([listarEmpresas(ator), pessoasDesignaveis(ator)]) : [[], []];
  const alteracoes = rascunho ? null : await alteracoesDoContrato(ator, id);
  const rerratificacoes = rascunho ? [] : await rerratificacoesDoContrato(ator, id);
  const reoneracao = alteracoes?.podeElaborar ? await baseReoneracao(ator, id).catch(() => null) : null;
  const aditivado = Number(k.acrescimos) !== 0 || Number(k.supressoes) !== 0;
  const prazoAditivo = k.prazoInicialDias != null && k.prazoExecucaoDias != null ? k.prazoExecucaoDias - k.prazoInicialDias : 0;
  const quadroObra = k.obraId ? await tarefasDaObra(ator, k.obraId).catch(() => null) : null;
  const recorte = quadroObra ? recortarQuadro(quadroObra, (t) => t.contratoId === id || t.registroId === id) : null;
  const historico = k.obraId ? await ultimasMovimentacoes(ator, k.obraId, [id, ...(alteracoes?.aditivos.map((x) => x.id) ?? [])], 4).catch(() => []) : [];
  const assinar = pode(ator, "contrato.assinar");
  const saldoInicial = aba === "resumo" && !rascunho ? await saldoInicialDoContrato(ator, id).catch(() => null) : null;
  const podeSaldoInicial = aba === "resumo" && editar && k.situacao === "vigente" && !saldoInicial && Number(k.medido) === 0 && Number(k.pago) === 0;
  const obrasParaLigar = !k.obraId && aba === "resumo" && editar ? await listarObras(ator).catch(() => []) : [];
  // Encerramento: aparece depois da conclusão da obra, ou com o contrato já encerrado.
  const perto = ["concluida", "recebida_provisoriamente", "recebida_definitivamente"].includes(k.obraSituacao ?? "") || !k.obraId || k.tipo !== "obra";
  const enc = k.situacao === "encerrado" || (k.situacao === "vigente" && perto) ? await situacaoDoEncerramento(ator, id).catch(() => null) : null;
  const garantiasAbertas = k.garantias.filter((g) => !g.liberadaEm);

  const principal = recorte?.minhas[0] ?? null;
  const rotuloAba: Record<Aba, string> = {
    resumo: "Resumo", planilha: "Itens", medicoes: extrato?.medicoes.length ? `Medições (${extrato.medicoes.length})` : "Medições",
    pagamentos: vc.pagamentos, alteracoes: alteracoes?.aditivos.length ? `Aditivos e prazos (${alteracoes.aditivos.length})` : "Aditivos e prazos",
    documentos: "Documentos", garantias: k.garantias.length ? `Garantias (${k.garantias.length})` : "Garantias",
  };
  const linkAba = (x: Aba) => (x === "resumo" ? `/contratos/${id}` : `/contratos/${id}?aba=${x}`);

  return (
    <>
      <AbaPeloHash mapa={{ planilha: "planilha", aditivos: "alteracoes", rerratificacoes: "alteracoes", garantias: "garantias", encerramento: "resumo", "nova-medicao": "medicoes", pagamentos: "pagamentos" }} atual={aba} />
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/contratos">Contratos</Link><span>/</span>
            {k.obraId ? <Link href={`/obras/${k.obraId}`} className="num">{k.obraCodigo}</Link> : <span>Sem obra</span>}
          </div>
          <h1 className="titulo">{rotuloContrato(k)}</h1>
          <p className="subtitulo" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <EtiquetaContrato situacao={k.situacao} />
            <span>{k.objeto}</span>
          </p>
          <p className="cartao-sub ficha-linha-resumo">
            <span>{k.empresaNome ?? "Equipe própria"}</span>
            <span>{ROTULO_REGIME_EXECUCAO[k.regime]}</span>
            {k.vigenciaFim && <span className="num">Vigente até {dataCurta(k.vigenciaFim)}</span>}
          </p>
        </div>
        <div className="barra-acoes">
          {principal && aba !== "resumo" && !(aba === "medicoes" && principal.area === "medicao") && !(aba === "pagamentos" && principal.area === "pagamento") && <Link href={principal.href.split("#")[0] === `/contratos/${id}` ? `#${principal.href.split("#")[1] ?? "conteudo"}` : principal.href} className="botao botao-primario">{principal.titulo} <ArrowRight /></Link>}
          {rascunho && pode(ator, "contrato.assinar") && (
            <FormAcao acao={acaoAssinar.bind(null, id)} confirmar="Assinar o contrato? Depois de assinado, ele só muda por aditivo ou apostilamento." mostrarOk={false}>
              <BotaoEnviar enviando="Assinando…" desativado={k.pendencias.length > 0} title={k.pendencias.length ? `Falta: ${k.pendencias.join(" ")}` : undefined}><FileSignature /> Assinar contrato</BotaoEnviar>
            </FormAcao>
          )}
          <Exportar opcoes={[
            { tipo: "pdf", rotulo: "Ficha do contrato", descricao: "Resumo para imprimir", href: `/contratos/${id}/ficha` },
            { tipo: "excel", rotulo: "Planilha Excel", descricao: "Planilha contratual", href: `/contratos/${id}/excel` },
          ]} />
          <MaisAcoes itens={[
            ...(k.obraId ? [{ rotulo: "Cronograma", href: `/obras/${k.obraId}/cronograma`, icone: <CalendarRange /> }] : []),
            ...(verMedicoes ? [{ rotulo: "Posição do contrato", href: `/contratos/${id}/posicoes`, icone: <ClipboardList /> }] : []),

            ...(!rascunho ? [{ rotulo: "Prazo e paralisações", href: `/contratos/${id}/prazo`, icone: <CalendarClock /> }] : []),
          ]} />
        </div>
      </div>

      <nav className="abas" aria-label="Seções do contrato">
        {disponiveis.map((x) => (
          <Link key={x} href={linkAba(x)} className={`aba ${aba === x ? "aba-ativa" : ""}`} aria-current={aba === x ? "page" : undefined}>{rotuloAba[x]}</Link>
        ))}
        <Link className="aba" href={`/contratos/${id}/formalizacao`}>Formalização</Link>
      </nav>
      {aba === "alteracoes" && !rascunho && <Link className="botao botao-neutro" href={`/contratos/${id}/prazo`}>Prazos e paralisações</Link>}

      {aba === "resumo" && (
        <div className="grade">
          {recorte && (
            <PainelFicha
              aqui={`/contratos/${id}`}
              quadro={recorte}
              outras={recorte.outras}
              rotuloAndamento="Em andamento neste contrato e na obra"
              semTarefa={rascunho ? "Contrato em elaboração." : "Nada pendente neste contrato."}
              identificacao={[
                { rotulo: "Obra", valor: k.obraId ? <Link href={`/obras/${k.obraId}`}>{k.obraCodigo}</Link> : "Sem obra" },
                { rotulo: "Processo", valor: k.processo },
              ]}
              pendencias={rascunho ? k.pendencias.map((texto) => ({ texto, quem: "gestão de contratos", href: "#dados-do-contrato", acao: "Completar" })) : []}
              historico={historico}
            />
          )}

          {!k.obraId && (
            <section className="cartao surgir" id="obra-do-contrato">
              <h2 className="cartao-titulo">Contrato sem obra</h2>
              <p className="cartao-sub">{ROTULO_TIPO_CONTRATO[k.tipo]} · {ROTULO_ACOMPANHAMENTO[k.acompanhamento].toLowerCase()}. Ligado a uma obra, ele entra no resumo, no cronograma e nos documentos dela, sem somar em dobro com os outros contratos.</p>
              {editar && obrasParaLigar.length > 0 && (
                <FormAcao acao={acaoLigarObra.bind(null, id)} className="grade-form" style={{ marginTop: 10 }} confirmar="Ligar este contrato à obra? Depois de ligado, ele fica nessa obra.">
                  <div className="campo c8"><label htmlFor="ligar-obra">Obra</label>
                    <select id="ligar-obra" name="obraId" className="entrada-texto" required defaultValue="">
                      <option value="">Escolha a obra</option>
                      {obrasParaLigar.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
                    </select>
                  </div>
                  <div className="c4" style={{ alignSelf: "end" }}><BotaoEnviar enviando="Ligando…"><Building2 /> Ligar à obra</BotaoEnviar></div>
                </FormAcao>
              )}
            </section>
          )}

          {saldoInicial && (
            <p className="cartao-sub num" style={{ margin: 0 }}>
              Saldo inicial em {dataCurta(saldoInicial.dataCorte)}: medido {moeda(saldoInicial.medidoValor)}, pago {moeda(saldoInicial.pagoValor)}{saldoInicial.executadoPct != null ? `, executado ${percentual(saldoInicial.executadoPct, 1)}` : ""}. Registrado por {saldoInicial.criadoPor ?? "—"}.
            </p>
          )}
          {podeSaldoInicial && (
            <details className="cartao surgir" id="saldo-inicial">
              <summary className="cartao-titulo" style={{ cursor: "pointer" }}>Contrato já em andamento? Registrar o saldo inicial</summary>
              <p className="cartao-sub">Informe o que já tinha sido medido e pago até a data de corte. As próximas medições partem desse saldo.</p>
              <FormSaldoInicial contratoId={id} obraId={k.obraId} dataCorte={hoje()} maximo={hoje()} />
            </details>
          )}

          <SituacaoFinanceira
            id={id} direta={k.regime === "direta"} rascunho={rascunho}
            valorInicial={k.valorInicial} valorOrcado={k.valorOrcado} desconto={k.desconto} acrescimos={k.acrescimos} supressoes={k.supressoes}
            valorContratual={k.valorContratual} valorAtual={k.valorAtual}
            aditivos={(alteracoes?.aditivos ?? []).filter((x) => x.situacao === "assinado")}
            extrato={extrato} situacoes={situacoes}
          />

          {k.pendencias.length > 0 && !recorte && (
            <div className="aviso aviso-info surgir"><CircleAlert /><span>Para assinar: {k.pendencias.join(" ")}</span></div>
          )}
          {k.alertas.map((a) => (
            <div key={a.texto} className={`aviso ${a.nivel === "alto" ? "aviso-erro" : "aviso-info"} surgir`}><TriangleAlert /><span>{a.texto}</span></div>
          ))}

        <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))" }}>
          <section className="cartao surgir">
            <h2 className="cartao-titulo">Prazos</h2>
            <dl className="dados" style={{ marginTop: 14 }}>
              <div><dt>Assinatura</dt><dd className="num">{dataCurta(k.dataAssinatura)}</dd></div>
              <div><dt>Ordem de serviço</dt><dd className="num">{dataCurta(k.dataOrdemServico)}</dd></div>
              <div><dt>Prazo de execução</dt><dd className="num">{k.prazoExecucaoDias ? `${k.prazoExecucaoDias} dias` : "—"}{prazoAditivo > 0 && <span className="fraco"> ({k.prazoInicialDias} + {prazoAditivo} por aditivo)</span>}</dd></div>
              <div><dt>Fim da execução</dt><dd className="num">{dataCurta(k.fimExecucao)}</dd></div>
              <div><dt>Fim da vigência</dt><dd className="num">{dataCurta(k.vigenciaFim)}{k.vigenciaInicial && k.vigenciaFim !== k.vigenciaInicial && <span className="fraco"> (inicial {dataCurta(k.vigenciaInicial)})</span>}</dd></div>
              <div><dt>Reajuste</dt><dd className="num">{k.regime === "direta" || (k.origem === "cadastro" && !k.indiceReajuste) ? "Sem reajuste" : alteracoes?.proximoReajuste ? `${k.indiceReajuste ?? "Índice a definir"} a partir de ${dataCurta(alteracoes.proximoReajuste)}` : k.dataBase ? `${k.indiceReajuste ?? "Índice a definir"} · data-base ${dataCurta(k.dataBase)}` : "Sem reajuste"}</dd></div>
            </dl>
          </section>
          <section className="cartao surgir">
            <h2 className="cartao-titulo">Partes e limites</h2>
            <dl className="dados" style={{ marginTop: 14 }}>
              <div><dt>Contratada</dt><dd>{k.empresaNome ? <>{k.empresaNome}<br /><span className="fraco num">{formatarCnpj(k.empresaCnpj!)}</span></> : "Equipe própria"}</dd></div>
              <div><dt>Gestor do contrato</dt><dd>{k.gestorNome ?? "A designar"}</dd></div>
              <div><dt>Fiscal</dt><dd>{k.fiscalNome ?? "A designar"}</dd></div>
              {alteracoes?.limiteLegal !== false && <div><dt>Limite de acréscimo</dt><dd className="num">{k.limiteAditivo}% · {moeda(k.limiteAditivoValor)}{alteracoes && alteracoes.acrescimoPct > 0 && <span className="fraco"> ({percentual(alteracoes.acrescimoPct, 1)} usado)</span>}</dd></div>}
              <div><dt>Natureza</dt><dd>{ROTULO_NATUREZA[k.natureza]}</dd></div>
              <div><dt>{k.origem === "cadastro" ? "Origem" : "Orçamento de origem"}</dt><dd>{k.orcamentoId ? <><Link href={`/orcamentos/${k.orcamentoId}/nota`} className="num">{k.orcamentoRotulo}</Link> · {k.orcamentoNome}</> : `Contrato já existente · ${ROTULO_TIPO_CONTRATO[k.tipo].toLowerCase()}, ${ROTULO_ACOMPANHAMENTO[k.acompanhamento].toLowerCase()}`}</dd></div>
              {k.assinadoEm && <div><dt>{k.origem === "cadastro" ? "Registrado no sistema" : "Assinado no sistema"}</dt><dd>{k.assinadoPor} · <span className="num">{dataHora(k.assinadoEm)}</span></dd></div>}
            </dl>
            {!rascunho && editar && k.situacao === "vigente" && (
              <FormAcao acao={acaoDesignar.bind(null, id)} className="form-linha" style={{ marginTop: 16 }}>
                <select name="gestorId" className="entrada-texto" defaultValue={k.gestorId ?? ""} aria-label="Gestor do contrato" style={{ flex: 1, minWidth: 160 }}>
                  <option value="">Gestor a designar</option>
                  {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome} · {ROTULO_PERFIL[p.perfil as Perfil]}</option>)}
                </select>
                <select name="fiscalId" className="entrada-texto" defaultValue={k.fiscalId ?? ""} aria-label="Fiscal" style={{ flex: 1, minWidth: 160 }}>
                  <option value="">Fiscal a designar</option>
                  {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome} · {ROTULO_PERFIL[p.perfil as Perfil]}</option>)}
                </select>
                <BotaoEnviar className="botao botao-neutro" enviando="Salvando…"><Save /> Salvar designação</BotaoEnviar>
              </FormAcao>
            )}
          </section>
        </div>

        {rascunho && editar && (
          <section className="cartao surgir" id="dados-do-contrato">
            <h2 className="cartao-titulo">Dados do contrato</h2>
            <FormAcao acao={acaoSalvarContrato.bind(null, id)} className="grade-form" style={{ marginTop: 14 }} rascunho={`contrato:${id}`}>
              <CamposContrato k={k} empresas={empresas} pessoas={pessoas} aceita={k.contratacaoId ? { empresa: k.empresaNome ?? "", desconto: k.desconto, valor: k.valorInicial } : null} />
              <div className="c12 rodape-form"><BotaoEnviar enviando="Salvando…"><Save /> Salvar</BotaoEnviar></div>
            </FormAcao>
          </section>
        )}

        {enc && (
          <section className="cartao surgir" id="encerramento">
            <h2 className="cartao-titulo">Encerramento</h2>
            {enc.termo ? (
              <dl className="dados" style={{ marginTop: 12 }}>
                <div><dt>Termo de encerramento</dt><dd>{enc.termo.documento}</dd></div>
                <div><dt>Data</dt><dd className="num">{dataCurta(enc.termo.data)}</dd></div>
                {enc.termo.por && <div><dt>Registrado por</dt><dd>{enc.termo.por}</dd></div>}
                {enc.termo.observacao && <div><dt>Observação</dt><dd>{enc.termo.observacao}</dd></div>}
              </dl>
            ) : (
              <>
                <p className="cartao-sub" style={{ marginTop: 6 }}>O termo encerra o contrato depois do recebimento definitivo, com tudo pago e os tributos recolhidos.</p>
                {enc.impedimentos.length > 0 && (
                  <ul className="checklist" style={{ marginTop: 10 }}>
                    {enc.impedimentos.map((x) => <li key={x.texto} className="falta"><CircleAlert aria-hidden /> <Link href={x.href}>{x.texto}</Link></li>)}
                  </ul>
                )}
                {(enc.caucao.n > 0 || garantiasAbertas.length > 0) && (
                  <p className="cartao-sub" style={{ marginTop: 8 }}>
                    Ainda em aberto, sem impedir o termo: {[enc.caucao.n > 0 ? <Link key="c" href={`/pagamentos?contrato=${id}#retencoes`}>caução de {moeda(enc.caucao.valor)} a devolver</Link> : null,
                      garantiasAbertas.length > 0 ? <a key="g" href="?aba=garantias#garantias">{garantiasAbertas.length === 1 ? "garantia sem liberação" : `${garantiasAbertas.length} garantias sem liberação`}</a> : null]
                      .filter(Boolean).flatMap((x, n) => (n ? ["; ", x] : [x]))}.
                  </p>
                )}
                {assinar && enc.impedimentos.length === 0 && (
                  <FormAcao acao={acaoEncerrarContrato.bind(null, id, k.obraId ?? "")} className="grade-form" style={{ marginTop: 12 }}>
                    <div className="campo c3"><label htmlFor="enc-data">Data</label><input id="enc-data" name="data" type="date" className="entrada-texto" required max={hoje()} defaultValue={hoje()} /></div>
                    <div className="campo c9"><label htmlFor="enc-doc">Termo de encerramento</label><input id="enc-doc" name="documento" className="entrada-texto" required placeholder="Número do termo" /></div>
                    <div className="campo c12"><label htmlFor="enc-obs">Observação</label><textarea id="enc-obs" name="observacao" className="entrada-texto" rows={2} /></div>
                    <div className="c12 rodape-form"><BotaoEnviar enviando="Encerrando…"><FileSignature /> Encerrar contrato</BotaoEnviar></div>
                  </FormAcao>
                )}
              </>
            )}
          </section>
        )}
        </div>
      )}

      {aba === "planilha" && <div className="grade">
        <section className="surgir" id="planilha">
          <div className="barra-acoes" style={{ marginBottom: 10 }}>
            <h2 className="cartao-titulo">Planilha contratual</h2>
            {!rascunho && pode(ator, "medicao.ver") && (
              <nav className="abas" aria-label="Visão da planilha" style={{ margin: 0 }}>
                <Link href={`/contratos/${id}?aba=planilha#planilha`} className={`aba ${porEtapa ? "" : "aba-ativa"}`} aria-current={porEtapa ? undefined : "page"}>Valores</Link>
                <Link href={`/contratos/${id}?aba=planilha&ver=medicao#planilha`} className={`aba ${porEtapa ? "aba-ativa" : ""}`} aria-current={porEtapa ? "page" : undefined}>Medição por etapa</Link>
              </nav>
            )}
            <span className="cartao-sub" style={{ marginLeft: "auto" }}>{k.itens.length} {k.itens.length === 1 ? "item" : "itens"} · {moeda(k.valorContratual)}{aditivado ? " com aditivos" : ""}</span>
          </div>
          {porEtapa ? <MedicaoPorEtapa contratoId={id} d={porEtapa} /> : (
          <div className="tabela-caixa">
            <table className="tabela tabela-compacta">
              <thead><tr><th>Item</th><th>Código</th><th>Descrição</th><th>Und.</th><th className="dir">Quant.</th><th className="dir">Preço unit.</th><th className="dir">Total</th><th>Executor</th></tr></thead>
              <tbody>
                {k.etapas.map((e) => (
                  <EtapaPlanilha key={e.nome} nome={e.nome} total={e.total}>
                    {e.itens.map((i) => (
                      <tr key={i.id}>
                        <td className="num"><Link href={`/contratos/${id}/itens/${i.id}`} title="Histórico e saldo do item" className="link-item">{i.numero}</Link>{(i.incluidoPorAditivo || i.alteradoPorAditivo) && <><br /><span className="etiqueta et-azul etiqueta-mini">{i.incluidoPorAditivo ? "Incluído" : "Aditivado"}</span></>}</td>
                        <td className="num">{i.codigo ?? "—"}<br /><span className="fraco">{ROTULO_FONTE[i.fonte]}</span></td>
                        <td>{i.descricao}</td>
                        <td>{unidadeMedida(i.unidade)}</td>
                        <td className="dir num">{quantidade(i.quantidade)}</td>
                        <td className="dir num">{moeda(i.precoUnitario)}</td>
                        <td className="dir num forte">{moeda(i.total)}</td>
                        <td>
                          {rascunho && editar && k.regime !== "direta" ? (
                            <FormAcao acao={acaoExecutor.bind(null, id, i.id)} className="form-linha" mostrarOk={false}>
                              <select name="executor" className="entrada-texto" defaultValue={i.executor} aria-label={`Executor do item ${i.numero}`} style={{ height: 32, fontSize: 12.5 }}>
                                {(Object.keys(ROTULO_EXECUTOR) as Executor[]).map((x) => <option key={x} value={x}>{ROTULO_EXECUTOR[x]}</option>)}
                              </select>
                              <BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="…" ariaLabel={`Salvar executor do item ${i.numero}`}><Save /></BotaoEnviar>
                            </FormAcao>
                          ) : ROTULO_EXECUTOR[i.executor]}
                        </td>
                      </tr>
                    ))}
                  </EtapaPlanilha>
                ))}
                <tr className="linha-total"><td colSpan={6}>{aditivado ? "Valor do contrato com aditivos" : "Valor do contrato"}</td><td className="dir num">{moeda(k.valorContratual)}</td><td /></tr>
              </tbody>
            </table>
          </div>
          )}
        </section>

      </div>}

      {aba === "medicoes" && extrato && (
        <MedicoesDoContrato k={{ id, regime: k.regime, situacao: k.situacao, dataOrdemServico: k.dataOrdemServico }} e={extrato} sugestao={sugestao} podeElaborar={pode(ator, "medicao.elaborar")} />
      )}

      {aba === "pagamentos" && financeiro && (
        <PagamentosDoContrato contratoId={id} p={financeiro} lancamentos={lancamentos?.lancamentos ?? []} notas={lancamentos?.notas ?? []}
          dados={paraPagar} registra={pode(ator, "pagamento.registrar")} executora={vc.pagamentos === "Recebimentos"} />
      )}

      {aba === "alteracoes" && <div className="grade">
        {alteracoes && <Alteracoes d={alteracoes} rerratificacoes={rerratificacoes} podeDecidir={pode(ator, "aditivo.assinar")} reoneracao={reoneracao} />}

      </div>}

      {aba === "documentos" && (
        <section className="cartao surgir" id="documentos">
          <div className="barra-acoes">
            <h2 className="cartao-titulo">Documentos do contrato</h2>
            {k.obraId && <Link href={`/obras/${k.obraId}/documentos`} className="botao botao-neutro botao-pequeno" style={{ marginLeft: "auto" }}><FolderOpen /> {docs?.podeEnviar ? "Enviar ou ver todos da obra" : "Ver todos da obra"}</Link>}
          </div>
          {(() => {
            const doContrato = docs?.documentos.filter((d) => d.contratoId === id) ?? [];
            return doContrato.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhum documento ligado a este contrato. Ao enviar um documento na obra, escolha o contrato {k.numero}.</p> : (
              <div className="tabela-caixa" style={{ marginTop: 12 }}>
                <table className="tabela tabela-compacta">
                  <thead><tr><th>Documento</th><th>Tipo</th><th>Emissão</th><th>Validade</th><th>Situação</th></tr></thead>
                  <tbody>
                    {doContrato.map((d) => (
                      <tr key={d.id} className={d.situacao === "superado" ? "linha-apagada" : ""}>
                        <td><Link href={`/documentos/${d.id}`} className="forte"><FileText aria-hidden="true" style={{ width: 14, height: 14, verticalAlign: -2 }} /> {d.titulo}</Link>{d.numero && <small className="fraco" style={{ display: "block" }}>{d.numero}</small>}</td>
                        <td>{d.tipo}</td>
                        <td className="num">{d.emissao ? dataCurta(d.emissao) : "—"}</td>
                        <td className="num">{d.validade ? dataCurta(d.validade) : "—"}</td>
                        <td><span className={`etiqueta ${d.situacao === "vencido" ? "et-vermelha" : d.situacao === "vencendo" ? "et-laranja" : d.situacao === "vigente" ? "et-verde" : "et-neutra"}`}>{({ vigente: "Em vigor", vencendo: "Vencendo", vencido: "Vencido", superado: "Substituído", baixada: "Baixada" } as const)[d.situacao]}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </section>
      )}

      {aba === "garantias" && <div className="grade">
        <section className="cartao surgir" id="garantias">
          <h2 className="cartao-titulo">Garantias</h2>
          {k.garantias.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma garantia registrada.</p> : (
            <div className="tabela-caixa" style={{ marginTop: 12 }}>
              <table className="tabela tabela-compacta">
                <thead><tr><th>Modalidade</th><th>Instituição e documento</th><th>Vigência</th><th>Liberação</th><th className="dir">Valor</th></tr></thead>
                <tbody>
                  {k.garantias.map((g) => (
                    <tr key={g.id}>
                      <td>{ROTULO_MODALIDADE[g.modalidade]}</td>
                      <td>{g.instituicao ?? "—"}{g.documento && <small className="fraco" style={{ display: "block" }}>{g.documento}</small>}</td>
                      <td className="num">{dataCurta(g.inicio)} a {dataCurta(g.vencimento)}</td>
                      <td>{g.liberadaEm ? <><span className="num">{dataCurta(g.liberadaEm)}</span><small className="fraco" style={{ display: "block" }}>{g.liberacaoDocumento}</small></> : <span className="fraco">Em vigor</span>}</td>
                      <td className="dir num">{moeda(g.valor)}</td>
                    </tr>
                  ))}
                  <tr className="linha-total"><td colSpan={4}>Total ({percentual(k.garantiaPct)} do contrato)</td><td className="dir num">{moeda(k.garantiaTotal)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          {assinar && k.situacao !== "rascunho" && garantiasAbertas.length > 0 && (k.situacao !== "vigente" || perto) && (
            <details className="detalhe-acao" style={{ marginTop: 14 }} open={k.obraSituacao === "recebida_definitivamente" || undefined}>
              <summary>Registrar liberação da garantia</summary>
              <FormAcao acao={acaoLiberarGarantia.bind(null, id)} className="grade-form" style={{ marginTop: 10 }} limpar>
                <div className="campo c6"><label htmlFor="lib-garantia">Garantia</label>
                  <select id="lib-garantia" name="garantiaId" className="entrada-texto" required defaultValue={garantiasAbertas.length === 1 ? garantiasAbertas[0].id : ""}>
                    {garantiasAbertas.length > 1 && <option value="" disabled>Escolha</option>}
                    {garantiasAbertas.map((g) => <option key={g.id} value={g.id}>{ROTULO_MODALIDADE[g.modalidade]} · {moeda(g.valor)}{g.documento ? ` · ${g.documento}` : ""}</option>)}
                  </select></div>
                <div className="campo c3"><label htmlFor="lib-data">Data</label><input id="lib-data" name="data" type="date" className="entrada-texto" required max={hoje()} defaultValue={hoje()} /></div>
                <div className="campo c3"><label htmlFor="lib-doc">Documento</label><input id="lib-doc" name="documento" className="entrada-texto" required placeholder="Ofício ou termo de devolução" /></div>
                <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Registrando…"><ClipboardCheck /> Registrar liberação</BotaoEnviar></div>
              </FormAcao>
            </details>
          )}
          {editar && (k.situacao === "rascunho" || k.situacao === "vigente") && (
            <FormAcao acao={acaoGarantia.bind(null, id)} className="grade-form" style={{ marginTop: 16 }} limpar>
              <div className="campo c3"><label htmlFor="modalidade">Modalidade</label>
                <select id="modalidade" name="modalidade" className="entrada-texto" defaultValue="seguro_garantia">
                  {(Object.keys(ROTULO_MODALIDADE) as Modalidade[]).map((m) => <option key={m} value={m}>{ROTULO_MODALIDADE[m]}</option>)}
                </select>
              </div>
              <div className="campo c3"><label htmlFor="valor">Valor (R$)</label><input id="valor" name="valor" className="entrada-texto num" inputMode="decimal" required placeholder={(Number(k.valorInicial) * 0.05).toFixed(2).replace(".", ",")} /></div>
              <div className="campo c3"><label htmlFor="inicio">Início</label><input id="inicio" name="inicio" type="date" className="entrada-texto" required defaultValue={k.dataAssinatura ?? ""} /></div>
              <div className="campo c3"><label htmlFor="vencimento">Vencimento</label><input id="vencimento" name="vencimento" type="date" className="entrada-texto" required defaultValue={k.vigenciaFim ?? ""} /></div>
              <div className="campo c6"><label htmlFor="instituicao">Seguradora ou banco</label><input id="instituicao" name="instituicao" className="entrada-texto" /></div>
              <div className="campo c6"><label htmlFor="documento">Apólice ou documento</label><input id="documento" name="documento" className="entrada-texto" /></div>
              <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Registrando…"><Plus /> Registrar garantia</BotaoEnviar></div>
            </FormAcao>
          )}
        </section>

      </div>}
      {aba === "resumo" && <div style={{ marginTop: 18 }}><ComoFunciona area="contrato" /></div>}
    </>
  );
}

function EtapaPlanilha({ nome, total, children }: { nome: string; total: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="linha-grupo"><td colSpan={6}>{nome}</td><td className="dir num">{moeda(total)}</td><td /></tr>
      {children}
    </>
  );
}

function MedicaoPorEtapa({ contratoId, d }: { contratoId: string; d: Awaited<ReturnType<typeof medicaoPorEtapa>> }) {
  return (
    <>
      <p className="cartao-sub" style={{ marginBottom: 8 }}>
        Quantidades vigentes do contrato e medições aprovadas{d.ultimaMedicao ? `; a última é a medição ${d.ultimaMedicao}` : "; nenhuma medição aprovada ainda"}.
      </p>
      <div className="tabela-caixa">
        <table className="tabela tabela-compacta">
          <thead><tr><th>Item</th><th>Descrição</th><th>Und.</th><th className="dir">Contratada</th><th className="dir">Última medição</th><th className="dir">Acumulada</th><th className="dir">Saldo</th><th className="dir">Medido</th></tr></thead>
          <tbody>
            {d.etapas.map((e) => (
              <Fragment key={e.nome}>
                <tr className="linha-grupo">
                  <td colSpan={3}>{e.nome}</td>
                  <td className="dir num">{moeda(e.valorContratado)}</td>
                  <td className="dir num">{moeda(e.valorUltimo)}</td>
                  <td className="dir num">{moeda(e.valorAcumulado)}</td>
                  <td className="dir num">{moeda(e.saldo)}</td>
                  <td className="dir num">{percentual(e.pct)}</td>
                </tr>
                {e.itens.map((i) => (
                  <tr key={i.id}>
                    <td className="num"><Link href={`/contratos/${contratoId}/itens/${i.id}`} title="Histórico e saldo do item" className="link-item">{i.numero}</Link></td>
                    <td>{i.descricao}<small className="fraco num" style={{ display: "block" }}>{ROTULO_FONTE[i.fonte as keyof typeof ROTULO_FONTE] ?? i.fonte} {i.codigo ?? ""}</small></td>
                    <td>{unidadeMedida(i.unidade)}</td>
                    <td className="dir num">{quantidade(i.contratado)}</td>
                    <td className="dir num">{Number(i.ultimo) ? quantidade(i.ultimo) : "—"}</td>
                    <td className="dir num">{quantidade(i.acumulado)}</td>
                    <td className="dir num">{quantidade(i.saldo)}</td>
                    <td className="dir num">{percentual(i.pct)}</td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
