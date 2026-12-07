import type { Metadata } from "next";
import Form from "next/form";
import Link from "@/componentes/Ligacao";
import { Filter, Plus, Search } from "lucide-react";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { SemAcesso } from "@/componentes/SemAcesso";
import {
  listarImoveis, municipiosDosImoveis, ROTULO_SITUACAO_IMOVEL, ROTULO_TIPO_IMOVEL, TIPOS_IMOVEL, type FiltrosImovel,
} from "@/servicos/imoveis";

export const metadata: Metadata = { title: "Imóveis" };

export default async function Imoveis({ searchParams }: { searchParams: Promise<FiltrosImovel> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "imovel.ver")) return <SemAcesso modulo="os imóveis" />;
  const [lista, municipios, todos] = await Promise.all([listarImoveis(ator, q), municipiosDosImoveis(ator), listarImoveis(ator)]);
  const filtrando = !!(q.busca || q.tipo || q.municipio || q.situacao);
  const contagem = (t: string) => todos.filter((i) => i.tipo === t && i.situacao === "ativo").length;
  const cria = pode(ator, "imovel.gerenciar");

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Visão geral</div>
          <h1 className="titulo">Imóveis</h1>
          <p className="subtitulo">Sedes, unidades, inspetorias e postos, cada um com suas obras e orçamentos.</p>
        </div>
        {cria && <div className="barra-acoes"><Link href="/imoveis/novo" className="botao botao-primario"><Plus /> Novo imóvel</Link></div>}
      </div>

      {todos.length > 0 && (
        <div className="indicadores">
          {TIPOS_IMOVEL.map((t) => (
            <Link key={t} href={q.tipo === t ? "/imoveis" : `/imoveis?tipo=${t}`} className={`indicador${q.tipo === t ? " ativo" : ""}`}>
              <span>{ROTULO_TIPO_IMOVEL[t]}</span><b className="num">{contagem(t)}</b><small>ativos</small>
            </Link>
          ))}
        </div>
      )}

      <Form className="cartao obras-busca imoveis-busca" role="search" action="/imoveis" scroll={false}>
        <div className="campo obras-busca-termo">
          <label htmlFor="f-busca">Buscar</label>
          <div className="entrada-icone">
            <Search aria-hidden="true" />
            <input id="f-busca" name="busca" type="search" className="entrada-texto" defaultValue={q.busca ?? ""} placeholder="Nome, endereço ou identificação" />
          </div>
        </div>
        <div className="campo"><label htmlFor="f-tipo">Tipo</label>
          <select id="f-tipo" name="tipo" className="entrada-texto" defaultValue={q.tipo ?? ""}>
            <option value="">Todos</option>{TIPOS_IMOVEL.map((t) => <option key={t} value={t}>{ROTULO_TIPO_IMOVEL[t]}</option>)}
          </select></div>
        <div className="campo"><label htmlFor="f-mun">Município</label>
          <select id="f-mun" name="municipio" className="entrada-texto" defaultValue={q.municipio ?? ""}>
            <option value="">Todos</option>{municipios.map((m) => <option key={m} value={m}>{m}</option>)}
          </select></div>
        <div className="campo"><label htmlFor="f-sit">Situação</label>
          <select id="f-sit" name="situacao" className="entrada-texto" defaultValue={q.situacao ?? ""}>
            <option value="">Todas</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option>
          </select></div>
        <div className="filtros-acoes">
          <button className="botao botao-primario"><Filter /> Filtrar</button>
          {filtrando && <Link href="/imoveis" className="botao botao-neutro">Limpar</Link>}
        </div>
      </Form>

      {lista.length === 0 ? (
        <div className="cartao vazio">
          <b>{filtrando ? "Nenhum imóvel encontrado" : "Nenhum imóvel cadastrado"}</b>
          {filtrando
            ? <><span>Tente outro termo ou tire algum filtro.</span><Link href="/imoveis" className="botao botao-texto">Limpar filtros</Link></>
            : <><span>Cadastre as sedes, unidades, inspetorias e postos para reunir as obras e os orçamentos de cada local.</span>
                {cria && <Link href="/imoveis/novo" className="botao botao-primario"><Plus /> Cadastrar o primeiro imóvel</Link>}</>}
        </div>
      ) : (
        <div className="tabela-caixa surgir">
          <table className="tabela">
            <thead><tr><th>Imóvel</th><th>Tipo</th><th>Município</th><th className="dir">Obras</th><th className="dir">Orçamentos</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id} className={i.situacao === "inativo" ? "linha-inativa" : undefined}>
                  <td><Link href={`/imoveis/${i.id}`}><span className="forte">{i.nome}</span>{(i.codigo || i.endereco) && <><br /><span className="fraco">{[i.codigo, i.endereco].filter(Boolean).join(" · ")}</span></>}</Link></td>
                  <td>{ROTULO_TIPO_IMOVEL[i.tipo]}</td>
                  <td>{i.municipio}{i.uf ? ` / ${i.uf}` : ""}</td>
                  <td className="dir num">{i.obras}</td>
                  <td className="dir num">{i.orcamentos}</td>
                  <td><span className={`etiqueta ${i.situacao === "ativo" ? "et-verde" : "et-neutra"}`}>{ROTULO_SITUACAO_IMOVEL[i.situacao]}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
