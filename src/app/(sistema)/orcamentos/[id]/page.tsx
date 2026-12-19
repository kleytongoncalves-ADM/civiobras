import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowDown, ArrowDownUp, ArrowUp, BrickWall, Check, ChevronRight, CircleAlert, Info, LayoutGrid, ListChecks, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { FotoOuIcone } from "@/componentes/IconeAssunto";
import { fotoDoServico } from "@/lib/fotos-obra";
import { pool } from "@/lib/db";
import { NavPassos, ResumoOrcamento } from "./ResumoOrcamento";
import { acoesFinais, itensARevisar, ListaContratos } from "./AcoesOrcamento";
import { PainelFicha } from "@/componentes/PainelFicha";
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { recortarQuadro, tarefasDaObra, ultimasMovimentacoes } from "@/servicos/tarefas-obra";
import { dataHora } from "@/lib/formato";
import { rotuloOrcamento } from "@/servicos/orcamentos";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { mesAno, moeda, nomeLegivel, percentual, quantidade, sentidoDaUnidade, unidadeMedida } from "@/lib/formato";
import { buscarComposicoes, buscarInsumos, ROTULO_FONTE, ROTULO_TIPO_INSUMO, type TipoInsumo } from "@/servicos/precos";
import { acaoAdicionarItem, acaoEtapa, acaoLinhaItem, acaoMoverEtapa, acaoMoverItem, acaoNovaEtapa } from "../acoes";
import { carregarOrcamento, desenhosDoOrcamento } from "./carregar";
import { insumosDoOrcamento, type InsumoDoItem, type Item } from "@/servicos/orcamentos";
import { consumoDoItem, emEmbalagem } from "@/servicos/planilhas";

export const metadata: Metadata = { title: "Orçamento" };

type Busca = { incluir?: string; busca?: string; etapa?: string; tipo?: string; organizar?: string; aprovado?: string };

export default async function Planilha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Busca> }) {
  const { id } = await params;
  const q = await searchParams;
  const { ator, orcamento: o, editavel } = await carregarOrcamento(id);
  const { porItem } = await desenhosDoOrcamento(id);
  const incluir = editavel && o.etapas.length ? (q.incluir as "composicao" | "insumo" | "cotacao" | undefined) : undefined;
  const organizar = editavel && !!q.organizar;
  const etapaPadrao = q.etapa && o.etapas.some((e) => e.id === q.etapa) ? q.etapa : o.etapas.at(-1)?.id;

  const resultadosComp = incluir === "composicao" && q.busca ? await buscarComposicoes(ator, { tabelaId: o.tabelaId, busca: q.busca, regra: o.arredondamento }) : [];
  const resultadosIns = incluir === "insumo" && q.busca ? await buscarInsumos(ator, { tabelaId: o.tabelaId, busca: q.busca, tipo: (q.tipo || "") as TipoInsumo | "" }) : [];
  const linkIncluir = (modo: string) => `/orcamentos/${id}?incluir=${modo}${etapaPadrao ? `&etapa=${etapaPadrao}` : ""}`;

  const seletorEtapa = (
    <select name="etapaId" className="entrada-texto" defaultValue={etapaPadrao} aria-label="Etapa" style={{ height: 36, fontSize: 13 }}>
      {o.etapas.map((e) => <option key={e.id} value={e.id}>{e.ordem}. {e.nome}</option>)}
    </select>
  );

  const icones = await iconesDosAssuntos();
  const insumos = o.etapas.some((e) => e.itens.length) ? await insumosDoOrcamento(ator, id) : new Map();
  const acoes = await acoesFinais(ator, o);
  const quadroObra = o.obraId ? await tarefasDaObra(ator, o.obraId).catch(() => null) : null;
  const recorte = quadroObra ? recortarQuadro(quadroObra, (t) => t.registroId === id || t.area === "cotacao" || t.area === "contratacao" || t.chave === "orcamento:escolher") : null;
  const historico = recorte && o.obraId ? await ultimasMovimentacoes(ator, o.obraId, [id], 4).catch(() => []) : [];
  const revisar = o.situacao === "rascunho" ? itensARevisar(o) : [];
  return (
    <div className="assistente assistente-revisao">
    <div className="assistente-principal">
      {q.aprovado && o.situacao === "aprovado" && (
        <div className="aviso aviso-ok surgir" role="status">
          <Check />
          <span><b>{rotuloOrcamento(o)} aprovado{o.nota ? ` e nota Nº ${String(o.nota.numero).padStart(4, "0")}/${o.nota.ano} emitida` : ""}.</b> Confira o cronograma, baixe as planilhas ou siga para a cotação nas ações ao lado. <Link href={`/orcamentos/${id}/nota`} className="botao-texto">Ver nota</Link></span>
        </div>
      )}
      {recorte ? (
        <PainelFicha
          aqui={`/orcamentos/${id}`}
          quadro={recorte}
          outras={recorte.outras}
          rotuloAndamento="Também em andamento nesta obra"
          semTarefa={o.situacao === "aprovado" ? "Orçamento aprovado. Use as ações ao lado para conferir, baixar ou seguir." : "Nada pendente neste orçamento."}
          identificacao={[
            { rotulo: "Obra", valor: <Link href={`/obras/${o.obraId}`}>{o.obraCodigo}</Link> },
            { rotulo: "Orçamento", valor: <span className="num">{rotuloOrcamento(o)}</span> },
            { rotulo: "Situação", valor: <EtiquetaOrcamento situacao={o.situacao} /> },
            { rotulo: o.contratos.length > 1 ? "Contratos" : "Contrato", valor: o.contratos.length ? <ListaContratos contratos={o.contratos} /> : "Sem contrato" },
            { rotulo: "Responsável técnico", valor: o.responsavelTecnico || "Não informado" },
            { rotulo: "Última alteração", valor: dataHora(o.alteradoEm) },
          ]}
          pendencias={revisar.map((r) => ({ texto: r.texto, quem: "engenharia", href: r.href, acao: "Abrir" }))}
          historico={historico}
        />
      ) : o.pendencias.length > 0 && o.situacao === "rascunho" && (
        <div className="aviso aviso-info surgir">
          <CircleAlert />
          <span>
            <b>Falta para aprovar:</b>
            <ul className="pendencias-lista">
              {o.pendencias.map((p) => {
                const destino = p.startsWith("Vincule") ? ["/dados", "Vincular a uma obra"] : p.startsWith("Cronograma") ? ["/cronograma", "Abrir cronograma"]
                  : p.startsWith("Responsável") ? ["/dados", "Informar em Dados e BDI"]
                    : p.includes("sem preço") || p.includes("cotações") ? ["", "Ver os itens abaixo"]
                      : p.startsWith("Nenhum item") ? ["/montar", "Incluir serviços"] : null;
                return <li key={p}>{p} {destino && destino[0] !== "" && <Link href={`/orcamentos/${id}${destino[0]}`} className="botao-texto">{destino[1]}</Link>}</li>;
              })}
            </ul>
          </span>
        </div>
      )}
      {incluir && (
        <section className="cartao surgir">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
            <h2 className="cartao-titulo">Incluir item</h2>
            <div className="chips">
              <Link href={linkIncluir("composicao")} className={`chip ${incluir === "composicao" ? "chip-ativo" : ""}`}>Por serviço</Link>
              <Link href={linkIncluir("insumo")} className={`chip ${incluir === "insumo" ? "chip-ativo" : ""}`}>Por material</Link>
              <Link href={linkIncluir("cotacao")} className={`chip ${incluir === "cotacao" ? "chip-ativo" : ""}`}>Por cotação</Link>
              <Link href={`/orcamentos/${id}`} className="chip">Fechar</Link>
            </div>
          </div>

          {incluir !== "cotacao" && (
            <form className="form-linha" action={`/orcamentos/${id}`}>
              <input type="hidden" name="incluir" value={incluir} />
              {etapaPadrao && <input type="hidden" name="etapa" value={etapaPadrao} />}
              <div className="busca-campo">
                <Search />
                <input name="busca" type="search" defaultValue={q.busca} autoFocus placeholder={incluir === "composicao" ? "Código ou descrição do serviço" : "Código ou descrição do material"} aria-label="Buscar" />
              </div>
              {incluir === "insumo" && (
                <select name="tipo" className="entrada-texto" defaultValue={q.tipo ?? ""} aria-label="Tipo" style={{ width: 170 }}>
                  <option value="">Todos os tipos</option>
                  {(Object.keys(ROTULO_TIPO_INSUMO) as TipoInsumo[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_INSUMO[t]}</option>)}
                </select>
              )}
              <button className="botao botao-neutro">Buscar</button>
            </form>
          )}

          {incluir === "composicao" && q.busca && (
            resultadosComp.length === 0 ? <p className="cartao-sub" style={{ marginTop: 12 }}>Nenhum serviço encontrado.</p> : (
              <div className="lista-resultados">
                {resultadosComp.map((k) => (
                  <div key={k.id} className="resultado">
                    <div className="resultado-texto">
                      <span className="fraco num">{ROTULO_FONTE[k.fonte]} {k.codigo} · {unidadeMedida(k.unidade)}{!k.aprovada && " · aguardando aprovação"}</span>
                      <Link href={`/precos/composicoes/${k.id}?tabela=${o.tabelaId}`} className="forte">{k.descricao}</Link>
                    </div>
                    <b className="num resultado-preco">{k.custo ? moeda(k.custo) : <span className="etiqueta et-vermelha">Sem preço</span>}</b>
                    <FormAcao acao={acaoAdicionarItem.bind(null, id)} className="form-linha" mostrarOk={false}>
                      <input type="hidden" name="tipo" value="composicao" />
                      <input type="hidden" name="refId" value={k.id} />
                      {seletorEtapa}
                      <input name="quantidade" className="entrada-texto num" inputMode="decimal" placeholder={`Qtd. (${unidadeMedida(k.unidade)})`} aria-label="Quantidade" required style={{ width: 110, height: 36 }} />
                      <BotaoEnviar className="botao botao-primario botao-pequeno" enviando="…" ariaLabel={`Incluir ${k.codigo}`}><Plus /></BotaoEnviar>
                    </FormAcao>
                  </div>
                ))}
              </div>
            )
          )}

          {incluir === "insumo" && q.busca && (
            resultadosIns.length === 0 ? <p className="cartao-sub" style={{ marginTop: 12 }}>Nenhum material encontrado.</p> : (
              <div className="lista-resultados">
                {resultadosIns.map((i) => (
                  <div key={i.id} className="resultado">
                    <div className="resultado-texto">
                      <span className="fraco num">{ROTULO_FONTE[i.fonte]} {i.codigo} · {unidadeMedida(i.unidade)} · {ROTULO_TIPO_INSUMO[i.tipo]}</span>
                      <Link href={`/precos/insumos/${i.id}`} className="forte">{i.descricao}</Link>
                    </div>
                    <b className="num resultado-preco">{i.preco ? moeda(i.preco) : <span className="etiqueta et-vermelha">Sem preço</span>}</b>
                    <FormAcao acao={acaoAdicionarItem.bind(null, id)} className="form-linha" mostrarOk={false}>
                      <input type="hidden" name="tipo" value="insumo" />
                      <input type="hidden" name="refId" value={i.id} />
                      {seletorEtapa}
                      <input name="quantidade" className="entrada-texto num" inputMode="decimal" placeholder={`Qtd. (${unidadeMedida(i.unidade)})`} aria-label="Quantidade" required style={{ width: 110, height: 36 }} />
                      <BotaoEnviar className="botao botao-primario botao-pequeno" enviando="…" ariaLabel={`Incluir ${i.codigo}`}><Plus /></BotaoEnviar>
                    </FormAcao>
                  </div>
                ))}
              </div>
            )
          )}

          {incluir === "cotacao" && (
            <FormAcao acao={acaoAdicionarItem.bind(null, id)} className="grade-form" limpar>
              <input type="hidden" name="tipo" value="cotacao" />
              <div className="campo c8"><label htmlFor="descricao">Descrição</label><input id="descricao" name="descricao" className="entrada-texto" required /></div>
              <div className="campo c2"><label htmlFor="unidade">Unidade</label><input id="unidade" name="unidade" className="entrada-texto" required placeholder="UN" /></div>
              <div className="campo c2"><label htmlFor="qtdc">Quantidade</label><input id="qtdc" name="quantidade" className="entrada-texto num" inputMode="decimal" required /></div>
              <div className="campo c4"><label htmlFor="etapac">Etapa</label>
                <select id="etapac" name="etapaId" className="entrada-texto" defaultValue={etapaPadrao}>{o.etapas.map((e) => <option key={e.id} value={e.id}>{e.ordem}. {e.nome}</option>)}</select>
              </div>
              <div className="campo c4"><label htmlFor="tipoInsumo">Tipo</label>
                <select id="tipoInsumo" name="tipoInsumo" className="entrada-texto" defaultValue="material">
                  {(Object.keys(ROTULO_TIPO_INSUMO) as TipoInsumo[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_INSUMO[t]}</option>)}
                </select>
              </div>
              <div className="campo c4"><label htmlFor="criterio">Preço adotado</label>
                <select id="criterio" name="criterio" className="entrada-texto" defaultValue="mediana">
                  <option value="mediana">Mediana das cotações</option><option value="media">Média das cotações</option><option value="menor">Menor cotação</option>
                </select>
              </div>
              <div className="campo c12"><label htmlFor="justificativa">Justificativa</label><input id="justificativa" name="justificativa" className="entrada-texto" required placeholder="Motivo de o item não estar na base oficial" /></div>
              <div className="c12"><BotaoEnviar enviando="Incluindo…"><Plus /> Incluir e registrar cotações</BotaoEnviar></div>
            </FormAcao>
          )}
        </section>
      )}

      {o.etapas.length === 0 ? (
        <div className="cartao vazio">
          <b>Nenhum serviço ainda</b>
          {editavel && <>Escolha os serviços pela parte da obra ou pela busca.<Link href={`/orcamentos/${id}/montar`} className="botao botao-primario" style={{ marginTop: 12 }}><LayoutGrid /> Escolher serviços</Link></>}
        </div>
      ) : (
        <section className="cartao revisao">
          <div className="passo-cabecalho">
            <span className="passo-icone"><ListChecks /></span>
            <div style={{ flex: 1 }}>
              <h2 className="cartao-titulo">Planilha do orçamento</h2>
              <p className="cartao-sub">{organizar ? "Renomeie as etapas, mude a ordem e mova serviços de uma etapa para outra." : "Confira os serviços por etapa e ajuste as quantidades. O preço já inclui o BDI."}</p>
            </div>
            {editavel && (
              <div className="revisao-acoes">
                <Link href={`/orcamentos/${id}/montar`} className="botao botao-primario botao-pequeno"><Plus /> Incluir serviços</Link>
                <Link href={organizar ? `/orcamentos/${id}` : `/orcamentos/${id}?organizar=1`} className={`botao botao-pequeno ${organizar ? "botao-primario" : "botao-neutro"}`} aria-current={organizar ? "true" : undefined}>
                  {organizar ? <><Check /> Concluir</> : <><ArrowDownUp /> Organizar etapas</>}
                </Link>
              </div>
            )}
          </div>
          {editavel && (
            <div className="revisao-atalhos">
              <span>Outros jeitos de incluir:</span>
              <Link href={linkIncluir("composicao")} className="botao-texto"><Search /> Busca rápida por código</Link>
              <Link href={`/orcamentos/${id}/muro`} className="botao-texto"><BrickWall /> Calcular muro</Link>
              <Link href={linkIncluir("cotacao")} className="botao-texto"><Pencil /> Item por cotação</Link>
            </div>
          )}
          {organizar && (
            <FormAcao acao={acaoNovaEtapa.bind(null, id)} className="form-linha" mostrarOk={false} limpar style={{ marginBottom: 12 }}>
              <input name="nome" className="entrada-texto" placeholder="Nome da nova etapa" aria-label="Nome da etapa" required style={{ height: 38, width: 260 }} />
              <BotaoEnviar className="botao botao-neutro botao-pequeno" enviando="Criando…"><Plus /> Nova etapa</BotaoEnviar>
            </FormAcao>
          )}
          {o.etapas.map((e, n) => (
            <details key={e.id} className="rev-etapa" open>
              <summary className="rev-etapa-cabecalho">
                <span className="etapa-numero num">{e.ordem}</span>
                <b className="rev-etapa-nome">{e.nome}</b>
                <span className="fraco num">{e.itens.length} {e.itens.length === 1 ? "serviço" : "serviços"}</span>
                <span className="rev-etapa-total num">{moeda(e.totais.total)}{Number(o.totais.total) > 0 && <small className="rev-etapa-peso"> · {percentual((Number(e.totais.total) / Number(o.totais.total)) * 100, 1)} do total</small>}</span>
              </summary>
              {organizar && (
                <div className="rev-etapa-acoes">
                  <FormAcao acao={acaoEtapa.bind(null, id, e.id)} className="form-linha" mostrarOk={false}>
                    <input name="nome" defaultValue={e.nome} className="entrada-texto" aria-label="Nome da etapa" required style={{ height: 32, width: 240, fontSize: 13 }} />
                    <BotaoEnviar className="botao botao-texto botao-pequeno" enviando="…" title="Renomear etapa"><Pencil /> Renomear</BotaoEnviar>
                    {e.itens.length === 0 && <BotaoEnviar className="botao botao-texto botao-pequeno" name="acao" value="remover" title="Excluir etapa" confirmar="Excluir esta etapa vazia?"><Trash2 /> Excluir etapa</BotaoEnviar>}
                  </FormAcao>
                  {o.etapas.length > 1 && (
                    <span className="mover">
                      {n > 0 && <FormAcao acao={acaoMoverEtapa.bind(null, id, e.id)} mostrarOk={false}><input type="hidden" name="sentido" value="subir" /><BotaoEnviar className="botao botao-texto botao-pequeno" title="Subir etapa"><ArrowUp /> Subir</BotaoEnviar></FormAcao>}
                      {n < o.etapas.length - 1 && <FormAcao acao={acaoMoverEtapa.bind(null, id, e.id)} mostrarOk={false}><input type="hidden" name="sentido" value="descer" /><BotaoEnviar className="botao botao-texto botao-pequeno" title="Descer etapa"><ArrowDown /> Descer</BotaoEnviar></FormAcao>}
                    </span>
                  )}
                </div>
              )}
              {e.itens.length === 0 ? (
                <p className="cartao-sub" style={{ padding: "4px 14px 12px" }}>Etapa sem serviços.</p>
              ) : e.itens.map((i, k) => (
                <div key={i.id} id={`item-${i.id}`} className="rev-item">
                  <FotoOuIcone className="rev-icone" src={fotoDoServico(i.descricao, i.assuntoId)} icone={(i.assuntoId && icones.get(i.assuntoId)) || "Layers"} alt="" />
                  <div className="rev-texto">
                    <Link href={`/orcamentos/${id}/itens/${i.id}`} className="rev-nome" title={i.descricao}>{i.numero} · {nomeLegivel(i.descricao)}</Link>
                    {porItem.has(i.id) && <Link className="rev-planta" href={`/estudos/${porItem.get(i.id)}?item=${i.id}`} aria-label={`Ver item ${i.numero} no desenho`}>Ver no desenho</Link>}
                    <span className="fraco num">
                      {i.fonte === "cotacao" ? "Cotação" : `${ROTULO_FONTE[i.fonte]} | ${i.codigo}`}
                      {i.baseMes && i.baseMes !== o.mes && ` · data-base ${mesAno(i.baseMes)}`} · Unidade: {unidadeMedida(i.unidade)}
                    </span>
                    <span>
                      {i.semPreco && <span className="etiqueta et-vermelha">Sem preço</span>}
                      {i.tipoBdi === "fornecimento" && <span className="etiqueta et-roxa">BDI fornecimento</span>}
                      {i.memoria && <span className="fraco rev-memoria">{i.memoria}</span>}
                    </span>
                  </div>
                  {editavel ? (
                    <FormAcao acao={acaoLinhaItem.bind(null, id, i.id)} className="rev-qtd" mostrarOk={false}>
                      <label htmlFor={`q-${i.id}`} title={dicaQuantidade(i.unidade)}>Quantidade ({unidadeMedida(i.unidade)}) <Info className="dica-icone" aria-hidden="true" /></label>
                      <span className="form-linha">
                        <input id={`q-${i.id}`} name="quantidade" className="entrada-texto num" inputMode="decimal" defaultValue={quantidade(i.quantidade)} required />
                        <BotaoEnviar className="botao botao-texto botao-pequeno" enviando="…" title="Salvar quantidade" ariaLabel={`Salvar quantidade do item ${i.numero}`}><Check /></BotaoEnviar>
                        <BotaoEnviar className="botao botao-texto botao-pequeno rev-excluir" name="acao" value="remover" title="Excluir item" ariaLabel={`Excluir item ${i.numero}`} confirmar="Excluir este item do orçamento?"><Trash2 /></BotaoEnviar>
                      </span>
                      <small className="fraco rev-sentido">{sentidoDaUnidade(i.unidade)}</small>
                    </FormAcao>
                  ) : (
                    <div className="rev-qtd"><label title={dicaQuantidade(i.unidade)}>Quantidade ({unidadeMedida(i.unidade)}) <Info className="dica-icone" aria-hidden="true" /></label><b className="num">{quantidade(i.quantidade)}</b><small className="fraco">{sentidoDaUnidade(i.unidade)}</small></div>
                  )}
                  <div className="rev-valor"><label title={`Preço de 1 ${unidadeMedida(i.unidade)} já com o BDI de ${percentual(i.tipoBdi === "fornecimento" ? o.bdiFornecimentoPct : o.bdiObraPct)}: custo da composição da base mais o BDI.`}>Valor unitário com BDI <Info className="dica-icone" aria-hidden="true" /></label><b className="num">{i.semPreco ? "—" : moeda(i.precoUnitario)}</b>{!i.semPreco && i.custoUnitario && <small className="fraco num">por {unidadeMedida(i.unidade)} · sem BDI {moeda(i.custoUnitario)}</small>}</div>
                  <div className="rev-valor"><label title="Quantidade × valor unitário com BDI.">Total do item <Info className="dica-icone" aria-hidden="true" /></label><b className="num rev-total">{i.semPreco ? "—" : moeda(i.total)}</b>{!i.semPreco && <small className="fraco num">{quantidade(i.quantidade)} × {moeda(i.precoUnitario)}</small>}</div>
                  <ComposicaoDoItem item={i} insumos={insumos.get(i.id) ?? []} />
                  {organizar && (e.itens.length > 1 || o.etapas.length > 1) && (
                    <div className="rev-organizar">
                      {k > 0 && <FormAcao acao={acaoMoverItem.bind(null, id, i.id)} mostrarOk={false}><input type="hidden" name="sentido" value="subir" /><BotaoEnviar className="botao botao-texto botao-pequeno" ariaLabel={`Subir item ${i.numero}`} title="Subir"><ArrowUp /></BotaoEnviar></FormAcao>}
                      {k < e.itens.length - 1 && <FormAcao acao={acaoMoverItem.bind(null, id, i.id)} mostrarOk={false}><input type="hidden" name="sentido" value="descer" /><BotaoEnviar className="botao botao-texto botao-pequeno" ariaLabel={`Descer item ${i.numero}`} title="Descer"><ArrowDown /></BotaoEnviar></FormAcao>}
                      {o.etapas.length > 1 && (
                        <FormAcao acao={acaoMoverItem.bind(null, id, i.id)} mostrarOk={false} className="form-linha">
                          <select name="etapaId" className="entrada-texto" defaultValue={e.id} aria-label={`Mover item ${i.numero} para a etapa`}>
                            {o.etapas.map((x) => <option key={x.id} value={x.id}>Etapa {x.ordem}. {x.nome}</option>)}
                          </select>
                          <BotaoEnviar className="botao botao-texto botao-pequeno" title="Mover para a etapa escolhida">Mover</BotaoEnviar>
                        </FormAcao>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </details>
          ))}
        </section>
      )}
      {o.etapas.some((e) => e.itens.length > 0) && <NavPassos voltar={editavel ? `/orcamentos/${id}/montar` : undefined} rotuloVoltar="Incluir mais serviços" proximo={`/orcamentos/${id}/planilhas`} rotuloProximo="Conferir e baixar" />}
    </div>
    <ResumoOrcamento o={o} acoes={acoes} detalhe={false} />
    </div>
  );
}

/** Ícone de cada assunto, para identificar os itens na revisão. */
async function iconesDosAssuntos() {
  const r = await pool().query("select id, icone from assunto");
  return new Map<string, string>(r.rows.map((l) => [l.id, l.icone]));
}

const TITULO_TIPO: Record<string, string> = { material: "Materiais", mao_de_obra: "Mão de obra", equipamento: "Equipamentos", servico: "Serviços", taxa: "Taxas" };
const fmtQ = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtCoef = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

/**
 * Setinha que abre o que forma o serviço: cada insumo com o consumo por unidade (coeficiente da base)
 * e a quantidade total para a quantidade lançada. Valores de custo sem BDI, como na composição.
 */
function ComposicaoDoItem({ item, insumos }: { item: Item; insumos: InsumoDoItem[] }) {
  if (!insumos.length) return null;
  const linhas = consumoDoItem(item, insumos);
  const materiais = linhas.filter((l) => l.tipo === "material").slice(0, 3);
  const un = unidadeMedida(item.unidade);
  const grupos = [...new Set(linhas.map((l) => l.tipo))];
  return (
    <details className="rev-composicao">
      <summary>
        <ChevronRight className="rev-seta" />
        <b>O que forma este serviço</b>
        <span className="fraco">{linhas.length} {linhas.length === 1 ? "insumo" : "insumos"} para {quantidade(item.quantidade)} {un}</span>
        {materiais.length > 0 && (
          <span className="rev-materiais">
            {materiais.map((l) => (
              <span key={l.chave} className="chip"><b className="num">{fmtQ(l.total)} {unidadeMedida(l.unidade)}</b>{emEmbalagem(l.descricao, l.unidade, l.total) && <em className="num"> (≈ {emEmbalagem(l.descricao, l.unidade, l.total)})</em>} {nomeLegivel(l.descricao)}</span>
            ))}
          </span>
        )}
      </summary>
      <div className="rolagem-x" tabIndex={0}>
        <table className="tabela rev-tabela">
          <thead>
            <tr>
              <th>Insumo</th><th>Und.</th>
              <th className="num" title={`Consumo por ${un} do serviço (coeficiente da composição)`}>Por {un}</th>
              <th className="num">Total na obra</th><th className="num">Preço unit.</th><th className="num">Custo</th>
            </tr>
          </thead>
          {grupos.map((t) => (
            <tbody key={t}>
              <tr className="rev-grupo"><td colSpan={6}>{TITULO_TIPO[t] ?? t}</td></tr>
              {linhas.filter((l) => l.tipo === t).map((l) => {
                const emb = emEmbalagem(l.descricao, l.unidade, l.total);
                return (
                  <tr key={l.chave}>
                    <td>
                      <span title={l.descricao}>{nomeLegivel(l.descricao)}</span>
                      <small className="fraco rev-origem num">{l.fonte ? ROTULO_FONTE[l.fonte] : "Cotação"} {l.codigo}</small>
                      {l.origens.some((x) => x !== "Direto") && <small className="fraco rev-origem">Vem de: {l.origens.join(" · ")}</small>}
                    </td>
                    <td>{unidadeMedida(l.unidade)}</td>
                    <td className="num">{fmtCoef(l.porUnidade)}</td>
                    <td className="num"><b>{fmtQ(l.total)}</b>{emb && <small className="rev-embalagem">≈ {emb}</small>}</td>
                    <td className="num">{l.preco == null ? "—" : moeda(l.preco)}</td>
                    <td className="num">{l.custo == null ? "—" : moeda(l.custo)}</td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      <p className="fraco rev-nota">Coeficientes e preços da composição {item.fonte === "cotacao" ? "cotada" : `${ROTULO_FONTE[item.fonte]} ${item.codigo ?? ""}`}{item.baseMes ? `, data-base ${mesAno(item.baseMes)}` : ""}. Custos sem BDI; o total da linha do serviço já inclui o BDI.</p>
    </details>
  );
}

const dicaQuantidade = (u: string) =>
  `Quanto deste serviço será executado na obra, em ${unidadeMedida(u)} (${sentidoDaUnidade(u)}). É o número que multiplica o valor unitário. Tire do projeto ou da memória de cálculo.`;
