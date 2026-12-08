import type { Metadata } from "next";
import Form from "next/form";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { AbasRolagem } from "@/componentes/AbasRolagem";
import { BotaoGaveta } from "@/componentes/BotaoGaveta";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import {
  AlertTriangle, ArrowRight, Box, CalendarDays, Check, ClipboardList, Download, FileSpreadsheet, FileText, Hash, Layers, ListChecks, PackagePlus,
  PaintRoller, Pencil, Plus, Search, Send, ShoppingCart, Truck, UserRound,
} from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, dataHora, moeda, numero, quantidade, unidadeMedida, resumir } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import {
  listaDeCompras, obterPedido, obterRequisicao, painelSuprimentos, ROTULO_MOVIMENTO, ROTULO_PEDIDO, ROTULO_REQUISICAO, saidaDoEstoque,
  type PainelSuprimentos, type SituacaoPedido, type SituacaoRequisicao, type TipoMovimento,
} from "@/servicos/suprimentos";
import { acaoImportarMateriais, acaoMinimo, acaoNovaRequisicao, acaoRequisicaoDaLista, acaoTramiteRequisicao } from "../../../suprimentos/acoes";
import { FormMovimento } from "../../../suprimentos/FormMovimento";
import { EtiquetaPedido, EtiquetaRequisicao } from "../../../suprimentos/Componentes";
import { comFiltros } from "../../../suprimentos/url";
import { CabecalhoObra } from "../CabecalhoObra";
import { carregarObra } from "../carregar";

export const metadata: Metadata = { title: "Suprimentos da obra" };
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somar = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

type Aba = "requisicoes" | "pedidos" | "estoque" | "movimentacoes";
const ABAS: { aba: Aba; rotulo: string }[] = [
  { aba: "requisicoes", rotulo: "Requisições" },
  { aba: "pedidos", rotulo: "Pedidos de compra" },
  { aba: "estoque", rotulo: "Estoque e consumo" },
  { aba: "movimentacoes", rotulo: "Movimentações" },
];
type Busca = Record<string, string | undefined>;

export default async function SuprimentosDaObra({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Busca> }) {
  const { id } = await params;
  const q = await searchParams;
  const aba: Aba = ABAS.some((x) => x.aba === q.aba) ? (q.aba as Aba) : "requisicoes";
  const { ator, obra } = await carregarObra(id);
  const cab = <CabecalhoObra obra={obra} aba="suprimentos" podeEditar={pode(ator, "obra.editar")} />;
  if (!pode(ator, "suprimentos.ver")) return <>{cab}<div className="cartao vazio"><b>Seu perfil não acessa os suprimentos</b></div></>;
  // Movimentações precisa do histórico inteiro para o saldo após cada lançamento.
  const p = await painelSuprimentos(ator, id, aba === "movimentacoes");
  const caminho = `/obras/${id}/suprimentos`;
  const atuais: Busca = { aba: aba === "requisicoes" ? undefined : aba, busca: q.busca, situacao: q.situacao, fornecedor: q.fornecedor, tipo: q.tipo, material: q.material, servico: q.servico, de: q.de, ate: q.ate };
  const url = (m: Record<string, string | null | undefined>) => comFiltros(caminho, atuais, m);
  const fechar = url({ sel: null });

  const conteudo = aba === "requisicoes" ? await AbaRequisicoes({ p, id, q, url })
    : aba === "pedidos" ? await AbaPedidos({ p, q, url })
    : aba === "estoque" ? AbaEstoque({ p, id, url })
    : AbaMovimentacoes({ p, id, q, caminho });

  return (
    <>
      {cab}
      <ListaComPainel painel={conteudo.painel} fechar={fechar} rotulo="Detalhes">
        <div className="sup-cabecalho">
          <h2 className="sup-titulo"><ShoppingCart aria-hidden="true" /> Suprimentos</h2>
          {conteudo.acoes && <div className="barra-acoes">{conteudo.acoes}</div>}
        </div>
        <AbasRolagem rotulo="Etapas de suprimentos">
          {ABAS.map((x) => (
            <Link key={x.aba} href={comFiltros(caminho, {}, { aba: x.aba === "requisicoes" ? null : x.aba })} scroll={false}
              className={`aba ${aba === x.aba ? "aba-ativa" : ""}`} aria-current={aba === x.aba ? "page" : undefined}>{x.rotulo}</Link>
          ))}
        </AbasRolagem>
        {conteudo.corpo}
      </ListaComPainel>
      <ComoFunciona area="suprimentos" />
    </>
  );
}

type Conteudo = { corpo: React.ReactNode; painel: React.ReactNode | null; acoes?: React.ReactNode };

// ---------------------------------------------------------------------------
// Requisições
// ---------------------------------------------------------------------------
async function AbaRequisicoes({ p, id, q, url }: { p: PainelSuprimentos; id: string; q: Busca; url: (m: Record<string, string | null | undefined>) => string }): Promise<Conteudo> {
  const lista = p.podeRequisitar ? listaDeCompras(p.estoque) : [];
  const b = (q.busca ?? "").trim().toLowerCase();
  const reqs = p.requisicoes.filter((r) => (!q.situacao || r.situacao === q.situacao)
    && (!b || String(r.numero) === b.replace(/\D/g, "") || (r.criadoPor ?? "").toLowerCase().includes(b)));
  const painel = q.sel === "lista" && p.podeRequisitar ? <PainelListaDeCompras id={id} lista={lista} />
    : q.sel ? await PainelRequisicao({ sel: q.sel, obraId: id }) : null;

  const corpo = (
    <>
      {p.semCatalogo > 0 && p.podeRequisitar && (
        <section className="cartao faixa-acao sup-faixa">
          <Layers aria-hidden="true" className="sup-faixa-icone" />
          <div><b>Materiais do orçamento fora do catálogo</b><p className="cartao-sub">{p.semCatalogo === 1 ? "1 material do orçamento aprovado ainda não está" : `${p.semCatalogo} materiais do orçamento aprovado ainda não estão`} no catálogo. Traga para poder requisitar.</p></div>
          <FormAcao acao={acaoImportarMateriais.bind(null, id)}><BotaoEnviar className="botao botao-neutro" enviando="Incluindo…"><PackagePlus /> Trazer para o catálogo</BotaoEnviar></FormAcao>
        </section>
      )}
      {lista.length > 0 && (
        <section className="cartao faixa-acao sup-faixa">
          <Layers aria-hidden="true" className="sup-faixa-icone" />
          <div><b>Lista de compras do orçamento</b><p className="cartao-sub">{lista.length === 1 ? "1 material do orçamento ainda não foi requisitado." : `${lista.length} materiais do orçamento ainda não foram requisitados.`} Revise a lista e gere a requisição.</p></div>
          <Link href={url({ sel: "lista" })} scroll={false} className="botao botao-neutro"><ListChecks /> Revisar materiais</Link>
        </section>
      )}
      {!p.temOrcamento && <p className="nota-info">A obra não tem orçamento aprovado. Toda requisição pedirá justificativa.</p>}

      <div className="sup-barra">
        {p.podeRequisitar && (
          <BotaoGaveta rotulo={<><Plus /> Nova requisição</>} titulo="Nova requisição" subtitulo="Depois de criar, inclua os materiais e envie para aprovação.">
            <FormAcao acao={acaoNovaRequisicao.bind(null, id)} className="form-gaveta">
              <div className="campo"><label htmlFor="rq-n">Necessário em</label><input id="rq-n" name="necessidade" type="date" min={hoje()} defaultValue={somar(hoje(), 7)} className="entrada-texto" required style={{ maxWidth: 220 }} /></div>
              <div className="campo"><label htmlFor="rq-o">Observação</label><input id="rq-o" name="observacao" className="entrada-texto" placeholder="Frente, etapa ou urgência" /></div>
              <div className="rodape-gaveta"><BotaoEnviar enviando="Criando…"><Plus /> Criar requisição</BotaoEnviar></div>
            </FormAcao>
          </BotaoGaveta>
        )}
        <Form action="" scroll={false} className="sup-filtros">
          {q.aba && <input type="hidden" name="aba" value={q.aba} />}
          <div className="entrada-busca"><Search aria-hidden="true" /><input name="busca" defaultValue={q.busca ?? ""} className="entrada-texto" placeholder="Número ou responsável" aria-label="Buscar requisição" /></div>
          <select name="situacao" defaultValue={q.situacao ?? ""} className="entrada-texto" aria-label="Situação">
            <option value="">Todas as situações</option>
            {(Object.keys(ROTULO_REQUISICAO) as SituacaoRequisicao[]).map((s) => <option key={s} value={s}>{ROTULO_REQUISICAO[s]}</option>)}
          </select>
          <button className="botao botao-neutro">Filtrar</button>
        </Form>
      </div>

      {reqs.length === 0 ? (
        <div className="cartao vazio-guia"><ClipboardList aria-hidden="true" /><b>{p.requisicoes.length ? "Nenhuma requisição com estes filtros" : "Nenhuma requisição"}</b>
          {!p.requisicoes.length && <span>A requisição pede o material ao almoxarifado ou à compra, com a data em que precisa estar na obra.</span>}</div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela tabela-compacta tabela-selecao">
            <thead><tr><th>Requisição</th><th>Responsável</th><th className="dir">Itens</th><th>Situação</th><th>Necessário em</th></tr></thead>
            <tbody>{reqs.map((r) => (
              <Selecionavel key={r.id} como="tr" href={url({ sel: r.id })} selecionado={q.sel === r.id} className={r.atrasada ? "linha-vencida" : undefined}>
                <td><b className="num">Requisição nº {r.numero}</b>{r.pedidos > 0 && <div className="fraco">{plural(r.pedidos, "pedido", "pedidos")}</div>}</td>
                <td>{r.criadoPor ?? "—"}</td>
                <td className="dir num">{r.itens}</td>
                <td><EtiquetaRequisicao situacao={r.situacao} /></td>
                <td className="num sem-quebra">{dataCurta(r.necessidade)}{r.atrasada && <div><span className="etiqueta et-vermelha etiqueta-mini">Atrasada</span></div>}</td>
              </Selecionavel>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
  return { corpo, painel };
}

async function PainelRequisicao({ sel, obraId }: { sel: string; obraId: string }) {
  const r = await obterRequisicao(await atorAtual(), sel).catch(() => null);
  if (!r || r.obraId !== obraId) return <PainelTopo titulo="Requisição não encontrada" />;
  const tramite = acaoTramiteRequisicao.bind(null, r.id, r.obraId);
  return (
    <>
      <PainelTopo titulo={`Requisição nº ${r.numero}`} etiqueta={<EtiquetaRequisicao situacao={r.situacao} />} />
      <div className="pl-dados">
        <PainelDado icone={<UserRound />} rotulo="Responsável" valor={r.criadoPor ?? "—"} />
        <PainelDado icone={<CalendarDays />} rotulo="Criada em" valor={dataHora(r.criadoEm)} />
        <PainelDado icone={<Truck />} rotulo="Necessário em" valor={dataCurta(r.necessidade)} />
        {r.decididaPor && <PainelDado icone={<Check />} rotulo={r.situacao === "recusada" ? "Recusada por" : "Aprovada por"} valor={r.decididaPor} />}
        {r.motivo && <PainelDado icone={<FileText />} rotulo="Motivo" valor={r.motivo} />}
        {r.observacao && <PainelDado icone={<FileText />} rotulo="Observação" valor={r.observacao} />}
      </div>
      <h3 className="sup-painel-sub">Itens da requisição ({r.itens.length})</h3>
      {r.itens.length === 0 ? <p className="cartao-sub">Nenhum material incluído.</p> : (
        <div className="tabela-caixa"><table className="tabela tabela-compacta">
          <thead><tr><th>Material</th><th className="dir">Qtd.</th><th>Un.</th></tr></thead>
          <tbody>{r.itens.map((i) => (
            <tr key={i.id}><td>{i.descricao}{i.pedidoNumero && <div className="fraco">Pedido nº {i.pedidoNumero}</div>}</td><td className="dir num">{quantidade(i.quantidade)}</td><td>{unidadeMedida(i.unidade)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {r.pedidos.length > 0 && (
        <>
          <h3 className="sup-painel-sub">Pedidos de compra</h3>
          <ul className="sup-lista-links">{r.pedidos.map((x) => <li key={x.id}><Link href={`/pedidos/${x.id}`}>Pedido nº {x.numero} · {x.fornecedor}</Link> <EtiquetaPedido situacao={x.situacao} /></li>)}</ul>
        </>
      )}
      <div className="pl-rodape">
        {r.podeEditar && <Link href={`/requisicoes/${r.id}`} className="botao botao-neutro"><Pencil /> Continuar edição</Link>}
        {r.podeEditar && r.itens.length > 0 && (
          <FormAcao acao={tramite}><input type="hidden" name="passo" value="enviar" /><BotaoEnviar enviando="Enviando…"><Send /> Enviar para aprovação</BotaoEnviar></FormAcao>
        )}
        {r.podeDecidir && (
          <>
            <FormAcao acao={tramite}><input type="hidden" name="passo" value="aprovar" /><BotaoEnviar enviando="Aprovando…"><Check /> Aprovar</BotaoEnviar></FormAcao>
            <Link href={`/requisicoes/${r.id}#decidir`} className="botao botao-neutro">Recusar</Link>
          </>
        )}
        {r.podeCotar && !r.pedidos.some((x) => x.situacao !== "cancelado") && <Link href={`/requisicoes/${r.id}#cotacoes`} className="botao botao-primario"><ShoppingCart /> Cotar e emitir pedido</Link>}
        {!r.podeEditar && <Link href={`/requisicoes/${r.id}`} className="botao botao-neutro">Abrir requisição <ArrowRight /></Link>}
      </div>
    </>
  );
}

function PainelListaDeCompras({ id, lista }: { id: string; lista: ReturnType<typeof listaDeCompras> }) {
  return (
    <>
      <PainelTopo titulo="Lista de compras do orçamento" />
      {lista.length === 0 ? <p className="cartao-sub">Todos os materiais do orçamento já foram requisitados.</p> : (
        <FormAcao acao={acaoRequisicaoDaLista.bind(null, id)} className="form-gaveta">
          <p className="cartao-sub">Falta = previsto no orçamento menos o já requisitado, inclusive em elaboração. Marque o que entra nesta requisição e ajuste a quantidade.</p>
          <div className="tabela-caixa"><table className="tabela tabela-compacta">
            <thead><tr><th /><th>Material</th><th className="dir">Previsto</th><th className="dir">Falta</th><th className="dir">Pedir</th></tr></thead>
            <tbody>{lista.map((l) => (
              <tr key={l.materialId}>
                <td><input type="checkbox" name="material" value={l.materialId} aria-label={`Incluir ${l.descricao}`} /></td>
                <td>{resumir(l.descricao, 70)}<div className="fraco num">{[l.codigo, unidadeMedida(l.unidade)].filter(Boolean).join(" · ")}</div></td>
                <td className="dir num">{quantidade(l.previsto)}</td>
                <td className="dir num">{quantidade(l.falta)}</td>
                <td className="dir"><input name={`q_${l.materialId}`} defaultValue={String(l.falta).replace(".", ",")} inputMode="decimal" className="entrada-texto num entrada-curta" aria-label={`Quantidade de ${l.descricao}`} /></td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="form-gaveta-dupla">
            <div className="campo"><label htmlFor="lc-n">Necessário em</label><input id="lc-n" name="necessidade" type="date" min={hoje()} defaultValue={somar(hoje(), 7)} className="entrada-texto" required /></div>
            <div className="campo"><label htmlFor="lc-o">Observação</label><input id="lc-o" name="observacao" className="entrada-texto" placeholder="Frente ou etapa" /></div>
          </div>
          <div className="rodape-gaveta"><BotaoEnviar enviando="Criando…"><Plus /> Criar requisição</BotaoEnviar></div>
        </FormAcao>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Pedidos de compra
// ---------------------------------------------------------------------------
async function AbaPedidos({ p, q, url }: { p: PainelSuprimentos; q: Busca; url: (m: Record<string, string | null | undefined>) => string }): Promise<Conteudo> {
  const fornecedores = [...new Set(p.pedidos.map((x) => x.fornecedor))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const pedidos = p.pedidos.filter((x) => (!q.situacao || x.situacao === q.situacao) && (!q.fornecedor || x.fornecedor === q.fornecedor));
  const proximas = p.pedidos.filter((x) => x.situacao === "emitido" || x.situacao === "parcial").sort((a, b) => a.prazoEntrega.localeCompare(b.prazoEntrega)).slice(0, 5);
  // Pedido só nasce de requisição aprovada e cotada: o botão leva a essas requisições.
  const paraComprar = p.requisicoes.filter((r) => r.situacao === "aprovada" && r.pedidos === 0);
  const painel = q.sel === "novo" && p.podeComprar ? <PainelNovoPedido reqs={paraComprar} />
    : q.sel ? await PainelPedido({ sel: q.sel, obraId: p.obra.id }) : null;

  const novo = p.podeComprar && (paraComprar.length > 0
    ? <Link href={url({ sel: "novo" })} scroll={false} className="botao botao-primario"><Plus /> Novo pedido de compra</Link>
    : <span className="botao botao-primario botao-inativo" aria-disabled="true" title="O pedido nasce de uma requisição aprovada. Nenhuma aguarda compra."><Plus /> Novo pedido de compra</span>);

  const corpo = (
    <div className="sup-colunas">
      <div>
        <div className="sup-barra">
          <Form action="" scroll={false} className="sup-filtros">
            <input type="hidden" name="aba" value="pedidos" />
            <select name="situacao" defaultValue={q.situacao ?? ""} className="entrada-texto" aria-label="Situação">
              <option value="">Todas as situações</option>
              {(Object.keys(ROTULO_PEDIDO) as SituacaoPedido[]).map((s) => <option key={s} value={s}>{ROTULO_PEDIDO[s]}</option>)}
            </select>
            <select name="fornecedor" defaultValue={q.fornecedor ?? ""} className="entrada-texto" aria-label="Fornecedor">
              <option value="">Todos os fornecedores</option>
              {fornecedores.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <button className="botao botao-neutro">Filtrar</button>
          </Form>
          {novo}
        </div>
        {pedidos.length === 0 ? (
          <div className="cartao vazio-guia"><ShoppingCart aria-hidden="true" />
            <b>{p.pedidos.length ? "Nenhum pedido com estes filtros" : "Nenhum pedido de compra"}</b>
            {!p.pedidos.length && <span>O pedido é emitido a partir de uma requisição aprovada. Depois acompanhe a entrega e registre o recebimento.</span>}
            {!p.pedidos.length && <Link href={url({ aba: null, situacao: null, fornecedor: null, sel: null })} className="botao botao-primario" style={{ marginTop: 8 }}><ClipboardList /> Ver requisições</Link>}
          </div>
        ) : (
          <div className="tabela-caixa">
            <table className="tabela tabela-compacta tabela-selecao">
              <thead><tr><th>Pedido</th><th>Fornecedor</th><th>Entrega</th><th className="dir">Total</th><th>Situação</th></tr></thead>
              <tbody>{pedidos.map((x) => (
                <Selecionavel key={x.id} como="tr" href={url({ sel: x.id })} selecionado={q.sel === x.id} className={x.atrasado ? "linha-vencida" : undefined}>
                  <td><b className="num">Pedido nº {x.numero}</b><div className="fraco">Requisição nº {x.requisicaoNumero}</div></td>
                  <td>{x.fornecedor}</td>
                  <td className="num sem-quebra">{dataCurta(x.prazoEntrega)}{x.atrasado && <div><span className="etiqueta et-vermelha etiqueta-mini">Atrasado</span></div>}</td>
                  <td className="dir num">{moeda(x.total)}</td>
                  <td><EtiquetaPedido situacao={x.situacao} /></td>
                </Selecionavel>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      {!painel && (
        <aside className="cartao sup-lateral">
          <h3 className="sup-painel-sub" style={{ marginTop: 0 }}><Truck aria-hidden="true" /> Próximas entregas</h3>
          {proximas.length === 0 ? <p className="cartao-sub">Nenhuma entrega prevista.</p> : (
            <ul className="sup-entregas">{proximas.map((x) => (
              <li key={x.id} className={x.atrasado ? "grave" : undefined}>
                <Link href={url({ sel: x.id })} scroll={false}><b className="num">{dataCurta(x.prazoEntrega)}</b> · Pedido nº {x.numero}</Link>
                <small>{x.fornecedor}{x.atrasado ? " · atrasado" : ""}</small>
              </li>
            ))}</ul>
          )}
        </aside>
      )}
    </div>
  );
  return { corpo, painel };
}

function PainelNovoPedido({ reqs }: { reqs: PainelSuprimentos["requisicoes"] }) {
  return (
    <>
      <PainelTopo titulo="Novo pedido de compra" />
      <p className="cartao-sub">O pedido é emitido na requisição aprovada, a partir da cotação escolhida.</p>
      <ul className="sup-lista-links" style={{ marginTop: 12 }}>
        {reqs.map((r) => (
          <li key={r.id}>
            <span><b className="num">Requisição nº {r.numero}</b><small> · {plural(r.itens, "item", "itens")} · necessária em {dataCurta(r.necessidade)}</small></span>
            <Link href={`/requisicoes/${r.id}#cotacoes`} className="botao botao-neutro botao-pequeno">Cotar e emitir <ArrowRight /></Link>
          </li>
        ))}
      </ul>
    </>
  );
}

async function PainelPedido({ sel, obraId }: { sel: string; obraId: string }) {
  const x = await obterPedido(await atorAtual(), sel).catch(() => null);
  if (!x || x.obraId !== obraId) return <PainelTopo titulo="Pedido não encontrado" />;
  return (
    <>
      <PainelTopo titulo={`Pedido nº ${x.numero}`} etiqueta={<EtiquetaPedido situacao={x.situacao} />} />
      <div className="pl-dados">
        <PainelDado icone={<Box />} rotulo="Fornecedor" valor={x.fornecedor} />
        <PainelDado icone={<Truck />} rotulo="Entrega prevista" valor={<>{dataCurta(x.prazoEntrega)}{x.atrasado && <> <span className="etiqueta et-vermelha etiqueta-mini">Atrasado</span></>}</>} />
        <PainelDado icone={<ClipboardList />} rotulo="Requisição" valor={<Link href={`/requisicoes/${x.requisicaoId}`}>nº {x.requisicaoNumero}</Link>} />
        <PainelDado icone={<Hash />} rotulo="Total" valor={moeda(x.total)} />
      </div>
      <h3 className="sup-painel-sub">Itens</h3>
      <div className="tabela-caixa"><table className="tabela tabela-compacta">
        <thead><tr><th>Material</th><th className="dir">Pedido</th><th className="dir">Recebido</th><th className="dir">Falta</th></tr></thead>
        <tbody>{x.itens.map((i) => (
          <tr key={i.id}><td>{resumir(i.material, 60)}</td><td className="dir num">{quantidade(i.quantidade)} {unidadeMedida(i.unidade)}</td><td className="dir num">{quantidade(i.recebido)}</td><td className="dir num">{i.saldo ? quantidade(i.saldo) : "—"}</td></tr>
        ))}</tbody>
      </table></div>
      {x.recebimentos.length > 0 && (
        <>
          <h3 className="sup-painel-sub">Recebimentos</h3>
          <ul className="sup-lista-links">{x.recebimentos.map((r) => <li key={r.id}><span className="num">{dataCurta(r.data)} · NF {r.notaFiscal}</span><small>{r.noPrazo ? "no prazo" : "fora do prazo"}</small></li>)}</ul>
        </>
      )}
      <div className="pl-rodape">
        {x.podeReceber && <Link href={`/pedidos/${x.id}#receber`} className="botao botao-primario"><PackagePlus /> Registrar recebimento</Link>}
        <Link href={`/pedidos/${x.id}`} className="botao botao-neutro">Abrir pedido <ArrowRight /></Link>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Estoque e consumo
// ---------------------------------------------------------------------------
function AbaEstoque({ p, id, url }: { p: PainelSuprimentos; id: string; url: (m: Record<string, string | null | undefined>) => string }): Conteudo {
  const perdasAcima = p.perdas.filter((l) => l.acima).length;
  const exportar = (
    <details className="menu-exportar">
      <summary className="botao botao-primario"><Download /> Exportar</summary>
      <div className="menu-exportar-lista">
        <Link href={`/obras/${id}/suprimentos/relatorio`}><FileText /> Relatório PDF</Link>
        <a href={`/obras/${id}/suprimentos/excel`}><FileSpreadsheet /> Excel</a>
      </div>
    </details>
  );
  const corpo = (
    <>
      <div className="indicadores">
        <div className="indicador indicador-icone"><Layers aria-hidden="true" /><span>Valor em estoque</span><b className="num">{moeda(p.valorEstoque)}</b></div>
        <div className="indicador indicador-icone"><PaintRoller aria-hidden="true" /><span>Material aplicado</span><b className="num">{moeda(p.consumoMateriais)}</b><small>saídas e perdas, pelo custo médio</small></div>
        <div className={`indicador indicador-icone${p.abaixoMinimo ? " indicador-destaque" : ""}`}><AlertTriangle aria-hidden="true" /><span>Abaixo do mínimo</span><b className="num">{p.abaixoMinimo}</b></div>
      </div>
      {p.estoque.length === 0 ? (
        <div className="cartao vazio-guia"><Box aria-hidden="true" /><b>Sem materiais em estoque</b><span>O material entra no estoque quando o recebimento do pedido é registrado.</span>
          <Link href={url({ aba: "pedidos" })} className="botao botao-primario" style={{ marginTop: 8 }}><ShoppingCart /> Ver pedidos</Link></div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela tabela-compacta">
            <thead><tr><th>Material</th><th>Un.</th><th className="dir" title="Quantidade prevista no orçamento aprovado">Consumo previsto</th><th className="dir">Requisitado</th><th className="dir">Recebido</th><th className="dir" title="Saídas para serviço">Consumo real</th><th className="dir">Perdas</th><th className="dir">Saldo</th><th className="dir">Valor</th><th className="dir" title="Abaixo deste saldo a linha fica vermelha">Estoque mínimo</th></tr></thead>
            <tbody>
              {p.estoque.map((l) => {
                const acima = l.previsto > 0 && l.consumido + l.perdas > l.previsto;
                return (
                  <tr key={l.materialId} className={l.abaixoMinimo ? "linha-vencida" : ""}>
                    <td style={{ minWidth: 220 }}><b>{l.descricao}</b>{l.codigo && <div className="fraco num">{l.codigo}{l.custoMedio ? ` · custo médio ${moeda(l.custoMedio)}` : ""}</div>}
                      {l.abaixoMinimo && <span className="etiqueta et-vermelha etiqueta-mini">Repor</span>}{acima && <span className="etiqueta et-laranja etiqueta-mini">Acima do previsto</span>}</td>
                    <td>{unidadeMedida(l.unidade)}</td>
                    <td className="dir num">{l.previsto ? quantidade(l.previsto) : "—"}</td>
                    <td className="dir num">{quantidade(l.requisitado)}</td>
                    <td className="dir num">{quantidade(l.recebido)}</td>
                    <td className="dir num">{quantidade(l.consumido)}</td>
                    <td className="dir num">{l.perdas ? quantidade(l.perdas) : "—"}</td>
                    <td className="dir num forte">{quantidade(l.saldo)}</td>
                    <td className="dir num">{moeda(l.valor)}</td>
                    <td className="dir">
                      {p.podeEstoque ? (
                        <FormAcao acao={acaoMinimo.bind(null, id, l.materialId)} className="form-minimo" mostrarOk={false}>
                          <input name="minimo" inputMode="decimal" className="entrada-texto num" defaultValue={l.minimo != null ? String(l.minimo).replace(".", ",") : ""} aria-label={`Estoque mínimo de ${l.descricao}`} />
                          <BotaoEnviar className="botao botao-neutro botao-pequeno" ariaLabel="Gravar mínimo"><Check /></BotaoEnviar>
                        </FormAcao>
                      ) : <span className="num">{l.minimo != null ? quantidade(l.minimo) : "—"}</span>}
                    </td>
                  </tr>
                );
              })}
              <tr className="linha-total"><td>Total</td><td colSpan={7} /><td className="dir num">{moeda(p.valorEstoque)}</td><td /></tr>
            </tbody>
          </table>
        </div>
      )}
      {p.perdas.length > 0 && (
        <section className="cartao" style={{ marginTop: 16 }}>
          <h2 className="cartao-titulo">Consumo real e teórico por serviço</h2>
          <p className="cartao-sub">Teórico = quantidade medida × consumo da composição.{perdasAcima ? ` ${perdasAcima} ${perdasAcima === 1 ? "linha acima" : "linhas acima"} da perda prevista.` : ""}</p>
          <div className="tabela-caixa" style={{ marginTop: 10 }}><table className="tabela tabela-compacta">
            <thead><tr><th>Item</th><th>Material</th><th className="dir">Aplicado</th><th className="dir">Teórico</th><th className="dir">Perda</th><th className="dir">Prevista</th></tr></thead>
            <tbody>{p.perdas.map((l, i) => (
              <tr key={i} className={l.acima ? "linha-vencida" : ""}>
                <td><b className="num">{l.itemNumero}</b> {resumir(l.itemDescricao, 60)}</td>
                <td>{l.material}</td>
                <td className="dir num">{quantidade(l.real)} {unidadeMedida(l.unidade)}</td>
                <td className="dir num">{l.teorico ? `${quantidade(l.teorico)} ${unidadeMedida(l.unidade)}` : "sem medição"}</td>
                <td className="dir num">{l.perda == null ? "—" : l.perda < 0 ? <span className="etiqueta et-neutra" title="Consumo registrado no estoque abaixo do teórico">Abaixo do teórico</span> : <span className={`etiqueta ${l.acima ? "et-vermelha" : "et-verde"}`}>{numero(l.perda, 1)}%</span>}</td>
                <td className="dir num">{numero(l.prevista, 1)}%</td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
  return { corpo, painel: null, acoes: exportar };
}

// ---------------------------------------------------------------------------
// Movimentações
// ---------------------------------------------------------------------------
const TIPOS_FILTRO: TipoMovimento[] = ["entrada", "saida", "perda", "transferencia_saida", "transferencia_entrada", "ajuste_entrada", "ajuste_saida"];

function AbaMovimentacoes({ p, id, q, caminho }: { p: PainelSuprimentos; id: string; q: Busca; caminho: string }): Conteudo {
  // Saldo após cada lançamento, por material, do mais antigo ao mais recente.
  const saldoApos = new Map<string, number>();
  const acumulado = new Map<string, number>();
  for (const m of [...p.movimentos].reverse()) {
    const s = (acumulado.get(m.material) ?? 0) + (saidaDoEstoque(m.tipo) ? -m.quantidade : m.quantidade);
    acumulado.set(m.material, s);
    saldoApos.set(m.id, s);
  }
  const mat = (q.material ?? "").trim().toLowerCase();
  const servico = q.servico ? p.itens.find((i) => i.id === q.servico) : null;
  const lista = p.movimentos.filter((m) => (!q.tipo || m.tipo === q.tipo) && (!mat || m.material.toLowerCase().includes(mat))
    && (!servico || (m.item ?? "").startsWith(`${servico.numero} `)) && (!q.de || m.data >= q.de) && (!q.ate || m.data <= q.ate));
  const filtrando = !!(q.tipo || mat || servico || q.de || q.ate);
  const mostrar = lista.slice(0, 150);

  const nova = p.podeEstoque && (
    <BotaoGaveta rotulo={<><Plus /> Nova movimentação</>} titulo="Nova movimentação" subtitulo="Registrar uma saída, perda, transferência ou ajuste de estoque." fechar="sup-movimento-feito">
      <FormMovimento obraId={id} hoje={hoje()} avisar="sup-movimento-feito"
        materiais={p.estoque.map((l) => ({ id: l.materialId, rotulo: `${resumir(l.descricao, 70)}${l.codigo ? ` · ${l.codigo}` : ""}`, saldo: l.saldo, unidade: unidadeMedida(l.unidade) }))}
        itens={p.itens.map((i) => ({ id: i.id, rotulo: `${i.numero} ${resumir(i.descricao, 80)}` }))}
        destinos={p.destinos.map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${resumir(o.nome, 50)}` }))} />
    </BotaoGaveta>
  );

  const corpo = (
    <section className="cartao">
      <div className="sup-barra" style={{ marginBottom: 6 }}>
        <div><h2 className="cartao-titulo">Movimentações de estoque</h2><p className="cartao-sub">Histórico de entradas, saídas, transferências e ajustes.</p></div>
        {nova}
      </div>
      <Form action="" scroll={false} className="sup-filtros sup-filtros-grade">
        <input type="hidden" name="aba" value="movimentacoes" />
        <div className="campo"><label htmlFor="fm-t">Tipo</label>
          <select id="fm-t" name="tipo" defaultValue={q.tipo ?? ""} className="entrada-texto"><option value="">Todos</option>{TIPOS_FILTRO.map((t) => <option key={t} value={t}>{ROTULO_MOVIMENTO[t]}</option>)}</select></div>
        <div className="campo"><label htmlFor="fm-m">Material</label><input id="fm-m" name="material" defaultValue={q.material ?? ""} className="entrada-texto" placeholder="Buscar material" /></div>
        <div className="campo"><label htmlFor="fm-s">Serviço da planilha</label>
          <select id="fm-s" name="servico" defaultValue={q.servico ?? ""} className="entrada-texto"><option value="">Todos</option>{p.itens.map((i) => <option key={i.id} value={i.id}>{i.numero} {resumir(i.descricao, 50)}</option>)}</select></div>
        <div className="campo"><label htmlFor="fm-de">De</label><input id="fm-de" name="de" type="date" defaultValue={q.de ?? ""} className="entrada-texto" /></div>
        <div className="campo"><label htmlFor="fm-ate">Até</label><input id="fm-ate" name="ate" type="date" defaultValue={q.ate ?? ""} className="entrada-texto" /></div>
        <div className="campo sup-filtros-botoes"><button className="botao botao-neutro">Filtrar</button>{filtrando && <Link href={comFiltros(caminho, {}, { aba: "movimentacoes" })} className="botao-texto">Limpar</Link>}</div>
      </Form>
      {mostrar.length === 0 ? (
        <div className="vazio-guia" style={{ marginTop: 12 }}><Box aria-hidden="true" /><b>{filtrando ? "Nenhuma movimentação com estes filtros" : "Nenhuma movimentação registrada"}</b>
          {!filtrando && p.podeEstoque && <span>Use Nova movimentação para registrar uma saída, transferência ou ajuste.</span>}</div>
      ) : (
        <div className="tabela-caixa" style={{ marginTop: 12 }}><table className="tabela tabela-compacta">
          <thead><tr><th>Data</th><th>Tipo</th><th>Material</th><th>Serviço ou destino</th><th className="dir">Quantidade</th><th className="dir">Saldo após</th><th className="dir">Custo</th></tr></thead>
          <tbody>{mostrar.map((m) => (
            <tr key={m.id}>
              <td className="num sem-quebra">{dataCurta(m.data)}</td>
              <td><span className={`etiqueta ${saidaDoEstoque(m.tipo) ? (m.tipo === "perda" ? "et-vermelha" : "et-laranja") : "et-verde"}`}>{ROTULO_MOVIMENTO[m.tipo]}</span><div className="fraco">{m.por ?? ""}</div></td>
              <td>{m.material}</td>
              <td style={{ minWidth: 180 }}>{m.item ?? m.destino ?? "—"}{m.observacao && <div className="fraco">{m.observacao}</div>}</td>
              <td className="dir num sem-quebra">{saidaDoEstoque(m.tipo) ? "−" : "+"}{quantidade(m.quantidade)} {unidadeMedida(m.unidade)}</td>
              <td className="dir num">{quantidade(saldoApos.get(m.id) ?? 0)}</td>
              <td className="dir num">{moeda(m.valor)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {lista.length > mostrar.length && <p className="cartao-sub" style={{ marginTop: 8 }}>Mostrando as {mostrar.length} mais recentes de {lista.length}. Use os filtros ou o Excel da aba Estoque e consumo para o histórico completo.</p>}
    </section>
  );
  return { corpo, painel: null };
}

async function atorAtual() {
  return comoAtor(await exigirUsuario());
}
