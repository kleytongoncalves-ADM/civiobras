import Link from "@/componentes/Ligacao";
import { ArrowRight, CircleAlert, ClipboardCheck, Download, Eye, FileSpreadsheet, Send } from "lucide-react";
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { mesAno, moeda, percentual, resumir } from "@/lib/formato";
import { listarSolicitacoes } from "@/servicos/cotacoes";
import { rotuloOrcamento, type OrcamentoCompleto } from "@/servicos/orcamentos";
import type { Ator } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";

type Acao = { href: string; rotulo: string; download?: boolean; principal?: boolean };
export type AcoesFinais = { conferir: Acao[]; baixar: Acao[]; continuar: Acao[]; aviso: string | null };

const tres = (n: number) => String(n).padStart(3, "0");

/**
 * Ações finais do orçamento, montadas uma vez por requisição e usadas no quadro lateral e no rodapé.
 * Ordem fixa: conferir, baixar e continuar. O "continuar" depende da situação e das permissões.
 */
export async function acoesFinais(a: Ator, o: OrcamentoCompleto): Promise<AcoesFinais> {
  const base = `/orcamentos/${o.id}`;
  const conferir: Acao[] = [
    { href: `${base}/planilhas`, rotulo: "Ver resumo do orçamento" },
    { href: `${base}/prazo`, rotulo: "Ver cronograma estimado" },
    { href: `${base}/cronograma`, rotulo: "Simular previsão mensal" },
  ];
  const baixar: Acao[] = [
    { href: `${base}/planilhas/excel?tipo=sintetica`, rotulo: "Planilha sintética", download: true },
    { href: `${base}/planilhas/excel?tipo=analitica`, rotulo: "Planilha analítica", download: true },
    { href: `${base}/prazo/excel`, rotulo: "Baixar cronograma estimado", download: true },
  ];
  const continuar: Acao[] = [];
  if (!o.obraId) {
    if (pode(a, "orcamento.editar")) continuar.push({ href: `${base}/dados`, rotulo: "Vincular a uma obra", principal: true });
    return { conferir, baixar, continuar, aviso: "Vincule uma obra para seguir para aprovação, cotação de fornecedores e contratação." };
  }
  let aviso: string | null = null;
  if (o.situacao === "rascunho") {
    if (pode(a, "orcamento.aprovar")) continuar.push({ href: `${base}/nota`, rotulo: o.pendencias.length ? "Ver o que falta para aprovar" : "Aprovar e emitir a nota", principal: true });
    else aviso = "Aguardando aprovação da engenharia. A cotação e a contratação ficam disponíveis depois.";
  }
  if (o.situacao === "rascunho" || o.situacao === "aprovado") {
    const cotacoes = pode(a, "cotacao.ver") ? await listarSolicitacoes(a, { orcamentoId: o.id }).catch(() => []) : [];
    const aberta = cotacoes.find((c) => c.situacao === "rascunho" || c.situacao === "aberta") ?? cotacoes[0];
    if (aberta) continuar.push({ href: `/cotacoes/${aberta.id}`, rotulo: aberta.situacao === "rascunho" ? "Continuar cotação em rascunho" : `Abrir cotação ${tres(aberta.numero)}` });
    else if (pode(a, "cotacao.solicitar")) continuar.push({ href: `${base}/cotacoes/nova`, rotulo: "Iniciar cotação" });
  }
  if (o.situacao === "aprovado") {
    if (o.contratos.length > 1) continuar.push({ href: `/obras/${o.obraId}/contrato`, rotulo: `Ver os ${o.contratos.length} contratos`, principal: true });
    else if (o.contrato) continuar.push({ href: `/contratos/${o.contrato.id}`, rotulo: `Abrir contrato ${o.contrato.numero}`, principal: true });
    else if (pode(a, "cotacao.ver")) continuar.push({ href: `${base}/contratacao`, rotulo: "Seguir para a contratação", principal: true });
  }
  if (!continuar.length && !aviso) aviso = o.situacao === "substituido" ? "Esta versão foi substituída. Abra a versão vigente em Versões." : "Sem ação pendente para o seu perfil.";
  return { conferir, baixar, continuar, aviso };
}

/** Itens que impedem a aprovação, com acesso direto ao item ou à parte do orçamento. */
export function itensARevisar(o: OrcamentoCompleto) {
  const base = `/orcamentos/${o.id}`;
  const lista: { href: string; texto: string }[] = [];
  for (const e of o.etapas) for (const i of e.itens) {
    const falta = i.semPreco ? "sem preço" : Number(i.quantidade) <= 0 ? "sem quantidade" : !i.unidade?.trim() ? "sem unidade"
      : i.modo === "cotacao" && i.cotacoes.length < 3 ? `${i.cotacoes.length} de 3 cotações` : null;
    if (falta) lista.push({ href: `${base}/itens/${i.id}`, texto: `Item ${i.numero} ${falta}: ${resumir(i.descricao, 48)}` });
  }
  for (const p of o.pendencias) {
    if (p.startsWith("Cronograma")) lista.push({ href: `${base}/cronograma`, texto: p.replace(/\.$/, "") });
    else if (p.startsWith("Responsável")) lista.push({ href: `${base}/dados`, texto: "Responsável técnico não informado" });
    else if (p.startsWith("Nenhum item")) lista.push({ href: `${base}/montar`, texto: "Nenhum serviço lançado" });
  }
  return lista;
}

function Grupo({ titulo, icone, acoes }: { titulo: string; icone: React.ReactNode; acoes: Acao[] }) {
  if (!acoes.length) return null;
  return (
    <div className="acoes-orc-grupo">
      <h3>{icone} {titulo}</h3>
      {acoes.map((x) => x.download
        ? <a key={x.href} href={x.href} className="acoes-orc-link"><FileSpreadsheet /> <span>{x.rotulo}</span> <small>.xlsx</small></a>
        : <Link key={x.href} href={x.href} className={x.principal ? "botao botao-primario" : "acoes-orc-link"}>{x.principal ? null : <ArrowRight />}<span>{x.rotulo}</span>{x.principal ? <ArrowRight /> : null}</Link>)}
    </div>
  );
}

export function GruposAcoes({ acoes }: { acoes: AcoesFinais }) {
  return (
    <>
      <Grupo titulo="Conferir" icone={<Eye />} acoes={acoes.conferir} />
      <Grupo titulo="Baixar" icone={<Download />} acoes={acoes.baixar} />
      <Grupo titulo="Continuar" icone={<Send />} acoes={acoes.continuar} />
      {acoes.aviso && <p className="acoes-orc-aviso">{acoes.aviso}</p>}
    </>
  );
}

/** Números dos contratos do orçamento, cada um com o seu link. */
export function ListaContratos({ contratos }: { contratos: { id: string; numero: string }[] }) {
  return <>{contratos.map((k, i) => <span key={k.id}>{i > 0 && ", "}<Link href={`/contratos/${k.id}`} className="num">{k.numero}</Link></span>)}</>;
}

/** Identificação compacta: fonte, UF, data-base, regime, BDI, total, situação e vínculo com contrato. */
export function IdentificacaoOrcamento({ o }: { o: OrcamentoCompleto }) {
  const fontes = [...new Set(o.bases.filter((b) => b.principal || b.itens > 0).map((b) => ROTULO_FONTE[b.fonte]))].join(" + ") || ROTULO_FONTE[o.fonte];
  return (
    <dl className="acoes-orc-ident">
      <div><dt>Orçamento</dt><dd className="num">{rotuloOrcamento(o)}</dd></div>
      <div><dt>Situação</dt><dd><EtiquetaOrcamento situacao={o.situacao} /></dd></div>
      <div><dt>Fonte de preços</dt><dd>{fontes} · {o.uf}</dd></div>
      <div><dt>Data-base</dt><dd className="num">{mesAno(o.mes)} · {ROTULO_REGIME[o.regime]}</dd></div>
      <div><dt>BDI</dt><dd className="num">{percentual(o.bdiObraPct)}</dd></div>
      <div><dt>{o.contratos.length > 1 ? "Contratos" : "Contrato"}</dt><dd>{o.contratos.length ? <ListaContratos contratos={o.contratos} /> : "Sem contrato"}</dd></div>
    </dl>
  );
}

/**
 * Barra fixa no topo da tela de resultado, onde a planilha precisa da largura toda: mesmas ações do
 * quadro lateral, em menus, com a ação principal sempre à vista.
 */
export function BarraAcoesOrcamento({ o, acoes }: { o: OrcamentoCompleto; acoes: AcoesFinais }) {
  const principal = acoes.continuar.find((x) => x.principal);
  const menu = (titulo: string, icone: React.ReactNode, lista: Acao[]) => lista.length > 0 && (
    <details className="acoes-orc-menu">
      <summary>{icone} {titulo}</summary>
      <div className="acoes-orc-menu-lista">
        {lista.map((x) => x.download
          ? <a key={x.href} href={x.href} className="acoes-orc-link"><FileSpreadsheet /> <span>{x.rotulo}</span> <small>.xlsx</small></a>
          : <Link key={x.href} href={x.href} className="acoes-orc-link"><ArrowRight /><span>{x.rotulo}</span></Link>)}
      </div>
    </details>
  );
  return (
    <div className="acoes-orc-barra nao-imprimir" role="region" aria-label="Ações do orçamento">
      <span className="acoes-orc-barra-id"><b className="num">{moeda(o.totais.total)}</b> <span className="num">{rotuloOrcamento(o)}</span> <EtiquetaOrcamento situacao={o.situacao} /></span>
      {menu("Conferir", <Eye />, acoes.conferir)}
      {menu("Baixar", <Download />, acoes.baixar)}
      {menu("Continuar", <Send />, acoes.continuar.filter((x) => x !== principal))}
      {principal && <Link href={principal.href} className="botao botao-primario botao-pequeno">{principal.rotulo} <ArrowRight /></Link>}
      {!principal && acoes.aviso && <small className="acoes-orc-barra-aviso">{acoes.aviso}</small>}
    </div>
  );
}

/** Rodapé com as mesmas ações do quadro lateral, para quem chega ao fim da página. */
export function RodapeOrcamento({ o, acoes }: { o: OrcamentoCompleto; acoes: AcoesFinais }) {
  const revisar = itensARevisar(o);
  return (
    <section className="cartao acoes-orc-rodape nao-imprimir" aria-labelledby="acoes-finais-titulo">
      <div className="acoes-orc-rodape-topo">
        <h2 id="acoes-finais-titulo" className="cartao-titulo"><ClipboardCheck /> Próximos passos do orçamento</h2>
        <span className="num"><b>{moeda(o.totais.total)}</b> com BDI · {rotuloOrcamento(o)}</span>
      </div>
      {revisar.length > 0 && o.situacao === "rascunho" && (
        <div className="aviso aviso-info"><CircleAlert /><span><b>Revisar antes de aprovar:</b>
          <ul className="pendencias-lista">{revisar.slice(0, 8).map((r) => <li key={r.href + r.texto}><Link href={r.href}>{r.texto}</Link></li>)}</ul>
          {revisar.length > 8 && <small>e mais {revisar.length - 8}.</small>}
        </span></div>
      )}
      <div className="acoes-orc-colunas"><GruposAcoes acoes={acoes} /></div>
    </section>
  );
}

