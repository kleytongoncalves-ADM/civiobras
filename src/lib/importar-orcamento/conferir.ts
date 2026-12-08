import { calcularItem, custoUnitario } from "../../servicos/calculo";
import { ajustar, arred, dec, mul, texto, ZERO, type Dec, type Regra } from "../decimal";
import { normalizar, numero } from "./reconhecer";
import type { Ajustes, Composicao, ItemSintetico, Leitura, Origem } from "./tipos";

export type SituacaoItem = "ok" | "arredondamento" | "divergente" | "sem_analitica" | "ambiguo" | "incompleto" | "excluido";
export const ROTULO_SITUACAO_ITEM: Record<SituacaoItem, string> = {
  ok: "Confere", arredondamento: "Arredondamento", divergente: "Analítica diferente", sem_analitica: "Só sintética",
  ambiguo: "Composição ambígua", incompleto: "Incompleto", excluido: "Fora da importação",
};

export type ItemConferido = {
  indice: number;
  item: ItemSintetico;
  situacao: SituacaoItem;
  composicao: number | null;
  candidatas: number[];
  custoAnalitico: string | null;
  /** Custo unitário que entra no orçamento. */
  custoAdotado: string | null;
  usa: "sintetica" | "analitica";
  totalCalculado: string;
  diferencaTotalLinha: string | null;
  nota: string | null;
};

export type Critico = { texto: string; origem?: Origem; ancora?: string };

export type Conferencia = {
  itens: ItemConferido[];
  regra: Regra;
  regraMotivo: string;
  bdi: { valor: string; origem: string } | null;
  bdiFornecimento: { valor: string; origem: string } | null;
  totais: {
    custoDireto: string; comBdi: string;
    arquivoSemBdi: string | null; arquivoComBdi: string | null;
    diferenca: string | null; referencia: "com" | "sem" | null;
    dentroDoArredondamento: boolean;
  };
  contagem: { reconhecidos: number; revisar: number; ignoradas: number; vazias: number; composicoes: number; semUso: number };
  criticos: Critico[];
  avisos: string[];
  podeConcluir: boolean;
  soAnalitica: boolean;
};

const origemTxt = (o: Origem) => `${o.arquivo}, aba ${o.aba}, ${o.celula ? `célula ${o.celula}` : `linha ${o.linha}`}`;
export { origemTxt };

const chaveCodigo = (c: string | null) => (c ?? "").toUpperCase().replace(/\s+/g, "").replace(/^0+(?=\d)/, "");
/** Valor gravável: preço com duas casas e coeficiente com sete, como ficam no banco. */
const p2 = (n: number) => texto(arred(dec(n), 2), 2);
const c7 = (n: number) => texto(arred(dec(n), 7), 7);

function custoDaComposicao(k: Composicao, regra: Regra) {
  return custoUnitario(k.linhas.map((l) => ({ coeficiente: dec(c7(l.coeficiente)), preco: l.preco == null ? null : dec(p2(l.preco)), tipo: l.tipo })), regra);
}

/** Composições candidatas do item: mesmo número de item (quando a analítica traz) ou mesmo código, base e unidade. */
function candidatas(i: ItemSintetico, leitura: Leitura): number[] {
  const porItem = i.item ? leitura.composicoes.map((k, n) => (k.item === i.item ? n : -1)).filter((n) => n >= 0) : [];
  if (porItem.length) return porItem;
  if (!i.codigo) return [];
  const mesmas = leitura.composicoes.map((k, n) => (chaveCodigo(k.codigo) === chaveCodigo(i.codigo) ? n : -1)).filter((n) => n >= 0);
  if (mesmas.length <= 1) return mesmas;
  const mesmaBase = mesmas.filter((n) => leitura.composicoes[n].fonte === i.fonte);
  const base = mesmaBase.length ? mesmaBase : mesmas;
  const mesmaUnidade = base.filter((n) => normalizar(leitura.composicoes[n].unidade) === normalizar(i.unidade));
  const lista = mesmaUnidade.length ? mesmaUnidade : base;
  // Composições repetidas com os mesmos valores (o mesmo serviço em etapas diferentes) contam como uma.
  const custos = new Set(lista.map((n) => `${leitura.composicoes[n].custoInformado ?? ""}|${leitura.composicoes[n].linhas.length}`));
  return custos.size === 1 ? [lista[0]] : lista;
}

/** Regra de arredondamento que reproduz mais custos da analítica. */
function identificarRegra(leitura: Leitura, padrao: Regra): { regra: Regra; motivo: string } {
  let arredonda = 0, trunca = 0;
  for (const k of leitura.composicoes) {
    if (k.custoInformado == null || !k.linhas.length) continue;
    const alvo = dec(p2(k.custoInformado));
    if (custoDaComposicao(k, "arredondar").total === alvo) arredonda++;
    if (custoDaComposicao(k, "truncar").total === alvo) trunca++;
  }
  if (trunca > arredonda) return { regra: "truncar", motivo: `Truncamento reproduz ${trunca} composições da analítica (arredondamento, ${arredonda}).` };
  if (arredonda > trunca) return { regra: "arredondar", motivo: `Arredondamento reproduz ${arredonda} composições da analítica (truncamento, ${trunca}).` };
  // Sem analítica: compara quantidade × preço com o total de cada linha da sintética.
  let a2 = 0, t2 = 0;
  for (const i of leitura.itens) {
    if (i.quantidade == null || i.totalArquivo == null) continue;
    const unit = i.precoUnitario ?? i.custoUnitario;
    if (unit == null) continue;
    const bruto = mul(dec(i.quantidade), dec(unit));
    const alvo = dec(p2(i.totalArquivo));
    if (ajustar(bruto, 2, "arredondar") === alvo) a2++;
    if (ajustar(bruto, 2, "truncar") === alvo) t2++;
  }
  if (t2 > a2) return { regra: "truncar", motivo: `Truncamento reproduz ${t2} totais de linha da sintética (arredondamento, ${a2}).` };
  if (a2 > t2) return { regra: "arredondar", motivo: `Arredondamento reproduz ${a2} totais de linha da sintética (truncamento, ${t2}).` };
  return { regra: padrao, motivo: "Regra padrão do órgão (a planilha não permitiu identificar)." };
}

/**
 * Cruza sintética e analítica, reconstrói os totais pelas regras do orçamento e lista o que impede concluir.
 * O valor histórico da sintética é o adotado por padrão; a analítica fica guardada como composição do item.
 */
export function conferir(leitura: Leitura, ajustes: Ajustes = {}, padrao: Regra = "arredondar"): Conferencia {
  const id = identificarRegra(leitura, padrao);
  const regra = ajustes.arredondamento ?? id.regra;
  const regraMotivo = ajustes.arredondamento ? "Escolhida na conferência." : id.motivo;
  const bdiNum = ajustes.bdi != null && ajustes.bdi !== "" ? numero(ajustes.bdi) : leitura.bdi?.valor ?? null;
  const bdiFornNum = ajustes.bdiFornecimento != null && ajustes.bdiFornecimento !== "" ? numero(ajustes.bdiFornecimento)
    : leitura.bdiFornecimento?.valor ?? leitura.itens.find((i) => i.tipoBdi === "fornecimento" && i.bdiItem != null)?.bdiItem ?? null;
  const bdi = bdiNum != null ? { valor: bdiNum.toFixed(2), origem: ajustes.bdi ? "Informado na conferência" : leitura.bdi ? origemTxt(leitura.bdi.origem) : "" } : null;
  const bdiFornecimento = bdiFornNum != null ? {
    valor: bdiFornNum.toFixed(2),
    origem: ajustes.bdiFornecimento ? "Informado na conferência" : leitura.bdiFornecimento ? origemTxt(leitura.bdiFornecimento.origem) : "BDI informado nos itens da sintética",
  } : null;
  const taxa = { obra: bdiNum != null ? dec(bdiNum.toFixed(4)) : ZERO, fornecimento: bdiFornNum != null ? dec(bdiFornNum.toFixed(4)) : bdiNum != null ? dec(bdiNum.toFixed(4)) : ZERO };
  const excluidos = new Set(ajustes.excluidos ?? []);
  const usadas = new Set<number>();
  const criticos: Critico[] = [];
  const avisos: string[] = [];
  let custoDireto: Dec = ZERO, comBdi: Dec = ZERO;

  const itens: ItemConferido[] = leitura.itens.map((item, indice) => {
    const base = { indice, item, candidatas: [] as number[], composicao: null as number | null, custoAnalitico: null as string | null, nota: null as string | null };
    if (excluidos.has(indice)) return { ...base, situacao: "excluido" as const, custoAdotado: null, usa: "sintetica" as const, totalCalculado: "0.00", diferencaTotalLinha: null };
    const cands = candidatas(item, leitura);
    const escolha = ajustes.escolhas?.[String(indice)];
    const comp: number | null = typeof escolha === "number" && cands.includes(escolha) ? escolha : cands.length === 1 ? cands[0] : null;
    let situacao: SituacaoItem;
    let custoAnalitico: Dec | null = null;
    if (item.quantidade == null || item.quantidade <= 0 || item.custoUnitario == null) situacao = "incompleto";
    else if (cands.length > 1 && comp == null) situacao = "ambiguo";
    else if (comp == null) situacao = "sem_analitica";
    else {
      const k = leitura.composicoes[comp];
      const cu = custoDaComposicao(k, regra);
      if (cu.semPreco) { situacao = "divergente"; base.nota = "A composição tem insumo sem preço."; }
      else {
        custoAnalitico = cu.total;
        const dif = cu.total - dec(p2(item.custoUnitario));
        const abs = dif < 0n ? -dif : dif;
        situacao = abs === 0n ? "ok" : abs <= dec("0.01") ? "arredondamento" : "divergente";
      }
    }
    if (comp != null) usadas.add(comp);
    const usa: "sintetica" | "analitica" = escolha === "analitica" && custoAnalitico != null ? "analitica" : "sintetica";
    const adotado = usa === "analitica" ? custoAnalitico : item.custoUnitario != null ? dec(p2(item.custoUnitario)) : null;
    let totalCalc = ZERO, difLinha: string | null = null;
    if (adotado != null && item.quantidade != null && item.quantidade > 0) {
      const calc = calcularItem({ quantidade: dec(item.quantidade.toFixed(4)), custoUnitario: adotado, material: adotado, maoDeObra: ZERO, equipamento: ZERO, tipoBdi: item.tipoBdi }, taxa, regra);
      custoDireto += calc.custoTotal; comBdi += calc.total; totalCalc = calc.total;
      if (item.totalArquivo != null) {
        const ref = item.precoUnitario != null || (leitura.abas.find((a) => a.arquivo === item.origem.arquivo && a.aba === item.origem.aba)?.unitarioComBdi) ? calc.total : calc.custoTotal;
        difLinha = texto(ref - dec(p2(item.totalArquivo)));
      }
    }
    if (situacao === "incompleto") criticos.push({ texto: `Item ${item.item ?? ""} ${item.descricao.slice(0, 60)}: ${item.avisos.join(" ")}`.trim(), origem: item.origem, ancora: `item-${indice}` });
    if (situacao === "ambiguo") criticos.push({ texto: `Item ${item.item ?? ""}: código ${item.codigo} aparece em mais de uma composição. Escolha qual vale.`, origem: item.origem, ancora: `item-${indice}` });
    return {
      ...base, situacao, candidatas: cands, composicao: comp, custoAnalitico: custoAnalitico == null ? null : texto(custoAnalitico),
      custoAdotado: adotado == null ? null : texto(adotado), usa, totalCalculado: texto(totalCalc), diferencaTotalLinha: difLinha,
    };
  });

  // Total do arquivo x reconstruído.
  const arqCom = leitura.totais.comBdi?.valor ?? null, arqSem = leitura.totais.semBdi?.valor ?? null;
  const referencia: "com" | "sem" | null = arqCom != null ? "com" : arqSem != null ? "sem" : null;
  const diferenca = referencia === "com" ? comBdi - dec(p2(arqCom!)) : referencia === "sem" ? custoDireto - dec(p2(arqSem!)) : null;
  const totalRef = referencia === "com" ? comBdi : custoDireto;
  // Tolerância de arredondamento: um centavo por item, limitada a R$ 1,00 ou 0,01% do total.
  const ativos = itens.filter((i) => i.situacao !== "excluido").length;
  const tolerancia = [mul(dec(ativos), dec("0.01")), dec("1.00"), totalRef / 10000n].reduce((a, b) => (a > b ? a : b));
  const absDif = diferenca == null ? null : diferenca < 0n ? -diferenca : diferenca;
  const dentro = absDif != null && absDif <= tolerancia;
  if (diferenca != null && !dentro && !(ajustes.aceiteDiferenca ?? "").trim()) {
    criticos.push({ texto: `O total reconstruído difere do total do arquivo em R$ ${texto(diferenca).replace(".", ",")}. Confira os itens marcados ou registre a justificativa.`, ancora: "totais" });
  }
  if (diferenca == null && leitura.itens.length) avisos.push("A planilha não tem linha de total para comparar.");

  if (!leitura.itens.length && !leitura.composicoes.length) criticos.push({ texto: "Nenhum item reconhecido. Confira a classificação das abas e as colunas.", ancora: "abas" });
  for (const a of leitura.abas) {
    if (a.tipo === "sintetica" && a.unitarioComBdi == null && a.colunas.unitario != null && a.colunas.custoUnit == null && a.colunas.precoUnit == null && bdiNum != null) {
      criticos.push({ texto: `Aba ${a.aba}: informe se o preço unitário já inclui o BDI, para não aplicar o BDI duas vezes.`, ancora: `aba-${a.chave}` });
    }
  }
  if (leitura.itens.length && bdiNum == null) criticos.push({ texto: "A planilha não informa o BDI. Digite o BDI usado no orçamento original.", ancora: "bdi" });
  for (const f of leitura.formulasSemValor.slice(0, 20)) {
    criticos.push({ texto: `Fórmula sem valor calculado em ${origemTxt(f.origem)}. Abra o arquivo no Excel, salve e envie de novo.`, origem: f.origem });
  }
  // Coerência entre custo e preço com BDI nas linhas que trazem os dois (evita BDI aplicado duas vezes).
  if (bdiNum != null) {
    const fora = leitura.itens.filter((i) => i.custoUnitario != null && i.precoUnitario != null && i.tipoBdi === "obra"
      && Math.abs(i.custoUnitario * (1 + bdiNum / 100) - i.precoUnitario) > 0.011 + i.precoUnitario * 0.00001).length;
    if (fora) avisos.push(`${fora} ${fora === 1 ? "item tem" : "itens têm"} preço com BDI diferente do custo × (1 + BDI). Vale o custo sem BDI da planilha.`);
  }
  const semUso = leitura.composicoes.filter((_, n) => !usadas.has(n)).length;
  if (semUso && leitura.itens.length) avisos.push(`${semUso} ${semUso === 1 ? "composição da analítica não corresponde" : "composições da analítica não correspondem"} a item da sintética (podem ser auxiliares).`);
  const soAnalitica = !leitura.itens.length && leitura.composicoes.length > 0;
  if (soAnalitica) criticos.push({ texto: "Só a analítica foi enviada. Falta a sintética com as quantidades para montar o orçamento.", ancora: "abas" });
  const revisar = itens.filter((i) => ["divergente", "ambiguo", "incompleto"].includes(i.situacao)).length;
  return {
    itens, regra, regraMotivo, bdi, bdiFornecimento,
    totais: {
      custoDireto: texto(custoDireto), comBdi: texto(comBdi),
      arquivoSemBdi: arqSem == null ? null : p2(arqSem), arquivoComBdi: arqCom == null ? null : p2(arqCom),
      diferenca: diferenca == null ? null : texto(diferenca), referencia, dentroDoArredondamento: dentro,
    },
    contagem: { reconhecidos: itens.filter((i) => i.situacao !== "excluido").length, revisar, ignoradas: leitura.ignoradas.length, vazias: leitura.vazias, composicoes: leitura.composicoes.length, semUso },
    criticos, avisos, podeConcluir: criticos.length === 0 && itens.some((i) => i.situacao !== "excluido"), soAnalitica,
  };
}
