import type { Metadata } from "next";
import { ArrowRight, Check, ChevronRight, FileText, History, List, Paperclip, CalendarDays } from "lucide-react";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { EtiquetaMedicao, EtiquetaPagamento } from "@/componentes/Etiquetas";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { PainelAtalho, PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { endereco } from "@/componentes/lista-painel/url";
import { dataCurta, dataHora, diaLocal, moeda, juntar } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { fotosDaMedicao } from "@/servicos/campo";
import { listarContratos, rotuloContrato } from "@/servicos/contratos";
import { obterMedicao, panoramaMedicoes, ROTULO_TRAMITE, rotuloMedicao, type MedicaoCompleta, type ResumoMedicao } from "@/servicos/medicoes";
import { rotuloMesCurto } from "@/servicos/pagamentos";
import type { Ator } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { FiltrosMedicoes, MaisOpcoes, NovaMedicao, SelecaoAgrupada } from "./Controles";

export const metadata: Metadata = { title: "Medições" };

type Busca = { situacao?: string; contrato?: string; de?: string; competencia?: string; pagamento?: string; medicao?: string };

const FILTROS = [
  { chave: "", rotulo: "Todas" },
  { chave: "rascunho", rotulo: "Em elaboração" },
  { chave: "atestada", rotulo: "Para aprovar" },
  { chave: "aprovada", rotulo: "Aprovadas" },
] as const;

const mesDaMedicao = (m: { periodoFim: string }) => {
  const r = rotuloMesCurto(m.periodoFim.slice(0, 7));
  return r.charAt(0).toUpperCase() + r.slice(1);
};
const tituloMedicao = (m: ResumoMedicao | MedicaoCompleta) => `${rotuloMedicao(m)} · ${mesDaMedicao(m)}`;

/** A ação de cada linha: o próximo passo de quem está logado ou, sem passo, o caminho natural. */
function acaoDaLinha(a: Ator, m: ResumoMedicao): { rotulo: string; href: string; primaria: boolean } {
  const ver = { rotulo: "Ver medição", href: `/medicoes/${m.id}`, primaria: false };
  if (m.situacao === "rascunho") {
    if (pode(a, "medicao.elaborar")) return { rotulo: "Continuar registro", href: `/medicoes/${m.id}#boletim`, primaria: true };
    if (pode(a, "medicao.atestar")) return { rotulo: "Atestar medição", href: `/medicoes/${m.id}#tramitacao`, primaria: true };
    return ver;
  }
  if (m.situacao === "atestada") return pode(a, "medicao.aprovar") ? { rotulo: "Conferir medição", href: `/medicoes/${m.id}#tramitacao`, primaria: true } : ver;
  if (m.situacao === "aprovada" && m.regime !== "direta") {
    return { rotulo: "Ver pagamentos", href: `/pagamentos?medicao=${m.id}`, primaria: false };
  }
  return ver;
}

function Processo({ m }: { m: MedicaoCompleta }) {
  if (m.situacao === "cancelada") return <p className="pl-texto">Medição cancelada.</p>;
  const etapas = [
    { nome: "Elaboração", feito: m.situacao !== "rascunho", nota: m.situacao === "rascunho" ? (m.criadoPorNome ?? "Em elaboração") : dataCurta(diaLocal(m.criadoEm)) },
    { nome: "Atesto", feito: !!m.atestadaEm, nota: m.atestadaEm ? dataCurta(diaLocal(m.atestadaEm)) : `Fiscal ${m.fiscalNome ?? "a designar"}` },
    { nome: "Aprovação", feito: !!m.aprovadaEm, nota: m.aprovadaEm ? dataCurta(diaLocal(m.aprovadaEm)) : `Gestor ${m.gestorNome ?? "a designar"}` },
  ];
  // Em elaboração, o passo atual é a própria elaboração (o atesto vem quando o boletim fica pronto).
  const atual = m.situacao === "rascunho" ? 0 : etapas.findIndex((e) => !e.feito);
  return (
    <ol className="pl-processo" aria-label="Processo da medição">
      {etapas.map((e, i) => {
        const estado = i === atual ? "atual" : e.feito ? "feito" : "";
        return (
          <li key={e.nome} className={estado} aria-current={i === atual ? "step" : undefined}>
            <span className="pl-processo-marca">{i === atual ? <FileText /> : <Check />}</span>
            <b>{e.nome}</b>
            <small>{e.nota}</small>
          </li>
        );
      })}
    </ol>
  );
}

function PainelMedicao({ m, fotos }: { m: MedicaoCompleta; fotos: number }) {
  const itens = m.linhas.filter((l) => Number(l.nesta) !== 0).length;
  const anexos = fotos + m.notas.length;
  const historico = [
    ...m.tramites.map((t) => ({ quando: new Date(t.em), texto: ROTULO_TRAMITE[t.acao] ?? t.acao, detalhe: [t.por, t.observacao].filter(Boolean).join(" · ") })),
    ...m.notas.map((x) => ({ quando: new Date(`${x.data}T12:00:00`), texto: `Nota fiscal ${x.numero}`, detalhe: moeda(x.valor) })),
    ...m.pagamentos.map((p) => ({ quando: new Date(`${p.data}T12:00:00`), texto: `Pagamento de ${moeda(p.valor)}`, detalhe: [p.empenho ? `empenho ${p.empenho}` : "", p.por ?? ""].filter(Boolean).join(" · ") })),
  ].sort((x, y) => y.quando.getTime() - x.quando.getTime());
  return (
    <>
      <PainelTopo titulo={tituloMedicao(m)} />
      <div className="pl-dados">
        <PainelDado icone={FileText} valor={rotuloContrato({ numero: m.contratoNumero, regime: m.regime })} sub={m.obraNome ?? "Sem obra"} />
        <PainelDado icone={CalendarDays} rotulo="Período da medição" valor={<span className="num">{dataCurta(m.periodoInicio)} a {dataCurta(m.periodoFim)}</span>} />
      </div>
      <h3 className="pl-secao">Processo da medição</h3>
      <Processo m={m} />
      <nav className="pl-atalhos" aria-label="Detalhes da medição">
        <PainelAtalho icone={List} rotulo="Itens medidos" href={`/medicoes/${m.id}#boletim`} extra={itens} />
        <PainelAtalho icone={Paperclip} rotulo="Anexos" href={`/medicoes/${m.id}${fotos ? "#fotos-da-medicao" : m.notas.length ? "#pagamento" : ""}`} extra={anexos} />
        <details className="pl-historico">
          <summary className="pl-atalho"><History aria-hidden="true" /><span>Histórico</span><small className="num">{historico.length}</small><ChevronRight aria-hidden="true" className="pl-seta" /></summary>
          {historico.length === 0 ? <p className="pl-texto">Nenhum registro ainda.</p> : (
            <ul>{historico.map((h, i) => <li key={i}><b>{h.texto}</b><small>{dataHora(h.quando).slice(0, 10)}{h.detalhe ? ` · ${h.detalhe}` : ""}</small></li>)}</ul>
          )}
        </details>
      </nav>
      <Link href={`/medicoes/${m.id}`} className="botao botao-neutro pl-principal">Abrir medição <ArrowRight /></Link>
    </>
  );
}

export default async function Medicoes({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const situacao = q.situacao ?? "";
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "medicao.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa medições</b></div>;
  const [p, contratos] = await Promise.all([panoramaMedicoes(ator), pode(ator, "contrato.ver") ? listarContratos(ator) : Promise.resolve([])]);

  // Filtros de recorte (contrato, obra ou contratada, competência e pagamento) antes das abas de situação.
  const [tipoDe, idDe] = (q.de ?? "").split(":");
  const recortada = p.lista.filter((m) =>
    (!q.contrato || m.contratoId === q.contrato)
    && (!idDe || (tipoDe === "obra" ? m.obraId === idDe : tipoDe === "empresa" ? m.empresaId === idDe : true))
    && (!q.competencia || m.periodoFim.slice(0, 7) === q.competencia)
    && (!q.pagamento || (q.pagamento === "a_pagar" ? m.situacaoPagamento === "a_pagar" || m.situacaoPagamento === "parcial" : m.situacaoPagamento === "paga")));
  const filtro = (chave: string) => (m: ResumoMedicao) =>
    !chave ? true : chave === "a_pagar" ? m.situacaoPagamento === "a_pagar" || m.situacaoPagamento === "parcial" : m.situacao === chave;
  const lista = recortada.filter(filtro(situacao));
  const abas = situacao === "a_pagar" ? [...FILTROS, { chave: "a_pagar", rotulo: "A pagar" }] : FILTROS;

  const opcoesContrato = [...new Map(p.lista.map((m) => [m.contratoId, rotuloContrato({ numero: m.contratoNumero, regime: m.regime })])).entries()];
  const obras = [...new Map(p.lista.filter((m) => m.obraId).map((m) => [m.obraId, m.obraNome])).entries()];
  const empresas = [...new Map(p.lista.filter((m) => m.empresaId).map((m) => [m.empresaId!, m.empresaNome ?? ""])).entries()];
  const competencias = [...new Set(p.lista.map((m) => m.periodoFim.slice(0, 7)))].sort().reverse();
  const variosContratos = new Set(lista.map((m) => m.contratoId)).size > 1;

  const atuais = { situacao: situacao || undefined, contrato: q.contrato, de: q.de, competencia: q.competencia, pagamento: q.pagamento, medicao: q.medicao };
  const fechar = endereco("/medicoes", atuais, { medicao: null });

  let painel: React.ReactNode = null;
  if (q.medicao && p.lista.some((m) => m.id === q.medicao)) {
    const [m, fotos] = await Promise.all([obterMedicao(ator, q.medicao), fotosDaMedicao(ator, q.medicao)]);
    painel = <PainelMedicao m={m} fotos={fotos.length} />;
  }

  // Nova medição: sobre um contrato vigente, na página de medições da obra.
  const vigentes = contratos.filter((k) => k.situacao === "vigente" && (!q.contrato || k.id === q.contrato));
  const novas = vigentes.map((k) => ({ href: k.obraId ? `/obras/${k.obraId}/medicoes` : `/contratos/${k.id}?aba=medicoes`, rotulo: rotuloContrato(k), sub: `${k.obraCodigo ?? "Sem obra"} · ${k.empresaNome ?? "Equipe própria"}` }));

  return (
    <ListaComPainel painel={painel} fechar={fechar} rotulo="Resumo da medição">
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Contratar e medir</div>
          <h1 className="titulo">Medições</h1>
        </div>
        <div className="barra-acoes">
          {pode(ator, "medicao.elaborar") && novas.length > 0 && <NovaMedicao opcoes={novas} />}
          <MaisOpcoes opcoes={[
            { rotulo: "Pagamentos", href: "/pagamentos" },
            ...(pode(ator, "contrato.ver") ? [{ rotulo: "Contratos", href: "/contratos" }] : []),
            ...(q.medicao && painel ? [{ rotulo: "Boletim da medição selecionada", href: `/medicoes/${q.medicao}/boletim` }] : []),
          ]} />
        </div>
      </div>

      <div className="lp-filtros">
        <div className="campo">
          <label htmlFor="md-contrato">Contrato</label>
          <SelecaoQueNavega id="md-contrato" parametro="contrato" valor={q.contrato ?? ""} className="entrada-texto"
            opcoes={[{ valor: "", rotulo: "Todos os contratos" }, ...opcoesContrato.map(([valor, rotulo]) => ({ valor, rotulo }))]} />
        </div>
        <div className="campo lp-filtro-largo">
          <label htmlFor="md-de">Obra / Contratada</label>
          <SelecaoAgrupada id="md-de" parametro="de" valor={q.de ?? ""} vazio="Todas" grupos={[
            { rotulo: "Obras", opcoes: obras.map(([id, nome]) => ({ valor: `obra:${id}`, rotulo: nome })) },
            { rotulo: "Contratadas", opcoes: empresas.map(([id, nome]) => ({ valor: `empresa:${id}`, rotulo: nome })) },
          ]} />
        </div>
        <FiltrosMedicoes competencias={competencias.map((c) => ({ valor: c, rotulo: rotuloMesCurto(c) }))} competencia={q.competencia ?? ""} pagamento={q.pagamento ?? ""} />
      </div>

      <div className="chips" style={{ marginBottom: 14 }} aria-label="Filtrar medições">
        {abas.map((f) => (
          <Link key={f.chave} href={endereco("/medicoes", atuais, { situacao: f.chave || null, medicao: null })} className={`chip ${situacao === f.chave ? "chip-ativo" : ""}`}>{f.rotulo} <small className="num">{recortada.filter(filtro(f.chave)).length}</small></Link>
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="cartao vazio"><b>Nenhuma medição</b>{p.lista.length === 0 && "A medição é aberta na obra, sobre o contrato assinado."}</div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela lp-tabela">
            <thead><tr><th>Medição</th><th className="lp-opcional">Período</th><th>Situação</th><th className="dir" title="Serviços medidos no período, a preços do contrato.">Medido ⓘ</th><th>Ação</th></tr></thead>
            <tbody>
              {lista.map((m) => {
                const acao = acaoDaLinha(ator, m);
                const href = endereco("/medicoes", atuais, { medicao: m.id });
                return (
                  <Selecionavel key={m.id} href={href} selecionado={q.medicao === m.id} className={m.situacao === "cancelada" ? "linha-apagada" : undefined}>
                    <td><Link href={href} className="forte sem-quebra">{tituloMedicao(m)}</Link>
                      {variosContratos && <><br /><span className="fraco num">{juntar(rotuloContrato({ numero: m.contratoNumero, regime: m.regime }), m.obraCodigo)}</span></>}</td>
                    <td className="num lp-opcional"><span className="sem-quebra">{dataCurta(m.periodoInicio)} a</span><br />{dataCurta(m.periodoFim)}</td>
                    <td><span className="lp-etiquetas"><EtiquetaMedicao situacao={m.situacao} />{m.situacaoPagamento && <EtiquetaPagamento situacao={m.situacaoPagamento} />}</span></td>
                    <td className="dir num forte">{moeda(m.bruto)}</td>
                    <td><Link href={acao.href} className={`botao botao-pequeno lp-acao ${acao.primaria ? "botao-primario" : "botao-neutro"}`}>{acao.rotulo} <ChevronRight /></Link></td>
                  </Selecionavel>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ marginTop: 18 }}><ComoFunciona area="medicoes" /></div>
    </ListaComPainel>
  );
}
