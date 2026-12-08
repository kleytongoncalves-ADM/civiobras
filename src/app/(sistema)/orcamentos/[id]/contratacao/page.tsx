import type { Metadata } from "next";
import { ArrowRight, Check, FileSignature, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import Link from "@/componentes/Ligacao";
import { dataCurta, dataHora, moeda, paraCampo, percentual } from "@/lib/formato";
import {
  canceladasDoOrcamento, CAMINHOS, contratacaoDoOrcamento, contratoDoOrcamento, HIPOTESES, JULGAMENTOS, MODALIDADES_EXTERNAS, RESUMO_CAMINHO, ROTULO_CAMINHO, ROTULO_CRITERIO,
  ROTULO_JULGAMENTO, ROTULO_SITUACAO_CONTRATACAO, type ContratacaoCompleta, type Criterio, type Proposta,
} from "@/servicos/contratacoes";
import { formatarCnpj, listarEmpresas, type Empresa } from "@/servicos/contratos";
import { pode } from "@/servicos/permissoes";
import { convitesDaSelecao } from "@/servicos/portal-selecao";
import { avisoDeReuniaoAutomatico, reunioesDaContratacao } from "@/servicos/reuniao-selecao";
import { carregarOrcamento } from "../carregar";
import { ReunioesDaSelecao, type Selecionado } from "./ReunioesDaSelecao";
import { acaoAutorizar, acaoCancelar, acaoConvidar, acaoIniciar, acaoJulgar, acaoLancarProposta, acaoRemoverProposta, acaoRetirarConvite, acaoSalvarDados } from "./acoes";

export const metadata: Metadata = { title: "Contratação" };

const dias = (n: number | null) => (n ? `${n} dias` : "—");

export default async function Contratacao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, orcamento: o } = await carregarOrcamento(id);
  if (!pode(ator, "cotacao.ver")) return <div className="cartao vazio"><b>Seu perfil não acompanha a contratação</b></div>;
  if (o.situacao !== "aprovado") {
    return <div className="cartao vazio"><b>A contratada é escolhida depois da aprovação do orçamento</b><Link href={`/orcamentos/${id}`} className="botao botao-texto">Ir para a revisão</Link></div>;
  }
  const [k, canceladas, empresas] = await Promise.all([
    contratacaoDoOrcamento(ator, id), canceladasDoOrcamento(ator, id),
    pode(ator, "contrato.ver") ? listarEmpresas(ator) : Promise.resolve([] as Empresa[]),
  ]);
  const elabora = pode(ator, "cotacao.solicitar");
  const historico = canceladas.length > 0 && (
    <section className="cartao" style={{ marginTop: 18 }}>
      <h2 className="cartao-titulo">Registros cancelados</h2>
      <ul className="lista-simples" style={{ marginTop: 8 }}>
        {canceladas.map((c) => <li key={c.numero}><b>{ROTULO_CAMINHO[c.caminho]} {String(c.numero).padStart(3, "0")}</b> · {c.motivo}<span className="fraco"> · {c.quem}{c.em ? `, ${dataHora(c.em)}` : ""}</span></li>)}
      </ul>
    </section>
  );

  if (!k) {
    const contrato = await contratoDoOrcamento(ator, id);
    if (contrato) {
      return (
        <>
          <div className="cartao vazio"><b>Este orçamento já tem contrato</b>O contrato {contrato.numero} foi cadastrado direto do orçamento, sem registro da escolha da contratada.
            <Link href={`/contratos/${contrato.id}/formalizacao`} className="botao botao-texto">Ver a conferência do contrato</Link></div>
          {historico}
        </>
      );
    }
    return (
      <>
        <section className="cartao">
          <h2 className="cartao-titulo">Como a contratada será definida</h2>
          <p className="cartao-sub">A pesquisa de preços de materiais continua em <Link href={`/orcamentos/${id}/cotacoes`}>Cotações</Link>. Aqui fica a escolha de quem executa a obra.</p>
          <div className="caminhos" style={{ marginTop: 14 }}>
            {CAMINHOS.map((c) => (
              <div key={c} className="caminho">
                <b>{ROTULO_CAMINHO[c]}</b>
                <p>{RESUMO_CAMINHO[c]}</p>
                {elabora && (
                  <FormAcao acao={acaoIniciar.bind(null, id, c)} mostrarOk={false}>
                    <BotaoEnviar className="botao botao-neutro" enviando="Abrindo…"><Plus /> Iniciar</BotaoEnviar>
                  </FormAcao>
                )}
              </div>
            ))}
          </div>
          {!elabora && <p className="ajuda" style={{ marginTop: 12 }}>Quem inicia: direção, gestor de contrato, engenheiro e administrativo.</p>}
        </section>
        {historico}
      </>
    );
  }

  const aberta = k.situacao === "em_analise";
  const edita = aberta && elabora;
  const julga = aberta && pode(ator, "cotacao.apurar");
  const autoriza = pode(ator, "cotacao.homologar");
  const ativas = empresas.filter((e) => e.ativa && e.tipo === "contratada");
  const livres = ativas.filter((e) => !k.propostas.some((p) => p.empresaId === e.id));
  const validas = k.propostas.filter((p) => p.situacao === "classificada");
  const umaSo = k.caminho !== "selecao";
  const porLote = k.julgamento !== "global";
  const un = k.julgamento === "item" ? ["item", "itens"] : ["lote", "lotes"];
  const nLotes = (n: number) => `${n} ${n === 1 ? un[0] : un[1]}`;
  const convites = k.caminho === "selecao" ? await convitesDaSelecao(ator, k.id) : [];
  const convidaveis = livres.filter((e) => !convites.some((v) => v.empresaId === e.id));
  const semProposta = k.lotes.filter((l) => !l.vencedoraId).length;
  const podeLancar = edita && (!umaSo || k.propostas.length === 0);
  // Reunião com quem foi selecionado: só depois do resultado autorizado.
  const selecionados: Selecionado[] = k.situacao !== "autorizada" ? []
    : porLote ? k.vencedoras.map((v) => ({ propostaId: v.propostaId, empresaId: v.empresaId, empresaNome: v.empresaNome, contratoId: v.contratoId }))
      : k.vencedora ? [{ propostaId: k.vencedora.id, empresaId: k.vencedora.empresaId, empresaNome: k.vencedora.empresaNome, contratoId: k.contratoId }] : [];
  const [reunioes, emailAutomatico] = selecionados.length
    ? await Promise.all([reunioesDaContratacao(ator, k.id), avisoDeReuniaoAutomatico(ator)]) : [[], false];

  return (
    <>
      <section className="cartao">
        <div className="barra-acoes">
          <h2 className="cartao-titulo">{ROTULO_CAMINHO[k.caminho]} {String(k.numero).padStart(3, "0")}</h2>
          <span className={`etiqueta ${k.situacao === "autorizada" ? "et-verde" : "et-azul"}`}>{ROTULO_SITUACAO_CONTRATACAO[k.situacao]}</span>
        </div>
        <p className="cartao-sub">Aberta por {k.responsavel ?? "—"} em {dataHora(k.criadoEm)} · Orçamento de referência {moeda(k.referencia)}</p>

        {edita ? (
          <FormAcao acao={acaoSalvarDados.bind(null, id, k.id)} className="grade-form" style={{ marginTop: 14 }}>
            <CamposDoCaminho k={k} />
            <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Salvando…">Salvar dados</BotaoEnviar></div>
          </FormAcao>
        ) : <DadosDoCaminho k={k} />}
      </section>

      <section className="cartao" style={{ marginTop: 18 }}>
        <h2 className="cartao-titulo">{umaSo ? "Proposta da empresa" : "Propostas"}</h2>
        {!umaSo && !porLote && <p className="cartao-sub">Classificação por {ROTULO_CRITERIO[k.criterio].toLowerCase()}. O total de cada proposta é a soma dos itens do orçamento.</p>}
        {porLote && <p className="cartao-sub">Adjudicação {k.julgamento === "lote" ? "por lote: cada etapa do orçamento é um lote e fica com a empresa de menor valor que cotou todos os itens dela" : "por item: cada item fica com a empresa de menor preço"}. Valor acima do orçamento de referência não concorre.</p>}
        {k.propostas.length === 0 ? <p className="cartao-sub" style={{ marginTop: 10 }}>Nenhuma proposta lançada.</p> : (
          <div className="rolagem-x" tabIndex={0} style={{ marginTop: 12 }}><table className="tabela tabela-compacta">
            <thead><tr>{!umaSo && !porLote && <th>Posição</th>}<th>Empresa</th><th className="dir">{porLote ? "Valor cotado" : "Valor"}</th><th className="dir">Desconto</th>{porLote && <th className="dir">Vence</th>}<th className="dir">Prazo</th><th>Recebida</th><th>Situação</th></tr></thead>
            <tbody>
              {k.propostas.map((p) => (
                <tr key={p.id} className={!porLote && p.id === k.vencedoraId ? "linha-total" : undefined}>
                  {!umaSo && !porLote && <td className="num">{p.posicao ? `${p.posicao}ª` : "—"}</td>}
                  <td><b>{p.empresaNome}</b>{p.peloPortal && <> <span className="etiqueta et-azul etiqueta-mini">Pelo portal</span></>}<br /><span className="fraco num">{formatarCnpj(p.empresaCnpj)}</span>{p.observacao && <><br /><span className="fraco">{p.observacao}</span></>}</td>
                  <td className="dir num">{moeda(p.valorTotal)}<br /><span className="fraco">{p.forma === "itens" ? "preços por item" : "desconto linear"}{porLote && <>, cotou {nLotes(p.lotesCotados)}</>}</span></td>
                  <td className="dir num">{percentual(p.desconto)}{p.acimaDaReferencia && <><br /><span className="etiqueta et-vermelha">Acima do orçamento</span></>}</td>
                  {porLote && <td className="dir num">{p.lotesVencidos ? <><b>{nLotes(p.lotesVencidos)}</b><br /><span className="fraco">{moeda(p.valorVencido)}</span></> : "—"}</td>}
                  <td className="dir num">{dias(p.prazoDias)}</td>
                  <td className="num">{p.recebidaEm ? dataCurta(p.recebidaEm) : "—"}{p.validade && <><br /><span className="fraco">válida até {dataCurta(p.validade)}</span></>}</td>
                  <td>
                    {(porLote ? k.situacao === "autorizada" && p.lotesVencidos > 0 : p.id === k.vencedoraId) ? <span className="etiqueta et-verde">{porLote ? "Vencedora" : "Aceita"}</span>
                      : <span className={`etiqueta ${p.situacao === "classificada" ? "et-neutra" : "et-vermelha"}`}>{p.situacao === "classificada" ? "Classificada" : "Desclassificada"}</span>}
                    {p.motivo && <><br /><span className="fraco">{p.motivo}</span></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}

        {aberta && k.propostas.map((p) => (edita || julga) && (
          <details key={p.id} className="detalhe-acao" style={{ marginTop: 10 }}>
            <summary>Ajustar a proposta de {p.empresaNome}</summary>
            {edita && p.peloPortal && <p className="ajuda" style={{ marginTop: 10 }}>Proposta enviada pela empresa pelo portal. A correção é um novo envio da própria empresa; aqui cabe só o julgamento.</p>}
            {edita && !p.peloPortal && (
              <>
                <FormProposta acao={acaoLancarProposta.bind(null, id, k.id, p.id)} empresas={ativas.filter((e) => e.id === p.empresaId || livres.includes(e))} p={p} rotulo="Salvar proposta" />
                <p style={{ marginTop: 10 }}><Link href={`/orcamentos/${id}/contratacao/${p.id}`} className="botao botao-texto">Informar preços por item <ArrowRight /></Link></p>
              </>
            )}
            {julga && !umaSo && (
              <FormAcao acao={acaoJulgar.bind(null, id, k.id, p.id)} className="grade-form" style={{ marginTop: 12 }} mostrarOk={false}>
                <div className="campo c3"><label htmlFor={`s-${p.id}`}>Julgamento</label>
                  <select id={`s-${p.id}`} name="situacao" className="entrada-texto" defaultValue={p.situacao}>
                    <option value="classificada">Classificada</option><option value="desclassificada">Desclassificada</option>
                  </select></div>
                <div className="campo c9"><label htmlFor={`m-${p.id}`}>Motivo da desclassificação</label><input id={`m-${p.id}`} name="motivo" className="entrada-texto" defaultValue={p.motivo ?? ""} /></div>
                <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Gravando…">Gravar julgamento</BotaoEnviar></div>
              </FormAcao>
            )}
            {edita && !p.peloPortal && (
              <FormAcao acao={acaoRemoverProposta.bind(null, id, k.id, p.id)} mostrarOk={false} style={{ marginTop: 10 }}>
                <BotaoEnviar className="botao botao-texto" enviando="Removendo…" confirmar={`Remover a proposta de ${p.empresaNome}?`}>Remover proposta</BotaoEnviar>
              </FormAcao>
            )}
          </details>
        ))}

        {podeLancar && (
          livres.length === 0 ? (
            <p className="ajuda" style={{ marginTop: 12 }}>{ativas.length === 0 ? "Nenhuma empresa contratada cadastrada." : "Todas as empresas cadastradas já têm proposta."} <Link href="/contratos/empresas">Cadastrar empresa</Link></p>
          ) : (
            <details className="detalhe-acao" style={{ marginTop: 12 }} open={k.propostas.length === 0}>
              <summary>Lançar proposta</summary>
              <FormProposta acao={acaoLancarProposta.bind(null, id, k.id, null)} empresas={livres} rotulo="Lançar proposta" limpar />
              <p className="ajuda" style={{ marginTop: 8 }}>Depois de lançar, é possível informar os preços item a item. <Link href="/contratos/empresas">Cadastrar empresa</Link></p>
            </details>
          )
        )}
      </section>

      {k.caminho === "selecao" && (aberta || convites.length > 0) && (
        <section className="cartao" style={{ marginTop: 18 }}>
          <h2 className="cartao-titulo">Propostas pelo portal</h2>
          <p className="cartao-sub">A empresa convidada entra na área do fornecedor com o CNPJ dela e envia a própria proposta{k.prazoPropostas ? `, até ${dataCurta(k.prazoPropostas)}` : ""}. Quem não usa o portal continua podendo ter a proposta lançada acima.</p>
          {convites.length > 0 && (
            <div className="rolagem-x" tabIndex={0} style={{ marginTop: 12 }}><table className="tabela tabela-compacta">
              <thead><tr><th>Empresa</th><th>Convidada em</th><th>Situação</th>{edita && <th />}</tr></thead>
              <tbody>
                {convites.map((v) => (
                  <tr key={v.id}>
                    <td><b>{v.empresaNome}</b><br /><span className="fraco num">{formatarCnpj(v.cnpj)}</span></td>
                    <td className="num">{dataHora(v.convidadaEm)}</td>
                    <td>{v.enviadaEm ? <span className="etiqueta et-verde">Proposta enviada em {dataHora(v.enviadaEm)}</span>
                      : !v.temConta ? <span className="etiqueta et-neutra">Sem conta na área do fornecedor</span>
                        : v.abertoEm ? <span className="etiqueta et-azul">Abriu em {dataHora(v.abertoEm)}</span>
                          : <span className="etiqueta et-neutra">Ainda não abriu</span>}</td>
                    {edita && <td className="dir">{!v.enviadaEm && (
                      <FormAcao acao={acaoRetirarConvite.bind(null, id, k.id, v.id)} mostrarOk={false}>
                        <BotaoEnviar className="botao botao-texto" enviando="Retirando…" confirmar={`Retirar o convite de ${v.empresaNome}?`}>Retirar convite</BotaoEnviar>
                      </FormAcao>
                    )}</td>}
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
          {edita && (convidaveis.length > 0 ? (
            <FormAcao acao={acaoConvidar.bind(null, id, k.id)} className="grade-form" style={{ marginTop: 12 }} limpar>
              <div className="campo c8"><label htmlFor="convidar-empresa">Empresa a convidar</label>
                <select id="convidar-empresa" name="empresaId" className="entrada-texto" defaultValue="" required>
                  <option value="" disabled>Escolha a empresa</option>
                  {convidaveis.map((e) => <option key={e.id} value={e.id}>{e.razaoSocial} · {formatarCnpj(e.cnpj)}</option>)}
                </select></div>
              <div className="c4 rodape-form" style={{ alignSelf: "end" }}><BotaoEnviar className="botao botao-neutro" enviando="Convidando…"><Plus /> Convidar</BotaoEnviar></div>
              <p className="c12 ajuda" style={{ margin: 0 }}>Endereço da área do fornecedor para informar à empresa: página de entrada do CiviObras, opção Fornecedor.</p>
            </FormAcao>
          ) : <p className="ajuda" style={{ marginTop: 12 }}>Todas as empresas contratadas ativas já foram convidadas ou têm proposta. <Link href="/contratos/empresas">Cadastrar empresa</Link></p>)}
        </section>
      )}

      {porLote && k.propostas.length > 0 && (
        <section className="cartao" style={{ marginTop: 18 }}>
          <h2 className="cartao-titulo">Resultado por {un[0]}</h2>
          <p className="cartao-sub">{k.lotes.length - semProposta} de {nLotes(k.lotes.length)} com vencedora{semProposta > 0 ? `; ${nLotes(semProposta)} sem proposta válida ${semProposta === 1 ? "fica" : "ficam"} fora deste resultado` : ""}.</p>
          <details className="detalhe-acao" style={{ marginTop: 10 }} open={k.lotes.length <= 30}>
            <summary>Ver {un[1]} e colocações</summary>
            <div className="rolagem-x" tabIndex={0} style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
              <thead><tr><th>{k.julgamento === "item" ? "Item" : "Lote"}</th><th className="dir">Referência</th><th>Vencedora</th><th className="dir">Valor</th><th className="dir">Desconto</th><th>Demais colocadas</th></tr></thead>
              <tbody>
                {k.lotes.map((l) => (
                  <tr key={l.chave}>
                    <td style={{ minWidth: 220 }}>{l.rotulo}</td>
                    <td className="dir num">{moeda(l.referencia)}</td>
                    <td>{l.lances[0] ? <b>{l.lances[0].empresaNome}</b> : <span className="etiqueta et-vermelha etiqueta-mini">Sem proposta válida</span>}</td>
                    <td className="dir num">{l.lances[0] ? moeda(l.lances[0].valor) : "—"}</td>
                    <td className="dir num">{l.lances[0] ? percentual(l.lances[0].desconto) : "—"}</td>
                    <td><span className="fraco">{l.lances.slice(1).map((x, n) => `${n + 2}ª ${x.empresaNome} (${moeda(x.valor)})`).join("; ") || (l.acima ? "" : "—")}
                      {l.acima > 0 && ` ${l.acima === 1 ? "1 proposta acima do orçamento" : `${l.acima} propostas acima do orçamento`}`}</span></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </details>
        </section>
      )}

      {aberta && (
        <section className="cartao" style={{ marginTop: 18 }}>
          <h2 className="cartao-titulo">Autorização</h2>
          {k.pendencias.length > 0 ? (
            <ul className="lista-simples" style={{ marginTop: 8 }}>{k.pendencias.map((p) => <li key={p}>{p}</li>)}</ul>
          ) : autoriza ? (
            <FormAcao acao={acaoAutorizar.bind(null, id, k.id)} className="grade-form" style={{ marginTop: 12 }}>
              {porLote ? (
                <div className="c12">
                  <ul className="lista-simples">{k.vencedoras.map((v) => <li key={v.propostaId}><b>{v.empresaNome}</b> · {nLotes(v.lotes)} · {moeda(v.valor)}</li>)}</ul>
                  <p className="ajuda" style={{ marginTop: 6 }}>Cada empresa recebe um contrato só com o que venceu.{semProposta > 0 ? ` ${nLotes(semProposta)} sem proposta válida não ${semProposta === 1 ? "entra" : "entram"} em contrato.` : ""}</p>
                </div>
              ) : umaSo ? <input type="hidden" name="vencedoraId" value={validas[0]?.id ?? ""} /> : (
                <div className="campo c6"><label htmlFor="vencedoraId">Proposta aceita</label>
                  <select id="vencedoraId" name="vencedoraId" className="entrada-texto" defaultValue={validas[0]?.id}>
                    {validas.map((p) => <option key={p.id} value={p.id}>{p.posicao}ª · {p.empresaNome} · {moeda(p.valorTotal)}</option>)}
                  </select></div>
              )}
              <div className="campo c12"><label htmlFor="justificativa">Justificativa</label>
                <textarea id="justificativa" name="justificativa" rows={2} className="entrada-texto" />
                {k.caminho === "selecao" && <small className="ajuda">{porLote ? "Obrigatória quando há uma única proposta." : "Obrigatória quando a escolhida não é a primeira classificada ou quando há uma única proposta."}</small>}
              </div>
              <div className="c12 rodape-form">
                <BotaoEnviar enviando="Autorizando…" confirmar="Autorizar o resultado? Depois disso as propostas não podem mais ser alteradas."><Check /> Autorizar resultado</BotaoEnviar>
              </div>
            </FormAcao>
          ) : <p className="cartao-sub" style={{ marginTop: 8 }}>Pronto para autorizar. Quem autoriza: direção e gestor de contrato.</p>}
          {k.caminho === "direta" && <p className="ajuda" style={{ marginTop: 10 }}>O enquadramento na hipótese legal é conferido por quem autoriza. O sistema não valida limites de valor.</p>}
        </section>
      )}

      {k.situacao === "autorizada" && porLote && (
        <section className="cartao" style={{ marginTop: 18 }}>
          <h2 className="cartao-titulo">Resultado autorizado</h2>
          <p className="cartao-sub">{k.autorizadoPor}{k.autorizadoEm ? ` · ${dataHora(k.autorizadoEm)}` : ""}{k.justificativa ? ` · ${k.justificativa}` : ""}</p>
          <div className="rolagem-x" tabIndex={0} style={{ marginTop: 12 }}><table className="tabela tabela-compacta">
            <thead><tr><th>Contratada</th><th className="dir">{k.julgamento === "item" ? "Itens" : "Lotes"}</th><th className="dir">Referência</th><th className="dir">Valor</th><th>Contrato</th></tr></thead>
            <tbody>
              {k.vencedoras.map((v) => (
                <tr key={v.propostaId}>
                  <td><b>{v.empresaNome}</b></td><td className="dir num">{v.lotes}</td><td className="dir num">{moeda(v.referencia)}</td><td className="dir num">{moeda(v.valor)}</td>
                  <td>{v.contratoId ? <Link href={`/contratos/${v.contratoId}`} className="botao botao-texto"><FileSignature /> Contrato {v.contratoNumero}</Link>
                    : pode(ator, "contrato.editar") ? <Link href={`/contratos/novo?orcamento=${id}&proposta=${v.propostaId}`} className="botao botao-neutro botao-pequeno"><FileSignature /> Cadastrar contrato</Link>
                      : <span className="fraco">Contrato ainda não cadastrado</span>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <p className="ajuda" style={{ marginTop: 10 }}>A reunião é marcada logo abaixo. A ata, com participantes e pendências, é registrada na página Formalização do contrato, depois de cadastrar o contrato, que fica em rascunho até a assinatura.</p>
        </section>
      )}

      {k.situacao === "autorizada" && !porLote && k.vencedora && (
        <section className="cartao" style={{ marginTop: 18 }}>
          <h2 className="cartao-titulo">Resultado autorizado</h2>
          <dl className="dados" style={{ marginTop: 10 }}>
            <div><dt>Contratada</dt><dd>{k.vencedora.empresaNome}</dd></div>
            <div><dt>Valor</dt><dd className="num">{moeda(k.vencedora.valorTotal)} · desconto de {percentual(k.vencedora.desconto)}</dd></div>
            <div><dt>Prazo</dt><dd className="num">{dias(k.vencedora.prazoDias)}</dd></div>
            <div><dt>Autorização</dt><dd>{k.autorizadoPor}{k.autorizadoEm ? ` · ${dataHora(k.autorizadoEm)}` : ""}</dd></div>
            {k.justificativa && <div><dt>Justificativa</dt><dd>{k.justificativa}</dd></div>}
          </dl>
          <div className="rodape-form" style={{ marginTop: 14 }}>
            {k.contratoId ? <><Link href={`/contratos/${k.contratoId}`} className="botao botao-neutro"><FileSignature /> Abrir contrato {k.contratoNumero}</Link>
              <Link href={`/contratos/${k.contratoId}/formalizacao`} className="botao botao-texto">Formalização e ata</Link></>
              : pode(ator, "contrato.editar") ? <Link href={`/contratos/novo?orcamento=${id}`} className="botao botao-primario"><FileSignature /> Cadastrar contrato</Link>
                : <span className="fraco">O contrato é cadastrado pela direção, gestor de contrato ou administrativo.</span>}
          </div>
          <p className="ajuda" style={{ marginTop: 10 }}>A reunião é marcada logo abaixo. A ata, com participantes e pendências, é registrada na página Formalização do contrato, depois de cadastrar o contrato, que fica em rascunho até a assinatura.</p>
        </section>
      )}

      {selecionados.length > 0 && (
        <ReunioesDaSelecao orcamentoId={id} contratacaoId={k.id} selecionados={selecionados} reunioes={reunioes} edita={elabora} emailAutomatico={emailAutomatico} />
      )}

      {autoriza && !k.contratoId && (
        <details className="detalhe-acao" style={{ marginTop: 18 }}>
          <summary>Cancelar este registro</summary>
          <FormAcao acao={acaoCancelar.bind(null, id, k.id)} className="grade-form" style={{ marginTop: 10 }}>
            <div className="campo c12"><label htmlFor="motivo-cancelar">Motivo</label><input id="motivo-cancelar" name="motivo" className="entrada-texto" required /></div>
            <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Cancelando…" confirmar="Cancelar este registro? Ele fica no histórico e outro pode ser aberto.">Cancelar registro</BotaoEnviar></div>
          </FormAcao>
        </details>
      )}
      {historico}
    </>
  );
}

function CamposDoCaminho({ k }: { k: ContratacaoCompleta }) {
  return (
    <>
      <div className={`campo ${k.caminho === "selecao" ? "c8" : "c12"}`}><label htmlFor="objeto">Objeto</label><input id="objeto" name="objeto" className="entrada-texto" required defaultValue={k.objeto} /></div>
      {k.caminho === "selecao" && (
        <div className="campo c4"><label htmlFor="criterio">Critério de julgamento</label>
          <select id="criterio" name="criterio" className="entrada-texto" defaultValue={k.criterio} disabled={k.propostas.length > 0}>
            {(Object.keys(ROTULO_CRITERIO) as Criterio[]).map((c) => <option key={c} value={c}>{ROTULO_CRITERIO[c]}</option>)}
          </select>
          {k.propostas.length > 0 && <small className="ajuda">Definido antes das propostas.</small>}
          {k.propostas.length > 0 && <input type="hidden" name="criterio" value={k.criterio} />}
        </div>
      )}
      {k.caminho === "selecao" && (
        <>
          <div className="campo c6"><label htmlFor="julgamento">Adjudicação</label>
            <select id="julgamento" name="julgamento" className="entrada-texto" defaultValue={k.julgamento} disabled={k.propostas.length > 0}>
              {JULGAMENTOS.map((j) => <option key={j} value={j}>{ROTULO_JULGAMENTO[j]}</option>)}
            </select>
            {k.propostas.length > 0 && <input type="hidden" name="julgamento" value={k.julgamento} />}
            <small className="ajuda">Por lote ou por item, cada parte pode ficar com uma empresa, e cada empresa recebe o seu contrato.</small>
          </div>
          <div className="campo c6"><label htmlFor="prazoPropostas">Receber propostas pelo portal até</label>
            <input id="prazoPropostas" name="prazoPropostas" type="date" className="entrada-texto" defaultValue={k.prazoPropostas ?? ""} />
            <small className="ajuda">Opcional. Sem data, o portal recebe até a autorização.</small>
          </div>
        </>
      )}
      {k.caminho === "direta" && (
        <>
          <div className="campo c6"><label htmlFor="hipotese">Hipótese</label>
            <select id="hipotese" name="hipotese" className="entrada-texto" defaultValue={k.hipotese ?? ""}>
              <option value="">Escolha a hipótese</option>
              {HIPOTESES.map((h) => <option key={h} value={h}>{h}</option>)}
            </select></div>
          <div className="campo c6"><label htmlFor="fundamento">Fundamento legal</label><input id="fundamento" name="fundamento" className="entrada-texto" defaultValue={k.fundamento ?? ""} placeholder="Lei, artigo e inciso" /></div>
          <div className="campo c6"><label htmlFor="justificativaPreco">Justificativa do preço</label><textarea id="justificativaPreco" name="justificativaPreco" rows={3} className="entrada-texto" defaultValue={k.justificativaPreco ?? ""} /></div>
          <div className="campo c6"><label htmlFor="razaoEscolha">Razão da escolha da empresa</label><textarea id="razaoEscolha" name="razaoEscolha" rows={3} className="entrada-texto" defaultValue={k.razaoEscolha ?? ""} /></div>
        </>
      )}
      {k.caminho === "externo" && (
        <>
          <div className="campo c4"><label htmlFor="processoExterno">Número do processo</label><input id="processoExterno" name="processoExterno" className="entrada-texto" defaultValue={k.processoExterno ?? ""} /></div>
          <div className="campo c4"><label htmlFor="modalidadeExterna">Procedimento</label>
            <select id="modalidadeExterna" name="modalidadeExterna" className="entrada-texto" defaultValue={k.modalidadeExterna ?? ""}>
              <option value="">Escolha o procedimento</option>
              {MODALIDADES_EXTERNAS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select></div>
          <div className="campo c4"><label htmlFor="dataResultado">Data do resultado</label><input id="dataResultado" name="dataResultado" type="date" className="entrada-texto" defaultValue={k.dataResultado ?? ""} /></div>
        </>
      )}
      {k.caminho !== "selecao" && (
        <div className="campo c12"><label htmlFor="documento">Documentos do processo</label><input id="documento" name="documento" className="entrada-texto" defaultValue={k.documento ?? ""} placeholder="Número do termo, da ata ou do parecer" /></div>
      )}
    </>
  );
}

function DadosDoCaminho({ k }: { k: ContratacaoCompleta }) {
  const d = (rotulo: string, valor: string | null) => valor ? <div><dt>{rotulo}</dt><dd style={{ whiteSpace: "pre-line" }}>{valor}</dd></div> : null;
  return (
    <dl className="dados" style={{ marginTop: 12 }}>
      {d("Objeto", k.objeto)}
      {k.caminho === "selecao" && d("Critério de julgamento", ROTULO_CRITERIO[k.criterio])}
      {k.caminho === "selecao" && d("Adjudicação", ROTULO_JULGAMENTO[k.julgamento])}
      {d("Propostas pelo portal até", k.prazoPropostas ? dataCurta(k.prazoPropostas) : null)}
      {d("Hipótese", k.hipotese)}{d("Fundamento legal", k.fundamento)}{d("Justificativa do preço", k.justificativaPreco)}{d("Razão da escolha", k.razaoEscolha)}
      {d("Número do processo", k.processoExterno)}{d("Procedimento", k.modalidadeExterna)}{d("Data do resultado", k.dataResultado ? dataCurta(k.dataResultado) : null)}
      {d("Documentos do processo", k.documento)}
    </dl>
  );
}

function FormProposta({ acao, empresas, p, rotulo, limpar }: {
  acao: (e: { erro?: string; ok?: string }, f: FormData) => Promise<{ erro?: string; ok?: string }>; empresas: Empresa[]; p?: Proposta; rotulo: string; limpar?: boolean;
}) {
  const s = p?.id ?? "nova";
  return (
    <FormAcao acao={acao} className="grade-form" style={{ marginTop: 12 }} limpar={limpar}>
      <div className="campo c6"><label htmlFor={`e-${s}`}>Empresa</label>
        <select id={`e-${s}`} name="empresaId" className="entrada-texto" defaultValue={p?.empresaId ?? ""} required>
          <option value="" disabled>Escolha a empresa</option>
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.razaoSocial} · {formatarCnpj(e.cnpj)}</option>)}
        </select></div>
      <div className="campo c3"><label htmlFor={`d-${s}`}>Desconto (%)</label><input id={`d-${s}`} name="desconto" className="entrada-texto num" inputMode="decimal" defaultValue={p ? paraCampo(p.desconto) : ""} placeholder="0" /></div>
      <div className="campo c3"><label htmlFor={`v-${s}`}>ou valor total (R$)</label><input id={`v-${s}`} name="valorTotal" className="entrada-texto num" inputMode="decimal" /></div>
      <div className="campo c4"><label htmlFor={`z-${s}`}>Prazo de execução (dias)</label><input id={`z-${s}`} name="prazoDias" type="number" min={1} max={3650} className="entrada-texto num" defaultValue={p?.prazoDias ?? ""} /></div>
      <div className="campo c4"><label htmlFor={`r-${s}`}>Recebida em</label><input id={`r-${s}`} name="recebidaEm" type="date" className="entrada-texto" defaultValue={p?.recebidaEm ?? ""} /></div>
      <div className="campo c4"><label htmlFor={`a-${s}`}>Válida até</label><input id={`a-${s}`} name="validade" type="date" className="entrada-texto" defaultValue={p?.validade ?? ""} /></div>
      <div className="campo c12"><label htmlFor={`o-${s}`}>Observação</label><input id={`o-${s}`} name="observacao" className="entrada-texto" defaultValue={p?.observacao ?? ""} /></div>
      <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="Gravando…">{rotulo}</BotaoEnviar></div>
    </FormAcao>
  );
}
