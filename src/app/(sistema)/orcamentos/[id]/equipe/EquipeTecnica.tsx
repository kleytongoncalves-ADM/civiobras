"use client";

import { useActionState, useState } from "react";
import { Check, Users } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import { Dica } from "@/componentes/Dica";
import { moeda } from "@/lib/formato";
import { calcularEquipe, CONJUNTOS, FUNCOES, HORAS_MES, type ChaveFuncao, type Porte } from "@/servicos/equipe-tecnica";
import { acaoLancarEquipe, type Estado } from "../../acoes";

type Props = {
  id: string; custos: Partial<Record<ChaveFuncao, number | null>>; mesesPadrao: number; sugerido: Porte;
  noOrcamento: Partial<Record<ChaveFuncao, string[]>>;
  /** Funções com salário informado em Dados do orçamento. */
  comSalario?: Partial<Record<ChaveFuncao, boolean>>;
};

const num = (v: string) => { const x = Number(String(v).replace(/\./g, "").replace(",", ".")); return Number.isFinite(x) ? x : 0; };
const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Monta a equipe técnica por conjunto (porte da obra) ou função por função, com o custo da base SINAPI. */
export function EquipeTecnica({ id, custos, mesesPadrao, sugerido, noOrcamento, comSalario = {} }: Props) {
  const [estado, lancar, lancando] = useActionState<Estado, FormData>(acaoLancarEquipe.bind(null, id), {});
  const [prazo, setPrazo] = useState(String(mesesPadrao));
  const [horas, setHoras] = useState(String(HORAS_MES));
  const [conjunto, setConjunto] = useState<Porte | null>(null);
  const [pessoas, setPessoas] = useState<Record<string, string>>({});
  const [meses, setMeses] = useState<Record<string, string>>({});

  const aplicar = (c: (typeof CONJUNTOS)[number]) => {
    setConjunto(c.porte);
    setPessoas(Object.fromEntries(FUNCOES.map((f) => [f.chave, c.quantidades[f.chave] ? fmt(c.quantidades[f.chave]!) : ""])));
    setMeses(Object.fromEntries(FUNCOES.map((f) => [f.chave, prazo])));
  };
  const mudarPrazo = (v: string) => { setPrazo(v); setMeses(Object.fromEntries(FUNCOES.map((f) => [f.chave, v]))); };

  const linhas = calcularEquipe(FUNCOES.map((f) => ({ chave: f.chave, pessoas: num(pessoas[f.chave] ?? ""), meses: num(meses[f.chave] ?? prazo) })), num(horas) || HORAS_MES, custos);
  const total = linhas.reduce((s, l) => s + (l.total ?? 0), 0);
  const mesesObra = num(prazo) || 1;

  return (
    <form action={lancar} className="grade">
      <section className="cartao">
        <div className="passo-cabecalho">
          <span className="passo-icone"><Users /></span>
          <div>
            <h2 className="cartao-titulo">Equipe técnica e administração local
              <Dica texto="Preço das composições do SINAPI com encargos complementares: alimentação, transporte, EPI, exames e seguro. Os encargos sociais já estão no preço da base, no regime do orçamento." lado="esquerda" /></h2>
            <p className="cartao-sub">Escolha um conjunto pronto pelo porte da obra ou informe função por função. Cada função entra como um item da planilha, com a conta na memória de cálculo.</p>
          </div>
        </div>
        <div className="eq-prazo">
          <div className="campo">
            <label htmlFor="prazo">Prazo da obra (meses) <Dica texto="Vem do cronograma do orçamento. Mudar aqui ajusta os meses de todas as funções." /></label>
            <input id="prazo" className="entrada-texto num" inputMode="decimal" value={prazo} onChange={(e) => mudarPrazo(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="horasMes">Horas por mês dos horistas <Dica texto="22 dias úteis de 8 horas. Os encargos sociais da base já cobrem descanso remunerado, férias e feriados." /></label>
            <input id="horasMes" name="horasMes" className="entrada-texto num" inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} />
          </div>
        </div>
        <h3 className="lista-titulo">Conjuntos prontos</h3>
        <div className="eq-conjuntos">
          {CONJUNTOS.map((c) => (
            <button key={c.porte} type="button" className="eq-conjunto" aria-pressed={conjunto === c.porte} onClick={() => aplicar(c)}>
              <b>{c.nome}{c.porte === sugerido && <span className="etiqueta et-verde etiqueta-mini">Sugerido pelo valor</span>}</b>
              <small>{c.resumo}</small>
              <span>{FUNCOES.filter((f) => c.quantidades[f.chave]).map((f) => `${fmt(c.quantidades[f.chave]!)} ${f.nome.toLowerCase()}`).join(" · ")}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="cartao">
        <Avisos erro={estado.erro} />
        <div className="tabela-caixa">
          <table className="tabela eq-tabela">
            <thead>
              <tr>
                <th>Função</th>
                <th className="dir">Pessoas <Dica texto="Use fração para dedicação parcial: 0,5 é meio período nesta obra." /></th>
                <th className="dir">Meses</th>
                <th className="dir">Quantidade</th>
                <th className="dir">Custo unitário</th>
                <th className="dir">Total</th>
              </tr>
            </thead>
            <tbody>
              {FUNCOES.map((f) => {
                const l = linhas.find((x) => x.chave === f.chave);
                const custo = custos[f.chave];
                return (
                  <tr key={f.chave} className={l ? "eq-ativa" : undefined}>
                    <td>
                      <b>{f.nome}</b>
                      <small className="eq-papel">{f.papel} · SINAPI {f.codigo}{noOrcamento[f.chave] ? ` · já no orçamento: item ${noOrcamento[f.chave]!.join(", ")}, que será atualizado` : ""}{comSalario[f.chave] ? " · salário informado em BDI e dados" : ""}</small>
                    </td>
                    <td className="dir"><input name={`pessoas_${f.chave}`} className="entrada-texto num eq-num" inputMode="decimal" placeholder="0" value={pessoas[f.chave] ?? ""} onChange={(e) => setPessoas({ ...pessoas, [f.chave]: e.target.value })} aria-label={`Pessoas: ${f.nome}`} /></td>
                    <td className="dir"><input name={`meses_${f.chave}`} className="entrada-texto num eq-num" inputMode="decimal" value={meses[f.chave] ?? prazo} onChange={(e) => setMeses({ ...meses, [f.chave]: e.target.value })} aria-label={`Meses: ${f.nome}`} /></td>
                    <td className="dir num">{l ? `${fmt(l.quantidade)} ${f.unidade === "MES" ? (l.quantidade === 1 ? "mês" : "meses") : "h"}` : "—"}</td>
                    <td className="dir num">{custo == null ? <span className="etiqueta et-vermelha">Sem preço</span> : <>{moeda(custo)}<small> /{f.unidade === "MES" ? "mês" : "h"}</small></>}</td>
                    <td className="dir num"><b>{l?.total != null ? moeda(l.total) : "—"}</b></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={5}>Total da equipe <small className="fraco">· {moeda(total / mesesObra)} por mês, sem BDI</small></th>
                <td className="dir num">{moeda(total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="rodape-form">
          <div className="campo" style={{ width: 260 }}>
            <label htmlFor="nomeEtapa">Etapa da planilha</label>
            <input id="nomeEtapa" name="nomeEtapa" className="entrada-texto" defaultValue="Administração local" required />
          </div>
          <button className="botao botao-primario" disabled={lancando || linhas.length === 0}><Check />{lancando ? "Lançando…" : `Lançar ${linhas.length || ""} ${linhas.length === 1 ? "função" : "funções"} no orçamento`}</button>
        </div>
      </section>
    </form>
  );
}
