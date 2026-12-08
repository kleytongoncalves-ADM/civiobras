import type { Metadata } from "next";
import Form from "next/form";
import Link from "@/componentes/Ligacao";
import { Download } from "lucide-react";
import { dataCurta, unidadeMedida } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { coberturaDasClasses, matrizDoCatalogo } from "@/servicos/matriz-classificacao";
import { pode } from "@/servicos/permissoes";
import { TIPOS_OBRA, liberado } from "@/servicos/planta/tipos-obra";
import { ROTULO_FONTE } from "@/servicos/precos";
import { ROTULO_CONFERENCIA, pct } from "../cobertura/rotulos";

export const metadata: Metadata = { title: "Classificação dos serviços" };

const n = (v: number) => v.toLocaleString("pt-BR");
const ROTULO_REVISAO: Record<string, [string, string]> = {
  a_revisar: ["A revisar", "et-laranja"], validado: ["Validado", "et-verde"], sem_classe: ["Sem classe", "et-neutra"],
};

type Busca = { tipo?: string; pendentes?: string };

export default async function Classificacao({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa a base de preços</b>Peça o acesso ao administrador do sistema.</div>;
  const [cl, m] = await Promise.all([coberturaDasClasses(ator), matrizDoCatalogo(ator)]);
  const tipos = TIPOS_OBRA.filter(liberado);
  const tipo = tipos.find((t) => t.id === q.tipo);
  const pendentes = q.pendentes === "1";
  const linhas = m.linhas.filter((l) => (!tipo || l.tiposObra.includes(tipo.nome)) && (!pendentes || l.cobertura !== "ok"));
  const conferidas = m.linhas.filter((l) => l.cobertura === "ok").length;
  const revisar = cl.revisar.filter((g) => g.situacao === "a_revisar");

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Base de preços</div>
          <h1 className="titulo">Classificação dos serviços</h1>
          <p className="subtitulo">SINAPI, SICRO e SCO-Rio com a hierarquia de cada base e uma classe comum, grupo no catálogo, regra de quantitativo e etapa sugerida.</p>
        </div>
        <a href="/precos/classificacao/excel" className="botao"><Download /> Exportar Excel</a>
      </div>

      <nav className="abas" aria-label="Seções da base de preços">
        {[["composicoes", "Composições"], ["insumos", "Insumos"], ["proprias", "Próprias"], ["cargas", "Cargas"]].map(([v, r]) => (
          <Link key={v} href={`/precos?ver=${v}`} className="aba">{r}</Link>
        ))}
        <Link href="/precos/cobertura" className="aba">Cobertura</Link>
        <Link href="/precos/classificacao" className="aba aba-ativa" aria-current="page">Classificação</Link>
      </nav>

      <div className="indicadores" style={{ marginBottom: 18 }}>
        {cl.fontes.map((f) => (
          <div key={f.fonte} className="indicador"><span>{ROTULO_FONTE[f.fonte]} com classe</span><b className="num">{pct(f.comClasse, f.total)}</b><small>{n(f.comClasse)} de {n(f.total)} composições</small></div>
        ))}
        <div className="indicador"><span>Grupos a revisar</span><b className="num">{revisar.length}</b><small>{n(revisar.reduce((s, g) => s + g.composicoes, 0))} composições sem classe</small></div>
        <div className="indicador"><span>Serviços do catálogo</span><b className="num">{pct(conferidas, m.linhas.length)}</b><small>{n(conferidas)} de {n(m.linhas.length)} conferidos com preço e unidade</small></div>
      </div>

      <h2 className="cartao-titulo" style={{ margin: "4px 0" }}>Catálogo do modo construção</h2>
      <Form action="/precos/classificacao" scroll={false} className="form-linha" style={{ margin: "8px 0 10px" }}>
        <select name="tipo" className="entrada-texto" defaultValue={tipo?.id ?? ""} aria-label="Tipo de obra" style={{ width: 240 }}>
          <option value="">Todos os tipos de obra</option>
          {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5 }}><input type="checkbox" name="pendentes" value="1" defaultChecked={pendentes} /> Só com pendência</label>
        <button className="botao botao-neutro">Filtrar</button>
      </Form>
      {linhas.length === 0 ? <div className="cartao vazio"><b>Nenhum serviço com esse filtro</b></div> : (
        <div className="tabela-caixa" style={{ marginBottom: 22 }}>
          <table className="tabela tabela-compacta">
            <thead><tr><th>Item do catálogo</th><th>Serviço</th><th>Referência e classificação</th><th>Quantitativo</th><th>Etapa sugerida</th><th>Situação</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={`${l.item}|${l.servico}|${l.ref}|${l.condicao ?? ""}`}>
                  <td>{l.itemNome}<small className="fraco" style={{ display: "block" }}>{l.grupoCatalogo}{l.tiposObra.length ? ` · ${l.tiposObra.length === 1 ? l.tiposObra[0] : `${l.tiposObra.length} tipos de obra`}` : ""}</small></td>
                  <td>{l.servico}{l.condicao && <small className="fraco" style={{ display: "block" }}>{l.condicao}</small>}</td>
                  <td>
                    <span className="num">{ROTULO_FONTE[l.fonte]} {l.codigo.replace(/^i:/, "")}</span>
                    <small className="fraco" style={{ display: "block" }}>
                      {l.classeOrigem && <span className="etiqueta et-azul etiqueta-mini" style={{ marginRight: 4 }}>{l.classeOrigem}</span>}
                      {l.grupoOrigem ?? (l.fonte === "sinapi" ? "Sem grupo" : "")}
                    </small>
                  </td>
                  <td>{l.medida}<small className="fraco" style={{ display: "block" }}>{unidadeMedida(l.unidadeRegra)}</small></td>
                  <td>{l.etapa}</td>
                  <td><span className={`etiqueta ${ROTULO_CONFERENCIA[l.cobertura][1]}`}>{ROTULO_CONFERENCIA[l.cobertura][0]}</span>
                    {l.cobertura !== "ok" && <small className="fraco" style={{ display: "block", marginTop: 3 }}>{l.evidencia}</small>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="cartao-titulo" style={{ margin: "4px 0" }}>Classes</h2>
      <p className="subtitulo" style={{ marginBottom: 8 }}>As 29 classes do manual de metodologias da Caixa, usadas como classificação comum das três bases. No SICRO a classe vem do grupo de serviço do DNIT; no SCO-Rio, da família.</p>
      <div className="tabela-caixa" style={{ marginBottom: 22 }}>
        <table className="tabela tabela-compacta">
          <thead><tr><th>Classe</th><th>Nome oficial</th><th className="dir">Grupos</th><th className="dir">SINAPI</th><th className="dir">SICRO</th><th className="dir">SCO-Rio</th><th className="dir">Candidata em grupos a revisar</th></tr></thead>
          <tbody>
            {cl.classes.map((c) => (
              <tr key={c.sigla}>
                <td className="num forte"><Link href={`/precos?ver=composicoes&classe=${c.sigla}`} className="link-item">{c.sigla}</Link></td>
                <td>{c.nome}</td>
                <td className="dir num">{c.grupos || "—"}</td>
                {(["sinapi", "sicro", "sco"] as const).map((f) => <td key={f} className="dir num">{c.composicoes[f] ? n(c.composicoes[f]) : <span className="fraco">—</span>}</td>)}
                <td className="dir num">{c.aRevisar || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="cartao-titulo" style={{ margin: "4px 0" }}>Grupos sem classe definida</h2>
      <p className="subtitulo" style={{ marginBottom: 8 }}>O grupo cabe em mais de uma classe ou não tem equivalente. As composições ficam sem classe, com preço e grupo preservados, até a validação na área da plataforma.</p>
      <div className="tabela-caixa">
        <table className="tabela tabela-compacta">
          <thead><tr><th>Base</th><th>Grupo publicado</th><th>Classes possíveis</th><th className="dir">Composições</th><th>Situação</th><th>Observação</th></tr></thead>
          <tbody>
            {cl.revisar.map((g) => (
              <tr key={`${g.fonte}|${g.grupo}`}>
                <td>{ROTULO_FONTE[g.fonte]}</td>
                <td>{g.fonte === "sinapi" ? <Link href={`/precos?ver=composicoes&grupo=${encodeURIComponent(g.grupo)}`} className="link-item">{g.grupo}</Link> : `${g.grupo} · ${g.nome}`}</td>
                <td className="num">{g.situacao === "validado" ? g.classe : g.candidatas.join(", ") || "—"}</td>
                <td className="dir num">{n(g.composicoes)}</td>
                <td><span className={`etiqueta ${ROTULO_REVISAO[g.situacao]?.[1] ?? ""}`}>{ROTULO_REVISAO[g.situacao]?.[0] ?? g.situacao}</span>
                  {g.validadoEm && <small className="fraco" style={{ display: "block" }}>{g.validadoPor ?? ""} · {dataCurta(new Date(g.validadoEm).toISOString().slice(0, 10))}</small>}</td>
                <td className="fraco">{g.observacao ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
