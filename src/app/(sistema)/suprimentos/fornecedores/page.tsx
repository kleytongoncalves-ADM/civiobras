import type { Metadata } from "next";
import Form from "next/form";
import Link from "@/componentes/Ligacao";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import { ArrowRight, ClipboardList, Headset, Mail, Phone, Plus, Search, ShieldCheck, Star, Truck, UserRound } from "lucide-react";
import { mascaraDocumento } from "@/lib/documento";
import { dataCurta, moeda, numero } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_DOC_EMPRESA } from "@/servicos/equipes";
import { pode } from "@/servicos/permissoes";
import { avaliacaoFornecedores, fichaFornecedor, painelModuloSuprimentos, type AvaliacaoFornecedor, type RequisicaoDaObra } from "@/servicos/suprimentos";
import { EtiquetaPedido } from "../Componentes";
import { TopoSuprimentos } from "../Topo";
import { endereco as comFiltros } from "@/componentes/lista-painel/url";

export const metadata: Metadata = { title: "Fornecedores" };
type Busca = { busca?: string; avaliacao?: string; sel?: string; vista?: string };

const Nota = ({ f }: { f: AvaliacaoFornecedor }) => f.nota == null
  ? <span className="etiqueta et-neutra">Sem histórico</span>
  : <span className={`etiqueta ${f.nota >= 8 ? "et-verde" : f.nota >= 6 ? "et-laranja" : "et-vermelha"}`}>{numero(f.nota, 1)}</span>;

export default async function Fornecedores({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "suprimentos.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa os suprimentos</b></div>;
  const todos = (await avaliacaoFornecedores(ator)).sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || a.razaoSocial.localeCompare(b.razaoSocial, "pt-BR"));
  const b = (q.busca ?? "").trim().toLowerCase();
  const digitos = b.replace(/\D/g, "");
  const lista = todos.filter((f) => (!b || f.razaoSocial.toLowerCase().includes(b) || (digitos.length >= 3 && f.cnpj.includes(digitos)))
    && (!q.avaliacao || (q.avaliacao === "sem" ? f.nota == null : q.avaliacao === "boa" ? (f.nota ?? -1) >= 8 : f.nota != null && f.nota < 6)));
  const url = (m: Record<string, string | null | undefined>) => comFiltros("/suprimentos/fornecedores", { busca: q.busca, avaliacao: q.avaliacao }, m);
  const sel = q.sel ? todos.find((f) => f.id === q.sel) : undefined;
  const podeComprar = pode(ator, "suprimentos.comprar");
  const painel = sel ? <PainelFornecedor f={sel} vista={q.vista} url={url} paraComprar={podeComprar ? (await painelModuloSuprimentos(ator)).paraComprar : []} ator={ator} /> : null;

  return (
    <ListaComPainel painel={painel} fechar={url({ sel: null, vista: null })} rotulo="Fornecedor">
      <TopoSuprimentos ativa="fornecedores" acoes={pode(ator, "contrato.editar") && <Link href="/contratos/empresas" className="botao botao-primario"><Plus /> Cadastro de empresas</Link>} />
      <p className="cartao-sub" style={{ margin: "-6px 0 12px" }}>Empresas fornecedoras de materiais, com pedidos e avaliação das entregas.</p>
      <Form action="/suprimentos/fornecedores" scroll={false} className="sup-filtros">
        <div className="lp-busca"><Search aria-hidden="true" /><input name="busca" defaultValue={q.busca ?? ""} className="entrada-texto" placeholder="Buscar por nome, CNPJ ou CPF" aria-label="Buscar fornecedor" /></div>
        <select name="avaliacao" defaultValue={q.avaliacao ?? ""} className="entrada-texto" aria-label="Avaliação">
          <option value="">Avaliação: todas</option><option value="boa">Nota 8 ou mais</option><option value="baixa">Nota abaixo de 6</option><option value="sem">Sem histórico</option>
        </select>
        <button className="botao botao-neutro">Filtrar</button>
      </Form>
      {lista.length === 0 ? (
        <div className="cartao vazio-guia"><ClipboardList aria-hidden="true" /><b>{todos.length ? "Nenhum fornecedor com estes filtros" : "Nenhum fornecedor cadastrado"}</b></div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela lp-tabela">
            <thead><tr><th>Fornecedor</th><th className="dir">Pedidos</th><th className="dir">Valor comprado</th><th className="dir">Entregas no prazo</th><th>Avaliação</th></tr></thead>
            <tbody>{lista.map((f) => (
              <Selecionavel key={f.id} como="tr" href={url({ sel: f.id, vista: null })} selecionado={q.sel === f.id}>
                <td><b>{f.razaoSocial}</b><div className="fraco num">{mascaraDocumento(f.cnpj)}</div>
                  {f.documentosVencidos > 0 && <span className="etiqueta et-vermelha etiqueta-mini">{f.documentosVencidos} {f.documentosVencidos === 1 ? "certidão vencida" : "certidões vencidas"}</span>}</td>
                <td className="dir num">{f.pedidos}</td>
                <td className="dir num">{moeda(f.valor)}</td>
                <td className="dir num">{f.noPrazo != null ? `${numero(f.noPrazo, 0)}%` : "—"}</td>
                <td><Nota f={f} /></td>
              </Selecionavel>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="cartao-sub" style={{ marginTop: 12 }}>Nota de 0 a 10: metade pela pontualidade das entregas, metade pelas notas de qualidade e atendimento dadas no recebimento.</p>
    </ListaComPainel>
  );
}

const VISTAS = [{ v: "pedidos", rotulo: "Pedidos" }, { v: "avaliacoes", rotulo: "Avaliações" }, { v: "dados", rotulo: "Dados da empresa" }];

async function PainelFornecedor({ f, vista, url, paraComprar, ator }: {
  f: AvaliacaoFornecedor; vista?: string; url: (m: Record<string, string | null | undefined>) => string; paraComprar: RequisicaoDaObra[];
  ator: Parameters<typeof fichaFornecedor>[0];
}) {
  const ficha = await fichaFornecedor(ator, f.id);
  if (!ficha) return <PainelTopo titulo="Fornecedor não encontrado" />;
  const v = VISTAS.some((x) => x.v === vista) ? vista! : "pedidos";
  return (
    <>
      <PainelTopo titulo={ficha.razaoSocial}
        sub={<span className="pl-sub-linha"><span className="num">{ficha.cnpj.length === 11 ? "CPF" : "CNPJ"} {mascaraDocumento(ficha.cnpj)}</span><span className={`etiqueta ${ficha.ativa ? "et-verde" : "et-neutra"}`}>{ficha.ativa ? "Ativo" : "Inativo"}</span></span>} />
      <nav className="abas abas-linha" aria-label="Seções do fornecedor">
        {VISTAS.map((x) => <Link key={x.v} href={url({ sel: f.id, vista: x.v === "pedidos" ? null : x.v })} scroll={false} className={`aba ${v === x.v ? "aba-ativa" : ""}`}>{x.rotulo}</Link>)}
      </nav>
      {v === "pedidos" && (ficha.pedidos.length === 0 ? (
        <div className="vazio-guia"><ClipboardList aria-hidden="true" /><b>Nenhum pedido registrado</b><span>Ainda não há pedidos para este fornecedor.</span>
          {paraComprar.length > 0 && <BotaoCriarPedido reqs={paraComprar} fornecedorId={f.id} />}</div>
      ) : (
        <>
          <ul className="sup-lista-links">{ficha.pedidos.map((x) => (
            <li key={x.id}><span><Link href={`/obras/${x.obraId}/suprimentos?aba=pedidos&sel=${x.id}`}><b className="num">Pedido nº {x.numero}</b></Link><small className="num"> · {x.obraCodigo} · entrega {dataCurta(x.prazoEntrega)} · {moeda(x.total)}</small></span><EtiquetaPedido situacao={x.situacao} /></li>
          ))}</ul>
          {paraComprar.length > 0 && <BotaoCriarPedido reqs={paraComprar} fornecedorId={f.id} />}
        </>
      ))}
      {v === "avaliacoes" && (ficha.avaliacoes.length === 0 ? (
        <div className="vazio-guia"><ShieldCheck aria-hidden="true" /><b>Sem histórico</b><span>A avaliação é dada no recebimento de cada entrega.</span></div>
      ) : (
        <>
          <div className="pl-dados">
            <PainelDado icone={Truck} rotulo="Entregas no prazo" valor={f.noPrazo != null ? `${numero(f.noPrazo, 0)}%` : "—"} />
            <PainelDado icone={ShieldCheck} rotulo="Qualidade (1 a 5)" valor={f.qualidade != null ? numero(f.qualidade, 1) : "—"} />
            <PainelDado icone={Headset} rotulo="Atendimento (1 a 5)" valor={f.atendimento != null ? numero(f.atendimento, 1) : "—"} />
            <PainelDado icone={Star} rotulo="Nota geral" valor={<Nota f={f} />} />
          </div>
          <ul className="sup-lista-links">{ficha.avaliacoes.map((r, i) => (
            <li key={i} className="sup-avaliacao">
              <span><b className="num">{dataCurta(r.data)}</b><small className="num"> · Pedido nº {r.pedidoNumero} · {r.obraCodigo} · NF {r.notaFiscal}</small></span>
              <small className="num">{r.noPrazo ? "No prazo" : "Atrasada"} · qualidade {r.notaQualidade} · atendimento {r.notaAtendimento}</small>
              {r.observacao && <small>{r.observacao}</small>}
            </li>
          ))}</ul>
        </>
      ))}
      {v === "dados" && (
        <>
          <div className="pl-dados">
            <PainelDado icone={UserRound} rotulo="Responsável" valor={ficha.responsavel ?? "—"} />
            <PainelDado icone={Mail} rotulo="E-mail" valor={ficha.email ?? "—"} />
            <PainelDado icone={Phone} rotulo="Telefone" valor={ficha.telefone ?? "—"} />
          </div>
          <h3 className="sup-painel-sub">Certidões</h3>
          {ficha.documentos.length === 0 ? <p className="cartao-sub">Nenhuma certidão registrada.</p> : (
            <ul className="sup-lista-links">{ficha.documentos.map((d) => (
              <li key={d.tipo}><span>{ROTULO_DOC_EMPRESA[d.tipo] ?? d.tipo}</span><span className={`etiqueta ${d.vencido ? "et-vermelha" : "et-verde"}`}>{d.vencido ? "Vencida" : "Válida"} {dataCurta(d.validade)}</span></li>
            ))}</ul>
          )}
        </>
      )}
    </>
  );
}

/** Pedido nasce de requisição aprovada e cotada: o atalho leva à cotação das requisições que aguardam compra. */
function BotaoCriarPedido({ reqs, fornecedorId }: { reqs: RequisicaoDaObra[]; fornecedorId: string }) {
  if (reqs.length === 1) return <Link href={`/requisicoes/${reqs[0].id}?fornecedor=${fornecedorId}#cotacoes`} className="botao botao-neutro" style={{ marginTop: 10 }}><Plus /> Criar pedido</Link>;
  return (
    <div className="sup-criar-pedido">
      <p className="cartao-sub">Requisições aprovadas aguardando compra:</p>
      <ul className="sup-lista-links">{reqs.map((r) => (
        <li key={r.id}><span className="num">{r.obraCodigo} · Requisição nº {r.numero}</span><Link href={`/requisicoes/${r.id}?fornecedor=${fornecedorId}#cotacoes`} className="botao-texto">Cotar e emitir <ArrowRight /></Link></li>
      ))}</ul>
    </div>
  );
}
