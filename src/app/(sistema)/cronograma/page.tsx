import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { EtiquetaCronograma } from "@/componentes/Etiquetas";
import { dataCurta, numero } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { acompanhamentoDaSemana } from "@/servicos/acompanhamento-semanal";
import { semanaDe } from "@/servicos/avanco-semanal";
import { hoje } from "@/servicos/campo";
import { obterCronograma, recursosDoPlano, panoramaCronogramas } from "@/servicos/cronogramas";
import { pode } from "@/servicos/permissoes";
import { AcompanhamentoSemanal } from "../obras/[id]/cronograma/AcompanhamentoSemanal";
import { acaoRegistrarSemana } from "../obras/[id]/cronograma/acoes";
import { GanttObra } from "../obras/[id]/cronograma/GanttObra";
import { EscolherObra } from "./EscolherObra";

export const metadata: Metadata = { title: "Cronograma" };

function Idp({ v }: { v: number | null }) {
  if (v == null) return <span className="fraco">—</span>;
  const cls = v >= 1 ? "et-verde" : v >= 0.95 ? "et-laranja" : "et-vermelha";
  return <span className={`etiqueta ${cls}`}>{numero(v, 2)}</span>;
}

export default async function Cronogramas({ searchParams }: { searchParams: Promise<{ obra?: string; semana?: string; todas?: string }> }) {
  const { obra: obraPedida, semana: semanaPedida, todas } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "cronograma.ver")) {
    return <div className="cartao vazio"><b>Seu perfil não acessa o cronograma</b></div>;
  }
  const lista = await panoramaCronogramas(ator);
  const comBase = lista.filter((c) => c.situacao === "linha_base");
  const atrasadas = comBase.filter((c) => c.indicadores.idp != null && c.indicadores.idp < 0.95).length;
  const estouram = lista.filter((c) => c.fimContrato && c.termino > c.fimContrato).length;
  // Acompanhamento semanal da obra escolhida (a primeira em execução com linha de base, se nenhuma foi pedida).
  const semana = semanaDe(semanaPedida, hoje());
  const escolhido = comBase.find((c) => c.obraId === obraPedida) ?? comBase.find((c) => c.obra.situacao === "em_execucao") ?? comBase[0];
  const crono = escolhido ? (semana.atual ? escolhido : await obterCronograma(ator, escolhido.id, semana.referencia)) : null;
  const acompanhamento = crono ? await acompanhamentoDaSemana(ator, crono, semana) : null;

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Contratar e medir</div>
          <h1 className="titulo">Cronograma</h1>
        </div>
      </div>
      <ComoFunciona area="cronograma" />

      <details className="go-indicadores"><summary>{lista.length} obras · {atrasadas} atrasadas · Ver indicadores</summary>
      <div className="indicadores">
        <div className="indicador surgir" style={{ "--i": 0 } as React.CSSProperties}><span>Obras com cronograma</span><b className="num">{lista.length}</b></div>
        <div className="indicador surgir" style={{ "--i": 1 } as React.CSSProperties}><span>Com linha de base</span><b className="num">{comBase.length}</b></div>
        <div className="indicador surgir" style={{ "--i": 2 } as React.CSSProperties}><span>Atrasadas (IDP abaixo de 0,95)</span><b className="num">{atrasadas}</b></div>
        <div className="indicador surgir" style={{ "--i": 3 } as React.CSSProperties}><span>Término além do prazo contratual</span><b className="num">{estouram}</b></div>
      </div>

      </details>
      {acompanhamento && crono && (<>
        <section className="go-geral" id="grafico">
          <div className="barra-acoes">
            <EscolherObra obras={comBase.map((c) => ({ id: c.obraId, rotulo: `${c.obra.codigo} · ${c.obra.nome}` }))} atual={crono.obraId} todas={!!todas} semana={semana.atual ? undefined : semana.inicio} />
            <Link className="botao botao-neutro botao-pequeno" href={`/obras/${crono.obraId}/cronograma?versao=${crono.id}${semana.atual ? "" : "&semana="+semana.inicio}${todas ? "&todas=1":""}#grafico`}>Versões e edição</Link>
            <a className="botao botao-neutro botao-pequeno" href="#medio-prazo">Planejamento semanal</a>
          </div>
          <GanttObra key={crono.id + crono.referencia} tarefas={crono.atividades.map(({ id, codigo, nome, duracao, predecessoras, avancoAtual, atrasada, inicio, fim }) =>
            ({ id, codigo, nome, duracao, predecessoras, avancoAtual, atrasada, inicio, fim }))}
            recursos={await recursosDoPlano(ator, crono.id)} semana={semana.inicio}
            registraveis={acompanhamento?.podeRegistrar ? acompanhamento.opcoes.filter(o => o.dia).map(o => o.id) : []}
            inicio={crono.inicio} hoje={crono.referencia} contrato={crono.fimContrato} calendario={crono.calendario} feriados={crono.feriados}
            novaVersao={pode(ator, "cronograma.editar") ? `/obras/${crono.obraId}/cronograma` : undefined} />
        </section>
        <AcompanhamentoSemanal d={acompanhamento} obraId={crono.obraId} caminho="/cronograma"
          parametros={{ obra: crono.obraId, semana: semana.atual ? undefined : semana.inicio, todas: todas ? "1" : undefined }} todas={!!todas}
          acao={acaoRegistrarSemana.bind(null, ator.id, crono.obraId, crono.id, semana.inicio)} podeVerDiario={pode(ator, "diario.ver")} podeVerMedicao={pode(ator, "medicao.ver")}
          />
        </>
      )}

      {lista.length > 0 && <h2 className="cartao-titulo" style={{ marginTop: 6 }}>Todas as obras</h2>}
      {lista.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum cronograma</b>O cronograma é criado na obra, a partir do contrato.</div>
      ) : (
        <div className="tabela-caixa tabela-rolavel surgir" tabIndex={0}>
          <table className="tabela">
            <thead><tr><th>Obra</th><th>Versão</th><th>Início</th><th>Término</th><th className="dir">Previsto hoje</th><th className="dir">Executado</th><th className="dir">IDP</th><th className="dir">Críticas</th></tr></thead>
            <tbody>
              {lista.map((c) => {
                const base = c.situacao === "linha_base";
                return (
                  <tr key={c.id}>
                    <td><Link href={`/obras/${c.obraId}/cronograma?versao=${c.id}${semana.atual ? "" : "&semana=" + semana.inicio}${todas ? "&todas=1" : ""}`}><span className="forte">{c.obra.nome}</span><br /><span className="fraco num">{c.obra.codigo} · contrato {c.contratoNumero}</span></Link></td>
                    <td><EtiquetaCronograma situacao={c.situacao} /><br /><span className="fraco">versão {c.versao}</span></td>
                    <td className="num">{dataCurta(c.inicio)}</td>
                    <td className="num">{dataCurta(c.termino)}{c.fimContrato && c.termino > c.fimContrato && <><br /><span className="etiqueta et-vermelha">além do prazo</span></>}</td>
                    <td className="dir num">{base ? `${numero(c.indicadores.previstoPct, 1)}%` : "—"}</td>
                    <td className="dir num">{base ? `${numero(c.indicadores.realizadoPct, 1)}%` : "—"}</td>
                    <td className="dir">{base ? <Idp v={c.indicadores.idp} /> : "—"}</td>
                    <td className="dir num">{c.criticas}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
