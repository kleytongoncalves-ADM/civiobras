import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { CircleAlert, FileSpreadsheet } from "lucide-react";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { dataHora, mesAno, moeda, percentual, quantidade, unidadeMedida, valor } from "@/lib/formato";
import { insumosDoOrcamento, ROTULO_SITUACAO_ORC, rotuloOrcamento, type OrcamentoCompleto } from "@/servicos/orcamentos";
import { analiticaDoOrcamento, consumoDoOrcamento, emEmbalagem, peso, type ConsumoTotal, type ItemAnalitico } from "@/servicos/planilhas";
import { ROTULO_FONTE, ROTULO_REGIME, ROTULO_TIPO_INSUMO } from "@/servicos/precos";
import { carregarOrcamento } from "../carregar";
import { NavPassos } from "../ResumoOrcamento";
import { acoesFinais, BarraAcoesOrcamento, RodapeOrcamento } from "../AcoesOrcamento";
import { ImprimirAoAbrir } from "./ImprimirAoAbrir";

export const metadata: Metadata = { title: "Planilhas do orçamento" };

type Ver = "sintetica" | "analitica" | "ambas" | "materiais" | "equipe";

/** Bases do orçamento por extenso: "SINAPI RJ out/2026 (desonerado) + SICRO RJ jul/2026". */
function basesPorExtenso(o: OrcamentoCompleto) {
  const lista = o.bases.length ? o.bases : [{ fonte: o.fonte, mes: o.mes, regime: o.regime, principal: true }];
  return lista.map((b) => `${ROTULO_FONTE[b.fonte]} ${o.uf} ${mesAno(b.mes)}${b.fonte === "sinapi" ? ` (${ROTULO_REGIME[b.regime].toLowerCase()})` : ""}`).join(" + ");
}

export default async function Planilhas({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ver: Ver = sp.ver === "analitica" || sp.ver === "ambas" || sp.ver === "materiais" || sp.ver === "equipe" ? sp.ver : "sintetica";
  const { ator, usuario, orcamento: o, podeAprovar } = await carregarOrcamento(id);
  const mapaInsumos = ver === "sintetica" ? null : await insumosDoOrcamento(ator, id);
  const analitica = mapaInsumos && (ver === "analitica" || ver === "ambas") ? analiticaDoOrcamento(o, mapaInsumos) : [];
  const consumo = mapaInsumos && (ver === "materiais" || ver === "equipe") ? consumoDoOrcamento(o, mapaInsumos) : [];
  const equipe = ver === "equipe";
  const materiais = equipe ? consumo.filter((l) => l.tipo === "mao_de_obra") : consumo;
  const itens = o.etapas.flatMap((e) => e.itens);
  const base = `/orcamentos/${id}`;
  const acoes = await acoesFinais(ator, o);
  const titulo = equipe ? "Mão de obra por profissional" : ver === "analitica" ? "Planilha analítica" : ver === "ambas" ? "Planilhas sintética e analítica" : ver === "materiais" ? "Lista de materiais e insumos" : "Planilha sintética";

  return (
    <div className="grade">
      {sp.imprimir === "1" && <ImprimirAoAbrir />}
      {itens.length > 0 && <BarraAcoesOrcamento o={o} acoes={acoes} />}
      <div className="planilhas-barra nao-imprimir">
        <nav className="planilhas-alternar" aria-label="Tipo de planilha">
          <Link href={`${base}/planilhas`} className={ver === "sintetica" ? "ativo" : ""} aria-current={ver === "sintetica" ? "page" : undefined}>
            <b>Sintética</b><small>Serviços, quantidades e preços</small>
          </Link>
          <Link href={`${base}/planilhas?ver=analitica`} className={ver === "analitica" ? "ativo" : ""} aria-current={ver === "analitica" ? "page" : undefined}>
            <b>Analítica</b><small>Composição de cada serviço</small>
          </Link>
          <Link href={`${base}/planilhas?ver=materiais`} className={ver === "materiais" ? "ativo" : ""} aria-current={ver === "materiais" ? "page" : undefined}>
            <b>Insumos</b><small>Materiais, equipamentos e serviços</small>
          </Link>
          <Link href={`${base}/planilhas?ver=equipe`} className={equipe ? "ativo" : ""} aria-current={equipe ? "page" : undefined}>
            <b>Mão de obra</b><small>Profissões, quantidades e custos</small>
          </Link>
        </nav>
        <div className="form-linha">
          <a href={`${base}/planilhas/excel?tipo=sintetica`} className="botao botao-neutro"><FileSpreadsheet /> Sintética (.xlsx)</a>
          <a href={`${base}/planilhas/excel?tipo=analitica`} className="botao botao-neutro"><FileSpreadsheet /> Analítica (.xlsx)</a>
          {equipe && <a href={`${base}/planilhas/excel?tipo=equipe`} className="botao botao-neutro"><FileSpreadsheet /> Mão de obra (.xlsx)</a>}
          <BotaoImprimir rotulo="Imprimir ou salvar PDF" />
        </div>
      </div>

      {itens.length === 0 && (
        <div className="aviso aviso-info nao-imprimir"><CircleAlert /><span>O orçamento ainda não tem serviços. <Link href={`${base}/montar`} className="botao-texto">Incluir serviços</Link></span></div>
      )}
      {o.semPreco > 0 && (
        <div className="aviso aviso-erro nao-imprimir"><CircleAlert /><span>{o.semPreco === 1 ? "1 serviço está sem preço" : `${o.semPreco} serviços estão sem preço`} e fica fora dos totais. <Link href={base} className="botao-texto">Revisar</Link></span></div>
      )}

      <article className="rel">
        <CabecalhoRelatorio
          orgao={usuario.orgaoNome}
          tipo="Orçamento de obra"
          titulo={titulo}
          subtitulo={`${o.obraCodigo} · ${o.obraNome}`}
          selo={{ texto: ROTULO_SITUACAO_ORC[o.situacao], cor: o.situacao === "aprovado" ? "verde" : o.situacao === "rascunho" ? "laranja" : o.situacao === "cancelado" ? "vermelho" : "neutro" }}
          dados={[
            ["Orçamento", `${rotuloOrcamento(o)} · ${o.nome}`],
            ["Bases e data-base", basesPorExtenso(o)],
            ["BDI de obra", percentual(o.bdiObraPct)],
            ["Totais", `${o.arredondamento === "truncar" ? "Truncados" : "Arredondados"} em 2 casas`],
            ["Responsável técnico", o.responsavelTecnico ? `${o.responsavelTecnico}${o.registroProfissional ? ` · ${o.registroProfissional}` : ""}` : null],
            ["ART/RRT", o.art],
          ]}
        />

        {(ver === "materiais" || equipe) && <ListaMateriais linhas={materiais} equipe={equipe} />}
        {(ver === "sintetica" || ver === "ambas") && <Sintetica o={o} numero={1} />}
        {(ver === "analitica" || ver === "ambas") && <Analitica o={o} itens={analitica} numero={ver === "ambas" ? 2 : 1} quebra={ver === "ambas"} />}

        <RodapeRelatorio texto={`CiviObras · ${usuario.orgaoNome} · ${o.obraCodigo} ${rotuloOrcamento(o)} · gerada em ${dataHora(new Date())}`} />
      </article>

      <NavPassos voltar={base} rotuloVoltar="Voltar à revisão"
        {...(o.situacao === "rascunho" && podeAprovar && o.pendencias.length === 0 ? { proximo: `/orcamentos/${id}/nota`, rotuloProximo: "Conferir e aprovar" } : {})} />
      {itens.length > 0 && <RodapeOrcamento o={o} acoes={acoes} />}
    </div>
  );
}

/** Larguras das colunas da planilha sintética (A4 retrato). */
function Colunas() {
  return (
    <colgroup>
      <col style={{ width: "4.5%" }} /><col style={{ width: "12%" }} /><col /><col style={{ width: "4.5%" }} />
      <col style={{ width: "8%" }} /><col style={{ width: "9%" }} /><col style={{ width: "9%" }} /><col style={{ width: "11%" }} /><col style={{ width: "6%" }} />
    </colgroup>
  );
}

function Sintetica({ o, numero }: { o: OrcamentoCompleto; numero: number }) {
  const multiBase = o.bases.length > 1;
  const corpo = o.etapas.flatMap((e) => [
    <tr key={e.id} className="rel-linha-etapa">
      <td className="num">{e.ordem}</td><td colSpan={6}>{e.nome}</td>
      <td className="dir num">{valor(e.totais.total)}</td><td className="dir num">{percentual(peso(o, e.totais.total), 1)}</td>
    </tr>,
    ...e.itens.map((i) => (
      <tr key={i.id}>
        <td className="num">{i.numero}</td>
        <td className="rel-cod">
          {i.fonte !== "cotacao" && i.codigo && <b>{i.codigo}</b>}
          <small>{ROTULO_FONTE[i.fonte]}{(multiBase || (i.baseMes && i.baseMes !== o.mes)) && i.baseMes ? ` · ${mesAno(i.baseMes)}` : ""}</small>
        </td>
        <td>{i.descricao}{i.memoria && <div className="rel-memoria">{i.memoria}</div>}</td>
        <td>{unidadeMedida(i.unidade)}</td>
        <td className="dir num">{quantidade(i.quantidade)}</td>
        <td className="dir num">{i.semPreco ? "—" : valor(i.custoUnitario)}</td>
        <td className="dir num">{i.semPreco ? "—" : valor(i.precoUnitario)}</td>
        <td className="dir num forte">{i.semPreco ? "—" : valor(i.total)}</td>
        <td className="dir num">{i.semPreco ? "—" : percentual(peso(o, i.total), 2)}</td>
      </tr>
    )),
  ]);
  const ultima = corpo.pop();
  return (
    <Secao numero={numero} titulo="Planilha orçamentária sintética" descricao="Preço unitário com BDI = custo unitário × (1 + BDI). Peso = participação do item no valor global. Valores em reais.">
      <Indicadores itens={[
        { rotulo: "Custo direto", valor: moeda(o.totais.custo) },
        { rotulo: `BDI · ${percentual(o.bdiObraPct)}`, valor: moeda(o.totais.bdi) },
        { rotulo: "Valor global com BDI", valor: moeda(o.totais.total), destaque: true },
      ]} />
      <table className="rel-tabela rel-tabela-planilha rel-fixa planilha-sintetica">
        <Colunas />
        <thead>
          <tr><th>Item</th><th>Código</th><th>Descrição</th><th>Und.</th><th className="dir">Quant.</th><th className="dir">Custo unit.</th><th className="dir">Preço c/ BDI</th><th className="dir">Total</th><th className="dir">Peso</th></tr>
        </thead>
        <tbody>
          {corpo}
          {/* A última linha e os totais formam um bloco único: o fechamento nunca fica sozinho numa página. */}
          <tr className="rel-fecho">
            <td colSpan={9}>
              <table className="rel-tabela rel-fixa planilha-sintetica">
                <Colunas />
                <tbody>
                  {ultima}
                  <tr className="rel-total"><td colSpan={7}>Custo direto (sem BDI)</td><td className="dir num">{valor(o.totais.custo)}</td><td /></tr>
                  <tr className="rel-total"><td colSpan={7}>BDI ({percentual(o.bdiObraPct)})</td><td className="dir num">{valor(o.totais.bdi)}</td><td /></tr>
                  <tr className="rel-total"><td colSpan={7}>Valor global com BDI (R$)</td><td className="dir num">{valor(o.totais.total)}</td><td className="dir num">100%</td></tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </Secao>
  );
}

function Analitica({ o, itens, numero, quebra }: { o: OrcamentoCompleto; itens: ItemAnalitico[]; numero: number; quebra: boolean }) {
  return (
    <Secao numero={numero} titulo="Composições analíticas" quebra={quebra}
      descricao="Cada serviço aberto em insumos e composições auxiliares, com coeficientes e preços da base na data-base do item. Nas auxiliares, os insumos aparecem com o coeficiente da própria auxiliar.">
      {itens.length === 0 && <p className="cartao-sub">Sem serviços.</p>}
      {itens.map(({ item: i, linhas, soma }) => {
        const bdi = i.semPreco ? null : Number(i.precoUnitario) - Number(i.custoUnitario ?? 0);
        const diferenca = soma != null && i.custoUnitario != null ? Math.abs(soma - Number(i.custoUnitario)) : 0;
        return (
          <div key={i.id} className="rel-analitica planilha-analitica">
            <p>
              <b className="num">{i.numero}</b>
              <span>{i.descricao}</span>
              <small>{[i.fonte === "cotacao" || !i.codigo ? ROTULO_FONTE[i.fonte] : `${ROTULO_FONTE[i.fonte]} ${i.codigo}`, i.baseMes ? mesAno(i.baseMes) : mesAno(o.mes), unidadeMedida(i.unidade)].join(" · ")}</small>
            </p>
            {linhas.length > 0 ? (
              <table className="rel-tabela rel-fixa">
                <colgroup><col style={{ width: "12%" }} /><col /><col style={{ width: "12%" }} /><col style={{ width: "5.5%" }} /><col style={{ width: "10.5%" }} /><col style={{ width: "10%" }} /><col style={{ width: "10.5%" }} /></colgroup>
                <thead><tr><th>Código</th><th>Descrição</th><th>Tipo</th><th>Und.</th><th className="dir">Coef.</th><th className="dir">Preço unit.</th><th className="dir">Parcial</th></tr></thead>
                <tbody>
                  {linhas.map((l, k) => (
                    <tr key={k} className={l.tipo === "auxiliar" ? "an-auxiliar" : l.nivel === 1 ? "an-filho" : ""}>
                      <td className="rel-cod">{l.codigo && <b>{l.codigo}</b>}{l.fonte && <small>{ROTULO_FONTE[l.fonte]}</small>}</td>
                      <td>{l.descricao}</td>
                      <td className="fraco">{l.tipo === "auxiliar" ? "Auxiliar" : l.tipoInsumo ? ROTULO_TIPO_INSUMO[l.tipoInsumo] : ""}</td>
                      <td>{unidadeMedida(l.unidade)}</td>
                      <td className="dir num">{valor(l.coeficiente, l.nivel === 1 ? 6 : 4)}</td>
                      <td className="dir num">{l.preco == null ? "—" : valor(l.preco)}</td>
                      <td className="dir num">{l.parcial == null ? "—" : l.nivel === 1 ? <span className="fraco">{valor(l.parcial)}</span> : valor(l.parcial)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={6}>Custo unitário (sem BDI)</td><td className="dir num">{i.semPreco ? "—" : valor(i.custoUnitario)}</td></tr>
                  <tr><td colSpan={6}>BDI ({percentual(i.tipoBdi === "fornecimento" ? o.bdiFornecimentoPct : o.bdiObraPct)}{i.tipoBdi === "fornecimento" ? ", fornecimento" : ""})</td><td className="dir num">{bdi == null ? "—" : valor(bdi)}</td></tr>
                  <tr><td colSpan={6}>Preço unitário com BDI</td><td className="dir num">{i.semPreco ? "—" : valor(i.precoUnitario)}</td></tr>
                  <tr><td colSpan={6}>Total do item: preço com BDI × {quantidade(i.quantidade)} {unidadeMedida(i.unidade)}</td><td className="dir num">{i.semPreco ? "—" : valor(i.total)}</td></tr>
                </tfoot>
              </table>
            ) : (
              <p className="rel-memoria">{i.fonte === "cotacao" ? `Preço por cotação de mercado${i.criterioCotacao ? ` (${i.criterioCotacao})` : ""}: ${i.cotacoes.length} propostas registradas no item.` : "Item sem composição registrada."}</p>
            )}
            {diferenca >= 0.01 && <p className="rel-memoria">A soma das parcelas difere do custo unitário em {valor(diferenca)} por arredondamento das casas decimais.</p>}
          </div>
        );
      })}
    </Secao>
  );
}

const TITULO_TIPO: Record<string, string> = { material: "Materiais", mao_de_obra: "Mão de obra", equipamento: "Equipamentos", servico: "Serviços", taxa: "Taxas" };

/** Insumos somados de todos os serviços: quantidade total, embalagem prática e onde cada um é usado. */
function ListaMateriais({ linhas, equipe }: { linhas: ConsumoTotal[]; equipe: boolean }) {
  const tipos = [...new Set(linhas.map((l) => l.tipo))];
  const soma = (t: string) => linhas.filter((l) => l.tipo === t).reduce((s, l) => s + (l.custo ?? 0), 0);
  return (
    <Secao numero={1} titulo={equipe ? "Mão de obra por profissional" : "Lista de materiais e insumos"} descricao={equipe ? "Quantidade do serviço × coeficiente da composição. O custo usa o preço da base adotada, com os encargos que ela já incorpora. Valores sem BDI." : "Soma de cada insumo em todos os serviços. Custos sem BDI, na data-base de cada item."}>
      {linhas.length === 0 && <p className="cartao-sub">Sem serviços com composição.</p>}
      <Indicadores itens={tipos.slice(0, 3).map((t) => ({ rotulo: TITULO_TIPO[t] ?? t, valor: moeda(soma(t)) }))} />
      {tipos.map((t) => (
        <div key={t} className="rel-analitica">
          <p><b>{TITULO_TIPO[t] ?? t}</b><span>{linhas.filter((l) => l.tipo === t).length} insumos</span><small>{moeda(soma(t))} sem BDI</small></p>
          <table className="rel-tabela rel-fixa">
            <colgroup><col style={{ width: "12%" }} /><col /><col style={{ width: "6%" }} /><col style={{ width: "12%" }} /><col style={{ width: "14%" }} /><col style={{ width: "10%" }} /><col style={{ width: "11%" }} /><col style={{ width: "10%" }} /></colgroup>
            <thead><tr><th>Código</th><th>Descrição</th><th>Und.</th><th className="dir">Quantidade</th><th>{equipe ? "Data-base" : "Para comprar"}</th><th className="dir">Preço unit.</th><th className="dir">Custo</th><th>Itens</th></tr></thead>
            <tbody>
              {linhas.filter((l) => l.tipo === t).map((l) => (
                <tr key={l.chave}>
                  <td className="rel-cod">{l.codigo && <b>{l.codigo}</b>}{l.fonte && <small>{ROTULO_FONTE[l.fonte]}</small>}</td>
                  <td>{l.descricao}</td>
                  <td>{unidadeMedida(l.unidade)}</td>
                  <td className="dir num"><b>{valor(l.total)}</b></td>
                  <td className="fraco">{equipe && l.mes ? mesAno(l.mes) : emEmbalagem(l.descricao, l.unidade, l.total) ?? ""}</td>
                  <td className="dir num">{l.preco == null ? "—" : valor(l.preco)}</td>
                  <td className="dir num">{l.custo == null ? "—" : valor(l.custo)}</td>
                  <td className="fraco rel-itens">{l.itens.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </Secao>
  );
}
