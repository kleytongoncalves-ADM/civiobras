"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Layers, X } from "lucide-react";
import { lerDxf, type LeituraDxf } from "@/servicos/planta/leitura-dxf";
import { destinoDaCamada, identificarAndares, nomeDoAmbiente, origemDoGrupo, PISO_A_PISO, situacaoDaCamada, type GrupoDxf } from "@/servicos/planta/andares-dxf";
import type { Elemento, Pavimento } from "@/servicos/planta/quantitativos";
import type { Ponto } from "@/servicos/planta/geometria";

type Destino = "parede" | "muro" | "piso";
const UNIDADES = [
  { valor: "0.001", nome: "Milímetro" }, { valor: "0.01", nome: "Centímetro" }, { valor: "1", nome: "Metro" },
  { valor: "0.0254", nome: "Polegada" }, { valor: "0.3048", nome: "Pé" },
];
const CRITERIO: Record<GrupoDxf["criterio"], string> = { titulo: "título do desenho", camada: "nome da camada", cota: "cota Z", unico: "desenho único" };
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const NOVO = "novo";

/** Anexar planta do AutoCAD: lê o DXF, identifica os andares e insere paredes, muros e pisos em cada pavimento. */
export function ImportarDxf({ pavimentos, podePiso, limite, arquivoInicial, aoFechar, aoImportar }: {
  pavimentos: Pavimento[]; podePiso: boolean; limite: number; arquivoInicial?: File; aoFechar: () => void;
  aoImportar: (elementos: Elemento[], novosPavimentos: Pavimento[]) => void;
}) {
  const [leitura, setLeitura] = useState<LeituraDxf | null>(null);
  const [nomeArquivo, setNomeArquivo] = useState("");
  const [grupos, setGrupos] = useState<GrupoDxf[]>([]);
  const [escala, setEscala] = useState("");
  const [erro, setErro] = useState("");
  const [paraAndar, setParaAndar] = useState<Record<string, string>>({});
  const [paraCamada, setParaCamada] = useState<Record<string, Destino | "">>({});
  const [situacao, setSituacao] = useState<"executar" | "existente">("executar");
  const pedido = useRef(0);

  const camadas = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of leitura?.tracos ?? []) m.set(t.camada, (m.get(t.camada) ?? 0) + 1);
    return [...m].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [leitura]);

  function pavimentoParecido(g: GrupoDxf): string {
    if (g.tipo !== "andar") return "";
    const igual = pavimentos.find((p) => normal(p.nome) === normal(g.nome) || (g.nivel === 0 && (p.id === "terreo" || normal(p.nome) === "terreo")));
    return igual?.id ?? NOVO;
  }

  async function abrir(arquivo?: File) {
    const atual = ++pedido.current;
    setLeitura(null); setGrupos([]); setErro(""); setNomeArquivo(arquivo?.name ?? "");
    if (!arquivo) return;
    try {
      if (/\.dwg$/i.test(arquivo.name)) throw new Error("O DWG precisa ser salvo como DXF: no AutoCAD, Arquivo > Salvar como > DXF (AutoCAD 2018 DXF). Depois anexe o DXF aqui.");
      if (!/\.dxf$/i.test(arquivo.name)) throw new Error("Escolha o desenho do AutoCAD em DXF.");
      if (arquivo.size > 15 * 1024 * 1024) throw new Error("O DXF passa de 15 MB. Apague as vistas que não entram no orçamento (cortes, detalhes) e salve de novo.");
      const l = lerDxf(await arquivo.text());
      if (atual !== pedido.current) return;
      if (!l.tracos.length) throw new Error("O desenho não tem linhas, polilinhas, arcos ou círculos no espaço do modelo.");
      if (l.tracos.length > 12000) throw new Error("O desenho tem mais de 12.000 traços. Apague hachuras, mobiliário e detalhes e salve de novo.");
      const g = identificarAndares(l);
      setLeitura(l);
      setGrupos(g);
      setEscala(l.metrosPorUnidade == null ? "" : String(l.metrosPorUnidade));
      const andares: Record<string, string> = {};
      for (const x of g) andares[x.chave] = pavimentoParecido(x);
      if (!g.some((x) => x.tipo === "andar") && g.length) andares[g[0].chave] = pavimentos[0]?.id ?? NOVO;
      setParaAndar(andares);
      const destinos: Record<string, Destino | ""> = {};
      for (const t of l.tracos) if (!(t.camada in destinos)) {
        const d = destinoDaCamada(t.camada);
        destinos[t.camada] = d === "muro" || podePiso ? d : "";
      }
      setParaCamada(destinos);
    } catch (e) {
      if (atual === pedido.current) setErro(e instanceof Error ? e.message : "Falha ao ler o DXF.");
    }
  }

  const escolhidos = useMemo(() => {
    if (!leitura) return [];
    return grupos.filter((g) => paraAndar[g.chave]).flatMap((g) => g.tracos.flatMap((i) => {
      const t = leitura.tracos[i], item = paraCamada[t.camada];
      return item ? [{ g, t, item }] : [];
    }));
  }, [leitura, grupos, paraAndar, paraCamada]);
  const andaresUsados = new Set(escolhidos.map((e) => e.g.chave)).size;

  function aplicar() {
    const fator = Number(escala);
    if (!leitura || !Number.isFinite(fator) || fator <= 0) { setErro("Escolha a unidade do desenho."); return; }
    if (!escolhidos.length) { setErro("Escolha ao menos um andar e uma camada para importar."); return; }
    if (escolhidos.length > limite) { setErro(`O estudo comporta mais ${limite} elementos. Deixe algumas camadas de fora.`); return; }
    if (escolhidos.some(({ t, item }) => item === "piso" && !t.fechado)) { setErro("Uma camada de piso tem linhas abertas. Use polilinhas fechadas para os pisos no AutoCAD."); return; }

    // Andares novos: cota pela ordem do andar (2,80 m + laje), ou pela cota Z do desenho.
    const novos: Pavimento[] = [];
    const idDoGrupo = new Map<string, string>();
    const cotasOcupadas = new Set(pavimentos.map((p) => Math.round(p.cota * 100)));
    const novosGrupos = grupos.filter((g) => paraAndar[g.chave] === NOVO).sort((a, b) => (a.nivel ?? 50) - (b.nivel ?? 50));
    let topo = Math.max(0, ...pavimentos.map((p) => p.cota));
    for (const g of novosGrupos) {
      let cota = g.cotaZ != null ? g.cotaZ * fator : g.nivel != null && g.nivel < 50 ? g.nivel * PISO_A_PISO : topo + PISO_A_PISO;
      cota = Math.round(cota * 100) / 100;
      while (cotasOcupadas.has(Math.round(cota * 100))) cota = Math.round((cota + PISO_A_PISO) * 100) / 100;
      cotasOcupadas.add(Math.round(cota * 100));
      topo = Math.max(topo, cota);
      const p: Pavimento = { id: crypto.randomUUID(), nome: g.tipo === "andar" ? g.nome : `Pavimento ${pavimentos.length + novos.length}`, cota };
      novos.push(p);
      idDoGrupo.set(g.chave, p.id);
    }
    for (const g of grupos) if (paraAndar[g.chave] && paraAndar[g.chave] !== NOVO) idDoGrupo.set(g.chave, paraAndar[g.chave]);

    // Cada andar alinhado pelo canto do próprio desenho, para ficarem um sobre o outro.
    const elementos: Elemento[] = escolhidos.map(({ g, t, item }) => {
      const [ox, oy] = origemDoGrupo(g);
      const pontos: Ponto[] = t.pontos.map(([x, y]) => [Math.round((x - ox) * fator * 1000) / 1000, Math.round((oy - y) * fator * 1000) / 1000]);
      return { id: crypto.randomUUID(), item, pontos, fechado: t.fechado, situacao: situacaoDaCamada(t.camada, situacao), nome: (item === "piso" ? nomeDoAmbiente(leitura, t) : null) ?? t.camada, pavimentoId: idDoGrupo.get(g.chave)!, origemMedida: "projeto", props: {} };
    });
    if (elementos.some((el) => el.pontos?.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || x > 5000 || y > 5000))) {
      setErro("O desenho ocupa mais de 5 km. Confira a unidade.");
      return;
    }
    const validos = elementos.filter((el) => new Set((el.pontos ?? []).map((p) => p.join(","))).size >= (el.fechado ? 3 : 2));
    if (!validos.length) { setErro("Os traços escolhidos não têm comprimento. Confira a unidade e as camadas."); return; }
    aoImportar(validos, novos.filter((p) => validos.some((el) => el.pavimentoId === p.id)));
  }

  // DXF escolhido na janela "Anexar planta": lê assim que abre.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- lê o arquivo recebido ao montar
  useEffect(() => { if (arquivoInicial) void abrir(arquivoInicial); }, [arquivoInicial]);

  return <div className="mc-modal" role="dialog" aria-modal="true" aria-label="Anexar planta do AutoCAD">
    <div className="mc-modal-caixa grade dxf-caixa">
      <div className="mc-modal-cabeca"><h2>Anexar planta do AutoCAD</h2><button type="button" className="mc-icone" onClick={aoFechar} aria-label="Fechar"><X /></button></div>
      <p className="cartao-sub">Envie o desenho em DXF (no AutoCAD: Salvar como &gt; DXF). Os andares são identificados pelo título de cada planta, pelo nome da camada ou pela cota Z. Confira antes de inserir.</p>
      <label className="dxf-arquivo">
        <FileUp aria-hidden="true" />
        <span>{nomeArquivo || "Escolher arquivo DXF"}</span>
        <input type="file" accept=".dxf,.dwg" aria-label="Arquivo DXF" onChange={(e) => { void abrir(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
      {leitura && <>
        <div className="dxf-resumo">
          <span><b>{leitura.tracos.length.toLocaleString("pt-BR")}</b> traços em <b>{camadas.length}</b> {camadas.length === 1 ? "camada" : "camadas"}</span>
          <label>Unidade do desenho
            <select className="entrada-texto" value={escala} onChange={(e) => setEscala(e.target.value)}>
              {!UNIDADES.some((u) => u.valor === escala) && <option value={escala}>{escala ? `${escala} m por unidade` : "Escolha"}</option>}
              {UNIDADES.map((u) => <option key={u.valor} value={u.valor}>{u.nome}</option>)}
            </select>
          </label>
          <label>O desenho é
            <select className="entrada-texto" value={situacao} onChange={(e) => setSituacao(e.target.value as "executar" | "existente")}>
              <option value="executar">Obra a construir</option>
              <option value="existente">O que já existe</option>
            </select>
          </label>
        </div>

        <h3 className="dxf-titulo"><Layers aria-hidden="true" /> Andares encontrados</h3>
        <div className="tabela-caixa">
          <table className="tabela"><thead><tr><th>Desenho</th><th>Identificado pelo</th><th className="dir">Traços</th><th>Entra como</th></tr></thead>
            <tbody>{grupos.map((g) => (
              <tr key={g.chave} className={paraAndar[g.chave] ? "" : "dxf-fora"}>
                <td><b>{g.nome}</b>{g.tipo === "auxiliar" && <><br /><small className="fraco">vista auxiliar, não soma no orçamento</small></>}{g.tipo === "sem_titulo" && <><br /><small className="fraco">sem título de andar</small></>}</td>
                <td>{CRITERIO[g.criterio]}</td>
                <td className="dir num">{g.tracos.length.toLocaleString("pt-BR")}</td>
                <td><select className="entrada-texto" aria-label={`Andar para ${g.nome}`} value={paraAndar[g.chave] ?? ""} onChange={(e) => setParaAndar({ ...paraAndar, [g.chave]: e.target.value })}>
                  <option value="">Não importar</option>
                  {pavimentos.map((p) => <option key={p.id} value={p.id}>{p.nome} (já no estudo)</option>)}
                  <option value={NOVO}>Novo andar{g.tipo === "andar" ? `: ${g.nome}` : ""}</option>
                </select></td>
              </tr>
            ))}</tbody>
          </table>
        </div>

        <h3 className="dxf-titulo">Camadas</h3>
        <div className="tabela-caixa dxf-camadas">
          <table className="tabela"><thead><tr><th>Camada</th><th className="dir">Traços</th><th>Importar como</th></tr></thead>
            <tbody>{camadas.map(([c, n]) => (
              <tr key={c} className={paraCamada[c] ? "" : "dxf-fora"}>
                <td>{c}</td><td className="dir num">{n.toLocaleString("pt-BR")}</td>
                <td><select className="entrada-texto" aria-label={`Tipo para a camada ${c}`} value={paraCamada[c] ?? ""} onChange={(e) => setParaCamada({ ...paraCamada, [c]: e.target.value as Destino | "" })}>
                  <option value="">Não importar</option>{podePiso && <option value="parede">Parede (pelo eixo)</option>}<option value="muro">Muro (pelo eixo)</option>{podePiso && <option value="piso">Piso (contorno fechado)</option>}
                </select></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <small className="fraco">Camadas com parede, muro ou piso no nome já vêm marcadas. Camadas com “demolir”, “existente” ou “construir” no nome seguem essa situação.</small>
        <button type="button" className="botao botao-primario" onClick={aplicar} disabled={!escolhidos.length}>
          {escolhidos.length ? `Inserir ${escolhidos.length.toLocaleString("pt-BR")} ${escolhidos.length === 1 ? "elemento" : "elementos"} em ${andaresUsados} ${andaresUsados === 1 ? "andar" : "andares"}` : "Escolha andares e camadas"}
        </button>
      </>}
    </div>
  </div>;
}
