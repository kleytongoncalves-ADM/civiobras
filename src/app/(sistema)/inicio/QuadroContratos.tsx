import Link from "@/componentes/Ligacao";
import { ArrowDownUp, CircleDollarSign, FileText, PiggyBank, TriangleAlert, Wallet } from "lucide-react";
import { Dica } from "@/componentes/Dica";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { dataCurta, moeda } from "@/lib/formato";
import { rotuloContrato } from "@/servicos/contratos";
import type { LinhaContrato } from "@/servicos/painel-contratos";
import type { ReactNode } from "react";
import { LinhaClicavel } from "./LinhaClicavel";

export type FiltroContratos = "todos" | "vigentes" | "risco";
export type OrdemContratos = "empresa" | "numero" | "valor" | "pct" | "pago" | "ano" | "saldo" | "previsto" | "risco" | "termino";
const ORDENS: OrdemContratos[] = ["empresa", "numero", "valor", "pct", "pago", "ano", "saldo", "previsto", "risco", "termino"];

export function lerFiltro(v: string | undefined): FiltroContratos { return v === "vigentes" || v === "risco" ? v : "todos"; }
export function lerOrdem(v: string | undefined): OrdemContratos | null { return ORDENS.includes(v as OrdemContratos) ? (v as OrdemContratos) : null; }

const PESO_RISCO = { alto: 0, medio: 1, baixo: 2, fora: 3 } as const;

function ordenar(linhas: LinhaContrato[], ordem: OrdemContratos | null, desc: boolean) {
  const nome = (l: LinhaContrato) => (l.contrato.empresaNome ?? "Equipe própria").toLocaleLowerCase("pt-BR");
  const chave: Record<OrdemContratos, (l: LinhaContrato) => number | string> = {
    empresa: nome, numero: (l) => l.contrato.numero, valor: (l) => l.valor, pct: (l) => l.pctPago, pago: (l) => l.pago, ano: (l) => l.gastoAno,
    saldo: (l) => l.saldoHoje, previsto: (l) => l.previsto ?? Infinity, risco: (l) => PESO_RISCO[l.risco], termino: (l) => l.termino ?? "9999",
  };
  const lista = [...linhas];
  if (!ordem) {
    // Padrão: vigentes primeiro, maior risco antes, depois o término mais próximo.
    return lista.sort((x, y) => Number(y.contrato.situacao === "vigente") - Number(x.contrato.situacao === "vigente")
      || PESO_RISCO[x.risco] - PESO_RISCO[y.risco] || (x.termino ?? "9999").localeCompare(y.termino ?? "9999"));
  }
  const f = chave[ordem];
  return lista.sort((x, y) => {
    const a = f(x), b = f(y);
    const r = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR", { numeric: true });
    return desc ? -r : r;
  });
}

/** Totais dos contratos: valor vigente, pago no ano, saldo e quantos pedem atenção. */
export function ResumoContratos({ linhas, ano }: { linhas: LinhaContrato[]; ano: string }) {
  const vigentes = linhas.filter((l) => l.contrato.situacao === "vigente");
  const comRisco = vigentes.filter((l) => l.risco === "alto" || l.risco === "medio");
  const alto = vigentes.filter((l) => l.risco === "alto").length;
  return (
    <dl className="qc-resumo">
      <div className="qc-k qc-k-petroleo"><FileText aria-hidden="true" /><dt>Contratos vigentes</dt><dd>{vigentes.length}</dd></div>
      <div className="qc-k qc-k-azul"><Wallet aria-hidden="true" /><dt>Valor vigente</dt><dd className="num">{moeda(vigentes.reduce((s, l) => s + l.valor, 0))}</dd></div>
      <div className="qc-k qc-k-verde"><CircleDollarSign aria-hidden="true" /><dt>Pago em {ano}</dt><dd className="num">{moeda(linhas.reduce((s, l) => s + l.gastoAno, 0))}</dd></div>
      <div className="qc-k qc-k-ciano"><PiggyBank aria-hidden="true" /><dt>Saldo dos vigentes</dt><dd className="num">{moeda(vigentes.reduce((s, l) => s + l.saldoHoje, 0))}</dd></div>
      <div className={`qc-k ${alto > 0 ? "qc-k-vermelho" : comRisco.length ? "qc-k-laranja" : "qc-k-verde"}`}><TriangleAlert aria-hidden="true" /><dt>Pedem atenção</dt><dd>{comRisco.length}{alto > 0 && <small> · {alto} com risco alto</small>}</dd></div>
    </dl>
  );
}

export function QuadroContratos({ linhas, filtro, ordem, desc, ano, aberto, semResumo }: { linhas: LinhaContrato[]; filtro: FiltroContratos; ordem: OrdemContratos | null; desc: boolean; ano: string; aberto?: string | null; semResumo?: boolean }) {
  const vigentes = linhas.filter((l) => l.contrato.situacao === "vigente");
  const comRisco = vigentes.filter((l) => l.risco === "alto" || l.risco === "medio");
  const base = filtro === "vigentes" ? vigentes : filtro === "risco" ? comRisco : linhas;
  const lista = ordenar(base, ordem, desc);
  const soma = (f: (l: LinhaContrato) => number) => lista.reduce((s, l) => s + f(l), 0);
  const previstos = lista.filter((l) => l.previsto != null);

  const link = (q: { filtro?: FiltroContratos; ordem?: OrdemContratos | null; desc?: boolean; contrato?: string }) => {
    const p = new URLSearchParams();
    const f = q.filtro ?? filtro; const o = q.ordem === undefined ? ordem : q.ordem; const d = q.desc ?? desc;
    p.set("contratos", f);
    if (o) { p.set("ordem", o); if (d) p.set("dir", "desc"); }
    if (q.contrato) p.set("contrato", q.contrato);
    const s = p.toString();
    return `/inicio${s ? `?${s}` : ""}${q.contrato ? "" : "#inicio-contratos"}`;
  };
  const cab = (campo: OrdemContratos, children: ReactNode, o: { dica?: string; dir?: boolean; lado?: "esquerda" | "direita" } = {}) => {
    const { dica, dir, lado } = o;
    const ativo = ordem === campo;
    return (
      <th key={campo} scope="col" className={dir ? "dir" : undefined} aria-sort={ativo ? (desc ? "descending" : "ascending") : undefined}>
        <Link href={link({ ordem: campo, desc: ativo ? !desc : campo !== "empresa" && campo !== "numero" && campo !== "termino" && campo !== "risco" })} className="qc-ordem" data-ativo={ativo ? "" : undefined}>
          {children} <ArrowDownUp aria-hidden="true" />
        </Link>
        {dica && <Dica texto={dica} lado={lado} />}
      </th>
    );
  };

  const somaPrevisto = previstos.reduce((s, l) => s + (l.previsto ?? 0), 0);

  return (
    <>
      {!semResumo && <ResumoContratos linhas={linhas} ano={ano} />}

      <nav className="qc-filtros" aria-label="Filtrar contratos">
        <Link href={link({ filtro: "todos" })} className="chip-filtro" aria-current={filtro === "todos" ? "true" : undefined}>Todos <b>{linhas.length}</b></Link>
        <Link href={link({ filtro: "vigentes" })} className="chip-filtro" aria-current={filtro === "vigentes" ? "true" : undefined}>Vigentes <b>{vigentes.length}</b></Link>
        <Link href={link({ filtro: "risco" })} className="chip-filtro chip-risco" aria-current={filtro === "risco" ? "true" : undefined}>Com risco <b>{comRisco.length}</b></Link>
        {ordem && <Link href={link({ ordem: null, desc: false })} className="botao-texto">Ordem padrão</Link>}
        <span className="qc-legenda" aria-hidden="true"><i className="r-alto" />Risco alto<i className="r-medio" />Atenção<i className="r-baixo" />Sem risco<i className="r-fora" />Fora de vigência</span>
      </nav>

      {lista.length === 0 ? <p className="cartao-sub">{filtro === "risco" ? "Nenhum contrato vigente com risco. Todos estão dentro do esperado." : "Nenhum contrato neste filtro."}</p> : (
        <div className="tabela-caixa qc-caixa" tabIndex={0} role="region" aria-label="Quadro dos contratos">
          <table className="qc-tabela">
            <thead>
              <tr>
                {cab("empresa", "Empresa e contrato")}
                {cab("valor", "Valor", { dir: true, dica: "Valor do contrato com aditivos: valor inicial mais acréscimos, menos supressões, mais o reajuste já aplicado." })}
                {cab("pago", "Pago", { dica: `Quanto já foi pago, o percentual do valor do contrato e o que foi pago em ${ano}.` })}
                {cab("saldo", "Saldo", { dir: true, dica: `Em cima, o saldo de hoje (valor menos o que foi pago). Embaixo, o saldo previsto no término: saldo de hoje menos o ritmo médio de pagamento dos últimos 180 dias vezes os dias que faltam. Negativo: o dinheiro acaba antes do fim. Sem pagamentos há 30 dias, usa o cronograma.` })}
                {cab("risco", "Classificação", { dica: "Risco alto: vigência vencida, dinheiro acabando antes do término, obra 20 pontos atrasada ou aditivos acima do limite (25%, ou 50% em reforma, Lei 14.133 art. 125). Atenção: faltam até 60 dias, atraso de 10 pontos ou aditivos em 80% do limite.", lado: "direita" })}
                {cab("termino", "Término", { dir: true, dica: "Fim da vigência do contrato, já com as prorrogações assinadas.", lado: "direita" })}
              </tr>
            </thead>
            <tbody>
              {lista.map((l) => {
                const k = l.contrato;
                const vigente = k.situacao === "vigente";
                const nivel = vigente ? l.risco : "fora";
                return (
                  <LinhaClicavel key={k.id} href={link({ contrato: k.id })} aberta={aberto === k.id} className={`qc-r-${nivel}`}>
                    <th scope="row">
                      <Link href={link({ contrato: k.id })} className="qc-empresa" title={k.empresaNome ?? "Equipe própria"}>{k.empresaNome ?? "Equipe própria"}</Link>
                      <span className="qc-sub" title={[k.obraCodigo, k.obraNome].filter(Boolean).join(" · ")}>
                        <b>{rotuloContrato(k).replace(/^Contrato /, "")}</b>{k.processo ? ` · ${k.processo}` : ""}
                      </span>
                    </th>
                    <td className="dir num"><b>{moeda(l.valor)}</b></td>
                    <td>
                      <div className="qc-pago">
                        <span className="num">{moeda(l.pago)}</span>
                        <div className="qc-barra" title={`${l.pctPago.toFixed(1).replace(".", ",")}% pago`}>
                          <span><i style={{ width: `${Math.min(100, Math.max(l.pctPago > 0 ? 2 : 0, l.pctPago))}%` }} /></span><small className="num">{Math.round(l.pctPago)}%</small>
                        </div>
                        <span className="qc-sub qc-fim">em {ano}: <b>{moeda(l.gastoAno)}</b></span>
                      </div>
                    </td>
                    <td className="dir num">
                      <b>{moeda(l.saldoHoje)}</b>
                      <span className="qc-sub qc-fim">
                        {!vigente ? "" : l.previsto == null ? "no fim: sem base" : <>no fim <span className={l.previsto < 0 ? "qc-negativo" : "qc-positivo"}>{moeda(l.previsto)}</span></>}
                      </span>
                    </td>
                    <td>
                      {!vigente ? <EtiquetaContrato situacao={k.situacao} />
                        : l.alertas.length === 0 ? <span className="etiqueta et-verde">Sem risco</span>
                          : <div className="qc-alertas">{l.alertas.map((a) => <span key={a.texto} className={`etiqueta ${a.nivel === "alto" ? "et-vermelha" : "et-laranja"}`}>{a.texto}</span>)}</div>}
                    </td>
                    <td className="dir num qc-termino">
                      {dataCurta(l.termino)}
                      {vigente && l.diasTermino != null && l.diasTermino <= 60 && (
                        <span className={`qc-dias ${l.diasTermino <= 30 ? "urgente" : "atencao"}`}>{l.diasTermino < 0 ? `vencido há ${-l.diasTermino} d` : `faltam ${l.diasTermino} d`}</span>
                      )}
                    </td>
                  </LinhaClicavel>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total · {lista.length} {lista.length === 1 ? "contrato" : "contratos"}</th>
                <td className="dir num">{moeda(soma((l) => l.valor))}</td>
                <td className="num">{moeda(soma((l) => l.pago))}<span className="qc-sub qc-fim">em {ano}: {moeda(soma((l) => l.gastoAno))}</span></td>
                <td className="dir num">{moeda(soma((l) => l.saldoHoje))}{previstos.length > 0 && <span className="qc-sub qc-fim">no fim <span className={somaPrevisto < 0 ? "qc-negativo" : "qc-positivo"}>{moeda(somaPrevisto)}</span></span>}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="qc-metodo">
        Valores em preços contratuais. Clique num contrato para ver a ficha completa. O saldo no fim projeta o ritmo de pagamento dos últimos 180 dias até o término; sem pagamentos, usa o cronograma.
      </p>
    </>
  );
}
