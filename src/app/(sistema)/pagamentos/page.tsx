import type { Metadata } from "next";
import Form from "next/form";
import { ArrowRight, CalendarCheck, Check, CircleMinus, Clock, CreditCard, Filter, History, Layers, Sigma, Wallet } from "lucide-react";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import { Exportar } from "@/componentes/Exportar";
import { EtiquetaPagamento } from "@/componentes/Etiquetas";
import Link from "@/componentes/Ligacao";
import { BuscaNaLista } from "@/componentes/lista-painel/BuscaNaLista";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { PainelConta, PainelTopo } from "@/componentes/lista-painel/Painel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { endereco } from "@/componentes/lista-painel/url";
import { dataCurta, mesAno, moeda, juntar } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { hoje, obterMedicao, ROTULO_RETENCAO, rotuloMedicao, type MedicaoCompleta, type SituacaoPagamento } from "@/servicos/medicoes";
import { consultaDoRecorte, descreverPeriodo, painelPagamentos, rotuloMesCurto, type MedicaoFinanceira, type RecortePagamentos } from "@/servicos/pagamentos";
import { pode } from "@/servicos/permissoes";
import { perfilDaEmpresa, vocabulario } from "@/servicos/empresa";
import { AbasPagamentos } from "./Controles";
import { BotaoEstornar, BotaoRegistrarPagamento, type DadosDoFormPagamento } from "@/componentes/contrato/FormPagamento";
import { dadosParaPagar } from "@/servicos/lancamentos";
import { referenciaDoPagamento } from "@/servicos/pagamentos";
import { acaoEstornarPagamento, acaoRegistrarPagamento } from "./acoes";
import { Recolher } from "./Recolher";

export const metadata: Metadata = { title: "Pagamentos" };

type Busca = { criterio?: string; de?: string; ate?: string; competencia?: string; obra?: string; contrato?: string; contratada?: string; medicao?: string; quitadas?: string };

const n = Number;
const situacaoDe = (m: Pick<MedicaoFinanceira, "liquido" | "pago">): SituacaoPagamento =>
  n(m.liquido) <= 0 ? "sem_valor" : n(m.pago) <= 0 ? "a_pagar" : n(m.pago) >= n(m.liquido) ? "paga" : "parcial";
const comNF = (nf: string) => (/^nf\b/i.test(nf) ? nf : `NF ${nf}`);
const subtituloMedicao = (m: { notaFiscal?: string | null; contratoNumero: string }, nota?: string | null) =>
  `${(nota ?? m.notaFiscal) ? comNF((nota ?? m.notaFiscal)!) : "Sem nota fiscal"} · Contrato ${m.contratoNumero}`;

/** Conciliação da medição: como o saldo foi calculado, o histórico e a ação de registrar pagamento. */
function PainelConciliacao({ m, f, r, dados, ex = false }: { m: MedicaoCompleta; f: MedicaoFinanceira | null; r: RecortePagamentos; dados: DadosDoFormPagamento | null; ex?: boolean }) {
  const porData = r.criterio === "pagamento" && !!f;
  // Valores da lista quando a medição está nela (mesma posição da tela); senão, a posição de hoje.
  const v = f
    ? { medido: f.medido, glosa: f.glosado, reajuste: f.reajuste, aprovado: f.aprovado, retido: f.retido, liquido: f.liquido, pago: f.pago, falta: f.falta }
    : { medido: m.bruto, glosa: m.glosa, reajuste: m.reajuste, aprovado: String(n(m.bruto) + n(m.reajuste) - n(m.glosa)), retido: m.retencao, liquido: m.liquido, pago: m.pago, falta: m.aPagar };
  const partes = [`medido ${moeda(v.medido)}`, n(v.glosa) ? `glosa ${moeda(v.glosa)}` : "", n(v.reajuste) ? `reajuste ${moeda(v.reajuste)}` : ""].filter(Boolean);
  const nota = m.notas[0]?.numero ?? null;
  const podePagar = !!dados && m.situacao === "aprovada" && m.regime !== "direta" && n(m.aPagar) > 0;
  const historico = [
    ...m.notas.map((x) => ({ chave: `n${x.id}`, data: x.data, texto: `Nota fiscal ${x.numero}`, valor: moeda(x.valor), detalhe: "" })),
    ...m.pagamentos.map((p) => ({ chave: `p${p.id}`, data: p.data, texto: ex ? "Recebimento" : "Pagamento", valor: moeda(p.valor), detalhe: [p.empenho ? `Empenho ${p.empenho}` : "", p.ordemBancaria ? `OB ${p.ordemBancaria}` : "", p.por ?? ""].filter(Boolean).join(" · ") })),
  ].sort((a, b) => b.data.localeCompare(a.data));
  return (
    <>
      <PainelTopo titulo="Conciliação da medição" />
      <div className="pl-identidade">
        <b>{rotuloMedicao(m)}</b>
        <span>{subtituloMedicao({ contratoNumero: m.contratoNumero }, nota)}</span>
      </div>
      <div className="pl-contas">
        <PainelConta icone={Check} rotulo="Aprovado" valor={moeda(v.aprovado)} nota={partes.length > 1 ? partes.join(" · ") : null} />
        <PainelConta icone={CircleMinus} rotulo="Retido" valor={moeda(v.retido)} />
        <PainelConta icone={Sigma} rotulo="Líquido" valor={moeda(v.liquido)} nota="aprovado − retido" />
        <PainelConta icone={CreditCard} rotulo={ex ? "Recebido" : "Pago"} valor={moeda(v.pago)} nota={porData ? `até ${dataCurta(r.fim)}` : null} />
        <PainelConta icone={Clock} rotulo={ex ? "Falta receber" : "Falta pagar"} valor={moeda(v.falta)} destaque nota={ex ? "líquido − recebido" : "líquido − pago"} />
      </div>
      {porData && n(v.falta) !== n(m.aPagar) && <p className="pl-texto">Hoje falta pagar {moeda(m.aPagar)}.</p>}
      {podePagar && <BotaoRegistrarPagamento dados={dados!} acao={acaoRegistrarPagamento.bind(null, m.contratoId)} hoje={m.hoje} medicaoInicial={m.id} />}
      <details className="pl-historico pl-historico-botao">
        <summary className="botao botao-neutro pl-principal"><History /> Ver histórico</summary>
        {historico.length === 0 ? <p className="pl-texto">Nenhuma nota fiscal ou {ex ? "recebimento" : "pagamento"} registrado.</p> : (
          <ul>{historico.map((h) => <li key={h.chave}><b>{h.texto} <span className="num">{h.valor}</span></b><small className="num">{dataCurta(h.data)}{h.detalhe ? ` · ${h.detalhe}` : ""}</small></li>)}</ul>
        )}
      </details>
      <Link href={`/medicoes/${m.id}#pagamento`} className="botao-texto pl-abrir">Abrir medição <ArrowRight /></Link>
    </>
  );
}

export default async function Pagamentos({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  const vc = vocabulario(await perfilDaEmpresa(ator));
  const ex = vc.pagamento === "recebimento";
  if (!pode(ator, "medicao.ver")) return <div className="cartao vazio"><b>Seu perfil não acessa pagamentos</b></div>;
  const p = await painelPagamentos(ator, { criterio: q.criterio, de: q.de, ate: q.ate, competencia: q.competencia, obraId: q.obra, contratoId: q.contrato, empresaId: q.contratada });
  const { totais: t, opcoes, recorte: r } = p;
  const porCompetencia = r.criterio === "competencia";
  const filtrando = !!(r.de || r.ate || r.obraId || r.contratoId || r.empresaId);
  const consulta = consultaDoRecorte(r);
  const registra = pode(ator, "pagamento.registrar");
  const hj = hoje();
  const periodo = descreverPeriodo(r);
  const fimTexto = r.fim === hj ? "hoje" : `em ${dataCurta(r.fim)}`;

  // Filtros atuais (para manter ao abrir o painel ou trocar a base de data).
  const atuais: Record<string, string | undefined> = {
    criterio: porCompetencia ? undefined : "pagamento", de: r.de ?? undefined, ate: r.ate ?? undefined,
    obra: r.obraId ?? undefined, contrato: r.contratoId ?? undefined, contratada: r.empresaId ?? undefined, medicao: q.medicao, quitadas: q.quitadas,
  };
  const fechar = endereco("/pagamentos", atuais, { medicao: null });

  // Lista "A pagar": as medições com saldo e, se pedido, também as quitadas do recorte.
  const idsAPagar = new Set(p.aPagar.map((m) => m.id));
  const quitadas = p.medicoes.filter((m) => !idsAPagar.has(m.id));
  const listaAPagar = q.quitadas ? [...p.aPagar, ...quitadas] : p.aPagar;
  const variasObras = new Set(p.medicoes.concat(p.aPagar).map((m) => m.obraId)).size > 1;
  const multiplosMeses = r.de && r.ate && r.de !== r.ate;

  let painel: React.ReactNode = null;
  if (q.medicao && /^[0-9a-f-]{36}$/i.test(q.medicao)) {
    const m = await obterMedicao(ator, q.medicao).catch(() => null);
    if (m && m.situacao === "aprovada") {
      const f = p.aPagar.find((x) => x.id === m.id) ?? p.medicoes.find((x) => x.id === m.id) ?? null;
      const dados = registra ? await dadosParaPagar(ator, m.contratoId).catch(() => null) : null;
      painel = <PainelConciliacao ex={ex} m={m} f={f} r={r} dados={dados} />;
    }
  }

  const aPagarConteudo = (
    <>
      <BuscaNaLista alvo="lista-a-pagar" rotulo="Buscar medição, contrato, NF…" />
      {listaAPagar.length === 0 ? (
        <div className="vazio"><b>Nada a pagar</b>{filtrando ? <span>Nenhuma medição com saldo neste filtro.</span> : <span>As medições aprovadas com saldo aparecem aqui.</span>}</div>
      ) : (
        <div className="pg-lista" id="lista-a-pagar">
          {listaAPagar.map((m) => {
            const href = endereco("/pagamentos", atuais, { medicao: m.id });
            const sel = q.medicao === m.id;
            return (
              <Selecionavel key={m.id} como="div" href={href} selecionado={sel} className="pg-item"
                busca={[rotuloMedicao(m), m.contratoNumero, `contrato ${m.contratoNumero}`, m.notaFiscal ? `NF ${m.notaFiscal}` : "", m.obraCodigo, m.obraNome, m.empresaNome ?? "", mesAno(m.competencia)].join(" ")}>
                <span className="pg-marca" aria-hidden="true">{sel && <Check />}</span>
                <span className="pg-item-texto">
                  <Link href={href} className="forte">{rotuloMedicao(m)}</Link>
                  <small className="num">{subtituloMedicao(m)}{variasObras ? ` · ${m.obraCodigo ?? "Sem obra"}` : ""} · {rotuloMesCurto(m.competencia)}</small>
                </span>
                <EtiquetaPagamento situacao={situacaoDe(m)} />
                <span className="pg-saldo"><small>Saldo</small><b className="num">{moeda(m.falta)}</b></span>
              </Selecionavel>
            );
          })}
        </div>
      )}
      {quitadas.length > 0 && (
        <p className="pg-rodape">
          <Link href={endereco("/pagamentos", atuais, { quitadas: q.quitadas ? null : "1" })}>{q.quitadas ? "Mostrar só as medições com saldo" : `Mostrar também as quitadas (${quitadas.length})`}</Link>
        </p>
      )}
    </>
  );

  const pagamentosConteudo = p.pagamentos.length === 0 ? <div className="vazio"><b>Nenhum {vc.pagamento}</b>{filtrando && <span>Nada neste filtro.</span>}</div> : (
    <div className="rolagem-x">
      <table className="tabela lp-tabela">
        <thead><tr><th>Data</th><th>Referente a</th><th>{vc.empresa}</th><th>Empenho</th><th>Ordem bancária</th><th className="dir">Valor</th>{registra && <th><span className="so-leitor">Ações</span></th>}</tr></thead>
        <tbody>
          {p.pagamentos.map((g) => {
            const conteudo = (
              <>
                <td className="num">{dataCurta(g.data)}</td>
                <td>
                  {g.estornoDe ? <><b>Estorno</b> <span className="fraco">{g.estornoMotivo}</span></>
                    : g.medicaoId ? <Link href={endereco("/pagamentos", atuais, { medicao: g.medicaoId })}>{referenciaDoPagamento(g)}</Link>
                      : <Link href={`/contratos/${g.contratoId}?aba=pagamentos#pagamentos`}>{referenciaDoPagamento(g)}</Link>}
                  {g.estornado && <span className="fraco"> · estornado</span>}
                  <br /><span className="fraco num">{juntar(g.competencia && mesAno(g.competencia), g.obraCodigo, `contrato ${g.contratoNumero}`)}</span>
                </td>
                <td>{g.empresaNome ?? "—"}</td>
                <td>{g.empenho ?? "—"}</td>
                <td>{g.ordemBancaria ?? "—"}</td>
                <td className="dir num forte">{moeda(g.valor)}</td>
                {registra && <td>{!g.estornoDe && !g.estornado && (
                  <BotaoEstornar acao={acaoEstornarPagamento.bind(null, g.id, g.contratoId)} hoje={hj} executora={ex}
                    resumo={`${ex ? "Recebimento" : "Pagamento"} de ${moeda(g.valor)} em ${dataCurta(g.data)}, contrato ${g.contratoNumero}.`} />
                )}</td>}
              </>
            );
            const apagada = g.estornoDe || g.estornado ? "linha-apagada" : undefined;
            return g.medicaoId
              ? <Selecionavel key={g.id} href={endereco("/pagamentos", atuais, { medicao: g.medicaoId })} selecionado={q.medicao === g.medicaoId} className={apagada}>{conteudo}</Selecionavel>
              : <tr key={g.id} className={apagada}>{conteudo}</tr>;
          })}
        </tbody>
        {p.pagamentos.length > 1 && <tfoot><tr><td colSpan={5}>Total</td><td className="dir num">{moeda(p.pagamentos.reduce((s, g) => s + n(g.valor), 0))}</td>{registra && <td />}</tr></tfoot>}
      </table>
    </div>
  );

  const retencoesConteudo = p.retencoes.length === 0 ? <div className="vazio"><b>Nenhuma retenção</b><span>As retenções são lançadas na medição, antes da aprovação.</span></div> : (
    <div className="rolagem-x">
      <table className="tabela">
        <thead><tr><th>Retenção</th><th>Medição</th><th>{vc.empresa}</th><th className="dir">Valor</th><th>Situação</th></tr></thead>
        <tbody>
          {p.retencoes.map((x) => {
            const caucao = x.tipo === "caucao";
            const nome = x.tipo === "outra" && x.descricao ? x.descricao : ROTULO_RETENCAO[x.tipo];
            const depois = !porCompetencia && x.recolhidaEm && x.recolhidaEm > r.fim;
            return (
              <tr key={x.id}>
                <td className="forte">{nome}</td>
                <td><Link href={endereco("/pagamentos", atuais, { medicao: x.medicaoId })} className="sem-quebra">{rotuloMedicao(x)}</Link><br /><span className="fraco num">{juntar(x.competencia && mesAno(x.competencia), x.obraCodigo, `contrato ${x.contratoNumero}`)}</span></td>
                <td>{x.empresaNome ?? "—"}</td>
                <td className="dir num">{moeda(x.valor)}</td>
                <td>
                  {x.recolhidaEm
                    ? <span className={`num ${depois ? "fraco" : ""}`}>{depois ? `${caucao ? "Em garantia" : "A recolher"} ${fimTexto}; ${caucao ? "devolvida" : "recolhida"} depois, em ${dataCurta(x.recolhidaEm)}` : `${caucao ? "Devolvida" : "Recolhida"} em ${dataCurta(x.recolhidaEm)}`} · {x.documento}</span>
                    : registra
                      ? <Recolher retencaoId={x.id} caucao={caucao} hoje={hj} resumo={`${nome} de ${moeda(x.valor)}, ${rotuloMedicao(x)}${x.obraCodigo ? ` da obra ${x.obraCodigo}` : ` do contrato ${x.contratoNumero}`}.`} />
                      : <span className="fraco">{caucao ? "Em garantia" : "A recolher"}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <ListaComPainel painel={painel} fechar={fechar} rotulo="Conciliação da medição">
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Controle financeiro</div>
          <h1 className="titulo">{vc.pagamentos}</h1>
          <p className="subtitulo">{vc.pagamento === "recebimento" ? "Recebimentos dos clientes, com ou sem medição, e o que falta receber nas medições aprovadas." : "Pagamentos feitos pela empresa, com ou sem medição, e o que falta pagar nas medições aprovadas."}</p>
        </div>
        <div className="barra-acoes">
          {registra && <Link href={`/pagamentos/registrar${r.contratoId ? `?contrato=${r.contratoId}` : ""}`} className="botao botao-primario"><CreditCard /> {vc.registrarPagamento}</Link>}
          <Exportar opcoes={[
            { tipo: "excel", rotulo: "Excel (.xlsx)", descricao: "Com os filtros aplicados", href: `/pagamentos/excel${consulta ? `?${consulta}` : ""}` },
            { tipo: "pdf", rotulo: "Relatório (.pdf)", descricao: "Com os filtros aplicados", href: `/pagamentos/relatorio${consulta ? `?${consulta}` : ""}` },
          ]} />
        </div>
      </div>

      <div className="pg-base" role="group" aria-label="Base de data">
        <span>Base de data:</span>
        <div className="pg-alternar">
          <Link href={endereco("/pagamentos", atuais, { criterio: null })} className={porCompetencia ? "ativo" : undefined} aria-current={porCompetencia ? "true" : undefined}>{porCompetencia && <Check />} Competência da medição</Link>
          <Link href={endereco("/pagamentos", atuais, { criterio: "pagamento" })} className={!porCompetencia ? "ativo" : undefined} aria-current={!porCompetencia ? "true" : undefined}>{!porCompetencia && <Check />} Data do pagamento</Link>
        </div>
      </div>

      <Form className="cartao obras-busca pg-filtros" action="/pagamentos" scroll={false}>
        {!porCompetencia && <input type="hidden" name="criterio" value="pagamento" />}
        <div className="campo">
          <label htmlFor="pg-periodo">Período</label>
          {/* Um mês escolhido vira de = até; um intervalo vindo de link antigo continua aparecendo. */}
          <select id="pg-periodo" name="competencia" className="entrada-texto" defaultValue={r.de && r.de === r.ate ? r.de : multiplosMeses ? "intervalo" : r.de ?? r.ate ?? ""}>
            <option value="">Todo o período</option>
            {multiplosMeses && <option value="intervalo" disabled>{periodo}</option>}
            {opcoes.meses.map((c) => <option key={c} value={c}>{mesAno(c)}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-obra">Obra</label>
          <select id="pg-obra" name="obra" className="entrada-texto" defaultValue={r.obraId ?? ""}>
            <option value="">Todas</option>
            {opcoes.obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-contrato">Contrato</label>
          <select id="pg-contrato" name="contrato" className="entrada-texto" defaultValue={r.contratoId ?? ""}>
            <option value="">Todos</option>
            {opcoes.contratos.filter((k) => !r.obraId || k.obraId === r.obraId).map((k) => <option key={k.id} value={k.id}>{k.rotulo}</option>)}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="pg-emp">{vc.empresa}</label>
          <select id="pg-emp" name="contratada" className="entrada-texto" defaultValue={r.empresaId ?? ""}>
            <option value="">Todas</option>
            {opcoes.empresas.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </select>
        </div>
        <div className="filtros-acoes">
          <button className="botao botao-primario"><Filter /> Filtrar</button>
          {filtrando && <Link href={endereco("/pagamentos", { criterio: atuais.criterio })} className="botao botao-texto">Limpar</Link>}
        </div>
      </Form>

      <div className="indicadores pg-indicadores">
        <div className="indicador indicador-destaque"><span>{(ex ? "A receber" : "A pagar") + (porCompetencia ? "" : ` ${fimTexto}`)}</span><b className="num">{moeda(t.aPagar)}</b>
          <small className="num">{t.medicoesAPagar} {t.medicoesAPagar === 1 ? "medição com saldo" : "medições com saldo"}</small></div>
        <div className="indicador"><span>{porCompetencia ? `${vc.pago} na competência` : `${vc.pago} ${periodo === "todo o período" ? "no período" : periodo}`}</span><b className="num">{moeda(t.pago)}</b>
          <small className="num">{porCompetencia ? `de ${moeda(t.liquido)} líquidos` : `${p.pagamentos.length} ${p.pagamentos.length === 1 ? "lançamento" : "lançamentos"}, de qualquer competência`}{n(t.pagoSemMedicao) ? ` · ${moeda(t.pagoSemMedicao)} sem medição` : ""}</small></div>
        <div className="indicador"><span>Retido</span><b className="num">{moeda(t.retido)}</b>
          <small className="num">recolhido {moeda(t.recolhido)} · a recolher {moeda(t.aRecolher)}{n(t.caucaoEmGarantia) > 0 ? ` · caução ${moeda(t.caucaoEmGarantia)}` : ""}</small></div>
      </div>

      <AbasPagamentos abas={[
        { id: "a-pagar", rotulo: "A pagar", icone: <Wallet aria-hidden="true" />, conteudo: aPagarConteudo },
        { id: "pagamentos", rotulo: "Pagamentos", icone: <CalendarCheck aria-hidden="true" />, conteudo: pagamentosConteudo },
        { id: "retencoes", rotulo: "Retenções", icone: <Layers aria-hidden="true" />, conteudo: retencoesConteudo },
      ]} />

      <div style={{ marginTop: 18 }}><ComoFunciona area="pagamentos" /></div>
    </ListaComPainel>
  );
}
