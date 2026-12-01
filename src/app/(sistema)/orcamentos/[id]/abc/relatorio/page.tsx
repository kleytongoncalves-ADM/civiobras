import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import Link from "@/componentes/Ligacao";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { Pareto } from "@/componentes/relatorio/Graficos";
import { dataHora, moeda, percentual, quantidade, unidadeMedida, valor } from "@/lib/formato";
import { curvaAbcInsumos, curvaAbcServicos, ROTULO_SITUACAO_ORC, rotuloOrcamento } from "@/servicos/orcamentos";
import { ROTULO_FONTE, ROTULO_TIPO_INSUMO } from "@/servicos/precos";
import { carregarOrcamento } from "../../carregar";

export const metadata: Metadata = { title: "Curva ABC" };

const n = Number;

export default async function RelatorioAbc({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string }> }) {
  const { id } = await params;
  const { ver } = await searchParams;
  const { ator, usuario, orcamento: o } = await carregarOrcamento(id);
  const insumos = ver === "insumos";
  const servicos = insumos ? null : (await curvaAbcServicos(ator, id)).linhas;
  const materiais = insumos ? (await curvaAbcInsumos(ator, id)).linhas : null;
  const linhas: { classe: "A" | "B" | "C"; valor: string; percentual: string | number; acumulado: string | number }[] = servicos ?? materiais ?? [];
  const total = linhas.reduce((s, l) => s + n(l.valor), 0);
  const grupo = (c: "A" | "B" | "C") => {
    const g = linhas.filter((l) => l.classe === c);
    const v = g.reduce((s, l) => s + n(l.valor), 0);
    return { rotulo: `Classe ${c}`, valor: moeda(v), detalhe: `${g.length} ${g.length === 1 ? "item" : "itens"} · ${percentual(total ? (v / total) * 100 : 0, 1)} do total`, destaque: c === "A" };
  };

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">
        <Link href={`/orcamentos/${id}/abc${insumos ? "?ver=insumos" : ""}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>
        <BotaoImprimir />
      </div>
      <article className="rel">
        <CabecalhoRelatorio orgao={usuario.orgaoNome} tipo={insumos ? "Curva ABC de insumos" : "Curva ABC de serviços"} titulo={rotuloOrcamento(o)} subtitulo={`${o.obraCodigo} · ${o.obraNome}`}
          selo={{ texto: ROTULO_SITUACAO_ORC[o.situacao], cor: o.situacao === "aprovado" ? "verde" : o.situacao === "rascunho" ? "laranja" : "neutro" }}
          dados={[["Obra", `${o.obraCodigo} · ${o.obraNome}`], ["Itens", String(linhas.length)], [insumos ? "Custo sem BDI" : "Valor com BDI", moeda(total)], ["Emitido em", dataHora(new Date())]]} />

        <Secao numero={1} titulo="Resumo" descricao="Itens em ordem de valor. Classe A: os que somam os primeiros 80% do valor; B: até 95%; C: o restante.">
          <Indicadores itens={(["A", "B", "C"] as const).map(grupo)} />
          {servicos && servicos.length > 1 && (
            <Pareto titulo="Valor por item (R$) e acumulado (%)" itens={servicos.map((l) => ({ rotulo: l.numero, valor: n(l.valor), acumulado: n(l.acumulado), classe: l.classe }))} />
          )}
        </Secao>

        <Secao numero={2} titulo={insumos ? "Insumos por ordem de custo" : "Serviços por ordem de valor"} descricao={insumos ? "Custos sem BDI. A quantidade soma todos os serviços do orçamento." : undefined}>
          {servicos && (
            <table className="rel-tabela rel-fixa">
              <colgroup><col style={{ width: "6%" }} /><col style={{ width: "6%" }} /><col style={{ width: "13%" }} /><col /><col style={{ width: "6%" }} /><col style={{ width: "9%" }} /><col style={{ width: "10%" }} /><col style={{ width: "12%" }} /><col style={{ width: "7%" }} /><col style={{ width: "8%" }} /></colgroup>
              <thead><tr><th>Classe</th><th>Item</th><th>Código</th><th>Serviço</th><th>Und.</th><th className="dir">Quant.</th><th className="dir">Preço unit.</th><th className="dir">Total (R$)</th><th className="dir">%</th><th className="dir">Acum.</th></tr></thead>
              <tbody>
                {servicos.map((l, i) => (
                  <tr key={i}>
                    <td><span className={`rel-classe rel-classe-${l.classe}`}>{l.classe}</span></td>
                    <td>{l.numero}</td>
                    <td className="rel-cod">{l.fonte === "cotacao" ? "Cotação" : <><b>{l.codigo}</b>{ROTULO_FONTE[l.fonte]}</>}</td>
                    <td>{l.descricao}</td>
                    <td>{unidadeMedida(l.unidade)}</td>
                    <td className="dir num">{quantidade(l.quantidade)}</td>
                    <td className="dir num">{valor(l.precoUnitario)}</td>
                    <td className="dir num forte">{valor(l.valor)}</td>
                    <td className="dir num">{percentual(l.percentual)}</td>
                    <td className="dir num">{percentual(l.acumulado)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={7}>Total</td><td className="dir num">{valor(total)}</td><td colSpan={2} /></tr></tfoot>
            </table>
          )}
          {materiais && (
            <table className="rel-tabela rel-fixa">
              <colgroup><col style={{ width: "6%" }} /><col style={{ width: "11%" }} /><col /><col style={{ width: "11%" }} /><col style={{ width: "6%" }} /><col style={{ width: "10%" }} /><col style={{ width: "10%" }} /><col style={{ width: "12%" }} /><col style={{ width: "7%" }} /><col style={{ width: "8%" }} /></colgroup>
              <thead><tr><th>Classe</th><th>Código</th><th>Insumo</th><th>Tipo</th><th>Und.</th><th className="dir">Quant.</th><th className="dir">Preço</th><th className="dir">Custo (R$)</th><th className="dir">%</th><th className="dir">Acum.</th></tr></thead>
              <tbody>
                {materiais.map((l, i) => (
                  <tr key={i}>
                    <td><span className={`rel-classe rel-classe-${l.classe}`}>{l.classe}</span></td>
                    <td className="rel-cod"><b>{l.codigo === "COT" ? "Cotação" : l.codigo}</b></td>
                    <td>{l.descricao}</td>
                    <td>{ROTULO_TIPO_INSUMO[l.tipo]}</td>
                    <td>{unidadeMedida(l.unidade)}</td>
                    <td className="dir num">{quantidade(l.quantidade)}</td>
                    <td className="dir num">{l.preco ? valor(l.preco) : "—"}</td>
                    <td className="dir num forte">{valor(l.valor)}</td>
                    <td className="dir num">{percentual(l.percentual)}</td>
                    <td className="dir num">{percentual(l.acumulado)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={7}>Total</td><td className="dir num">{valor(total)}</td><td colSpan={2} /></tr></tfoot>
            </table>
          )}
        </Secao>
        <RodapeRelatorio texto={`Curva ABC do orçamento ${rotuloOrcamento(o)}. Emitido por ${usuario.nome} em ${dataHora(new Date())}.`} />
      </article>
    </div>
  );
}
