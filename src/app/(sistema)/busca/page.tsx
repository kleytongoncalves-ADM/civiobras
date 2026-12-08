import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight, Building2, Calculator, Landmark, FileSignature, FileText, Ruler, Search, Send, Truck } from "lucide-react";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { buscaGeral, type Achado, type GrupoBusca } from "@/servicos/busca-geral";
import { pode } from "@/servicos/permissoes";
import Form from "next/form";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Busca" };

export default async function Busca({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  const termo = q.trim();
  const r = await buscaGeral(ator, termo);
  if (r.direto) redirect(r.direto);
  const grupos: { chave: GrupoBusca; titulo: string; icone: React.ReactNode; itens: Achado[]; mais?: { rotulo: string; href: string } }[] = [
    { chave: "imoveis", titulo: "Imóveis", icone: <Landmark />, itens: r.imoveis, mais: { rotulo: "Ver na lista de imóveis", href: `/imoveis?busca=${encodeURIComponent(termo)}` } },
    { chave: "obras", titulo: "Obras", icone: <Building2 />, itens: r.obras, mais: { rotulo: "Ver na lista de obras", href: `/obras?busca=${encodeURIComponent(termo)}` } },
    { chave: "orcamentos", titulo: "Orçamentos", icone: <Calculator />, itens: r.orcamentos },
    { chave: "contratos", titulo: "Contratos", icone: <FileSignature />, itens: r.contratos },
    { chave: "medicoes", titulo: "Medições e pagamentos", icone: <Ruler />, itens: r.medicoes },
    { chave: "documentos", titulo: "Documentos", icone: <FileText />, itens: r.documentos },
    { chave: "cotacoes", titulo: "Cotações", icone: <Send />, itens: r.cotacoes },
    { chave: "empresas", titulo: "Empresas e fornecedores", icone: <Truck />, itens: r.empresas },
  ];
  const achados = grupos.reduce((s, g) => s + g.itens.length, 0);

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Busca</div>
          <h1 className="titulo">{termo ? <>Resultados para “{termo}”</> : "Buscar no sistema"}</h1>
          <p className="subtitulo">Procura em imóveis, obras, orçamentos, contratos, medições, documentos, cotações e empresas. Cada palavra precisa aparecer no registro, em qualquer ordem; acentos e maiúsculas não importam.</p>
        </div>
      </div>
      <Form className="cartao obras-busca" role="search" action="/busca" scroll={false}>
        <div className="campo obras-busca-termo">
          <label htmlFor="b-q">Termo</label>
          <div className="entrada-icone"><Search aria-hidden="true" />
            <input id="b-q" name="q" type="search" className="entrada-texto" defaultValue={termo} autoFocus placeholder="Ex.: medição 03 aprovada, ART execução, empenho, processo, CNPJ" />
          </div>
        </div>
        <div className="filtros-acoes"><button className="botao botao-primario"><Search /> Buscar</button></div>
      </Form>

      {termo.length < 2 ? (
        <div className="cartao vazio"><b>Digite pelo menos 2 letras</b><span>Dica: o código da obra, o número do contrato, da nota fiscal ou do empenho costumam achar mais rápido.</span></div>
      ) : (
        <>
          {achados === 0 && <div className="cartao vazio"><b>Nada encontrado para “{termo}”</b><span>Confira a grafia ou procure por uma parte do nome.</span></div>}
          <div className="busca-grupos">
            {grupos.filter((g) => g.itens.length).map((g) => (
              <section key={g.titulo} className="cartao busca-grupo">
                <h2 className="cartao-titulo">{g.icone} {g.titulo} <small className="num">{r.mais.includes(g.chave) ? `${g.itens.length} primeiros` : g.itens.length}</small></h2>
                <ul>
                  {g.itens.map((i) => (
                    <li key={i.id}><Link href={i.href}><b>{i.titulo}</b><small>{i.linha}</small></Link></li>
                  ))}
                </ul>
                {r.mais.includes(g.chave) && !g.mais && <p className="fraco">Há mais resultados. Refine o termo para encontrar o que procura.</p>}
                {g.mais && <Link href={g.mais.href} className="botao-texto">{g.mais.rotulo} <ArrowRight /></Link>}
              </section>
            ))}
            {pode(ator, "orcamento.ver") && (
              <section className="cartao busca-grupo">
                <h2 className="cartao-titulo"><Calculator /> Base de preços</h2>
                <p className="fraco">Serviços e insumos do SINAPI, SICRO e das composições próprias.</p>
                <div className="busca-precos">
                  <Link href={`/precos?ver=composicoes&busca=${encodeURIComponent(termo)}`} className="botao botao-neutro botao-pequeno">Composições com “{termo}”</Link>
                  <Link href={`/precos?ver=insumos&busca=${encodeURIComponent(termo)}`} className="botao botao-neutro botao-pequeno">Insumos com “{termo}”</Link>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}
