import type { Metadata } from "next";
import { Exportar } from "@/componentes/Exportar";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { Ban, CircleAlert, FileText, Plus, Save, Stamp, Trash2, Undo2, BadgeCheck, Wand2 } from "lucide-react";
import { PreencherSugestoes } from "@/componentes/PreencherSugestoes";
import { BoletimAoVivo } from "@/componentes/BoletimAoVivo";
import { EXPLICA_MEDICAO } from "@/componentes/contrato/MedicoesDoContrato";
import { ArrowRight, Check, Lock } from "lucide-react";
import { EtiquetaMedicao, EtiquetaPagamento } from "@/componentes/Etiquetas";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { EnviarFoto, Galeria } from "@/componentes/Fotos";
import { ErroDeRegra } from "@/lib/db";
import { rotuloFonteItem } from "@/servicos/precos";
import { dataCurta, dataHora, diaLocal, moeda, paraCampo, percentual, quantidade, unidadeMedida, resumir } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { rotuloContrato } from "@/servicos/contratos";
import {
  obterMedicao, ROTULO_RETENCAO, ROTULO_TRAMITE, rotuloMedicao, SUGESTAO_RETENCAO, valorRetencaoSugerido, type TipoRetencao,
} from "@/servicos/medicoes";
import { evidenciasDoPeriodo, fotosDaMedicao } from "@/servicos/campo";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { PainelFicha } from "@/componentes/PainelFicha";
import { recortarQuadro, tarefasDaObra, ultimasMovimentacoes } from "@/servicos/tarefas-obra";
import {
  acaoAprovar, acaoAtestar, acaoBoletim, acaoCancelar, acaoDevolver, acaoGlosa, acaoNotaFiscal, acaoPagamento, acaoRemoverGlosa,
  acaoExcluirFotoDaMedicao, acaoRemoverRetencao, acaoRetencao,
} from "../acoes";

export const metadata: Metadata = { title: "Medição" };

export default async function FichaMedicao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  let m;
  try {
    m = await obterMedicao(ator, id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const ev = await evidenciasDoPeriodo(ator, m.obraId, m.periodoInicio, m.periodoFim).catch(() => null);
  const fotos = await fotosDaMedicao(ator, id);
  const rascunho = m.situacao === "rascunho";
  const aberta = rascunho || m.situacao === "atestada";
  const aprovada = m.situacao === "aprovada";
  const editar = rascunho && pode(ator, "medicao.elaborar");
  const verContrato = pode(ator, "contrato.ver");
  const comSugestao = editar ? m.linhas.filter((l) => l.sugerido != null && l.medivel && !l.travadaPor && Number(l.nesta) === 0) : [];
  const ajustar = aberta && pode(ator, "medicao.ajustar");
  const direta = m.regime === "direta";
  const pagar = aprovada && !direta && pode(ator, "pagamento.registrar");
  const podeDevolver = m.situacao === "atestada" && (pode(ator, "medicao.atestar") || pode(ator, "medicao.aprovar"));
  const podeCancelar = aberta && (pode(ator, "medicao.elaborar") || pode(ator, "medicao.aprovar"));
  const n = Number;
  const desvio = m.previstoPeriodo != null ? n(m.bruto) - m.previstoPeriodo : null;
  const baseNota = n(m.valorNota);
  const reajustado = n(m.reajuste) !== 0;
  const medidos = m.linhas.filter((l) => n(l.nesta) !== 0);
  const quadroObra = await tarefasDaObra(ator, m.obraId).catch(() => null);
  const recorte = quadroObra ? recortarQuadro(quadroObra, (t) => t.registroId === id) : null;
  const historico = await ultimasMovimentacoes(ator, m.obraId, [id], 4).catch(() => []);
  const fotosPorItem = new Map<string, number>();
  for (const f of fotos) fotosPorItem.set(f.itemServicoId, (fotosPorItem.get(f.itemServicoId) ?? 0) + 1);
  // O que a pessoa logada pode fazer agora e, quando não pode, por quê.
  const designadoFiscal = !m.fiscalId || ator.perfil === "direcao" || ator.id === m.fiscalId;
  const designadoGestor = !m.gestorId || ator.perfil === "direcao" || ator.id === m.gestorId;
  const acoes = m.situacao === "cancelada" ? [] : [
    { nome: "Salvar o registro (rascunho)", ok: editar,
      motivo: !rascunho ? "O boletim fica fechado depois do atesto." : "Seu perfil não registra serviços executados." },
    { nome: "Atestar (conferência do fiscal)", ok: m.podeAtestar && m.pendencias.length === 0,
      motivo: m.situacao !== "rascunho" ? (m.atestadaEm ? "Já atestada." : "Só a medição em elaboração é atestada.")
        : !pode(ator, "medicao.atestar") ? `Quem atesta é o fiscal${m.fiscalNome ? ` ${m.fiscalNome}` : ""}.`
        : !designadoFiscal ? `Só o fiscal designado${m.fiscalNome ? `, ${m.fiscalNome},` : ""} atesta.`
        : m.pendencias.join(" ") },
    { nome: "Aprovar (gestor do contrato)", ok: m.podeAprovar,
      motivo: aprovada ? "Já aprovada." : m.situacao === "rascunho" ? "Depois do atesto do fiscal."
        : !pode(ator, "medicao.aprovar") ? `Quem aprova é o gestor${m.gestorNome ? ` ${m.gestorNome}` : ""}.`
        : !designadoGestor ? `Só o gestor designado${m.gestorNome ? `, ${m.gestorNome},` : ""} aprova.`
        : m.atestadaPor === ator.id ? "Quem atestou não pode aprovar." : "" },
  ];
  // Depois da aprovação: o próximo passo, para quem é e onde fazer.
  const proximoPasso = aprovada && !direta && n(m.aPagar) > 0
    ? (pagar ? { texto: m.notas.length ? "Registre o pagamento feito pelo setor financeiro." : "Registre a nota fiscal e depois o pagamento.", href: "#pagamento", rotulo: m.notas.length ? "Registrar pagamento" : "Registrar nota fiscal" }
      : { texto: "O financeiro registra a nota fiscal e o pagamento.", href: `/contratos/${m.contratoId}?aba=pagamentos`, rotulo: "Ver pagamentos do contrato" })
    : aprovada ? { texto: direta || n(m.liquido) <= 0 ? "Medição concluída." : "Medição aprovada e quitada.", href: `/contratos/${m.contratoId}?aba=medicoes`, rotulo: "Voltar às medições do contrato" } : null;

  return (
    <>
      <div className="cabecalho">
        <div style={{ minWidth: 0 }}>
          <div className="sobretitulo">
            <Link href="/medicoes">Medições</Link><span>/</span>
            <Link href={`/obras/${m.obraId}/medicoes`} className="num">{m.obraCodigo}</Link><span>/</span>
            <Link href={`/contratos/${m.contratoId}`}>{rotuloContrato({ numero: m.contratoNumero, regime: m.regime })}</Link>
          </div>
          <h1 className="titulo">{rotuloMedicao(m)}</h1>
          <p className="subtitulo" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <EtiquetaMedicao situacao={m.situacao} />
            {m.situacaoPagamento && <EtiquetaPagamento situacao={m.situacaoPagamento} />}
            <span className="num">{dataCurta(m.periodoInicio)} a {dataCurta(m.periodoFim)}</span>
            <span>· {m.empresaNome ?? "Equipe própria"}</span>
          </p>
        </div>
        <div className="barra-acoes">
          <Exportar opcoes={[
            { tipo: "pdf", rotulo: "Boletim de medição", descricao: "Para assinar e arquivar", href: `/medicoes/${id}/boletim` },
            { tipo: "excel", rotulo: "Planilha Excel", descricao: "Itens medidos no período", href: `/medicoes/${id}/excel` },
          ]} />
        </div>
      </div>

      {m.situacao !== "cancelada" && (() => {
        // Linha do tempo da medição: onde ela está e quem dá o próximo passo.
        const paga = m.situacaoPagamento === "paga" || m.situacaoPagamento === "sem_valor";
        const passos = [
          { nome: "Elaborada", feito: m.situacao !== "rascunho", quando: m.situacao !== "rascunho" ? dataCurta(diaLocal(m.criadoEm)) : "em elaboração", quem: m.criadoPorNome },
          { nome: "Atestada", feito: !!m.atestadaEm, quando: m.atestadaEm ? dataCurta(diaLocal(m.atestadaEm)) : null, quem: m.atestadaPorNome ?? m.fiscalNome },
          { nome: "Aprovada", feito: !!m.aprovadaEm, quando: m.aprovadaEm ? dataCurta(diaLocal(m.aprovadaEm)) : null, quem: m.aprovadaPorNome ?? m.gestorNome },
          ...(direta ? [] : [{ nome: "Paga", feito: paga, quando: m.situacaoPagamento === "parcial" ? "em parte" : null, quem: null as string | null }]),
        ];
        const atual = passos.findIndex((x) => !x.feito);
        return (
          <ol className="linha-medicao" aria-label="Andamento da medição">
            {passos.map((x, i) => (
              <li key={x.nome} className={x.feito ? "feito" : i === atual ? "atual" : ""} aria-current={i === atual ? "step" : undefined}>
                <span className="linha-medicao-marca">{x.feito ? <BadgeCheck /> : i + 1}</span>
                <span><b>{x.nome}</b><small>{x.quando ?? (i === atual ? `aguarda ${x.quem ?? "responsável"}` : x.quem ?? "")}</small></span>
              </li>
            ))}
          </ol>
        );
      })()}

      {recorte && (
        <PainelFicha
          aqui={`/medicoes/${id}`}
          quadro={recorte}
          outras={recorte.outras}
          rotuloAndamento="Também em andamento nesta obra"
          semTarefa={aprovada ? (direta || n(m.aPagar) <= 0 ? "Medição aprovada e quitada." : "Medição aprovada.") : "Nada pendente nesta medição."}
          identificacao={[
            { rotulo: "Contrato", valor: <Link href={`/contratos/${m.contratoId}`}>{rotuloContrato({ numero: m.contratoNumero, regime: m.regime })}</Link> },
            { rotulo: "Contratada", valor: m.empresaNome ?? "Equipe própria" },
            { rotulo: "Período", valor: <span className="num">{dataCurta(m.periodoInicio)} a {dataCurta(m.periodoFim)}</span> },
            { rotulo: "Fiscal", valor: m.fiscalNome ?? "A designar" },
            { rotulo: "Gestor", valor: m.gestorNome ?? "A designar" },
            { rotulo: "Atestada", valor: m.atestadaEm ? `${dataHora(m.atestadaEm)}${m.atestadaPorNome ? ` · ${m.atestadaPorNome}` : ""}` : null },
            { rotulo: "Aprovada", valor: m.aprovadaEm ? `${dataHora(m.aprovadaEm)}${m.aprovadaPorNome ? ` · ${m.aprovadaPorNome}` : ""}` : null },
          ]}
          pendencias={rascunho ? m.pendencias.map((texto) => ({ texto, quem: m.fiscalNome ? `fiscal ${m.fiscalNome}` : "fiscal", href: "#boletim", acao: "Ver no boletim" })) : []}
          historico={historico}
        />
      )}

      {rascunho && <p className="cartao-sub explica-termo" style={{ marginBottom: 14 }}>{EXPLICA_MEDICAO}</p>}
      {proximoPasso && (
        <div className="aviso aviso-ok resultado-acao surgir" role="status">
          <BadgeCheck />
          <span><b>{rotuloMedicao(m)} aprovada{m.aprovadaEm ? ` em ${dataCurta(diaLocal(m.aprovadaEm))}` : ""}.</b> Valor aprovado {moeda(m.valorNota)}{!direta ? `, líquido ${moeda(m.liquido)}, pago ${moeda(m.pago)}` : ""}. {proximoPasso.texto}</span>
          {!pagar && <Link href={proximoPasso.href} className="botao botao-neutro botao-pequeno">{proximoPasso.rotulo} <ArrowRight /></Link>}
        </div>
      )}

      <div className="indicadores">
        <div className="indicador surgir" style={{ "--i": 0 } as React.CSSProperties}><span>Valor medido</span><b className="num">{moeda(m.bruto)}</b>
          <small className="num">{medidos.length} {medidos.length === 1 ? "item" : "itens"}{reajustado ? ` · revisão de preço de ${percentual(m.reajustePctAplicado, 2)}: ${moeda(m.reajuste)}` : ""}</small></div>
        <div className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}><span>Glosas e retenções</span><b className="num">{moeda(n(m.glosa) + n(m.retencao))}</b>
          <small className="num">Glosas {moeda(m.glosa)} · retenções {moeda(m.retencao)}</small></div>
        <div className="indicador indicador-destaque surgir" style={{ "--i": 2 } as React.CSSProperties}><span>{direta ? "Valor apropriado" : "Líquido a pagar"}</span><b className="num">{moeda(m.liquido)}</b>
          {aprovada && !direta && <small className="num">Pago {moeda(m.pago)} · falta {moeda(m.aPagar)}</small>}</div>
        <div className="indicador surgir" style={{ "--i": 3 } as React.CSSProperties}><span>Previsto no período</span>
          <b className="num">{m.previstoPeriodo != null ? moeda(m.previstoPeriodo) : "—"}</b>
          {desvio != null && <small className="num">{desvio >= 0 ? "Acima" : "Abaixo"} do previsto em {moeda(Math.abs(desvio))}</small>}
          {m.previstoPeriodo == null && <small>Sem linha de base no cronograma</small>}</div>
      </div>

      <div className="grade">
        {m.pendencias.length > 0 && !recorte && <div className="aviso aviso-info surgir"><CircleAlert /><span>Para atestar: {m.pendencias.join(" ")}</span></div>}
        {m.ajuste && m.observacao && <div className="aviso aviso-info surgir"><CircleAlert /><span>Medição de ajuste: {m.observacao}</span></div>}

        <section className="surgir" style={{ minWidth: 0 }} id="boletim">
            <FormAcao acao={acaoBoletim.bind(null, id)} rascunho={editar ? `boletim:${id}` : undefined} id="form-boletim">
              {editar && <BoletimAoVivo formId="form-boletim" />}
              <input type="hidden" name="versao" value={m.versao} />
              <div className="barra-acoes" style={{ marginBottom: 10 }}>
                <h2 className="cartao-titulo">Boletim de medição</h2>
                <span className="cartao-sub" style={{ marginLeft: "auto" }}>
                  Acumulado no contrato {moeda(m.acumuladoContrato)} · {percentual(m.acumuladoPct, 1)}
                </span>
              </div>
              {editar && comSugestao.length > 0 && (
                <div className="aviso aviso-info" style={{ marginBottom: 12, alignItems: "center", flexWrap: "wrap" }}>
                  <Wand2 />
                  <span style={{ flex: "1 1 280px" }}>O avanço físico registrado no diário e no cronograma até {dataCurta(m.periodoFim)} indica quantidades para {comSugestao.length} {comSugestao.length === 1 ? "item" : "itens"}. Confira em campo antes de gravar.</span>
                  <PreencherSugestoes total={comSugestao.length} memoria={`Avanço físico do diário e do cronograma até ${dataCurta(m.periodoFim)}`} />
                </div>
              )}
              {editar && (
                <div className="form-linha" style={{ marginBottom: 12 }}>
                  <div className="campo"><label htmlFor="periodoInicio">Início do período</label><input id="periodoInicio" name="periodoInicio" type="date" className="entrada-texto" required defaultValue={m.periodoInicio} /></div>
                  <div className="campo"><label htmlFor="periodoFim">Fim do período</label><input id="periodoFim" name="periodoFim" type="date" className="entrada-texto" required defaultValue={m.periodoFim} /></div>
                  <div className="campo" style={{ flex: 1, minWidth: 200 }}><label htmlFor="observacao">{m.ajuste ? "Motivo do ajuste" : "Observação"}</label>
                    <input id="observacao" name="observacao" className="entrada-texto" defaultValue={m.observacao ?? ""} required={m.ajuste} /></div>
                </div>
              )}
              <div className="tabela-caixa">
                <table className="tabela tabela-compacta tabela-boletim">
                  <thead>
                    <tr>
                      <th>Item</th><th>Descrição</th><th>Und.</th><th className="dir" title="Quantidade em vigor no fim do período, com os aditivos eficazes até a data">Contratado vigente</th><th className="dir">Anterior</th>
                      <th className="dir">Nesta medição</th><th className="dir">Acumulado</th><th className="dir">Saldo</th><th className="dir">Valor</th><th>Memória de cálculo e local</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.etapas.map((e) => (
                      <Etapa key={e.nome} nome={e.nome} valor={e.valorNesta}>
                        {e.linhas.map((l) => {
                          const tem = n(l.nesta) !== 0;
                          if (!editar && !tem && !aprovada) return null;
                          return (
                            <tr key={l.itemServicoId} className={tem ? "" : "linha-apagada"}>
                              <td className="num">{verContrato ? <Link href={`/contratos/${m.contratoId}/itens/${l.itemServicoId}?data=${m.periodoFim}`} title="Histórico e saldo do item" className="link-item">{l.numero}</Link> : l.numero}</td>
                              <td><span className="boletim-descricao" title={l.descricao}>{l.descricao}</span><br /><span className="fraco num fonte-item">{rotuloFonteItem(l.fonte, l.codigo)} · PU {moeda(l.precoUnitario)}</span>{!l.medivel && <><br /><span className="fraco">Equipe própria</span></>}
                                {l.travadaPor && <><br /><Link href={`/nao-conformidades/${l.travadaPor.id}`} className="etiqueta et-vermelha etiqueta-mini">NC {String(l.travadaPor.numero).padStart(3, "0")} impeditiva</Link></>}</td>
                              <td data-rotulo="Und.">{unidadeMedida(l.unidade)}</td>
                              <td className="dir num" data-rotulo="Contratado">{quantidade(l.contratado)}
                                {l.incluidoPorAditivo ? <small className="sugestao-medicao">Incluído por aditivo</small>
                                  : n(l.contratadoInicial) !== n(l.contratado) && <small className="sugestao-medicao">Original {quantidade(l.contratadoInicial)}</small>}</td>
                              <td className="dir num" data-rotulo="Anterior">{quantidade(l.anterior)}</td>
                              <td className="dir num bol-nesta" data-rotulo="Nesta medição">
                                {editar && l.medivel && !l.travadaPor ? (
                                  <>
                                    <input type="hidden" name="item" value={l.itemServicoId} />
                                    <input name={`q_${l.itemServicoId}`} className="entrada-texto entrada-qtd num" inputMode="decimal" defaultValue={tem ? paraCampo(l.nesta) : ""}
                                      aria-label={`Quantidade do item ${l.numero} nesta medição`} data-sugerido={l.sugerido != null ? paraCampo(String(l.sugerido)) : undefined}
                                      data-item={l.itemServicoId} data-pu={l.precoUnitario} data-disponivel={String(n(l.contratado) - n(l.anterior))} data-und={unidadeMedida(l.unidade)} data-ajuste={m.ajuste ? "sim" : undefined} />
                                    <small className="aviso-linha" data-aviso={l.itemServicoId} aria-live="polite" hidden />
                                    {l.sugerido != null && <small className="sugestao-medicao" title="Avanço físico do cronograma menos o já medido">Avanço físico: {quantidade(String(l.sugerido))}</small>}
                                  </>
                                ) : <b>{tem ? quantidade(l.nesta) : "—"}</b>}
                                {l.informado != null && n(l.informado) !== n(l.nesta) && <small className="sugestao-medicao">Informado {quantidade(l.informado)} · aferido {quantidade(l.nesta)}</small>}
                                {n(l.glosada) > 0 && <small className="sugestao-medicao">Glosado {quantidade(l.glosada)} · aprovado {quantidade(String(n(l.nesta) - n(l.glosada)))}</small>}
                              </td>
                              <td className="dir num" data-rotulo="Acumulado">{quantidade(l.acumulado)}<br /><span className="fraco">{percentual(l.pctAcumulado, 1)}</span></td>
                              <td className="dir num" data-rotulo="Saldo">{quantidade(l.saldo)}</td>
                              <td className="dir num forte" data-rotulo="Valor" data-valor={editar && l.medivel ? l.itemServicoId : undefined}>{tem ? moeda(l.valorNesta) : "—"}</td>
                              <td className="bol-memoria" data-rotulo="Memória de cálculo e local">
                                {editar && l.medivel ? (
                                  <input name={`m_${l.itemServicoId}`} className="entrada-texto entrada-memoria" defaultValue={l.memoria ?? ""} placeholder="Ex.: 4,00 x 2,50 m"
                                    aria-label={`Memória de cálculo do item ${l.numero}`} />
                                ) : <span className="fraco">{l.memoria ?? ""}</span>}
                                {editar && l.medivel ? (
                                  <input name={`l_${l.itemServicoId}`} className="entrada-texto entrada-memoria" style={{ marginTop: 4 }} defaultValue={l.local ?? ""} placeholder="Local: pavimento, eixo, trecho"
                                    aria-label={`Local do item ${l.numero}`} />
                                ) : l.local && <><br /><span className="fraco">Local: {l.local}</span></>}
                                {tem && (fotosPorItem.get(l.itemServicoId) || (editar && l.medivel)) && (
                                  <span className="evidencia-linha">
                                    {fotosPorItem.get(l.itemServicoId) ? <a href="#fotos-da-medicao" className="fraco">{fotosPorItem.get(l.itemServicoId) === 1 ? "1 foto" : `${fotosPorItem.get(l.itemServicoId)} fotos`}</a> : null}
                                    {editar && l.medivel && <EnviarFoto obraId={m.obraId} alvo={{ medicaoId: id }} caminho={`/medicoes/${id}`} compacto rotulo="Foto" itens={[{ id: l.itemServicoId, rotulo: l.numero }]} />}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </Etapa>
                    ))}
                    <tr className="linha-total"><td colSpan={8}>Valor medido</td><td className="dir num">{moeda(m.bruto)}</td><td /></tr>
                  </tbody>
                </table>
              </div>
              {editar && (
                <div className="rodape-form rodape-boletim" style={{ marginTop: 12 }}>
                  <small className="fraco">{m.podeAtestar ? "Salve e depois ateste em Conferência e aprovação." : `Depois de salvar, o boletim fica disponível para o atesto do fiscal${m.fiscalNome ? ` ${m.fiscalNome}` : ""}.`}</small>
                  <BotaoEnviar enviando="Salvando…"><Save /> Salvar registro</BotaoEnviar>
                </div>
              )}
            </FormAcao>
        </section>

        {(fotos.length > 0 || (editar && medidos.length > 0)) && (
          <section className="cartao surgir" id="fotos-da-medicao">
            <h2 className="cartao-titulo">Fotos dos itens medidos</h2>
            <p className="cartao-sub">Cada foto fica ligada ao item que comprova. Depois do atesto, as fotos não podem ser excluídas.</p>
            {[...new Set(fotos.map((f) => f.itemServicoId))].map((item) => {
              const doItem = fotos.filter((f) => f.itemServicoId === item);
              return (
                <div key={item} style={{ marginTop: 12 }}>
                  <b className="num">{doItem[0].itemNumero}</b> <span>{doItem[0].itemDescricao}</span>
                  <Galeria fotos={doItem} excluir={editar ? acaoExcluirFotoDaMedicao.bind(null, id) : undefined} />
                </div>
              );
            })}
            {editar && medidos.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <EnviarFoto obraId={m.obraId} alvo={{ medicaoId: id }} caminho={`/medicoes/${id}`}
                  itens={medidos.map((l) => ({ id: l.itemServicoId, rotulo: `${l.numero} · ${l.descricao.slice(0, 70)}` }))} />
              </div>
            )}
          </section>
        )}

        {ev && (ev.diarios.length > 0 || ev.fotos.length > 0) && (
          <section className="cartao surgir">
            <div className="barra-acoes">
              <h2 className="cartao-titulo">Diário de obra no período</h2>
              {pode(ator, "diario.ver") && <Link href={`/obras/${m.obraId}/diario/relatorio?de=${m.periodoInicio}&ate=${m.periodoFim}`} className="botao botao-neutro botao-pequeno" style={{ marginLeft: "auto" }}><FileText /> Relatório do período</Link>}
            </div>
            <p className="cartao-sub" style={{ marginTop: 6 }}>
              {ev.diarios.length} {ev.diarios.length === 1 ? "diário" : "diários"} · {ev.diarios.filter((d) => d.situacao === "assinado").length} assinados · {ev.diarios.reduce((s, d) => s + d.fotos, 0)} fotos
              {ev.diarios.some((d) => d.horasParadas > 0) && ` · ${ev.diarios.reduce((s, d) => s + d.horasParadas, 0).toLocaleString("pt-BR")} h paradas`}
            </p>
            <div className="form-linha" style={{ marginTop: 8 }}>
              {ev.diarios.map((d) => {
                const cls = `etiqueta ${d.situacao === "assinado" ? "et-verde" : "et-laranja"} num`;
                const dia = dataCurta(d.data).slice(0, 5);
                return pode(ator, "diario.ver") ? <Link key={d.id} href={`/diario/${d.id}`} className={cls}>{dia}</Link> : <span key={d.id} className={cls}>{dia}</span>;
              })}
            </div>
            <Galeria fotos={ev.fotos} />
          </section>
        )}

        <div className="medicao-cartoes">
            <section className="cartao surgir" id="tramitacao">
              <h2 className="cartao-titulo">Conferência e aprovação</h2>
              {acoes.length > 0 && (
                <ul className="acoes-possiveis" aria-label="O que você pode fazer agora">
                  {acoes.map((x) => (
                    <li key={x.nome} className={x.ok ? "pode" : "nao-pode"}>
                      {x.ok ? <Check aria-hidden="true" /> : <Lock aria-hidden="true" />}
                      <span><b>{x.nome}</b>{x.ok ? <small>Disponível para você</small> : x.motivo && <small>{x.motivo}</small>}</span>
                    </li>
                  ))}
                </ul>
              )}
              <dl className="dados" style={{ marginTop: 12 }}>
                <div><dt>Fiscal</dt><dd>{m.fiscalNome ?? "A designar"}</dd></div>
                <div><dt>Gestor</dt><dd>{m.gestorNome ?? "A designar"}</dd></div>
              </dl>
              {!m.podeAtestar && !m.podeAprovar && (rascunho || m.situacao === "atestada") && (
                <p className="cartao-sub" style={{ marginTop: 10 }}>
                  <b>Próxima etapa:</b> {rascunho ? `atesto do fiscal${m.fiscalNome ? ` ${m.fiscalNome}` : ""}. Salve o boletim antes; ele aparece para o fiscal na lista de medições.` : `aprovação do gestor${m.gestorNome ? ` ${m.gestorNome}` : ""}.`}
                </p>
              )}
              {m.podeAtestar && (
                <FormAcao acao={acaoAtestar.bind(null, id)} className="grade" style={{ marginTop: 14 }} confirmar="Atestar a medição? O boletim fica fechado para edição." mostrarOk={false}>
                  <input name="observacao" className="entrada-texto" placeholder="Observação do fiscal" aria-label="Observação do fiscal" />
                  <small className="aviso-linha grave" data-aviso-salvar hidden>Há alterações no boletim ainda não salvas. Salve o registro antes de atestar.</small>
                  <BotaoEnviar enviando="Atestando…" desativado={m.pendencias.length > 0} title={m.pendencias.length ? m.pendencias.join(" ") : undefined}><BadgeCheck /> Atestar medição</BotaoEnviar>
                </FormAcao>
              )}
              {m.podeAprovar && (
                <FormAcao acao={acaoAprovar.bind(null, id)} className="grade" style={{ marginTop: 14 }} confirmar="Aprovar a medição? Depois de aprovada, ela não muda mais." mostrarOk={false}>
                  <input name="observacao" className="entrada-texto" placeholder="Observação do gestor" aria-label="Observação do gestor" />
                  <BotaoEnviar enviando="Aprovando…"><Stamp /> Aprovar medição</BotaoEnviar>
                </FormAcao>
              )}
              {podeDevolver && (
                <FormAcao acao={acaoDevolver.bind(null, id)} className="form-linha" style={{ marginTop: 10 }} mostrarOk={false}>
                  <input name="motivo" className="entrada-texto" placeholder="Motivo da devolução" aria-label="Motivo da devolução" required style={{ flex: 1, minWidth: 140 }} />
                  <BotaoEnviar className="botao botao-neutro" enviando="…"><Undo2 /> Devolver</BotaoEnviar>
                </FormAcao>
              )}
              <ol className="tramite">
                {m.tramites.map((t, i) => (
                  <li key={i}>
                    <b>{ROTULO_TRAMITE[t.acao] ?? t.acao}</b>
                    <span className="cartao-sub num">{dataHora(new Date(t.em))}{t.por ? ` · ${t.por}` : ""}</span>
                    {t.observacao && <span>{t.observacao}</span>}
                  </li>
                ))}
              </ol>
              {podeCancelar && (
                <details className="detalhe-acao">
                  <summary>Cancelar medição</summary>
                  <FormAcao acao={acaoCancelar.bind(null, id)} className="form-linha" style={{ marginTop: 8 }} confirmar="Cancelar esta medição? O número fica registrado como cancelado." mostrarOk={false}>
                    <input name="motivo" className="entrada-texto" placeholder="Motivo" aria-label="Motivo do cancelamento" required style={{ flex: 1, minWidth: 140 }} />
                    <BotaoEnviar className="botao botao-texto" enviando="…"><Ban /> Cancelar</BotaoEnviar>
                  </FormAcao>
                </details>
              )}
            </section>

          <section className="cartao surgir">
            <h2 className="cartao-titulo">Resumo da medição</h2>
            <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta" style={{ marginTop: 10 }}>
              <tbody>
                {m.previstoPeriodo != null && <tr><td>Previsto no período</td><td className="dir num">{moeda(m.previstoPeriodo)}</td></tr>}
                <tr><td>Medido</td><td className="dir num">{moeda(m.bruto)}</td></tr>
                {reajustado && <tr><td>Revisão de preço</td><td className="dir num">{moeda(m.reajuste)}</td></tr>}
                <tr><td>Glosado</td><td className="dir num">{moeda(m.glosa)}</td></tr>
                <tr className="linha-total"><td>{aprovada ? "Aprovado" : "Aceito"}</td><td className="dir num">{moeda(m.valorNota)}</td></tr>
                {!direta && <tr><td>Retido</td><td className="dir num">{moeda(m.retencao)}</td></tr>}
                {!direta && <tr><td>Líquido</td><td className="dir num">{moeda(m.liquido)}</td></tr>}
                {aprovada && !direta && <tr><td>Pago</td><td className="dir num">{moeda(m.pago)}</td></tr>}
                {aprovada && !direta && <tr className="linha-total"><td>A pagar</td><td className="dir num">{moeda(m.aPagar)}</td></tr>}
              </tbody>
            </table></div>
          </section>

          <section className="cartao surgir">
            <h2 className="cartao-titulo">Glosas</h2>
            {m.glosas.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma glosa.</p> : (
              <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta" style={{ marginTop: 10 }}>
                <tbody>
                  {m.glosas.map((g) => (
                    <tr key={g.id}>
                      <td>{g.motivo}{g.itemNumero && <span className="fraco"> · item {g.itemNumero}{g.quantidade ? `, ${quantidade(g.quantidade)} ${unidadeMedida(g.unidade ?? "")}` : ""}</span>}<br /><span className="fraco">{g.por}</span></td>
                      <td className="dir num forte">{moeda(g.valor)}</td>
                      {ajustar && <td className="dir"><FormAcao acao={acaoRemoverGlosa.bind(null, id, g.id)} mostrarOk={false} confirmar="Remover esta glosa?">
                        <BotaoEnviar className="botao botao-texto botao-pequeno" ariaLabel="Remover glosa"><Trash2 /></BotaoEnviar></FormAcao></td>}
                    </tr>
                  ))}
                  <tr className="linha-total"><td>Total</td><td className="dir num">{moeda(m.glosa)}</td>{ajustar && <td />}</tr>
                </tbody>
              </table></div>
            )}
            {ajustar && (
              <FormAcao acao={acaoGlosa.bind(null, id)} className="grade-form" style={{ marginTop: 14 }} limpar>
                <div className="campo c12"><label htmlFor="g-motivo">Motivo</label><input id="g-motivo" name="motivo" className="entrada-texto" required /></div>
                <div className="campo c12"><label htmlFor="g-item">Item</label>
                  <select id="g-item" name="itemServicoId" className="entrada-texto" defaultValue="">
                    <option value="">Medição inteira</option>
                    {medidos.map((l) => <option key={l.itemServicoId} value={l.itemServicoId}>{l.numero} · {resumir(l.descricao, 60)}</option>)}
                  </select>
                </div>
                <div className="campo c4"><label htmlFor="g-qtd">Quantidade</label><input id="g-qtd" name="quantidade" className="entrada-texto num" inputMode="decimal" /></div>
                <div className="campo c4"><label htmlFor="g-valor">ou valor (R$)</label><input id="g-valor" name="valor" className="entrada-texto num" inputMode="decimal" /></div>
                <div className="c4 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="…"><Plus /> Glosar</BotaoEnviar></div>
              </FormAcao>
            )}
          </section>

          {!direta && (
            <section className="cartao surgir" id="retencoes">
              <h2 className="cartao-titulo">Retenções</h2>
              {m.retencoes.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma retenção.</p> : (
                <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta" style={{ marginTop: 10 }}>
                  <thead><tr><th>Tipo</th><th className="dir">Base</th><th className="dir">Alíquota</th><th className="dir">Valor</th>{ajustar && <th />}</tr></thead>
                  <tbody>
                    {m.retencoes.map((r) => (
                      <tr key={r.id}>
                        <td>{ROTULO_RETENCAO[r.tipo]}{r.descricao && <span className="fraco"> · {r.descricao}</span>}</td>
                        <td className="dir num">{moeda(r.base)}</td><td className="dir num">{percentual(r.aliquota)}</td><td className="dir num forte">{moeda(r.valor)}</td>
                        {ajustar && <td className="dir"><FormAcao acao={acaoRemoverRetencao.bind(null, id, r.id)} mostrarOk={false} confirmar="Remover esta retenção?">
                          <BotaoEnviar className="botao botao-texto botao-pequeno" ariaLabel="Remover retenção"><Trash2 /></BotaoEnviar></FormAcao></td>}
                      </tr>
                    ))}
                    <tr className="linha-total"><td colSpan={3}>Total</td><td className="dir num">{moeda(m.retencao)}</td>{ajustar && <td />}</tr>
                  </tbody>
                </table></div>
              )}
              {ajustar && n(m.bruto) > 0 && (
                <FormAcao acao={acaoRetencao.bind(null, id)} className="grade-form" style={{ marginTop: 14 }} limpar>
                  <div className="campo c4"><label htmlFor="r-tipo">Tipo</label>
                    <select id="r-tipo" name="tipo" className="entrada-texto" defaultValue="iss">
                      {(Object.keys(ROTULO_RETENCAO) as TipoRetencao[]).map((x) => (
                        <option key={x} value={x}>{ROTULO_RETENCAO[x]}</option>
                      ))}
                    </select>
                  </div>
                  <div className="campo c4"><label htmlFor="r-base">Base (R$)</label><input id="r-base" name="base" className="entrada-texto num" inputMode="decimal" required defaultValue={paraCampo(valorRetencaoSugerido(String(n(m.bruto) + n(m.reajuste)), "iss"))} /></div>
                  <div className="campo c4"><label htmlFor="r-aliquota">Alíquota (%)</label><input id="r-aliquota" name="aliquota" className="entrada-texto num" inputMode="decimal" required defaultValue="5" /></div>
                  <div className="campo c8"><label htmlFor="r-descricao">Descrição</label><input id="r-descricao" name="descricao" className="entrada-texto" placeholder="Obrigatória para o tipo Outra" /></div>
                  <p className="c12 cartao-sub">Referência: {(Object.keys(SUGESTAO_RETENCAO) as TipoRetencao[]).filter((x) => x !== "outra").map((x) => `${ROTULO_RETENCAO[x]} ${SUGESTAO_RETENCAO[x].aliquota.toLocaleString("pt-BR")}% sobre ${SUGESTAO_RETENCAO[x].basePct}% do valor`).join(" · ")}. Confira a legislação do contrato.</p>
                  <div className="c4 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="…"><Plus /> Reter</BotaoEnviar></div>
                </FormAcao>
              )}
            </section>
          )}
        </div>

        {aprovada && !direta && (
          <section className="cartao surgir" id="pagamento">
            <h2 className="cartao-titulo">Nota fiscal e pagamentos</h2>
            <p className="cartao-sub">Registre aqui o pagamento feito pelo setor financeiro. O CiviObras não transfere dinheiro. A nota fiscal vem antes do primeiro pagamento; pode haver mais de um pagamento por medição.</p>
            <dl className="contas-pagamento contas-em-linha" style={{ marginTop: 12 }}>
              <div><dt>Aprovado</dt><dd className="num">{moeda(m.valorNota)}</dd></div>
              <div><dt>Retenções</dt><dd className="num">− {moeda(m.retencao)}</dd></div>
              <div><dt>Líquido</dt><dd className="num">{moeda(m.liquido)}</dd></div>
              <div><dt>Pagamentos anteriores</dt><dd className="num">− {moeda(m.pago)}</dd></div>
              <div className="destaque"><dt>Disponível para registrar</dt><dd className="num">{moeda(m.aPagar)}</dd></div>
            </dl>
            <div className="grade" style={{ marginTop: 12 }}>
              <div>
                <h3 className="cartao-sub forte">1. Nota fiscal</h3>
                {m.notas.length === 0 ? <p className="cartao-sub">Nenhuma nota fiscal.</p> : (
                  <ul className="lista-simples">{m.notas.map((x) => <li key={x.id} className="num">{/^nf\b/i.test(x.numero) ? x.numero : `NF ${x.numero}`} · {dataCurta(x.data)} · {moeda(x.valor)}</li>)}</ul>
                )}
                {pagar && m.notas.length === 0 && (
                  <FormAcao acao={acaoNotaFiscal.bind(null, id)} className="grade-form" style={{ marginTop: 12 }} limpar confirmar="Registrar a nota fiscal? Confira número, data e valor antes de continuar.">
                    <div className="campo c4"><label htmlFor="nf-numero">Número</label><input id="nf-numero" name="numero" className="entrada-texto" required /></div>
                    <div className="campo c4"><label htmlFor="nf-data">Data</label><input id="nf-data" name="data" type="date" className="entrada-texto" required defaultValue={m.hoje} /></div>
                    <div className="campo c4"><label htmlFor="nf-valor">Valor (R$)</label><input id="nf-valor" name="valor" className="entrada-texto num" inputMode="decimal" required defaultValue={paraCampo(String(baseNota.toFixed(2)))} /></div>
                    <div className="c12 rodape-form"><BotaoEnviar className="botao botao-neutro" enviando="…"><Plus /> Registrar nota fiscal</BotaoEnviar></div>
                  </FormAcao>
                )}
              </div>
              <div>
                <h3 className="cartao-sub forte">2. Pagamentos</h3>
                {m.pagamentos.length === 0 ? <p className="cartao-sub">{m.notas.length ? "Nenhum pagamento registrado." : "Disponível depois da nota fiscal."}</p> : (
                  <div className="rolagem-x" tabIndex={0}><table className="tabela tabela-compacta">
                    <thead><tr><th>Data</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th></tr></thead>
                    <tbody>
                      {m.pagamentos.map((p) => <tr key={p.id}><td className="num">{dataCurta(p.data)}</td><td>{p.empenho}</td><td>{p.ordemBancaria ?? "—"}</td><td className="dir num forte">{moeda(p.valor)}</td></tr>)}
                      <tr className="linha-total"><td colSpan={3}>Pago</td><td className="dir num">{moeda(m.pago)}</td></tr>
                    </tbody>
                  </table></div>
                )}
                {pagar && m.notas.length > 0 && n(m.aPagar) > 0 && (
                  <FormAcao acao={acaoPagamento.bind(null, id)} className="grade-form" style={{ marginTop: 12 }} limpar confirmar="Registrar o pagamento? Confira data e valor antes de continuar.">
                    <div className="campo c4"><label htmlFor="p-data">Data</label><input id="p-data" name="data" type="date" className="entrada-texto" required defaultValue={m.hoje} max={m.hoje} /></div>
                    <div className="campo c4"><label htmlFor="p-valor">Valor (R$)</label><input id="p-valor" name="valor" className="entrada-texto num" inputMode="decimal" required defaultValue={paraCampo(m.aPagar)} /></div>
                    <div className="campo c4"><label htmlFor="p-empenho">Empenho</label><input id="p-empenho" name="empenho" className="entrada-texto" required defaultValue={m.ultimoEmpenho ?? ""} /></div>
                    <div className="campo c6"><label htmlFor="p-liquidacao">Liquidação</label><input id="p-liquidacao" name="liquidacao" className="entrada-texto" /></div>
                    <div className="campo c6"><label htmlFor="p-ob">Ordem bancária</label><input id="p-ob" name="ordemBancaria" className="entrada-texto" /></div>
                    <div className="c12 rodape-form"><BotaoEnviar className="botao botao-primario" enviando="Registrando…"><Plus /> Registrar pagamento</BotaoEnviar></div>
                  </FormAcao>
                )}
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function Etapa({ nome, valor, children }: { nome: string; valor: string; children: React.ReactNode }) {
  return (
    <>
      <tr className="linha-grupo"><td colSpan={8}>{nome}</td><td className="dir num">{Number(valor) ? moeda(valor) : ""}</td><td /></tr>
      {children}
    </>
  );
}
