import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Paperclip, Save, Trash2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { SemAcesso } from "@/componentes/SemAcesso";
import { ErroDeRegra } from "@/lib/db";
import { dataHora, mesAno, moeda, numero } from "@/lib/formato";
import { origemTxt, ROTULO_SITUACAO_ITEM, type ItemConferido } from "@/lib/importar-orcamento/conferir";
import { COLUNAS, ROTULO_COLUNA, type AbaLida } from "@/lib/importar-orcamento/tipos";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { diferencasComBase, obterImportacao } from "@/servicos/importacao-orcamento";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { listarTabelas, ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";
import {
  acaoAjustarImportacao, acaoAnexarPlanilhas, acaoConcluirImportacao, acaoDescartarImportacao, acaoItemImportacao,
} from "../acoes";

export const metadata: Metadata = { title: "Conferência da importação" };

const ROTULO_TIPO_ABA = { sintetica: "Sintética", analitica: "Analítica", ignorada: "Não é do orçamento" } as const;
const COR_SITUACAO: Record<ItemConferido["situacao"], string> = {
  ok: "et-verde", arredondamento: "et-azul", sem_analitica: "et-neutra", divergente: "et-laranja", ambiguo: "et-vermelha", incompleto: "et-vermelha", excluido: "et-neutra",
};
const n = (v: string | number | null | undefined) => (v == null || v === "" ? null : Number(v));
/** Letra da coluna (0 = A). */
const letra = (i: number) => { let s = ""; let k = i + 1; while (k > 0) { const r = (k - 1) % 26; s = String.fromCharCode(65 + r) + s; k = Math.floor((k - 1) / 26); } return s; };

function ColunasDaAba({ a }: { a: AbaLida }) {
  const opcoes = a.rotulos.map((r, i) => ({ valor: String(i), rotulo: `${letra(i)}${r ? ` · ${r.slice(0, 30)}` : ""}` }));
  const usadas = a.tipo === "analitica"
    ? (["codigo", "fonte", "descricao", "tipo", "unidade", "coeficiente", "unitario", "total"] as const)
    : (["item", "codigo", "fonte", "descricao", "unidade", "quantidade", "custoUnit", "precoUnit", "unitario", "totalSem", "totalCom", "total", "bdi"] as const);
  return (
    <div className="grade-form" style={{ marginTop: 8 }}>
      {COLUNAS.filter((c) => (usadas as readonly string[]).includes(c)).map((c) => (
        <div key={c} className="campo c3">
          <label htmlFor={`col:${a.chave}:${c}`}>{ROTULO_COLUNA[c]}</label>
          <select id={`col:${a.chave}:${c}`} name={`col:${a.chave}:${c}`} className="entrada-texto" defaultValue={a.colunas[c] != null ? String(a.colunas[c]) : ""}>
            <option value="">Não tem</option>
            {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}

export default async function ConferenciaImportacao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.ver")) return <SemAcesso modulo="os orçamentos" />;
  let m: Awaited<ReturnType<typeof obterImportacao>>;
  try { m = await obterImportacao(ator, id); } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const c = m.conferencia;
  const l = m.leitura;
  const edita = pode(ator, "orcamento.editar") && m.situacao === "conferencia";
  const [tabelas, diferencas] = await Promise.all([
    edita ? listarTabelas(ator, { somenteLiberadas: true }) : Promise.resolve([]),
    m.orcamentoBaseId ? diferencasComBase(ator, id) : Promise.resolve(null),
  ]);
  const oficiais = tabelas.filter((t) => ["sinapi", "sicro", "sco"].includes(t.fonte));
  // Base de referência sugerida: a da planilha (fonte, mês e regime), senão a mais recente da mesma fonte.
  const daPlanilha = l.base;
  const sugerida = oficiais.find((t) => t.fonte === daPlanilha?.fonte && t.mes.startsWith(daPlanilha?.mes ?? "-") && (!daPlanilha?.regime || t.regime === daPlanilha.regime))
    ?? oficiais.filter((t) => t.fonte === (daPlanilha?.fonte ?? "sinapi")).sort((a, b) => b.mes.localeCompare(a.mes))[0] ?? oficiais[0];
  const destino = m.orcamentoBaseId ? "Nova versão do orçamento aprovado" : m.obraNome ? `Obra ${m.obraCodigo} · ${m.obraNome}` : m.imovelNome ? `Imóvel ${m.imovelNome}` : "Orçamento livre";
  const voltar = m.imovelId ? `/imoveis/${m.imovelId}?aba=orcamentos` : m.obraId ? `/obras/${m.obraId}/orcamento` : "/orcamentos";
  const revisar = c.itens.filter((i) => !["ok", "arredondamento", "sem_analitica"].includes(i.situacao));
  const dif = n(c.totais.diferenca);

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            {m.imovelId ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={voltar}>{m.imovelNome}</Link></> : <Link href="/orcamentos">Orçamentos</Link>}
            <span>/</span><span>Conferência da importação</span>
          </div>
          <h1 className="titulo">{m.nome ?? "Planilha importada"}</h1>
          <p className="subtitulo">{destino} · enviada em {dataHora(m.criadoEm)}{m.criadoPor ? ` por ${m.criadoPor}` : ""}</p>
        </div>
        <div className="barra-acoes">
          <a href={`/orcamentos/importar/${id}/excel`} className="botao botao-neutro"><Download /> Excel da conferência</a>
          {m.orcamentoId && <Link href={`/orcamentos/${m.orcamentoId}`} className="botao botao-primario">Abrir o orçamento</Link>}
        </div>
      </div>

      {m.situacao === "concluida" && <div className="aviso aviso-ok" role="status" style={{ marginBottom: 16 }}><CheckCircle2 /> Importação concluída em {m.concluidaEm ? dataHora(m.concluidaEm) : ""}{m.concluidaPor ? ` por ${m.concluidaPor}` : ""}.</div>}
      {m.situacao === "descartada" && <div className="aviso aviso-info" role="status" style={{ marginBottom: 16 }}>Importação descartada. Fica só para consulta.</div>}

      <div className="indicadores">
        <div className="indicador"><span>Itens reconhecidos</span><b className="num">{c.contagem.reconhecidos}</b><small>{c.contagem.composicoes} composições na analítica</small></div>
        <div className="indicador"><span>A revisar</span><b className="num">{c.contagem.revisar}</b><small>{c.contagem.ignoradas} linhas ignoradas</small></div>
        <div className="indicador"><span>Custo direto</span><b className="num">{moeda(c.totais.custoDireto)}</b>{c.totais.arquivoSemBdi && <small>arquivo: {moeda(c.totais.arquivoSemBdi)}</small>}</div>
        <div className="indicador indicador-destaque"><span>Total com BDI</span><b className="num">{moeda(c.totais.comBdi)}</b>{c.totais.arquivoComBdi && <small>arquivo: {moeda(c.totais.arquivoComBdi)}</small>}</div>
      </div>

      <section className="cartao" style={{ marginTop: 16 }} id="pendencias">
        <h2 className="cartao-titulo">{c.criticos.length ? <><AlertTriangle aria-hidden="true" /> Resolva antes de gravar</> : <><CheckCircle2 aria-hidden="true" /> Pronta para gravar</>}</h2>
        {c.criticos.length > 0 && (
          <ul className="pendencias">
            {c.criticos.map((k, i) => <li key={i}><AlertTriangle aria-hidden="true" /><span>{k.texto}{k.origem && <span className="fraco"> · {origemTxt(k.origem)}</span>}</span>{k.ancora && <a href={`#${k.ancora}`}>Ver</a>}</li>)}
          </ul>
        )}
        {c.avisos.length > 0 && <ul className="lista-simples" style={{ marginTop: 10 }}>{c.avisos.map((a, i) => <li key={i} className="fraco">{a}</li>)}</ul>}
        {!c.criticos.length && !c.avisos.length && <p className="cartao-sub">Totais conferem com o arquivo dentro do arredondamento.</p>}
      </section>

      <section className="cartao" style={{ marginTop: 16 }}>
        <h2 className="cartao-titulo"><FileSpreadsheet aria-hidden="true" /> Arquivos</h2>
        <ul className="lista-simples" style={{ marginTop: 8 }}>
          {m.arquivos.map((a) => <li key={a.id}><a href={`/orcamentos/importar/${id}/arquivo/${a.id}`}>{a.nome}</a> <span className="fraco">· {numero(a.tamanho / 1024, 0)} KB</span></li>)}
        </ul>
        {edita && (
          <FormAcao acao={acaoAnexarPlanilhas.bind(null, id)} className="form-linha" style={{ marginTop: 10 }}>
            <input type="file" name="arquivos" accept=".xlsx,.xlsm,.csv" required className="entrada-texto" aria-label="Planilha para anexar" />
            <BotaoEnviar enviando="Lendo…" className="botao botao-neutro"><Paperclip /> Anexar planilha</BotaoEnviar>
          </FormAcao>
        )}
      </section>

      {edita ? (
        <FormAcao acao={acaoAjustarImportacao.bind(null, id)} className="cartao" style={{ marginTop: 16, display: "grid", gap: 14 }}>
          <h2 className="cartao-titulo" id="abas">Leitura das abas</h2>
          {l.abas.map((a) => (
            <div key={a.chave} id={`aba-${a.chave}`} style={{ borderTop: "1px solid var(--linha)", paddingTop: 12 }}>
              <div className="grade-form">
                <div className="campo c6">
                  <span className="rotulo-campo">{a.arquivo} · aba {a.aba}</span>
                  <p className="campo-fixo">{a.linhasLidas} linhas lidas{a.linhaCabecalho ? `, cabeçalho na linha ${a.linhaCabecalho}` : ""}{a.motivo ? `. ${a.motivo}` : ""}</p>
                </div>
                <div className="campo c3">
                  <label htmlFor={`tipo:${a.chave}`}>Tipo</label>
                  <select id={`tipo:${a.chave}`} name={`tipo:${a.chave}`} className="entrada-texto" defaultValue={a.tipo}>
                    {(["sintetica", "analitica", "ignorada"] as const).map((t) => <option key={t} value={t}>{ROTULO_TIPO_ABA[t]}{t === a.tipoDetectado ? " (detectado)" : ""}</option>)}
                  </select>
                </div>
                {a.tipo === "sintetica" && a.colunas.unitario != null && a.colunas.custoUnit == null && a.colunas.precoUnit == null && (
                  <div className="campo c3">
                    <label htmlFor={`unitario:${a.chave}`}>O preço unitário</label>
                    <select id={`unitario:${a.chave}`} name={`unitario:${a.chave}`} className="entrada-texto" defaultValue={m.ajustes.unitarioComBdi?.[a.chave] === true ? "com" : m.ajustes.unitarioComBdi?.[a.chave] === false ? "sem" : "auto"}>
                      <option value="auto">{a.unitarioComBdi == null ? "Escolha" : a.unitarioComBdi ? "Inclui BDI (pelos totais)" : "Não inclui BDI (pelos totais)"}</option>
                      <option value="com">Já inclui o BDI</option>
                      <option value="sem">Não inclui o BDI</option>
                    </select>
                  </div>
                )}
              </div>
              {a.tipo !== "ignorada" && a.rotulos.length > 0 && (
                <details style={{ marginTop: 6 }}>
                  <summary style={{ cursor: "pointer" }} className="fraco">Colunas reconhecidas ({Object.keys(a.colunas).length})</summary>
                  <ColunasDaAba a={a} />
                </details>
              )}
            </div>
          ))}

          <h2 className="cartao-titulo" id="bdi" style={{ marginTop: 6 }}>BDI, arredondamento e total</h2>
          <div className="grade-form">
            <div className="campo c3">
              <label htmlFor="bdi-campo">BDI (%)</label>
              <input id="bdi-campo" name="bdi" className="entrada-texto num" inputMode="decimal" defaultValue={m.ajustes.bdi ?? ""} placeholder={l.bdi ? String(l.bdi.valor).replace(".", ",") : "Ex.: 25,00"} />
              <span className="dica">{l.bdi ? `Lido em ${origemTxt(l.bdi.origem)}. Preencha só para corrigir.` : "A planilha não informa o BDI."}</span>
            </div>
            <div className="campo c3">
              <label htmlFor="bdif-campo">BDI de fornecimento (%)</label>
              <input id="bdif-campo" name="bdiFornecimento" className="entrada-texto num" inputMode="decimal" defaultValue={m.ajustes.bdiFornecimento ?? ""} placeholder={l.bdiFornecimento ? String(l.bdiFornecimento.valor).replace(".", ",") : "Igual ao BDI"} />
              <span className="dica">{l.bdiFornecimento ? `Lido em ${origemTxt(l.bdiFornecimento.origem)}.` : "Para itens de fornecimento de material."}</span>
            </div>
            <div className="campo c6">
              <label htmlFor="arr-campo">Arredondamento</label>
              <select id="arr-campo" name="arredondamento" className="entrada-texto" defaultValue={m.ajustes.arredondamento ?? ""}>
                <option value="">Identificar pela planilha ({c.regra === "truncar" ? "truncar" : "arredondar"})</option>
                <option value="arredondar">Arredondar</option>
                <option value="truncar">Truncar</option>
              </select>
              <span className="dica">{c.regraMotivo}</span>
            </div>
            {(dif != null && !c.totais.dentroDoArredondamento) || m.ajustes.aceiteDiferenca ? (
              <div className="campo c12" id="totais">
                <label htmlFor="aceite">Justificativa da diferença de total</label>
                <input id="aceite" name="aceiteDiferenca" className="entrada-texto" maxLength={500} defaultValue={m.ajustes.aceiteDiferenca ?? ""}
                  placeholder="Ex.: o total do arquivo soma uma linha de administração que não faz parte do orçamento" />
                <span className="dica">Diferença de {moeda(Math.abs(dif ?? 0))} entre o total reconstruído e o do arquivo.</span>
              </div>
            ) : <span id="totais" />}
          </div>
          <div><BotaoEnviar enviando="Relendo…" className="botao botao-neutro"><Save /> Aplicar correções</BotaoEnviar></div>
        </FormAcao>
      ) : null}

      <section className="cartao" style={{ marginTop: 16 }}>
        <h2 className="cartao-titulo">Itens da sintética</h2>
        <p className="cartao-sub">{revisar.length ? `${revisar.length} ${revisar.length === 1 ? "item pede" : "itens pedem"} decisão.` : "Valor adotado = custo da sintética. A analítica confere cada composição."}</p>
        <div className="tabela-caixa" style={{ marginTop: 8 }}>
          <table className="tabela">
            <thead><tr><th>Item</th><th>Descrição</th><th className="dir">Quant.</th><th className="dir">Custo sintética</th><th className="dir lp-opcional">Custo analítica</th><th className="dir">Total sem BDI</th><th>Situação</th></tr></thead>
            <tbody>
              {c.itens.map((i) => (
                <tr key={i.indice} id={`item-${i.indice}`}>
                  <td className="num">{i.item.item ?? "—"}<br /><span className="fraco">{i.item.codigo ?? ""}</span></td>
                  <td>{i.item.descricao}<br /><span className="fraco">{i.item.etapa} · {i.item.fonteTexto ?? ROTULO_FONTE[i.item.fonte as keyof typeof ROTULO_FONTE] ?? i.item.fonte} · {origemTxt(i.item.origem)}</span>{i.nota && <><br /><span className="fraco">{i.nota}</span></>}</td>
                  <td className="dir num">{i.item.quantidade == null ? "—" : numero(i.item.quantidade, 4)} {i.item.unidade}</td>
                  <td className="dir num">{i.item.custoUnitario == null ? "—" : moeda(i.item.custoUnitario)}</td>
                  <td className="dir num lp-opcional">{i.custoAnalitico ? moeda(i.custoAnalitico) : "—"}</td>
                  <td className="dir num">{moeda(i.totalCalculado)}</td>
                  <td>
                    <span className={`etiqueta ${COR_SITUACAO[i.situacao]}`}>{ROTULO_SITUACAO_ITEM[i.situacao]}</span>
                    {edita && (i.situacao !== "ok" && i.situacao !== "arredondamento" && i.situacao !== "sem_analitica" || m.ajustes.escolhas?.[String(i.indice)] != null) && (
                      <FormAcao acao={acaoItemImportacao.bind(null, id, i.indice)} className="form-linha" style={{ marginTop: 6, gap: 4, flexWrap: "nowrap" }} mostrarOk={false}>
                        <select name="uso" className="entrada-texto" aria-label={`Decisão sobre o item ${i.item.item ?? i.indice + 1}`} style={{ minWidth: 150 }}
                          defaultValue={i.situacao === "excluido" ? "excluir" : typeof m.ajustes.escolhas?.[String(i.indice)] === "number" ? `c:${m.ajustes.escolhas?.[String(i.indice)]}` : String(m.ajustes.escolhas?.[String(i.indice)] ?? "")}>
                          <option value="">{i.situacao === "excluido" ? "Trazer de volta" : "Escolha"}</option>
                          {i.item.custoUnitario != null && <option value="sintetica">Valor da sintética</option>}
                          {i.custoAnalitico && <option value="analitica">Valor da analítica</option>}
                          {i.candidatas.length > 1 && i.candidatas.map((k) => <option key={k} value={`c:${k}`}>Composição {l.composicoes[k].codigo} · {moeda(l.composicoes[k].custoInformado)} · {l.composicoes[k].origem.aba} linha {l.composicoes[k].origem.linha}</option>)}
                          <option value="excluir">Deixar de fora</option>
                        </select>
                        <BotaoEnviar enviando="…" className="botao botao-texto">OK</BotaoEnviar>
                      </FormAcao>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={5} className="dir forte">Custo direto</td><td className="dir num forte">{moeda(c.totais.custoDireto)}</td><td /></tr></tfoot>
          </table>
        </div>
      </section>

      {l.ignoradas.length > 0 && (
        <details className="cartao" style={{ marginTop: 16 }}>
          <summary className="cartao-titulo" style={{ cursor: "pointer" }}>Linhas ignoradas ({l.ignoradas.length})</summary>
          <div className="tabela-caixa" style={{ marginTop: 8 }}>
            <table className="tabela">
              <thead><tr><th>Onde</th><th>Motivo</th><th className="lp-opcional">Conteúdo</th></tr></thead>
              <tbody>{l.ignoradas.slice(0, 300).map((g, i) => <tr key={i}><td>{origemTxt(g.origem)}</td><td>{g.motivo}</td><td className="fraco lp-opcional">{g.texto.slice(0, 120)}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      )}

      {diferencas && (
        <section className="cartao" style={{ marginTop: 16 }}>
          <h2 className="cartao-titulo">O que muda em relação ao orçamento aprovado</h2>
          {diferencas.length === 0 ? <p className="cartao-sub">Nenhuma diferença de item, quantidade ou preço.</p> : (
            <div className="tabela-caixa" style={{ marginTop: 8 }}>
              <table className="tabela">
                <thead><tr><th>Mudança</th><th>Item</th><th className="dir">Antes</th><th className="dir">Depois</th></tr></thead>
                <tbody>
                  {diferencas.map((d, i) => (
                    <tr key={i}>
                      <td>{{ novo: "Entrou", saiu: "Saiu", quantidade: "Quantidade", preco: "Preço" }[d.tipo]}</td>
                      <td>{d.codigo ? <span className="num">{d.codigo} · </span> : null}{d.descricao}</td>
                      <td className="dir num">{d.antes == null ? "—" : d.tipo === "preco" ? moeda(d.antes) : numero(Number(d.antes), 4)}</td>
                      <td className="dir num">{d.depois == null ? "—" : d.tipo === "preco" ? moeda(d.depois) : numero(Number(d.depois), 4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {edita && (
        <section className="cartao" style={{ marginTop: 16 }} id="gravar">
          <h2 className="cartao-titulo">Gravar como orçamento</h2>
          <p className="cartao-sub">O orçamento fica em elaboração, com os preços da planilha, o BDI dela travado e a origem de cada item. A planilha continua anexada.</p>
          {c.podeConcluir ? (
            <FormAcao acao={acaoConcluirImportacao.bind(null, id)} className="grade-form" style={{ marginTop: 10 }}>
              <div className="campo c6"><label htmlFor="nome">Nome do orçamento</label><input id="nome" name="nome" className="entrada-texto" required maxLength={200} defaultValue={m.nome ?? ""} /></div>
              <div className="campo c6">
                <label htmlFor="tabelaId">Base de referência</label>
                <select id="tabelaId" name="tabelaId" className="entrada-texto" required defaultValue={sugerida?.id ?? ""}>
                  {oficiais.map((t) => <option key={t.id} value={t.id}>{ROTULO_FONTE[t.fonte]} {t.uf} {mesAno(t.mes)} · {ROTULO_REGIME[t.regime]}</option>)}
                </select>
                <span className="dica">{daPlanilha ? `A planilha diz: ${daPlanilha.texto}.` : "A planilha não diz a base."} Os preços importados não mudam.</span>
              </div>
              <div className="c12"><BotaoEnviar enviando="Gravando…" confirmar="Gravar o orçamento com estes itens e totais?"><CheckCircle2 /> Gravar orçamento</BotaoEnviar></div>
            </FormAcao>
          ) : <p className="aviso aviso-info" style={{ marginTop: 10 }}>Resolva as pendências acima para gravar.</p>}
          <FormAcao acao={acaoDescartarImportacao.bind(null, id)} className="form-linha" style={{ marginTop: 14 }} confirmar="Descartar esta importação? Os arquivos ficam guardados só para consulta.">
            <BotaoEnviar enviando="Descartando…" className="botao botao-texto"><Trash2 /> Descartar importação</BotaoEnviar>
          </FormAcao>
        </section>
      )}
    </>
  );
}
