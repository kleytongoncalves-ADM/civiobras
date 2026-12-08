import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { CalendarRange, CircleAlert, ClipboardCheck, ClipboardList, FileSpreadsheet, FileSignature, Plus, Ruler, Save, TriangleAlert, CalendarClock } from "lucide-react";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora, moeda, percentual, quantidade, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import {
  formatarCnpj, listarEmpresas, obterContrato, pessoasDesignaveis, ROTULO_EXECUTOR, ROTULO_MODALIDADE, ROTULO_NATUREZA,
  ROTULO_REGIME_EXECUCAO, rotuloContrato, type Executor, type Modalidade,
} from "@/servicos/contratos";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { ROTULO_FONTE } from "@/servicos/precos";
import { ROTULO_PERFIL, type Perfil } from "@/servicos/rotulos";
import { acaoAssinar, acaoDesignar, acaoEncerrarContrato, acaoExecutor, acaoGarantia, acaoLiberarGarantia, acaoSalvarContrato } from "../acoes";
import { situacaoDoEncerramento } from "@/servicos/encerramento";
import { hoje, medicaoPorEtapa } from "@/servicos/medicoes";
import { CamposContrato } from "../CamposContrato";
import { alteracoesDoContrato, rerratificacoesDoContrato } from "@/servicos/aditivos";
import { Alteracoes } from "./Alteracoes";
import { baseReoneracao } from "@/servicos/reoneracao";
import { PainelFicha } from "@/componentes/PainelFicha";
import { recortarQuadro, tarefasDaObra, ultimasMovimentacoes } from "@/servicos/tarefas-obra";

export const metadata: Metadata = { title: "Contrato" };

export default async function FichaContrato({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string }> }) {
  const { id } = await params;
  const { ver } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  let k;
  try {
    k = await obterContrato(ator, id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const editar = pode(ator, "contrato.editar");
  const rascunho = k.situacao === "rascunho";
  const porEtapa = ver === "medicao" && !rascunho && pode(ator, "medicao.ver") ? await medicaoPorEtapa(ator, id) : null;
  const [empresas, pessoas] = editar ? await Promise.all([listarEmpresas(ator), pessoasDesignaveis(ator)]) : [[], []];
  const alteracoes = rascunho ? null : await alteracoesDoContrato(ator, id);
  const rerratificacoes = rascunho ? [] : await rerratificacoesDoContrato(ator, id);
  const reoneracao = alteracoes?.podeElaborar ? await baseReoneracao(ator, id).catch(() => null) : null;
  const aditivado = Number(k.acrescimos) !== 0 || Number(k.supressoes) !== 0;
  const reajustado = Number(k.valorAtual) !== Number(k.valorContratual);
  const prazoAditivo = k.prazoInicialDias != null && k.prazoExecucaoDias != null ? k.prazoExecucaoDias - k.prazoInicialDias : 0;
  const quadroObra = await tarefasDaObra(ator, k.obraId).catch(() => null);
  const recorte = quadroObra ? recortarQuadro(quadroObra, (t) => t.contratoId === id || t.registroId === id) : null;
  const historico = await ultimasMovimentacoes(ator, k.obraId, [id, ...(alteracoes?.aditivos.map((x) => x.id) ?? [])], 4).catch(() => []);
  const assinar = pode(ator, "contrato.assinar");
  // Encerramento: aparece depois da conclusão da obra, ou com o contrato já encerrado.
  const perto = ["concluida", "recebida_provisoriamente", "recebida_definitivamente"].includes(k.obraSituacao);
  const enc = k.situacao === "encerrado" || (k.situacao === "vigente" && perto) ? await situacaoDoEncerramento(ator, id).catch(() => null) : null;
  const garantiasAbertas = k.garantias.filter((g) => !g.liberadaEm);

  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/contratos">Contratos</Link><span>/</span>
            <Link href={`/obras/${k.obraId}`} className="num">{k.obraCodigo}</Link>
          </div>
          <h1 className="titulo">{rotuloContrato(k)}</h1>
          <p className="subtitulo" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <EtiquetaContrato situacao={k.situacao} />
            <span>{k.objeto}</span>
            <span>· {k.empresaNome ?? "Equipe própria"} · {ROTULO_REGIME_EXECUCAO[k.regime]}</span>
          </p>
        </div>
        <div className="barra-acoes">
          <a href={`/contratos/${id}/excel`} className="botao botao-neutro"><FileSpreadsheet /> Planilha Excel</a>
          <Link href={`/obras/${k.obraId}/cronograma`} className="botao botao-neutro"><CalendarRange /> Cronograma</Link>
          {k.situacao !== "rascunho" && pode(ator, "medicao.ver") && <Link href={`/obras/${k.obraId}/medicoes`} className="botao botao-neutro"><Ruler /> Medições</Link>}
          {k.situacao !== "rascunho" && pode(ator, "medicao.ver") && <Link href={`/contratos/${id}/posicoes`} className="botao botao-neutro"><ClipboardList /> Posição do contrato</Link>}
          <Link href={`/contratos/${id}/formalizacao`} className="botao botao-neutro"><ClipboardCheck /> Formalização</Link>
          {k.situacao !== "rascunho" && <Link href={`/contratos/${id}/prazo`} className="botao botao-neutro"><CalendarClock /> Prazo</Link>}
          {rascunho && pode(ator, "contrato.assinar") && (
            <FormAcao acao={acaoAssinar.bind(null, id)} confirmar="Assinar o contrato? Depois de assinado, ele só muda por aditivo ou apostilamento." mostrarOk={false}>
              <BotaoEnviar enviando="Assinando…" desativado={k.pendencias.length > 0} title={k.pendencias.length ? `Falta: ${k.pendencias.join(" ")}` : undefined}><FileSignature /> Assinar contrato</BotaoEnviar>
            </FormAcao>
          )}
        </div>
      </div>

      {recorte && (
        <PainelFicha
          aqui={`/contratos/${id}`}
          quadro={recorte}
          outras={recorte.outras}
          rotuloAndamento="Também em andamento nesta obra"
          semTarefa={rascunho ? "Contrato em elaboração." : "Nada pendente neste contrato."}
          identificacao={[
            { rotulo: "Obra", valor: <Link href={`/obras/${k.obraId}`}>{k.obraCodigo}</Link> },
            { rotulo: "Contratada", valor: k.empresaNome ?? "Equipe própria" },
            { rotulo: "Processo", valor: k.processo },
            { rotulo: "Assinatura", valor: k.dataAssinatura ? dataCurta(k.dataAssinatura) : null },
            { rotulo: "Vigência", valor: k.vigenciaFim ? `até ${dataCurta(k.vigenciaFim)}` : null },
            { rotulo: "Fiscal", valor: k.fiscalNome ?? "A designar" },
            { rotulo: "Gestor", valor: k.gestorNome ?? "A designar" },
          ]}
          pendencias={rascunho ? k.pendencias.map((texto) => ({ texto, quem: "gestão de contratos", href: "#dados-do-contrato", acao: "Completar" })) : []}
          historico={historico}
        />
      )}

      <div className="indicadores">
        <div className="indicador surgir" style={{ "--i": 0 } as React.CSSProperties}><span>Valor inicial</span><b className="num">{moeda(k.valorInicial)}</b>
          {Number(k.desconto) > 0 && <small className="num">Desconto de {percentual(k.desconto)} sobre {moeda(k.valorOrcado)}</small>}</div>
        <div className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}><span>Valor atual</span><b className="num">{moeda(k.valorAtual)}</b>
          {(aditivado || reajustado) && <small className="num">
            {aditivado ? `Aditivos ${Number(k.acrescimos) - Number(k.supressoes) >= 0 ? "+" : "−"}${moeda(Math.abs(Number(k.acrescimos) - Number(k.supressoes)))}` : ""}
            {aditivado && reajustado ? " · " : ""}
            {reajustado ? `reajuste ${moeda(Number(k.valorAtual) - Number(k.valorContratual))}` : ""}
          </small>}</div>
        {k.regime !== "direta" && pode(ator, "medicao.ver")
          ? <Link href={`/pagamentos?contrato=${id}`} className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties} title="Medições, pagamentos e retenções deste contrato">
              <span>Medido</span><b className="num">{moeda(k.medido)}</b><small className="num">{percentual(k.executadoPct, 1)} do contrato · pago {moeda(k.pago)}</small></Link>
          : <div className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties}><span>Medido</span><b className="num">{moeda(k.medido)}</b>
              <small className="num">{percentual(k.executadoPct, 1)} do contrato</small></div>}
        <div className="indicador indicador-destaque surgir" style={{ "--i": 3 } as React.CSSProperties}><span>Saldo</span><b className="num">{moeda(k.saldo)}</b></div>
      </div>

      <div className="grade">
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
              <div><dt>Reajuste</dt><dd className="num">{k.regime === "direta" ? "Sem reajuste" : alteracoes?.proximoReajuste ? `${k.indiceReajuste ?? "Índice a definir"} a partir de ${dataCurta(alteracoes.proximoReajuste)}` : k.dataBase ? `${k.indiceReajuste ?? "Índice a definir"} · data-base ${dataCurta(k.dataBase)}` : "Sem reajuste"}</dd></div>
            </dl>
          </section>
          <section className="cartao surgir">
            <h2 className="cartao-titulo">Partes e limites</h2>
            <dl className="dados" style={{ marginTop: 14 }}>
              <div><dt>Contratada</dt><dd>{k.empresaNome ? <>{k.empresaNome}<br /><span className="fraco num">{formatarCnpj(k.empresaCnpj!)}</span></> : "Equipe própria"}</dd></div>
              <div><dt>Processo</dt><dd>{k.processo ?? "—"}</dd></div>
              <div><dt>Gestor do contrato</dt><dd>{k.gestorNome ?? "A designar"}</dd></div>
              <div><dt>Fiscal</dt><dd>{k.fiscalNome ?? "A designar"}</dd></div>
              <div><dt>Limite de acréscimo</dt><dd className="num">{k.limiteAditivo}% · {moeda(k.limiteAditivoValor)}{alteracoes && alteracoes.acrescimoPct > 0 && <span className="fraco"> ({percentual(alteracoes.acrescimoPct, 1)} usado)</span>}</dd></div>
              <div><dt>Natureza</dt><dd>{ROTULO_NATUREZA[k.natureza]}</dd></div>
              <div><dt>Orçamento de origem</dt><dd><Link href={`/orcamentos/${k.orcamentoId}/nota`} className="num">{k.orcamentoRotulo}</Link> · {k.orcamentoNome}</dd></div>
              {k.assinadoEm && <div><dt>Assinado no sistema</dt><dd>{k.assinadoPor} · <span className="num">{dataHora(k.assinadoEm)}</span></dd></div>}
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

        <section className="surgir" id="planilha">
          <div className="barra-acoes" style={{ marginBottom: 10 }}>
            <h2 className="cartao-titulo">Planilha contratual</h2>
            {!rascunho && pode(ator, "medicao.ver") && (
              <nav className="abas" aria-label="Visão da planilha" style={{ margin: 0 }}>
                <Link href={`/contratos/${id}#planilha`} className={`aba ${porEtapa ? "" : "aba-ativa"}`} aria-current={porEtapa ? undefined : "page"}>Valores</Link>
                <Link href={`/contratos/${id}?ver=medicao#planilha`} className={`aba ${porEtapa ? "aba-ativa" : ""}`} aria-current={porEtapa ? "page" : undefined}>Medição por etapa</Link>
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

        {alteracoes && <Alteracoes d={alteracoes} rerratificacoes={rerratificacoes} podeDecidir={pode(ator, "aditivo.assinar")} reoneracao={reoneracao} />}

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
                      garantiasAbertas.length > 0 ? <a key="g" href="#garantias">{garantiasAbertas.length === 1 ? "garantia sem liberação" : `${garantiasAbertas.length} garantias sem liberação`}</a> : null]
                      .filter(Boolean).flatMap((x, n) => (n ? ["; ", x] : [x]))}.
                  </p>
                )}
                {assinar && enc.impedimentos.length === 0 && (
                  <FormAcao acao={acaoEncerrarContrato.bind(null, id, k.obraId)} className="grade-form" style={{ marginTop: 12 }}>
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
