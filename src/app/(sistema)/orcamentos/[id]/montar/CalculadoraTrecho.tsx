"use client";

import { useMemo, useState } from "react";
import { Calculator, CircleAlert, Plus, Trash2 } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { moeda, unidadeMedida } from "@/lib/formato";
import type { Propriedade } from "@/servicos/planta/catalogo";
import { calcularServico, emCentimetros, type LinhaTrecho, type Medicao, type ValoresDoItem } from "@/servicos/planta/roteiro-tipo";

export type PrecoDaRef = {
  fonte: string; codigo: string; descricao: string; unidade: string; mes: string; regime: string; localidade: string;
  /** Preço unitário com o BDI do orçamento; nulo quando a base não tem preço publicado. */
  unitario: number | null; motivo: string | null;
};
type TrechoSalvo = { id: string; nome: string; comprimento: number; largura: number | null };
type Linha = { on: boolean; trecho: string; comprimento: string; largura: string; quantidade: string; lados: string };
type Estado = { erro?: string; ok?: string };

const br = (v: number | null | undefined, casas = 2) => (v == null || !Number.isFinite(v) ? "" : v.toLocaleString("pt-BR", { maximumFractionDigits: casas }));
const ler = (s: string) => { const x = Number(String(s).trim().replace(/\./g, "").replace(",", ".")); return Number.isFinite(x) ? x : NaN; };
const FONTE: Record<string, string> = { sinapi: "SINAPI", sicro: "SICRO", sco: "SCO-Rio" };
const mesAno = (m: string) => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : "");

/**
 * Quantidades de um serviço, trecho a trecho: as opções do serviço, as medidas de cada trecho e a conta
 * de cada composição na unidade dela, com preço, referência e memória. O servidor refaz a mesma conta ao incluir.
 */
export function CalculadoraTrecho({
  acao, voltar, cancelar, item, opcoes, medicao, trechos, inicial, precos, bdiPct, existentes,
}: {
  acao: (e: Estado, f: FormData) => Promise<Estado>;
  voltar: string; cancelar: string;
  item: { id: string; nome: string };
  opcoes: Propriedade[]; medicao: Medicao; trechos: TrechoSalvo[];
  inicial: { servicoId: string | null; valores: ValoresDoItem; linhas: LinhaTrecho[]; diretas: Record<string, number> } | null;
  precos: Record<string, PrecoDaRef | null>;
  bdiPct: string;
  /** Composições já lançadas na planilha por outro caminho (busca, assunto): avisa para não somar duas vezes. */
  existentes: Record<string, string[]>;
}) {
  const [valores, setValores] = useState<Record<string, string>>(() => Object.fromEntries(opcoes.map((p) => {
    const v = inicial?.valores[p.chave] ?? p.padrao;
    return [p.chave, p.tipo === "numero" && emCentimetros(p) ? br(Number(v) * 100, 1) : p.tipo === "numero" ? br(Number(v), 3) : String(v)];
  })));
  const [linhas, setLinhas] = useState<Linha[]>(() => {
    const larg = (n: number | null | undefined) => (n ? br(n) : medicao.largura ? br(Number(opcoes.find((p) => p.chave === "largura")?.padrao ?? "")) : "");
    if (inicial?.linhas.length) {
      const usados = inicial.linhas.map((l) => ({ on: true, trecho: l.trecho, comprimento: br(l.comprimento), largura: br(l.largura ?? NaN), quantidade: br(l.quantidade ?? NaN, 0), lados: String(l.lados ?? 1) }));
      const outros = trechos.filter((t) => !inicial.linhas.some((l) => l.trecho === t.nome))
        .map((t) => ({ on: false, trecho: t.nome, comprimento: br(t.comprimento), largura: larg(t.largura), quantidade: "", lados: "2" }));
      return [...usados, ...outros];
    }
    if (trechos.length) return trechos.map((t) => ({ on: true, trecho: t.nome, comprimento: br(t.comprimento), largura: medicao.largura ? larg(t.largura) : "", quantidade: "", lados: "2" }));
    return [{ on: true, trecho: "Trecho 1", comprimento: "", largura: medicao.largura ? larg(null) : "", quantidade: "", lados: "2" }];
  });
  const [diretas, setDiretas] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(inicial?.diretas ?? {}).map(([k, v]) => [k, br(v)])));

  const valoresNum: ValoresDoItem = useMemo(() => Object.fromEntries(opcoes.map((p) => {
    const s = valores[p.chave] ?? "";
    if (p.tipo !== "numero") return [p.chave, s];
    const x = ler(s);
    return [p.chave, Number.isFinite(x) ? (emCentimetros(p) ? x / 100 : x) : ""];
  })), [valores, opcoes]);
  const linhasNum: LinhaTrecho[] = useMemo(() => linhas.filter((l) => l.on).map((l) => ({
    trecho: l.trecho.trim() || "Trecho", comprimento: ler(l.comprimento) || 0,
    largura: medicao.largura ? ler(l.largura) || 0 : undefined,
    quantidade: medicao.forma === "peca" ? ler(l.quantidade) || 0 : undefined,
    lados: medicao.lados ? Number(l.lados) || 1 : undefined,
  })), [linhas, medicao]);
  const diretasNum = useMemo(() => Object.fromEntries(Object.entries(diretas).map(([k, v]) => [k, ler(v)]).filter(([, v]) => Number(v) > 0)) as Record<string, number>, [diretas]);

  const calc = useMemo(() => {
    const comMedida = calcularServico(item.id, valoresNum, linhasNum);
    // Composições que valem com as opções escolhidas, mesmo sem medida ainda (para informar a quantidade direto).
    const todas = calcularServico(item.id, valoresNum, [{ trecho: "Informado", comprimento: 1, largura: 1, quantidade: 1, lados: 1 }]);
    return todas.servicos.map((s) => {
      const medido = comMedida.servicos.find((x) => x.regra === s.regra);
      const direta = diretasNum[s.regra];
      return { ...s, quantidade: direta ?? medido?.quantidade ?? 0, memorias: direta != null ? [`quantidade informada: ${br(direta)} ${unidadeMedida(s.unidade)}`] : medido?.memorias ?? [], direta: direta != null, parametros: comMedida.parametros };
    });
  }, [item.id, valoresNum, linhasNum, diretasNum]);

  const total = calc.reduce((s, x) => { const p = x.ref ? precos[x.ref] : null; return s + (p?.unitario != null ? Math.round(p.unitario * x.quantidade * 100) / 100 : 0); }, 0);
  const pendentes = calc.filter((x) => x.quantidade > 0 && (!x.ref || precos[x.ref]?.unitario == null));
  const temQuantidade = calc.some((x) => x.quantidade > 0);
  const parametros = calc[0]?.parametros ?? "";

  const mudarLinha = (i: number, campo: keyof Linha, v: string | boolean) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: v } : l)));
  const dados = JSON.stringify({ id: inicial?.servicoId ?? null, item: item.id, valores: valoresNum, linhas: linhasNum, diretas: diretasNum });
  const rotuloQtd = medicao.forma === "peca" ? "Quantidade (un)" : null;

  return (
    <FormAcao acao={acao} className="cartao calc-trecho" mostrarOk={false}>
      <input type="hidden" name="dados" value={dados} />
      <input type="hidden" name="voltar" value={voltar} />
      <div className="passo-cabecalho">
        <span className="passo-icone"><Calculator /></span>
        <div style={{ flex: 1 }}>
          <h3 className="cartao-titulo">{item.nome}</h3>
          <p className="cartao-sub">Informe as medidas de cada trecho. Cada composição usa a unidade dela: m² para área, m para extensão, m³ para volume e un para peças.</p>
        </div>
      </div>

      {opcoes.length > 0 && (
        <fieldset className="calc-opcoes">
          <legend>Opções do serviço</legend>
          {opcoes.map((p) => (
            <div key={p.chave} className="campo">
              <label htmlFor={`op_${p.chave}`}>{p.nome}{p.tipo === "numero" && <small> ({emCentimetros(p) ? "cm" : p.unidade ?? ""})</small>}</label>
              {p.tipo === "opcao" ? (
                <select id={`op_${p.chave}`} className="entrada-texto" value={valores[p.chave]} onChange={(e) => setValores({ ...valores, [p.chave]: e.target.value })}>
                  {p.opcoes?.map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
                </select>
              ) : (
                <input id={`op_${p.chave}`} className="entrada-texto num" inputMode="decimal" value={valores[p.chave]} onChange={(e) => setValores({ ...valores, [p.chave]: e.target.value })} />
              )}
            </div>
          ))}
        </fieldset>
      )}

      <fieldset className="calc-trechos">
        <legend>Medidas por trecho</legend>
        <table className="tabela tabela-compacta">
          <thead>
            <tr>
              <th aria-label="Usar o trecho" />
              <th>Trecho</th>
              {medicao.forma !== "peca" && <th className="num">Comprimento (m)</th>}
              {medicao.largura && <th className="num">Largura (m)</th>}
              {medicao.lados && <th>Lados da via</th>}
              {rotuloQtd && <th className="num">{rotuloQtd}</th>}
              <th aria-label="Retirar" />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className={l.on ? "" : "calc-fora"}>
                <td><input type="checkbox" checked={l.on} onChange={(e) => mudarLinha(i, "on", e.target.checked)} aria-label={`Usar ${l.trecho}`} /></td>
                <td><input className="entrada-texto" value={l.trecho} onChange={(e) => mudarLinha(i, "trecho", e.target.value)} aria-label="Nome do trecho" maxLength={80} /></td>
                {medicao.forma !== "peca" && <td><input className="entrada-texto num" inputMode="decimal" value={l.comprimento} onChange={(e) => mudarLinha(i, "comprimento", e.target.value)} aria-label={`Comprimento de ${l.trecho}`} /></td>}
                {medicao.largura && <td><input className="entrada-texto num" inputMode="decimal" value={l.largura} onChange={(e) => mudarLinha(i, "largura", e.target.value)} aria-label={`Largura de ${l.trecho}`} /></td>}
                {medicao.lados && <td><select className="entrada-texto" value={l.lados} onChange={(e) => mudarLinha(i, "lados", e.target.value)} aria-label={`Lados de ${l.trecho}`}><option value="1">Um lado</option><option value="2">Os dois lados</option></select></td>}
                {rotuloQtd && <td><input className="entrada-texto num" inputMode="numeric" value={l.quantidade} onChange={(e) => mudarLinha(i, "quantidade", e.target.value)} aria-label={`Quantidade em ${l.trecho}`} /></td>}
                <td>{linhas.length > 1 && <button type="button" className="botao botao-texto botao-pequeno" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))} aria-label={`Retirar ${l.trecho}`}><Trash2 /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="botao botao-texto botao-pequeno" onClick={() => setLinhas((ls) => [...ls, { on: true, trecho: `Trecho ${ls.length + 1}`, comprimento: "", largura: ls[ls.length - 1]?.largura ?? "", quantidade: "", lados: "2" }])}>
          <Plus /> Outro trecho
        </button>
      </fieldset>

      <div className="tabela-caixa calc-resultado">
        <table className="tabela tabela-compacta">
          <thead><tr><th>Composição</th><th>Referência</th><th className="num">Quantidade</th><th className="num">Preço unitário</th><th className="num">Total</th></tr></thead>
          <tbody>
            {calc.map((x) => {
              const p = x.ref ? precos[x.ref] : null;
              const semPreco = !p || p.unitario == null;
              const ja = x.ref ? existentes[x.ref] : undefined;
              return (
                <tr key={x.regra}>
                  <td>
                    <b className="forte">{x.nome}</b>
                    {p?.descricao && <small className="calc-oficial" title={p.descricao}>{p.descricao}</small>}
                    {x.memorias.length > 0 && <small className="calc-memoria">{x.memorias.join("; ")}</small>}
                    {ja?.length ? <small className="calc-aviso">Já está na planilha no item {ja.join(", ")}, lançado por outro caminho.</small> : null}
                  </td>
                  <td className="fraco">{p ? <>{FONTE[p.fonte] ?? p.fonte} {p.codigo}<br />{unidadeMedida(p.unidade)} · {mesAno(p.mes)}{p.fonte === "sinapi" ? ` · ${p.regime === "desonerado" ? "desonerado" : "não desonerado"}` : ""}</> : x.ref ?? "Sem composição"}</td>
                  <td className="num">
                    <input className="entrada-texto num calc-qtd" inputMode="decimal" value={x.direta ? diretas[x.regra] : br(x.quantidade)} placeholder="0"
                      onChange={(e) => setDiretas({ ...diretas, [x.regra]: e.target.value })} aria-label={`Quantidade de ${x.nome} em ${unidadeMedida(x.unidade)}`} />
                    <span className="calc-un">{unidadeMedida(x.unidade)}</span>
                    {x.direta && <button type="button" className="botao-texto calc-voltar" onClick={() => { const d = { ...diretas }; delete d[x.regra]; setDiretas(d); }}>Usar a conta</button>}
                  </td>
                  <td className="num">{semPreco ? <span className="etiqueta et-vermelha" title={p?.motivo ?? "Composição não encontrada nas bases liberadas"}>Sem preço</span> : moeda(p!.unitario!)}</td>
                  <td className="num">{semPreco || !x.quantidade ? "—" : moeda(Math.round(p!.unitario! * x.quantidade * 100) / 100)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={4} className="num"><b>Total do serviço</b> <small className="fraco">com BDI de {bdiPct.replace(".", ",")}%</small></td><td className="num"><b>{moeda(total)}</b></td></tr></tfoot>
        </table>
      </div>
      {parametros && <p className="cartao-sub calc-param">Parâmetros: {parametros}.</p>}
      <p className="cartao-sub">A quantidade de cada linha sai da conta pelos trechos. Para usar um número que você já tem, digite na própria linha.</p>
      {pendentes.length > 0 && (
        <div className="aviso aviso-alerta" role="status">
          <CircleAlert />
          <span>{pendentes.length === 1 ? "Uma composição" : `${pendentes.length} composições`} sem preço confirmado: {pendentes.map((x) => (x.ref && precos[x.ref]?.descricao) || x.nome).join("; ")}. Elas ficam pendentes e o orçamento continua em elaboração até haver preço publicado. Nada entra com valor zero.</span>
        </div>
      )}
      <div className="nav-passos">
        <Link href={cancelar} className="botao botao-neutro">Cancelar</Link>
        <BotaoEnviar enviando="Incluindo…" desativado={!temQuantidade} title={temQuantidade ? undefined : "Informe as medidas de pelo menos um trecho"}>
          {inicial?.servicoId ? "Salvar alterações" : "Incluir no orçamento"}
        </BotaoEnviar>
      </div>
    </FormAcao>
  );
}
