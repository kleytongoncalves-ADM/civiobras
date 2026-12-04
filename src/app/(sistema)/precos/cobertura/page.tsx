import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { Download } from "lucide-react";
import { dataHora, mesAno, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode } from "@/servicos/permissoes";
import { coberturaDasBases, type Pendencia } from "@/servicos/catalogo-bases";
import { ROTULO_CONFERENCIA, ROTULO_FONTE_CURTO, ROTULO_SITUACAO_MATRIZ, pct } from "./rotulos";

export const metadata: Metadata = { title: "Cobertura das bases" };

const LIMITE = 150;
const n = (v: number) => v.toLocaleString("pt-BR");

function ListaPendencias({ titulo, texto, itens }: { titulo: string; texto: string; itens: Pendencia[] }) {
  return (
    <details className="cartao" style={{ marginBottom: 14 }}>
      <summary><b>{titulo}</b> <span className="etiqueta">{n(itens.length)}</span></summary>
      <p className="subtitulo" style={{ margin: "8px 0" }}>{texto}{itens.length > LIMITE ? ` Mostrando ${LIMITE}; a lista completa está na planilha.` : ""}</p>
      {itens.length > 0 && (
        <div className="tabela-caixa">
          <table className="tabela tabela-compacta">
            <thead><tr><th>Fonte</th><th>Tipo</th><th>Código</th><th>Descrição</th><th>Unid.</th><th>Motivo</th></tr></thead>
            <tbody>
              {itens.slice(0, LIMITE).map((p) => (
                <tr key={`${p.fonte}:${p.tipo}:${p.codigo}`}>
                  <td>{ROTULO_FONTE_CURTO[p.fonte] ?? p.fonte}</td><td>{p.tipo === "insumo" ? "Insumo" : "Composição"}</td>
                  <td className="num">{p.codigo}</td><td>{p.descricao}</td><td>{unidadeMedida(p.unidade)}</td><td>{p.motivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

export default async function CoberturaBases() {
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa a base de preços</b>Peça o acesso ao administrador do sistema.</div>;
  const c = await coberturaDasBases(ator);
  const fontes = [...new Set(c.tabelas.map((t) => t.fonte))];
  const problemas = c.catalogo.filter((r) => r.situacao !== "ok");

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Base de preços</div>
          <h1 className="titulo">Cobertura das bases</h1>
          <p className="subtitulo">Levantado em {dataHora(new Date(c.geradoEm))} a partir das bases liberadas.</p>
        </div>
        <a href="/precos/cobertura/excel" className="botao"><Download /> Exportar Excel</a>
      </div>

      <nav className="abas" aria-label="Seções da base de preços">
        {[["composicoes", "Composições"], ["insumos", "Insumos"], ["proprias", "Próprias"], ["cargas", "Cargas"]].map(([v, r]) => (
          <Link key={v} href={`/precos?ver=${v}`} className="aba">{r}</Link>
        ))}
        <Link href="/precos/cobertura" className="aba aba-ativa" aria-current="page">Cobertura</Link>
      </nav>

      <h2 className="cartao-titulo" style={{ margin: "18px 0 4px" }}>Por tabela</h2>
      <p className="subtitulo" style={{ marginBottom: 8 }}>Carregados no banco, alcançados pela busca e utilizáveis (com preço válido na competência).</p>
      <div className="tabela-caixa" style={{ marginBottom: 20 }}>
        <table className="tabela tabela-compacta">
          <thead><tr>
            <th>Fonte</th><th>Competência</th><th>Regime</th>
            <th className="dir">Composições</th><th className="dir">Com preço</th><th className="dir">Sem estrutura</th><th className="dir">Insumo sem preço</th>
            <th className="dir">Insumos</th><th className="dir">Com preço</th><th className="dir">Pesquisáveis</th><th className="dir">Utilizáveis</th>
          </tr></thead>
          <tbody>
            {c.tabelas.map((t) => (
              <tr key={t.tabelaId}>
                <td><b>{ROTULO_FONTE_CURTO[t.fonte] ?? t.fonte}</b><br /><small>{t.localidade}</small></td><td>{mesAno(`${t.mes}-01`)}</td><td>{t.regime === "desonerado" ? "Desonerado" : "Não desonerado"}</td>
                <td className="dir num">{n(t.composicoes.carregadas)}</td><td className="dir num">{n(t.composicoes.comPreco)}</td>
                <td className="dir num">{n(t.composicoes.semEstrutura)}</td><td className="dir num">{n(t.composicoes.insumoSemPreco)}</td>
                <td className="dir num">{n(t.insumos.carregados)}</td><td className="dir num">{n(t.insumos.comPreco)}</td>
                <td className="dir num">{n(t.composicoes.pesquisaveis + t.insumos.pesquisaveis)}</td>
                <td className="dir num forte">{n(t.utilizaveis)} <span style={{ color: "var(--texto-suave)" }}>({pct(t.utilizaveis, t.carregados)})</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="cartao-titulo" style={{ margin: "18px 0 4px" }}>Por especialidade</h2>
      <p className="subtitulo" style={{ marginBottom: 8 }}>Registros com preço que o caminho &quot;O que você quer executar?&quot; oferece em cada disciplina, na competência mais recente.</p>
      <div className="tabela-caixa" style={{ marginBottom: 20 }}>
        <table className="tabela tabela-compacta">
          <thead><tr><th>Tipo de obra</th><th>Disciplina</th>{fontes.map((f) => <th key={f} className="dir">{ROTULO_FONTE_CURTO[f]}</th>)}<th>Situação</th></tr></thead>
          <tbody>
            {c.matriz.map((l) => (
              <tr key={`${l.contexto}:${l.disciplina}`}>
                <td>{l.contexto}</td><td>{l.disciplina}</td>
                {fontes.map((f) => <td key={f} className="dir num">{n(l.porFonte[f]?.comPreco ?? 0)}<span style={{ color: "var(--texto-suave)" }}> / {n(l.porFonte[f]?.encontrados ?? 0)}</span></td>)}
                <td><span className={`etiqueta ${ROTULO_SITUACAO_MATRIZ[l.situacao][1]}`}>{ROTULO_SITUACAO_MATRIZ[l.situacao][0]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="cartao-titulo" style={{ margin: "18px 0 4px" }}>Catálogo do modo construção</h2>
      <p className="subtitulo" style={{ marginBottom: 8 }}>
        {n(c.catalogo.length)} usos de código conferidos; {n(c.catalogo.length - problemas.length)} sem pendência.
      </p>
      {problemas.length > 0 && (
        <div className="tabela-caixa" style={{ marginBottom: 20 }}>
          <table className="tabela tabela-compacta">
            <thead><tr><th>Item</th><th>Serviço</th><th>Referência</th><th>Situação</th><th>Detalhe</th></tr></thead>
            <tbody>
              {problemas.map((r) => (
                <tr key={`${r.item}:${r.regra}:${r.ref}`}>
                  <td>{r.item}</td><td>{r.regra}</td><td className="num">{r.ref}</td>
                  <td><span className={`etiqueta ${ROTULO_CONFERENCIA[r.situacao][1]}`}>{ROTULO_CONFERENCIA[r.situacao][0]}</span></td><td>{r.detalhe}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="cartao-titulo" style={{ margin: "18px 0 4px" }}>Listas individuais</h2>
      <ListaPendencias titulo="Sem preço válido" texto="Registros carregados que não entram no orçamento nesta competência." itens={c.pendencias} />
      <ListaPendencias titulo="Sem classificação" texto="Composições sem grupo na base oficial; aparecem na busca, mas não nos filtros por disciplina." itens={c.semAssunto} />
      <ListaPendencias titulo="Quantidade informada" texto="Serviços sem medida no desenho (unidade, verba, mês, hora): entram com quantidade digitada." itens={c.quantidadeInformada} />
      <details className="cartao" style={{ marginBottom: 14 }}>
        <summary><b>Códigos que podem ser confundidos</b> <span className="etiqueta">{n(c.confundiveis.length)}</span></summary>
        {c.confundiveis.length === 0 ? <p className="subtitulo" style={{ marginTop: 8 }}>Nenhum código repetido entre as bases carregadas.</p> : (
          <div className="tabela-caixa" style={{ marginTop: 8 }}>
            <table className="tabela tabela-compacta">
              <thead><tr><th>Código</th><th>Ocorrências</th><th>Observação</th></tr></thead>
              <tbody>{c.confundiveis.slice(0, LIMITE).map((x) => <tr key={x.codigo}><td className="num">{x.codigo}</td><td>{x.ocorrencias}</td><td>{x.motivo}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </details>
    </>
  );
}
