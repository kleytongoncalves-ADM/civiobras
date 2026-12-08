import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { AlertTriangle, ArrowRight, Building2, CircleCheck, Clock, FileText, Layers, PackageOpen, PaintRoller, ShoppingCart } from "lucide-react";
import { dataCurta, moeda } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { painelModuloSuprimentos } from "@/servicos/suprimentos";
import { TopoSuprimentos } from "./Topo";

export const metadata: Metadata = { title: "Suprimentos" };

type Acao = { chave: string; icone: React.ReactNode; texto: string; detalhe: string; href: string; rotulo: string; grave?: boolean };
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function Suprimentos() {
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "suprimentos.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa os suprimentos</b></div>;
  const p = await painelModuloSuprimentos(ator);
  const estoque = p.obras.reduce((s, o) => s + o.valorEstoque, 0);
  const consumo = p.obras.reduce((s, o) => s + o.consumo, 0);
  const daObra = (obraId: string, q: string) => `/obras/${obraId}/suprimentos?${q}`;

  // Uma linha por registro que pede ação de quem está logado, já com o botão que abre o registro.
  const acoes: Acao[] = [
    ...p.atrasados.map((x) => ({
      chave: `p${x.id}`, icone: <AlertTriangle />, grave: true, texto: `Pedido nº ${x.numero} com entrega atrasada`,
      detalhe: `${x.obraCodigo} · ${x.fornecedor} · previsto para ${dataCurta(x.prazoEntrega)}`, href: daObra(x.obraId, `aba=pedidos&sel=${x.id}`), rotulo: "Ver pedido",
    })),
    ...(p.podeAprovar ? p.aguardando.map((r) => ({
      chave: `a${r.id}`, icone: <Clock />, texto: `Requisição nº ${r.numero} aguarda aprovação`,
      detalhe: `${r.obraCodigo} · ${plural(r.itens, "item", "itens")} · necessária em ${dataCurta(r.necessidade)}`, href: daObra(r.obraId, `aba=requisicoes&sel=${r.id}`), rotulo: "Analisar",
    })) : []),
    ...(p.podeComprar ? p.paraComprar.map((r) => ({
      chave: `c${r.id}`, icone: <ShoppingCart />, texto: `Requisição nº ${r.numero} aprovada, sem pedido de compra`,
      detalhe: `${r.obraCodigo} · necessária em ${dataCurta(r.necessidade)}`, href: `/requisicoes/${r.id}#cotacoes`, rotulo: "Cotar e emitir pedido",
    })) : []),
    ...(p.podeRequisitar ? p.rascunhos.map((r) => ({
      chave: `r${r.id}`, icone: <FileText />, texto: `Requisição nº ${r.numero} em elaboração`,
      detalhe: `${r.obraCodigo} · ${r.itens ? plural(r.itens, "item", "itens") : "sem itens"}${r.criadoPor ? ` · ${r.criadoPor}` : ""}`, href: daObra(r.obraId, `aba=requisicoes&sel=${r.id}`), rotulo: "Revisar requisição",
    })) : []),
    ...p.obras.filter((o) => o.abaixoMinimo).map((o) => ({
      chave: `m${o.id}`, icone: <PackageOpen />, texto: `${plural(o.abaixoMinimo, "material abaixo", "materiais abaixo")} do estoque mínimo`,
      detalhe: o.codigo, href: daObra(o.id, "aba=estoque"), rotulo: "Ver estoque",
    })),
  ];
  const variasObras = p.obras.length > 1;

  return (
    <>
      <TopoSuprimentos ativa="geral" />
      <ComoFunciona area="suprimentos" />
      <div className="indicadores">
        <div className="indicador indicador-icone"><Layers aria-hidden="true" /><span>Valor em estoque</span><b className="num">{moeda(estoque)}</b></div>
        <div className="indicador indicador-icone"><PaintRoller aria-hidden="true" /><span>Material aplicado</span><b className="num">{moeda(consumo)}</b></div>
        <div className={`indicador indicador-icone${p.aguardando.length ? " indicador-destaque" : ""}`}><Clock aria-hidden="true" /><span>Aguardando aprovação</span><b className="num">{p.aguardando.length}</b></div>
        <div className={`indicador indicador-icone${p.atrasados.length ? " indicador-destaque" : ""}`}><AlertTriangle aria-hidden="true" /><span>Pedidos atrasados</span><b className="num">{p.atrasados.length}</b></div>
      </div>

      <section className={`cartao sup-acoes${acoes.length ? " sup-acoes-pendente" : ""}`} aria-label="Ações das obras">
        <h2 className="cartao-titulo">Ações das obras</h2>
        {acoes.length === 0 ? (
          <p className="faixa-em-dia" style={{ margin: "8px 0 0" }}><CircleCheck aria-hidden="true" /> Nada aguarda você em suprimentos.</p>
        ) : (
          <ul>
            {acoes.slice(0, 12).map((x) => (
              <li key={x.chave} className={x.grave ? "grave" : undefined}>
                <span className="sup-acoes-icone" aria-hidden="true">{x.icone}</span>
                <span className="sup-acoes-texto"><b>{x.texto}</b><small className="num">{x.detalhe}</small></span>
                <Link href={x.href} className={`botao botao-pequeno ${x.grave ? "botao-primario" : "botao-neutro"}`}>{x.rotulo} <ArrowRight /></Link>
              </li>
            ))}
          </ul>
        )}
        {acoes.length > 12 && <p className="cartao-sub" style={{ marginTop: 8 }}>Mais {acoes.length - 12} na aba Suprimentos de cada obra.</p>}
      </section>

      <section className="cartao" style={{ marginTop: 16 }}>
        <h2 className="cartao-titulo">Obras</h2>
        {p.obras.length === 0 ? <p className="cartao-sub" style={{ marginTop: 8 }}>Nenhuma obra em execução.</p> : (
          <div className="tabela-caixa" style={{ marginTop: 10 }}>
            <table className="tabela">
              <thead><tr><th>Obra</th><th>Código</th>{variasObras && <><th className="dir">Valor em estoque</th><th className="dir">Material aplicado</th></>}<th className="dir">Ações</th></tr></thead>
              <tbody>{p.obras.map((o) => (
                <tr key={o.id}>
                  <td><span className="sup-obra"><Building2 aria-hidden="true" /> <b>{o.nome}</b></span></td>
                  <td className="num">{o.codigo}</td>
                  {variasObras && <><td className="dir num">{moeda(o.valorEstoque)}</td><td className="dir num">{moeda(o.consumo)}</td></>}
                  <td className="dir"><Link href={`/obras/${o.id}/suprimentos`} className="botao botao-neutro botao-pequeno">Abrir suprimentos</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
