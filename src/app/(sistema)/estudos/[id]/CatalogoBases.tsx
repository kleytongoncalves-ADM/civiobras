"use client";

/**
 * Catálogo das bases carregadas (SINAPI, SICRO e SCO-Rio) dentro do modo construção.
 * Dois caminhos: "O que você quer executar?" (tipo de obra → disciplina → atividade) e "Buscar em todo o catálogo".
 * A ficha mostra a descrição oficial, a versão do preço e o que a composição já inclui; o lançamento confere a
 * dupla contagem antes de entrar. Nada aqui inventa código, preço ou equivalência: tudo vem do banco.
 */
import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Columns2, Plus, Search, TriangleAlert, X } from "lucide-react";
import { moeda, unidadeMedida } from "@/lib/formato";
import type { BaseUsada, Duplicidade, Ficha, Registro, ResultadoCatalogo } from "@/servicos/catalogo-bases";
import { CONTEXTOS, CONTEXTO_DO_ESTUDO, contextoPorId, etapaDaDisciplina } from "@/servicos/planta/contextos";
import { ROTULO_CLASSE, ROTULO_ESCOPO, ROTULO_FONTE_REF, ROTULO_NATUREZA, ROTULO_USO, classeDaUnidade, mesmaUnidade, type FonteRef } from "@/servicos/planta/referencias";
import { MEDIDAS_POR_CLASSE, ROTULO_MEDIDA, n2, type BasesDoEstudo, type ItemManual, type Preco } from "@/servicos/planta/quantitativos";
import type { Medida } from "@/servicos/planta/catalogo";
import { acaoBasesDisponiveis, acaoBuscarCatalogo, acaoConferirDuplicidade, acaoConsultarPreco, acaoFichaReferencia, type FiltroTela } from "../acoes";

export type DestinoElemento = { id: string; nome: string; medir: (m: Medida) => number | null };
export type Troca = { rotulo: string; unidade: string; codigoAtual: string | null; aoUsar: (p: Preco) => void };

type Props = {
  estudoId: string; tipoEstudo: string; bdi: string; somenteLeitura: boolean;
  bases: BaseUsada[]; escolhidas: BasesDoEstudo; aoEscolherBase: (fonte: "sinapi" | "sicro" | "sco", tabelaId: string) => void;
  /** Elemento selecionado: o item pode entrar ligado a uma medida dele. */
  elemento: DestinoElemento | null;
  /** Trocar a referência de um serviço já medido (filtra pela unidade do serviço). */
  troca: Troca | null; aoCancelarTroca: () => void;
  /** O que já está lançado no destino, para conferir dupla contagem. */
  existentes: { ref: string; rotulo: string }[];
  etapas: string[];
  aoLancar: (item: ItemManual, preco: Preco) => void;
};

const NATUREZAS: { valor: string; nome: string }[] = [
  { valor: "", nome: "Tudo" }, { valor: "servico", nome: "Serviços" }, { valor: "material", nome: "Materiais" },
  { valor: "mao_de_obra", nome: "Mão de obra" }, { valor: "equipamento", nome: "Equipamentos" },
];
const comp = (b: BaseUsada) => `${b.mes.slice(5)}/${b.mes.slice(0, 4)}`;
const regime = (r: string) => (r === "desonerado" ? "desonerado" : "não desonerado");
let seq = 0;
const novoId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

export function CatalogoBases(p: Props) {
  const [caminho, setCaminho] = useState<"executar" | "todo">(p.troca ? "todo" : "executar");
  const [contexto, setContexto] = useState(CONTEXTO_DO_ESTUDO[p.tipoEstudo] ?? "edificacao");
  const [disciplina, setDisciplina] = useState<string | null>(null);
  const [atividade, setAtividade] = useState<string | null>(null);
  const [termo, setTermo] = useState("");
  const [natureza, setNatureza] = useState("");
  const [fonte, setFonte] = useState("");
  const [res, setRes] = useState<ResultadoCatalogo | null>(null);
  const [buscado, setBuscado] = useState<{ termo: string; caminho: string } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [comparar, setComparar] = useState<Registro[]>([]);
  const [vendoComparacao, setVendoComparacao] = useState(false);
  const [ficha, setFicha] = useState<{ f: Ficha; comBdi: number | null } | null>(null);
  const [disponiveis, setDisponiveis] = useState<BaseUsada[] | null>(null);
  const [verBases, setVerBases] = useState(false);
  const pedido = useRef(0);
  const ctx = contextoPorId(contexto);
  const disc = ctx?.disciplinas.find((d) => d.id === disciplina) ?? null;


  async function buscar(extra: Partial<FiltroTela> = {}, desloc = 0) {
    const f: FiltroTela = {
      termo, todo: caminho === "todo", contexto, disciplina, atividade, natureza: (natureza || null) as FiltroTela["natureza"], fonte: fonte || null,
      unidade: p.troca?.unidade ?? null, limite: 30, deslocamento: desloc, ...extra,
    };
    if (!f.todo && !f.termo && !f.atividade && !f.disciplina) { setErro("Escolha uma disciplina ou digite o que procura."); return; }
    if (f.todo && !f.termo?.trim()) { setErro("Digite um código, nome ou característica (ex.: tubo DN 100)."); return; }
    const n = ++pedido.current;
    setCarregando(true); setErro("");
    const r = await acaoBuscarCatalogo(p.estudoId, f, p.escolhidas);
    if (n !== pedido.current) return;
    setCarregando(false);
    if ("erro" in r && r.erro) { setErro(r.erro); return; }
    if (!("resultado" in r) || !r.resultado) return;
    setRes(desloc && res ? { ...r.resultado, registros: [...res.registros, ...r.resultado.registros] } : r.resultado);
    setBuscado({ termo: f.termo ?? "", caminho: f.todo ? "todo" : "executar" });
    setFicha(null); setVendoComparacao(false);
  }

  async function abrir(ref: string) {
    setCarregando(true); setErro("");
    const r = await acaoFichaReferencia(p.estudoId, ref, p.escolhidas);
    setCarregando(false);
    if ("erro" in r && r.erro) { setErro(r.erro); return; }
    if ("ficha" in r && r.ficha) setFicha({ f: r.ficha, comBdi: r.comBdi ?? null });
  }

  async function abrirBases() {
    setVerBases((v) => !v);
    if (!disponiveis) { const r = await acaoBasesDisponiveis(p.estudoId); if ("disponiveis" in r && r.disponiveis) setDisponiveis(r.disponiveis); }
  }

  // Opções que variam entre os resultados do mesmo diâmetro: pedem confirmação técnica antes de escolher.
  const variacao = useMemo(() => {
    if (!res || res.registros.length < 2) return [];
    const alvo = res.interpretacao.diametro ? res.registros.filter((r) => r.diametro) : res.registros.slice(0, 8);
    if (alvo.length < 2) return [];
    const campos: [keyof Registro["caracteristicas"], string][] = [["material", "material"], ["aplicacao", "aplicação"], ["junta", "junta"], ["classe", "classe"], ["escopo", "fornecimento ou instalação"]];
    return campos.filter(([k]) => new Set(alvo.map((r) => r.caracteristicas[k] ?? "—")).size > 1).map(([, nome]) => nome);
  }, [res]);

  const principal = p.bases.find((b) => b.principal);
  const marcarComparar = (r: Registro) => setComparar((c) => c.some((x) => x.ref === r.ref && x.fonte === r.fonte) ? c.filter((x) => !(x.ref === r.ref && x.fonte === r.fonte)) : c.length >= 4 ? c : [...c, r]);

  return (
    <div className="mc-secao mc-cat">
      {p.troca && (
        <div className="mc-cat-troca">
          <span>Trocar a referência de <b>{p.troca.rotulo}</b> · medido em {unidadeMedida(p.troca.unidade)}</span>
          <button type="button" className="mc-cat-link" onClick={p.aoCancelarTroca}><X /> Cancelar</button>
        </div>
      )}

      <div className="mc-cat-bases">
        <div className="mc-cat-bases-topo">
          <span>Bases em uso</span>
          <button type="button" className="mc-cat-link" onClick={abrirBases}>{verBases ? "Fechar" : "Trocar competência"}</button>
        </div>
        <ul>
          {p.bases.map((b) => (
            <li key={b.tabelaId}>
              <b>{ROTULO_FONTE_REF[b.fonte as FonteRef] ?? b.fonte}</b> {b.localidade} · {comp(b)} · {regime(b.regime)}{b.principal ? " · principal" : ""}
              {b.regimeDiferente && <small> (só há tabela {regime(b.regime)} desta fonte)</small>}
              {verBases && !b.principal && disponiveis && (
                <select aria-label={`Competência ${b.fonte}`} disabled={p.somenteLeitura} value={b.tabelaId}
                  onChange={(e) => p.aoEscolherBase(b.fonte as "sinapi" | "sicro" | "sco", e.target.value)}>
                  {disponiveis.filter((d) => d.fonte === b.fonte).map((d) => <option key={d.tabelaId} value={d.tabelaId}>{comp(d)} · {regime(d.regime)}</option>)}
                </select>
              )}
            </li>
          ))}
        </ul>
        {p.bases.length < 3 && <small className="mc-nota">Fontes sem tabela liberada na UF da base principal não aparecem.</small>}
      </div>

      {!p.troca && (
        <div className="mc-cat-caminhos" role="tablist">
          <button type="button" role="tab" aria-selected={caminho === "executar"} className={caminho === "executar" ? "ativo" : ""} onClick={() => setCaminho("executar")}>O que você quer executar?</button>
          <button type="button" role="tab" aria-selected={caminho === "todo"} className={caminho === "todo" ? "ativo" : ""} onClick={() => setCaminho("todo")}>Buscar em todo o catálogo</button>
        </div>
      )}

      {caminho === "executar" && !p.troca && (
        <div className="mc-cat-executar">
          <label><span>Tipo de obra</span>
            <select value={contexto} onChange={(e) => { setContexto(e.target.value); setDisciplina(null); setAtividade(null); }}>
              {CONTEXTOS.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <div className="mc-cat-chips" aria-label="Disciplina">
            {ctx?.disciplinas.map((d) => (
              <button key={d.id} type="button" className={disciplina === d.id ? "ativo" : ""} onClick={() => { const nova = disciplina === d.id ? null : d.id; setDisciplina(nova); setAtividade(null); if (nova) buscar({ disciplina: nova, atividade: null }); }}>{d.nome}</button>
            ))}
          </div>
          {disc && (
            <div className="mc-cat-chips mc-cat-chips-sub" aria-label="Família">
              {disc.atividades.map((a) => (
                <button key={a.id} type="button" className={atividade === a.id ? "ativo" : ""} onClick={() => { const nova = atividade === a.id ? null : a.id; setAtividade(nova); buscar({ atividade: nova }); }}>{a.nome}</button>
              ))}
            </div>
          )}
        </div>
      )}

      <form className="mc-cat-busca" onSubmit={(e) => { e.preventDefault(); buscar(); }}>
        <Search />
        <input value={termo} onChange={(e) => setTermo(e.target.value)} placeholder={caminho === "todo" ? "Código, nome ou característica (ex.: tubo DN 100)" : "Refinar (opcional)"} aria-label="Buscar no catálogo" />
        <button type="submit" className="botao botao-primario mc-botao" disabled={carregando}>Buscar</button>
      </form>
      <div className="mc-cat-filtros">
        <select aria-label="Natureza" value={natureza} onChange={(e) => setNatureza(e.target.value)}>
          {NATUREZAS.map((n) => <option key={n.valor} value={n.valor}>{n.nome}</option>)}
        </select>
        <select aria-label="Fonte" value={fonte} onChange={(e) => setFonte(e.target.value)}>
          <option value="">Todas as fontes</option>
          {p.bases.map((b) => <option key={b.fonte} value={b.fonte}>{ROTULO_FONTE_REF[b.fonte as FonteRef]}</option>)}
        </select>
        {comparar.length > 0 && (
          <button type="button" className="botao botao-neutro mc-botao" onClick={() => { setVendoComparacao(true); setFicha(null); }}><Columns2 /> Comparar ({comparar.length})</button>
        )}
      </div>
      {erro && <p className="mc-cat-erro" role="alert">{erro}</p>}
      {carregando && <p className="mc-nota">Consultando as bases…</p>}

      {vendoComparacao ? (
        <Comparacao registros={comparar} aoAbrir={(r) => abrir(r.ref)} aoRemover={marcarComparar} aoVoltar={() => setVendoComparacao(false)} />
      ) : ficha ? (
        <FichaRef {...p} ficha={ficha.f} comBdi={ficha.comBdi} etapaPadrao={etapaDaDisciplina(disciplina)} aoVoltar={() => setFicha(null)} aoAbrir={abrir} />
      ) : res && buscado ? (
        <div className="mc-cat-lista">
          {res.total === 0 ? (
            <div className="mc-cat-vazio">
              <b>Nenhuma referência compatível encontrada nas bases carregadas.</b>
              {buscado.termo && <span>Você buscou: “{buscado.termo}”. O texto fica guardado para refinar.</span>}
              {p.troca && <span>Só aparecem referências medidas em {unidadeMedida(p.troca.unidade)}.</span>}
              <div className="mc-cat-acoes">
                {buscado.caminho === "executar" && <button type="button" className="mc-cat-link" onClick={() => { setCaminho("todo"); buscar({ todo: true }); }}>Buscar em todo o catálogo</button>}
                {res.interpretacao.diametro && <button type="button" className="mc-cat-link" onClick={() => { const t = termo.replace(/\b(dn|d\s*=|ø)\s*\d+(\s*mm)?|\d+\s*mm/gi, "").trim(); setTermo(t); buscar({ termo: t }); }}>Buscar sem o diâmetro</button>}
                {natureza && <button type="button" className="mc-cat-link" onClick={() => { setNatureza(""); buscar({ natureza: null }); }}>Incluir todas as naturezas</button>}
                {fonte && <button type="button" className="mc-cat-link" onClick={() => { setFonte(""); buscar({ fonte: null }); }}>Incluir todas as fontes</button>}
              </div>
            </div>
          ) : (
            <>
              <p className="mc-cat-resumo">
                {res.total} {res.total === 1 ? "referência" : "referências"} em {Object.entries(res.porFonte).map(([f, n]) => `${ROTULO_FONTE_REF[f as FonteRef] ?? f} (${n})`).join(", ")}
                {res.interpretacao.diametro && <> · diâmetro {res.interpretacao.diametro.valor} mm {res.interpretacao.diametro.nominal ? "nominal (DN)" : "informado"}</>}
                {res.interpretacao.grupos.length > 0 && res.interpretacao.grupos.some((g) => g.length > 1) && <> · também por: {res.interpretacao.grupos.filter((g) => g.length > 1).map((g) => g.slice(1).join(", ")).join("; ")}</>}
              </p>
              {variacao.length > 0 && (
                <div className="mc-cat-alerta">
                  <TriangleAlert /> <span><b>Opções que precisam de confirmação técnica.</b> Variam {variacao.join(", ")}. Compare antes de escolher.</span>
                  <button type="button" className="mc-cat-link" onClick={() => { setComparar(res.registros.filter((r) => !res.interpretacao.diametro || r.diametro).slice(0, 4)); setVendoComparacao(true); }}>Comparar as primeiras</button>
                </div>
              )}
              {res.semPreco > 0 && <p className="mc-cat-aviso">{res.semPreco} desta página {res.semPreco === 1 ? "está" : "estão"} sem preço válido na competência. Aparecem marcadas e não entram no orçamento.</p>}
              <ul>
                {res.registros.map((r) => {
                  const marcado = comparar.some((x) => x.ref === r.ref && x.fonte === r.fonte);
                  return (
                    <li key={`${r.fonte}:${r.tipo}:${r.codigo}`} className={r.situacao === "sem_preco" ? "sem-preco" : ""}>
                      <button type="button" className="mc-cat-item" onClick={() => abrir(r.ref)}>
                        <span className="mc-cat-nome">{r.nome}</span>
                        <span className="mc-cat-meta">
                          <b>{ROTULO_FONTE_REF[r.fonte]} {r.codigo}</b> · {r.tipo === "insumo" ? ROTULO_NATUREZA[r.natureza] : "Serviço"} · {unidadeMedida(r.unidade)} ·{" "}
                          {r.custo != null ? <span className="num">{moeda(Number(r.custo))}</span> : <span className="mc-cat-sempreco">sem preço</span>} · {r.mes.slice(5)}/{r.mes.slice(0, 4)}
                        </span>
                        <span className="mc-cat-tags">
                          {r.diametro && <i className={r.diametro}>{r.diametro === "nominal" ? `DN ${r.caracteristicas.dn}` : `${r.caracteristicas.dimensao ?? r.caracteristicas.dn} mm informado`}</i>}
                          {r.caracteristicas.material && <i>{r.caracteristicas.material}</i>}
                          {r.caracteristicas.aplicacao && <i>{r.caracteristicas.aplicacao}</i>}
                          {r.caracteristicas.escopo && <i>{ROTULO_ESCOPO[r.caracteristicas.escopo]}</i>}
                          {r.situacao === "sem_preco" && r.motivo && <i className="alerta">{r.motivo}</i>}
                        </span>
                      </button>
                      <label className="mc-cat-comparar" title="Comparar">
                        <input type="checkbox" checked={marcado} disabled={!marcado && comparar.length >= 4} onChange={() => marcarComparar(r)} /> Comparar
                      </label>
                    </li>
                  );
                })}
              </ul>
              {res.registros.length < res.total && <button type="button" className="botao botao-neutro mc-botao" disabled={carregando} onClick={() => buscar({}, res.registros.length)}>Mostrar mais ({res.total - res.registros.length})</button>}
            </>
          )}
        </div>
      ) : (
        <p className="mc-vazio">
          {caminho === "executar" ? "Escolha a disciplina e a família do que vai executar. Mobilização, administração local, ensaios e equipamentos ficam em Administração." : `Busca por código, descrição, nome usual, sigla ou característica, em ${p.bases.map((b) => ROTULO_FONTE_REF[b.fonte as FonteRef]).join(", ")}${principal ? `, na competência de cada base` : ""}.`}
        </p>
      )}
    </div>
  );
}

function Comparacao({ registros, aoAbrir, aoRemover, aoVoltar }: { registros: Registro[]; aoAbrir: (r: Registro) => void; aoRemover: (r: Registro) => void; aoVoltar: () => void }) {
  const linhas: [string, (r: Registro) => string][] = [
    ["Fonte e código", (r) => `${ROTULO_FONTE_REF[r.fonte]} ${r.codigo}`],
    ["Natureza", (r) => (r.tipo === "insumo" ? ROTULO_NATUREZA[r.natureza] : "Serviço")],
    ["Unidade", (r) => unidadeMedida(r.unidade)],
    ["Custo sem BDI", (r) => (r.custo != null ? moeda(Number(r.custo)) : `Sem preço${r.motivo ? `: ${r.motivo.toLowerCase()}` : ""}`)],
    ["Competência", (r) => `${r.mes.slice(5)}/${r.mes.slice(0, 4)} · ${regime(r.regime)} · ${r.localidade}`],
    ["Diâmetro", (r) => (r.caracteristicas.dn != null ? `DN ${r.caracteristicas.dn}` : r.caracteristicas.dimensao != null ? `${r.caracteristicas.dimensao} mm (informado)` : "—")],
    ["Material", (r) => r.caracteristicas.material ?? "—"],
    ["Aplicação", (r) => r.caracteristicas.aplicacao ?? "—"],
    ["Classe", (r) => r.caracteristicas.classe ?? "—"],
    ["Junta", (r) => r.caracteristicas.junta ?? "—"],
    ["Escopo", (r) => (r.caracteristicas.escopo ? ROTULO_ESCOPO[r.caracteristicas.escopo] : "—")],
    ["Usos", (r) => r.usos.map((u) => ROTULO_USO[u]).join(", ")],
  ];
  if (!registros.length) return <div className="mc-cat-lista"><button type="button" className="mc-cat-link" onClick={aoVoltar}><ArrowLeft /> Voltar</button><p className="mc-vazio">Marque até 4 referências para comparar.</p></div>;
  return (
    <div className="mc-cat-comparacao">
      <button type="button" className="mc-cat-link" onClick={aoVoltar}><ArrowLeft /> Voltar à lista</button>
      <div className="mc-cat-tabela-rolagem">
        <table>
          <thead><tr><th />{registros.map((r) => <th key={r.ref + r.fonte}><button type="button" className="mc-cat-link" onClick={() => aoAbrir(r)}>{r.nome}</button><button type="button" className="mc-cat-x" aria-label="Tirar da comparação" onClick={() => aoRemover(r)}><X /></button></th>)}</tr></thead>
          <tbody>
            {linhas.map(([nome, f]) => {
              const vals = registros.map(f);
              const difere = new Set(vals).size > 1;
              return <tr key={nome} className={difere ? "difere" : ""}><th>{nome}</th>{vals.map((v, i) => <td key={i}>{v}</td>)}</tr>;
            })}
            <tr><th>Descrição oficial</th>{registros.map((r) => <td key={r.ref + r.fonte} className="mc-cat-desc">{r.descricao}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <small className="mc-nota">Em destaque, o que muda entre as opções. Equivalência entre fontes não é presumida: confira a descrição oficial.</small>
    </div>
  );
}

function FichaRef(p: Props & { ficha: Ficha; comBdi: number | null; etapaPadrao: string; aoVoltar: () => void; aoAbrir: (ref: string) => void }) {
  const f = p.ficha;
  const classe = classeDaUnidade(f.unidade);
  const medidas = useMemo(() => {
    if (!p.elemento) return [];
    return (MEDIDAS_POR_CLASSE[classe] ?? []).map((m) => ({ m, q: p.elemento!.medir(m) })).filter((x) => x.q != null && x.q > 0) as { m: Medida; q: number }[];
  }, [p.elemento, classe]);
  const [escolhaDestino, setDestino] = useState<"elemento" | "quantidade" | null>(null);
  const [escolhaMedida, setMedida] = useState<Medida | "">("");
  // Sem escolha da pessoa, vale a primeira medida compatível do elemento (ou a quantidade informada).
  const destino = escolhaDestino === "elemento" && !medidas.length ? "quantidade" : escolhaDestino ?? (medidas.length ? "elemento" : "quantidade");
  const medida: Medida | "" = medidas.some((x) => x.m === escolhaMedida) ? escolhaMedida : medidas[0]?.m ?? "";
  const [fator, setFator] = useState("1");
  const [quantidade, setQuantidade] = useState("");
  const [etapa, setEtapa] = useState(p.etapaPadrao);
  const [conferencia, setConferencia] = useState<Duplicidade[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [feito, setFeito] = useState("");

  const num = (t: string) => { const v = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(v) ? v : NaN; };
  const fat = num(fator || "1");
  const q = destino === "elemento" ? (medidas.find((x) => x.m === medida)?.q ?? 0) * (fat > 0 ? fat : 1) : num(quantidade);
  const semPreco = f.situacao === "sem_preco";
  const unidadeTrocaOk = !p.troca || mesmaUnidade(f.unidade, p.troca.unidade);

  async function incluir(forcar = false) {
    setErro(""); setFeito("");
    if (!(q > 0)) { setErro(destino === "elemento" ? "A medida escolhida está zerada neste elemento." : "Informe a quantidade."); return; }
    setOcupado(true);
    if (!forcar) {
      const d = await acaoConferirDuplicidade(p.estudoId, f.ref, p.existentes, p.escolhidas);
      if ("erro" in d && d.erro) { setOcupado(false); setErro(d.erro); return; }
      if ("duplicidades" in d && d.duplicidades?.length) { setOcupado(false); setConferencia(d.duplicidades); return; }
    }
    const r = await acaoConsultarPreco(p.estudoId, f.ref, null, p.escolhidas);
    setOcupado(false);
    if (r.erro || !r.preco) { setErro(r.erro ?? "Não foi possível consultar o preço."); return; }
    const item: ItemManual = destino === "elemento" && p.elemento && medida
      ? { id: novoId(), codigo: f.ref, nome: f.nome, unidade: f.unidade, quantidade: 0, etapa, elementoId: p.elemento.id, medida, fator: fat > 0 && fat !== 1 ? fat : undefined, descricao: f.descricao }
      : { id: novoId(), codigo: f.ref, nome: f.nome, unidade: f.unidade, quantidade: Math.round(q * 10000) / 10000, etapa, descricao: f.descricao };
    p.aoLancar(item, r.preco);
    setConferencia(null);
    setFeito(destino === "elemento" && p.elemento ? `Incluído em ${p.elemento.nome}.` : "Incluído no orçamento.");
  }

  async function usarNaTroca() {
    if (!p.troca) return;
    setOcupado(true); setErro("");
    const r = await acaoConsultarPreco(p.estudoId, f.ref, p.troca.unidade, p.escolhidas);
    setOcupado(false);
    if (r.erro || !r.preco) { setErro(r.erro ?? "Não foi possível consultar o preço."); return; }
    p.troca.aoUsar(r.preco);
  }

  return (
    <div className="mc-cat-ficha">
      <button type="button" className="mc-cat-link" onClick={p.aoVoltar}><ArrowLeft /> Voltar à lista</button>
      <h4>{f.nome}</h4>
      <p className="mc-cat-desc">{f.descricao}</p>
      <dl className="mc-cat-dados">
        <div><dt>Fonte</dt><dd>{ROTULO_FONTE_REF[f.fonte]}</dd></div>
        <div><dt>Código</dt><dd>{f.codigo}</dd></div>
        <div><dt>Natureza</dt><dd>{f.tipo === "insumo" ? `Insumo · ${ROTULO_NATUREZA[f.natureza]}` : "Composição de serviço"}</dd></div>
        <div><dt>Unidade</dt><dd>{unidadeMedida(f.unidade)} ({ROTULO_CLASSE[classe].toLowerCase()})</dd></div>
        <div><dt>Custo sem BDI</dt><dd className="num">{f.custo != null ? moeda(Number(f.custo)) : "—"}</dd></div>
        <div><dt>Preço com BDI ({n2(Number(p.bdi))}%)</dt><dd className="num">{p.comBdi != null ? moeda(p.comBdi) : "—"}</dd></div>
        <div><dt>Competência</dt><dd>{f.mes.slice(5)}/{f.mes.slice(0, 4)} · {regime(f.regime)}</dd></div>
        <div><dt>Localidade</dt><dd>{f.localidade}</dd></div>
        {f.classificacao && <div><dt>Classificação</dt><dd>{f.classificacao}</dd></div>}
        <div><dt>Destinos</dt><dd>{f.usos.map((u) => ROTULO_USO[u]).join(", ")}</dd></div>
        {f.custoPublicado && <div><dt>Custo publicado pela fonte</dt><dd className="num">{moeda(Number(f.custoPublicado))}</dd></div>}
      </dl>

      {semPreco && (
        <div className="mc-cat-alerta">
          <TriangleAlert /> <span><b>Encontrada sem preço válido nesta competência.</b> {f.motivo}. Escolha outra competência da fonte em “Bases em uso” ou outra referência. Não entra no orçamento assim.</span>
        </div>
      )}

      {f.tipo === "composicao" && (
        <>
          <h5>O que já está incluído</h5>
          <p className="mc-nota">
            {f.materiaisIncluidos.length ? `${f.materiaisIncluidos.length} material(is)` : "Nenhum material"}
            {f.incluiMaoDeObra ? ", mão de obra" : ", sem mão de obra"}{f.incluiEquipamento ? " e equipamento" : ", sem equipamento"}.
            {" "}Não lance de novo o que já faz parte da composição.
          </p>
          {f.materiaisIncluidos.length > 0 && (
            <ul className="mc-cat-inclui">
              {f.materiaisIncluidos.slice(0, 8).map((m) => <li key={m.codigo}>{m.codigo} · {m.descricao.length > 90 ? `${m.descricao.slice(0, 89)}…` : m.descricao} · {n2(Number(m.coeficiente))} {unidadeMedida(m.unidade)}</li>)}
              {f.materiaisIncluidos.length > 8 && <li>e mais {f.materiaisIncluidos.length - 8}</li>}
            </ul>
          )}
          {f.linhas.length > 0 && (
            <details className="mc-cat-analitica">
              <summary>Composição analítica ({f.linhas.length} itens)</summary>
              <div className="mc-cat-tabela-rolagem">
                <table>
                  <thead><tr><th>Código</th><th>Descrição</th><th>Un.</th><th>Coef.</th><th>Preço</th><th>Total</th></tr></thead>
                  <tbody>{f.linhas.map((l, i) => (
                    <tr key={i}><td>{l.codigo}</td><td>{l.descricao}</td><td>{unidadeMedida(l.unidade)}</td><td className="num">{Number(l.coeficiente).toLocaleString("pt-BR", { maximumFractionDigits: 7 })}</td>
                      <td className="num">{l.preco != null ? moeda(Number(l.preco)) : "sem preço"}</td><td className="num">{l.total != null ? moeda(Number(l.total)) : "—"}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}
      {f.tipo === "insumo" && f.usadoEm != null && (
        <>
          <h5>Onde aparece</h5>
          <p className="mc-nota">Faz parte de {f.usadoEm} composição(ões) da mesma fonte. Se o serviço que vai lançar já o inclui, não lance o insumo à parte.</p>
          {f.exemplosDeUso.length > 0 && <ul className="mc-cat-inclui">{f.exemplosDeUso.map((x) => <li key={x.codigo}><button type="button" className="mc-cat-link" onClick={() => p.aoAbrir(f.fonte === p.bases.find((b) => b.principal)?.fonte ? x.codigo : `${f.fonte}:${x.codigo}`)}>{x.codigo}</button> {x.descricao}</li>)}</ul>}
        </>
      )}

      {!p.somenteLeitura && !semPreco && p.troca && (
        <div className="mc-cat-lancar">
          {unidadeTrocaOk
            ? <button type="button" className="botao botao-primario mc-botao" disabled={ocupado} onClick={usarNaTroca}><Check /> Usar em {p.troca.rotulo}</button>
            : <p className="mc-cat-aviso">A referência está em {unidadeMedida(f.unidade)} e o serviço é medido em {unidadeMedida(p.troca.unidade)}. Escolha uma referência na mesma unidade.</p>}
        </div>
      )}
      {!p.somenteLeitura && !semPreco && !p.troca && (
        <div className="mc-cat-lancar">
          <h5>Incluir no orçamento</h5>
          <div className="mc-props">
            <label><span>Quantidade</span>
              <select value={destino} onChange={(e) => setDestino(e.target.value as typeof destino)}>
                {medidas.length > 0 && <option value="elemento">Medida de {p.elemento?.nome}</option>}
                <option value="quantidade">Informar a quantidade</option>
              </select>
            </label>
            {destino === "elemento" && medidas.length > 0 && <>
              <label><span>Medida</span>
                <select value={medida} onChange={(e) => setMedida(e.target.value as Medida)}>
                  {medidas.map((x) => <option key={x.m} value={x.m}>{ROTULO_MEDIDA[x.m] ?? x.m}: {n2(x.q)} {unidadeMedida(f.unidade)}</option>)}
                </select>
              </label>
              <label><span>Multiplicar por</span><input inputMode="decimal" value={fator} onChange={(e) => setFator(e.target.value.replace(/[^0-9,.]/g, ""))} /></label>
            </>}
            {destino === "quantidade" && <label><span>Quantidade ({unidadeMedida(f.unidade)})</span><input inputMode="decimal" value={quantidade} placeholder="ex.: 12,5" onChange={(e) => setQuantidade(e.target.value.replace(/[^0-9,.]/g, ""))} /></label>}
            <label><span>Etapa</span>
              <select value={etapa} onChange={(e) => setEtapa(e.target.value)}>
                {[...new Set([p.etapaPadrao, ...p.etapas])].map((e) => <option key={e} value={e}>{e}</option>)}
              </select>
            </label>
          </div>
          {!medidas.length && p.elemento && classe !== "digitada" && <small className="mc-nota">{p.elemento.nome} não tem medida em {ROTULO_CLASSE[classe].toLowerCase()}. Informe a quantidade.</small>}
          {classe === "digitada" && <small className="mc-nota">Unidade {f.unidade} não sai do desenho: entra com a quantidade informada.</small>}
          <div className="mc-cat-total"><span>{q > 0 ? `${n2(q)} ${unidadeMedida(f.unidade)}` : "—"}</span>{q > 0 && p.comBdi != null && <b className="num">{moeda(Math.round(q * 100) / 100 * p.comBdi)}</b>}</div>
          {conferencia ? (
            <div className="mc-cat-alerta">
              <TriangleAlert />
              <div>
                <b>Possível dupla contagem</b>
                <ul>{conferencia.map((d, i) => <li key={i}>{d.nivel === "certo" ? "" : "Provável: "}{d.motivo} ({d.rotulo})</li>)}</ul>
                <div className="mc-cat-acoes">
                  <button type="button" className="botao botao-neutro mc-botao" onClick={() => setConferencia(null)}>Não incluir</button>
                  <button type="button" className="botao botao-primario mc-botao" disabled={ocupado} onClick={() => incluir(true)}>Incluir mesmo assim</button>
                </div>
              </div>
            </div>
          ) : (
            <button type="button" className="botao botao-primario mc-botao" disabled={ocupado} onClick={() => incluir()}><Plus /> Conferir e incluir</button>
          )}
          {erro && <p className="mc-cat-erro" role="alert">{erro}</p>}
          {feito && <p className="mc-cat-ok" role="status"><Check /> {feito}</p>}
        </div>
      )}
    </div>
  );
}
