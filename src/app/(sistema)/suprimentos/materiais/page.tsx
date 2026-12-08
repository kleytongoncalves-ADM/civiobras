import type { Metadata } from "next";
import Form from "next/form";
import Link from "@/componentes/Ligacao";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import { Box, Building2, ChevronLeft, ChevronRight, Layers, Pencil, Percent, Plus, Save, Search, ToggleRight } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { numero, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { listarMateriais, type Material } from "@/servicos/suprimentos";
import { acaoSalvarMaterial } from "../acoes";
import { TopoSuprimentos } from "../Topo";
import { comFiltros } from "../url";

export const metadata: Metadata = { title: "Materiais" };
const POR_PAGINA = 25;
type Busca = { busca?: string; grupo?: string; situacao?: string; pagina?: string; sel?: string; editar?: string };

export default async function Materiais({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "suprimentos.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa os suprimentos</b></div>;
  const todos = await listarMateriais(ator);
  const editar = pode(ator, "suprimentos.comprar");
  const grupos = [...new Set(todos.map((m) => m.grupo).filter((g): g is string => !!g))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const b = (q.busca ?? "").trim().toLowerCase();
  const filtrados = todos.filter((m) => (!b || m.descricao.toLowerCase().includes(b) || (m.codigo ?? "").toLowerCase().startsWith(b))
    && (!q.grupo || m.grupo === q.grupo) && (q.situacao === "todos" || (q.situacao === "inativos" ? !m.ativo : m.ativo)));
  const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Number(q.pagina) || 1));
  const visiveis = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const atuais = { busca: q.busca, grupo: q.grupo, situacao: q.situacao, pagina: pagina > 1 ? String(pagina) : undefined };
  const url = (m: Record<string, string | null | undefined>) => comFiltros("/suprimentos/materiais", atuais, m);
  const sel = q.sel === "novo" ? "novo" : todos.find((m) => m.id === q.sel) ?? null;
  const painel = sel === "novo" && editar ? <PainelEditar material={null} grupos={grupos} />
    : sel && sel !== "novo" ? (q.editar && editar ? <PainelEditar material={sel} grupos={grupos} /> : <PainelMaterial m={sel} editar={editar} url={url} />)
    : null;

  return (
    <ListaComPainel painel={painel} fechar={url({ sel: null })} rotulo="Material">
      <TopoSuprimentos ativa="materiais" acoes={editar && <Link href={url({ sel: "novo", editar: null })} scroll={false} className="botao botao-primario"><Plus /> Novo material</Link>} />
      <p className="cartao-sub" style={{ margin: "-6px 0 12px" }}>Catálogo dos materiais usados nas obras, com unidade, grupo e perda prevista.</p>
      <Form action="/suprimentos/materiais" scroll={false} className="sup-filtros">
        <div className="entrada-busca"><Search aria-hidden="true" /><input name="busca" defaultValue={q.busca ?? ""} className="entrada-texto" placeholder="Buscar por nome ou código" aria-label="Buscar material" /></div>
        <select name="grupo" defaultValue={q.grupo ?? ""} className="entrada-texto" aria-label="Grupo"><option value="">Todos os grupos</option>{grupos.map((g) => <option key={g} value={g}>{g}</option>)}</select>
        <select name="situacao" defaultValue={q.situacao ?? ""} className="entrada-texto" aria-label="Situação"><option value="">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todas as situações</option></select>
        <button className="botao botao-neutro">Filtrar</button>
      </Form>
      {visiveis.length === 0 ? (
        <div className="cartao vazio-guia"><Box aria-hidden="true" /><b>{todos.length ? "Nenhum material com estes filtros" : "Nenhum material no catálogo"}</b>
          {!todos.length && <span>Os materiais do orçamento aprovado entram pela aba Suprimentos da obra.</span>}</div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela tabela-compacta tabela-selecao">
            <thead><tr><th>Código</th><th>Material</th><th>Unidade</th><th>Grupo</th><th className="dir">Perda prevista</th><th>Situação</th></tr></thead>
            <tbody>{visiveis.map((m) => (
              <Selecionavel key={m.id} como="tr" href={url({ sel: m.id, editar: null })} selecionado={q.sel === m.id}>
                <td className="num">{m.codigo ?? "—"}</td>
                <td><b>{m.descricao}</b></td>
                <td>{unidadeMedida(m.unidade)}</td>
                <td>{m.grupo ?? "—"}</td>
                <td className="dir num">{numero(m.perdaPrevista, 1)}%</td>
                <td><span className={`etiqueta ${m.ativo ? "et-verde" : "et-neutra"}`}>{m.ativo ? "Ativo" : "Inativo"}</span></td>
              </Selecionavel>
            ))}</tbody>
          </table>
          <div className="paginacao">
            <span>Exibindo {visiveis.length} de {filtrados.length} {filtrados.length === 1 ? "material" : "materiais"}</span>
            {paginas > 1 && (
              <nav aria-label="Páginas">
                {pagina > 1 ? <Link href={url({ pagina: pagina === 2 ? null : String(pagina - 1) })} scroll={false} className="botao botao-neutro botao-pequeno" aria-label="Anterior"><ChevronLeft /></Link> : null}
                <span className="num">{pagina} de {paginas}</span>
                {pagina < paginas ? <Link href={url({ pagina: String(pagina + 1) })} scroll={false} className="botao botao-neutro botao-pequeno" aria-label="Próxima"><ChevronRight /></Link> : null}
              </nav>
            )}
          </div>
        </div>
      )}
    </ListaComPainel>
  );
}

function PainelMaterial({ m, editar, url }: { m: Material; editar: boolean; url: (x: Record<string, string | null | undefined>) => string }) {
  return (
    <>
      <PainelTopo titulo={m.descricao} subtitulo={m.codigo ?? undefined} />
      <div className="pl-dados">
        <PainelDado icone={<Box />} rotulo="Unidade" valor={unidadeMedida(m.unidade)} />
        <PainelDado icone={<Layers />} rotulo="Grupo" valor={m.grupo ?? "—"} />
        <PainelDado icone={<Percent />} rotulo="Perda prevista" valor={`${numero(m.perdaPrevista, 1)}%`} />
        <PainelDado icone={<ToggleRight />} rotulo="Situação" valor={<span className={`etiqueta ${m.ativo ? "et-verde" : "et-neutra"}`}>{m.ativo ? "Ativo" : "Inativo"}</span>} />
        <PainelDado icone={<Building2 />} rotulo="Obras com movimento" valor={m.obras || "Nenhuma"} />
      </div>
      {editar && <div className="pl-rodape"><Link href={url({ sel: m.id, editar: "1" })} scroll={false} className="botao botao-primario"><Pencil /> Editar material</Link></div>}
    </>
  );
}

function PainelEditar({ material: m, grupos }: { material: Material | null; grupos: string[] }) {
  return (
    <>
      <PainelTopo titulo={m ? "Editar material" : "Novo material"} subtitulo={m?.descricao} />
      <FormAcao acao={acaoSalvarMaterial.bind(null, m?.id ?? null)} className="form-gaveta" limpar={!m}>
        <div className="campo"><label htmlFor="mt-d">Descrição</label><input id="mt-d" name="descricao" defaultValue={m?.descricao ?? ""} className="entrada-texto" required /></div>
        <div className="form-gaveta-dupla">
          <div className="campo"><label htmlFor="mt-c">Código</label><input id="mt-c" name="codigo" defaultValue={m?.codigo ?? ""} className="entrada-texto num" /></div>
          <div className="campo"><label htmlFor="mt-u">Unidade</label><input id="mt-u" name="unidade" defaultValue={m?.unidade ?? ""} className="entrada-texto" required /></div>
        </div>
        <div className="form-gaveta-dupla">
          <div className="campo"><label htmlFor="mt-g">Grupo</label><input id="mt-g" name="grupo" list="mt-grupos" defaultValue={m?.grupo ?? ""} className="entrada-texto" placeholder="Agregados, cimento, aço" />
            <datalist id="mt-grupos">{grupos.map((g) => <option key={g} value={g} />)}</datalist></div>
          <div className="campo"><label htmlFor="mt-p">Perda prevista (%)</label><input id="mt-p" name="perdaPrevista" inputMode="decimal" defaultValue={m ? String(m.perdaPrevista).replace(".", ",") : "5"} className="entrada-texto num" /></div>
        </div>
        {m && <label className="opcao-check"><input type="checkbox" name="ativo" value="sim" defaultChecked={m.ativo} /> Ativo</label>}
        <div className="rodape-gaveta"><BotaoEnviar enviando="Salvando…">{m ? <><Save /> Salvar</> : <><Plus /> Incluir material</>}</BotaoEnviar></div>
      </FormAcao>
    </>
  );
}
