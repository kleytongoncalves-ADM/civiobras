"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { lerDxf, type LeituraDxf } from "@/servicos/planta/leitura-dxf";
import type { Elemento, Pavimento } from "@/servicos/planta/quantitativos";
import type { Ponto } from "@/servicos/planta/geometria";

type Destino = "parede" | "muro" | "piso";
export function ImportarDxf({ pavimentos, podePiso, limite, aoFechar, aoImportar }: {
  pavimentos: Pavimento[]; podePiso: boolean; limite: number; aoFechar: () => void;
  aoImportar: (elementos: Elemento[]) => void;
}) {
  const [leitura, setLeitura] = useState<LeituraDxf | null>(null);
  const [escala, setEscala] = useState("");
  const [erro, setErro] = useState("");
  const [destinos, setDestinos] = useState<Record<string, { piso: string; item: Destino | "" }>>({});
  const pedido = useRef(0);
  const chave = (e: { camada: string; cota: number }) => JSON.stringify([e.camada, e.cota]);
  const grupos = new Map<string, { camada: string; cota: number; n: number }>();
  for (const traco of leitura?.tracos ?? []) {
    const k = chave(traco), g = grupos.get(k);
    if (g) g.n++;
    else grupos.set(k, { camada: traco.camada, cota: traco.cota, n: 1 });
  }

  async function abrir(arquivo?: File) {
    const atual = ++pedido.current;
    setLeitura(null);
    setDestinos({});
    setErro("");
    if (!arquivo) return;
    try {
      if (!/\.dxf$/i.test(arquivo.name) || arquivo.size > 4 * 1024 * 1024) throw new Error("Escolha um DXF ASCII de até 4 MB.");
      const l = lerDxf(await arquivo.text());
      if (atual !== pedido.current) return;
      const camadas = new Set(l.tracos.map(chave));
      if (!l.tracos.length || l.tracos.length > 2500 || camadas.size > 80 || l.tracos.some((t) => t.pontos.length > 500)) {
        throw new Error("Importe de 1 a 2.500 traços, com até 80 grupos de camada e cota e até 500 vértices por traço. Exporte somente a área de trabalho.");
      }
      setLeitura(l);
      setEscala(l.metrosPorUnidade == null ? "" : String(l.metrosPorUnidade));
    } catch (e) {
      if (atual === pedido.current) setErro(e instanceof Error ? e.message : "Falha ao ler o DXF.");
    }
  }

  function aplicar() {
    const fator = Number(escala);
    if (!leitura || !Number.isFinite(fator) || fator <= 0) { setErro("Informe a unidade do desenho antes de importar."); return; }
    const escolhidos = leitura.tracos.flatMap((t) => {
      const d = destinos[chave(t)];
      return d?.piso && d.item ? [{ t, d, item: d.item }] : [];
    });
    if (!escolhidos.length) { setErro("Escolha o elemento e o pavimento de pelo menos uma camada."); return; }
    if (escolhidos.length > limite) { setErro(`O estudo comporta mais ${limite} elementos. Reduza as camadas selecionadas.`); return; }
    if (escolhidos.some(({ t, item }) => item === "piso" && !t.fechado)) { setErro("A camada de piso contém linhas abertas. Separe as polilinhas fechadas no AutoCAD."); return; }
    let minX = Infinity, maxY = -Infinity;
    for (const { t } of escolhidos) for (const [x, y] of t.pontos) {
      minX = Math.min(minX, x);
      maxY = Math.max(maxY, y);
    }
    const elementos: Elemento[] = escolhidos.map(({ t, d, item }) => {
      const pontos: Ponto[] = t.pontos.map(([x, y]) => [(x - minX) * fator, (maxY - y) * fator]);
      return { id: crypto.randomUUID(), item, pontos, fechado: t.fechado, situacao: "existente", nome: t.camada, pavimentoId: d.piso, origemMedida: "projeto", props: {} };
    });
    if (elementos.some((el) => el.pontos?.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || x > 5000 || y > 5000))) {
      setErro("O desenho ocupa mais de 5 km. Confira a unidade ou faça um recorte.");
      return;
    }
    if (elementos.some((el) => {
      const pontos = el.pontos ?? [];
      const distintos = new Set(pontos.map((p) => p.join(","))).size;
      return distintos < (el.fechado ? 3 : 2);
    })) { setErro("Existem traços sem comprimento ou contornos incompletos. Revise as camadas selecionadas."); return; }
    aoImportar(elementos);
  }

  return <div className="mc-modal" role="dialog" aria-modal="true" aria-label="Importar DXF">
    <div className="mc-modal-caixa grade" style={{ maxHeight: "85dvh", overflowY: "auto" }}>
      <div className="mc-modal-cabeca"><h2>Importar DXF do AutoCAD</h2><button type="button" className="mc-icone" onClick={aoFechar} aria-label="Fechar"><X /></button></div>
      <p className="cartao-sub">Exporte em DXF ASCII no espaço do modelo. São aceitas linhas, polilinhas, arcos e círculos. As curvas entram como sequências de segmentos editáveis. Escolha o destino de cada camada no projeto. Os objetos entram como existentes.</p>
      <input type="file" accept=".dxf" aria-label="Arquivo DXF" onChange={(e) => void abrir(e.target.files?.[0])} />
      {leitura && <>
        <label className="campo">Unidade do desenho (metros por unidade)
          <input className="entrada-texto" type="number" step="any" min="0" value={escala} onChange={(e) => setEscala(e.target.value)} placeholder="Ex.: 0,001 para milímetros" />
        </label>
        {Object.entries(leitura.ignoradas).length > 0 && <p className="aviso aviso-info">Entidades fora da importação: {Object.entries(leitura.ignoradas).map(([nome, n]) => `${nome} (${n})`).join(", ")}.</p>}
        <div className="tabela-caixa">
          <table className="tabela"><thead><tr><th>Camada e cota do DXF</th><th>Importar como</th><th>Pavimento</th></tr></thead>
            <tbody>{[...grupos].map(([k, g]) => {
              const d = destinos[k] ?? { piso: "", item: "" };
              return <tr key={k}><td>{g.camada}<br /><small>Z {g.cota} · {g.n} traços</small></td>
                <td><select className="entrada-texto" aria-label={`Tipo para ${g.camada}, Z ${g.cota}`} value={d.item} onChange={(e) => setDestinos({ ...destinos, [k]: { ...d, item: e.target.value as Destino | "" } })}>
                  <option value="">Ignorar</option>{podePiso && <option value="parede">Parede pelo eixo</option>}<option value="muro">Muro pelo eixo</option>{podePiso && <option value="piso">Piso fechado</option>}
                </select></td>
                <td><select className="entrada-texto" aria-label={`Pavimento para ${g.camada}, Z ${g.cota}`} value={d.piso} onChange={(e) => setDestinos({ ...destinos, [k]: { ...d, piso: e.target.value } })}>
                  <option value="">Selecione</option>{pavimentos.map((p) => <option key={p.id} value={p.id}>{p.nome} · Z {p.cota} m</option>)}
                </select></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <small className="fraco">Crie os pavimentos no editor antes de importar. O desenho é alinhado pelo canto superior esquerdo dos traços escolhidos. Para paredes ou muros, use camadas de eixos.</small>
        <button type="button" className="botao botao-primario" onClick={aplicar}>Inserir elementos no projeto</button>
      </>}
      {erro && <p className="aviso aviso-erro" role="alert">{erro}</p>}
    </div>
  </div>;
}
