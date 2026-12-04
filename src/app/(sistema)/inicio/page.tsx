import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight, Building2, Calculator, History, ListChecks, Plus, UserPlus, Users } from "lucide-react";
import { Contador } from "@/componentes/Contador";
import { dataCurta, dataExtenso, haQuantoTempo, horaLocal, moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { fimDaExecucao, listarContratos, rotuloContrato } from "@/servicos/contratos";
import { pendenciasDeCampo } from "@/servicos/campo";
import { pendenciasDeDocumentos } from "@/servicos/documentos";
import { pendenciasDeEquipes } from "@/servicos/equipes";
import { listarMedicoes } from "@/servicos/medicoes";
import { pendenciasDeSuprimentos } from "@/servicos/suprimentos";
import { destinoDoEvento, eventosRecentes } from "@/servicos/obras";
import { FASES, ROTULO_FASE, panoramaDasObras } from "@/servicos/panorama-obras";
import { pode, podeAbrir } from "@/servicos/permissoes";
import { ROTULO_PERFIL } from "@/servicos/rotulos";

export const metadata: Metadata = { title: "Início" };


const FOCO: Record<string, string> = {
  direcao: "Todas as obras.",
  gestor_contrato: "Obras sob sua gestão.",
  engenheiro: "Obras sob sua responsabilidade.",
  fiscal: "Obras que você fiscaliza.",
  administrativo: "Suas obras.",
  financeiro: "Suas obras.",
  campo: "Suas obras.",
  contratada: "Obras dos seus contratos.",
};

export default async function Inicio() {
  const u = await exigirUsuario();
  const ator = comoAtor(u);
  const tramitaMedicao = pode(ator, "medicao.atestar") || pode(ator, "medicao.aprovar") || pode(ator, "pagamento.registrar");
  const [pan, eventos, deCampo, sup, eq, docs, medicoes, contratos] = await Promise.all([
    panoramaDasObras(ator), eventosRecentes(ator, 7), pendenciasDeCampo(ator), pendenciasDeSuprimentos(ator), pendenciasDeEquipes(ator), pendenciasDeDocumentos(ator),
    tramitaMedicao ? listarMedicoes(ator) : Promise.resolve([]),
    pode(ator, "contrato.ver") ? listarContratos(ator) : Promise.resolve(null),
  ]);
  const pendencias = [...deCampo];
  const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;
  // Medições que dependem deste perfil para andar: atesto do fiscal, aprovação do gestor, pagamento.
  const paraAtestar = pode(ator, "medicao.atestar") ? medicoes.filter((m) => m.situacao === "rascunho" && Number(m.bruto) > 0).length : 0;
  const paraAprovar = pode(ator, "medicao.aprovar") ? medicoes.filter((m) => m.situacao === "atestada").length : 0;
  const aPagar = pode(ator, "pagamento.registrar") ? medicoes.filter((m) => m.situacaoPagamento === "a_pagar" || m.situacaoPagamento === "parcial").length : 0;
  if (paraAtestar) pendencias.unshift({ texto: `${n(paraAtestar, "medição aguarda", "medições aguardam")} o seu atesto`, href: "/medicoes?situacao=rascunho", grave: false });
  if (paraAprovar) pendencias.unshift({ texto: `${n(paraAprovar, "medição aguarda", "medições aguardam")} a sua aprovação`, href: "/medicoes?situacao=atestada", grave: false });
  if (aPagar) pendencias.unshift({ texto: `${n(aPagar, "medição aprovada aguarda", "medições aprovadas aguardam")} pagamento`, href: "/medicoes?situacao=a_pagar", grave: false });
  if (sup) {
    if (sup.aguardando && sup.podeAprovar) pendencias.push({ texto: `${n(sup.aguardando, "requisição aguarda", "requisições aguardam")} aprovação`, href: "/suprimentos", grave: false });
    if (sup.atrasados) pendencias.push({ texto: `${n(sup.atrasados, "pedido com entrega atrasada", "pedidos com entrega atrasada")}`, href: "/suprimentos", grave: true });
    if (sup.abaixoMinimo) pendencias.push({ texto: `${n(sup.abaixoMinimo, "material abaixo", "materiais abaixo")} do estoque mínimo`, href: "/suprimentos", grave: false });
  }
  if (eq) {
    if (eq.pendentes) pendencias.push({ texto: `${n(eq.pendentes, "pessoa com ASO ou treinamento vencido", "pessoas com ASO ou treinamento vencido")}`, href: "/equipes", grave: true });
    if (eq.vencendo) pendencias.push({ texto: `${n(eq.vencendo, "habilitação vence", "habilitações vencem")} em 30 dias`, href: "/equipes", grave: false });
    if (eq.indisponiveis) pendencias.push({ texto: `${n(eq.indisponiveis, "equipamento com manutenção vencida", "equipamentos com manutenção vencida")}`, href: "/equipes", grave: true });
    if (eq.documentosVencidos) pendencias.push({ texto: `${n(eq.documentosVencidos, "certidão de empresa vencida", "certidões de empresas vencidas")}`, href: "/equipes", grave: true });
  }
  if (docs) {
    if (docs.pendentes) pendencias.push({ texto: `${n(docs.pendentes, "documento obrigatório faltando", "documentos obrigatórios faltando")} em obras em execução`, href: "/documentos", grave: true });
    if (docs.vencidos) pendencias.push({ texto: `${n(docs.vencidos, "documento vencido", "documentos vencidos")}`, href: "/documentos", grave: true });
    if (docs.vencendo) pendencias.push({ texto: `${n(docs.vencendo, "documento vence", "documentos vencem")} em 30 dias`, href: "/documentos", grave: false });
  }
  const agora = new Date();
  const h = horaLocal(agora);
  const saudacao = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const obras = pan.obras;
  const contagem = pan.contagem;
  const emExecucao = contagem.execucao;
  const paralisadas = contagem.paralisada;
  const emOrcamento = contagem.sem_orcamento + contagem.elaboracao;
  const maior = Math.max(1, ...FASES.map((f) => contagem[f]));
  // Primeiro o que pede ação: prazo vencido, depois as fases mais adiantadas do caminho.
  const fila = obras.filter((o) => o.proximo || o.aguardando).sort((x, y) => Number(!!y.proximo) - Number(!!x.proximo) || Number(y.atrasada) - Number(x.atrasada)).slice(0, 6);
  const todas = pode(ator, "obra.ver_todas");

  const atalhos = [
    pode(ator, "obra.criar") && { href: "/obras/nova", icone: Plus, titulo: "Nova obra", sub: "Cadastrar" },
    { href: "/obras", icone: Building2, titulo: todas ? "Todas as obras" : "Minhas obras", sub: `${obras.length} ${obras.length === 1 ? "obra" : "obras"}` },
    pode(ator, "orcamento.ver") && { href: "/orcamentos", icone: Calculator, titulo: "Orçamentos", sub: `${emOrcamento} ${emOrcamento === 1 ? "obra em orçamento" : "obras em orçamento"}` },
    pode(ator, "usuario.gerenciar") && { href: "/administracao/usuarios", icone: UserPlus, titulo: "Usuários", sub: "Acessos" },
    pode(ator, "auditoria.ver") && { href: "/administracao/auditoria", icone: History, titulo: "Auditoria", sub: "Histórico de alterações" },
  ].filter(Boolean) as { href: string; icone: typeof Plus; titulo: string; sub: string }[];

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">
            <span>{dataExtenso(agora)}</span>
            <span className="etiqueta et-azul">{ROTULO_PERFIL[u.perfil]}</span>
          </div>
          <h1 className="titulo">
            {saudacao}, <em>{u.nome.split(" ")[0]}</em>
          </h1>
          <p className="subtitulo">
            {FOCO[u.perfil]} <b>{emExecucao}</b> em execução{paralisadas > 0 && <> e <b>{paralisadas}</b> paralisada{paralisadas > 1 ? "s" : ""}</>}.
          </p>
        </div>
      </div>

      {contratos && (
        <section className="cartao" aria-labelledby="inicio-contratos">
          <div className="cabecalho">
            <h2 id="inicio-contratos" className="cartao-titulo">Contratos</h2>
            <Link href="/contratos" className="botao botao-neutro">Abrir gestão de contratos <ArrowRight /></Link>
          </div>
          {contratos.length === 0 ? <p className="cartao-sub">Nenhum contrato disponível para o seu perfil.</p> : (
            <>
              <p className="cartao-sub">O saldo a executar está em preços contratuais. A coluna Pago soma os pagamentos registrados.</p>
              <div className="tabela-caixa" tabIndex={0} role="region" aria-label="Resumo dos contratos">
                <table className="tabela">
                  <thead><tr><th scope="col">Contrato e empresa</th><th scope="col">Situação</th><th scope="col" className="dir">Valor atualizado</th><th scope="col" className="dir">Pago</th><th scope="col" className="dir">Saldo a executar</th><th scope="col">Fim previsto</th><th scope="col">Vigência até</th><th scope="col">Pendências</th></tr></thead>
                  <tbody>{contratos.map((k) => {
                    const vigencia = k.situacao === "vigente" ? k.diasParaVencer : null;
                    const avisos = [
                      vigencia != null && vigencia < 0 ? "Vigência vencida" : vigencia != null && vigencia <= 30 ? "Vence em até 30 dias" : "",
                      k.medicoesAbertas ? n(k.medicoesAbertas, "medição em aberto", "medições em aberto") : "",
                      k.aditivosAbertos ? n(k.aditivosAbertos, "aditivo em aberto", "aditivos em aberto") : "",
                    ].filter(Boolean);
                    return <tr key={k.id}>
                      <th scope="row"><Link href={`/contratos/${k.id}`}>{rotuloContrato(k)}</Link><br /><span className="fraco">{k.empresaNome ?? "Equipe própria"}</span>{k.dataAssinatura && <><br /><small>Assinado em {dataCurta(k.dataAssinatura)}</small></>}</th>
                      <td><EtiquetaContrato situacao={k.situacao} /></td>
                      <td className="dir num">{moeda(k.valorAtual)}</td><td className="dir num">{moeda(k.pago)}</td><td className="dir num">{moeda(k.saldo)}</td>
                      <td className="num">{dataCurta(fimDaExecucao(k))}</td>
                      <td className="num">{dataCurta(k.vigenciaFim)}</td>
                      <td>{avisos.length ? avisos.join(" · ") : "—"}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      <div className="atalhos">
        {atalhos.map((a, i) => (
          <Link key={a.href} href={a.href} className="atalho surgir" style={{ "--i": i } as React.CSSProperties}>
            <span className="atalho-icone"><a.icone /></span>
            <span className="atalho-texto"><b>{a.titulo}</b><span>{a.sub}</span></span>
          </Link>
        ))}
      </div>

      {pendencias.length > 0 && (
        <section className="cartao surgir pendencias-campo" style={{ marginBottom: 16 }}>
          <h2 className="cartao-titulo">Pendências</h2>
          <ul>
            {pendencias.map((p) => <li key={p.texto}><Link href={p.href} className={p.grave ? "pendencia-grave" : ""}>{p.texto}</Link></li>)}
          </ul>
        </section>
      )}

      <div className="grade duas-colunas" style={{ gridTemplateColumns: "minmax(0, 1.7fr) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="grade" style={{ alignContent: "start", gap: 16 }}>
        <section className="cartao surgir" style={{ "--i": 2 } as React.CSSProperties}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <p className="cartao-sub" style={{ display: "flex", alignItems: "center", gap: 7 }}><ListChecks size={14} /> Obras por fase</p>
              <div className="numero-grande" style={{ marginTop: 8 }}><Contador valor={obras.length} /></div>
              <p className="cartao-sub">{todas ? "obras" : "suas obras"}</p>
            </div>
            <dl className="inicio-valores">
              {pan.verOrcamento && <div><dt>Orçado</dt><dd className="num">{moeda(pan.totais.orcado)}</dd></div>}
              <div><dt>Contratado</dt><dd className="num">{moeda(pan.totais.contratado)}</dd></div>
              <div><dt>Medido</dt><dd className="num">{moeda(pan.totais.medido)}</dd></div>
            </dl>
          </div>
          <ul className="fases-barras" aria-label="Obras por fase">
            {FASES.filter((f) => contagem[f] > 0 || ["elaboracao", "cotacao", "aprovado", "execucao"].includes(f)).map((f) => (
              <li key={f}>
                <Link href={`/obras?fase=${f}`} className={`fase-${f}`} title={`Ver obras: ${ROTULO_FASE[f]}`}>
                  <span className="fases-nome">{ROTULO_FASE[f]}</span>
                  <span className="fases-trilho"><span style={{ width: `${(contagem[f] / maior) * 100}%` }} /></span>
                  <b className="num">{contagem[f]}</b>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      <section className="surgir" style={{ "--i": 4 } as React.CSSProperties}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "0 4px 10px" }}>
          <h2 className="cartao-titulo">Próximo passo de cada obra</h2>
          <Link href="/obras" className="botao botao-texto">Ver todas</Link>
        </div>
        {obras.length === 0 ? (
          <div className="cartao vazio">
            <b>Nenhuma obra</b>
            {pode(ator, "obra.criar") && <Link href="/obras/nova" className="botao botao-primario"><Plus /> Cadastrar a primeira obra</Link>}
          </div>
        ) : fila.length === 0 ? (
          <div className="cartao vazio"><b>Nada pendente</b><span>Todas as obras estão concluídas ou sem próximo passo.</span></div>
        ) : (
          <ul className="cartao fila-obras">
            {fila.map((o) => (
              <li key={o.id}>
                <Link href={`/obras/${o.id}`} className="fila-nome">
                  <b>{o.nome}</b>
                  <small><span className="num">{o.codigo}</span> · {o.detalhe}{o.dataFimPrevista ? ` · término ${dataCurta(o.dataFimPrevista)}` : ""}{o.atrasada ? " · prazo vencido" : ""}</small>
                </Link>
                <span className={`fase-etiqueta fase-${o.fase}`}>{ROTULO_FASE[o.fase]}</span>
                {o.proximo
                  ? <Link href={o.proximo.href} className="botao botao-neutro botao-pequeno">{o.proximo.rotulo} <ArrowRight /></Link>
                  : <span className="fila-aguardando">{o.aguardando}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
        </div>

        <section className="cartao-escuro surgir" style={{ "--i": 3 } as React.CSSProperties}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <span className="etiqueta pulso" style={{ color: "#63d79a", background: "rgba(99,215,154,0.12)" }}>Atividade recente</span>
            <Users size={16} style={{ opacity: 0.5 }} />
          </div>
          {eventos.length === 0 ? (
            <p style={{ fontSize: 13.5, color: "rgba(232,243,245,0.6)", margin: "14px 4px" }}>
              Nenhuma atividade.
            </p>
          ) : (
            <div style={{ margin: "0 -8px" }}>
              {eventos.slice(0, 6).map((e) => (
                <Link key={e.id} href={podeAbrir(ator, destinoDoEvento(e, e.obraId)) ? destinoDoEvento(e, e.obraId) : `/obras/${e.obraId}/linha-do-tempo`} className="atividade">
                  <span className="atividade-icone"><History /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13.5, fontWeight: 600 }}>{e.obraNome}</span>
                    <span style={{ display: "block", fontSize: 12.5, color: "rgba(232,243,245,0.62)" }}>{e.resumo}</span>
                    <span style={{ display: "block", fontSize: 11.5, color: "rgba(232,243,245,0.4)", marginTop: 2 }}>
                      {haQuantoTempo(new Date(e.quando), agora)}{e.autor ? ` · ${e.autor}` : ""}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

    </>
  );
}
