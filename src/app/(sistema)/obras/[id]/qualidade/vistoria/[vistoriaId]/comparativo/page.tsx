import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BotaoImprimir } from "@/componentes/BotaoImprimir";
import Link from "@/componentes/Ligacao";
import { CabecalhoRelatorio, Indicadores, RodapeRelatorio, Secao } from "@/componentes/relatorio/Estrutura";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { SemPermissao } from "@/servicos/permissoes";
import { ROTULO_GRAVIDADE, ROTULO_SITUACAO_NC, rotuloNc } from "@/servicos/qualidade";
import { diaDaSemana } from "@/servicos/reuniao-selecao";
import { obterVistoria, rotuloVistoria, type Vistoria } from "@/servicos/vistoria";
import { DesenhoDaPlanta, proporcaoDaPlanta } from "../../PlantaDaVistoria";
import { GradeParada, QuadroDaPlanta } from "../../QuadroDaPlanta";
import "@/estilos/vistoria.css";

export const metadata: Metadata = { title: "Relatório comparativo da vistoria" };

/**
 * Relatório comparativo (C): a vistoria do inspetor (A) e a resposta da contratada (B), ponto a ponto, lado a lado.
 * Sai dos registros, sem montagem: só abre com a resposta concluída.
 */
export default async function ComparativoDaVistoria({ params }: { params: Promise<{ id: string; vistoriaId: string }> }) {
  const { id, vistoriaId } = await params;
  const u = await exigirUsuario();
  let v: Vistoria;
  try {
    v = await obterVistoria(comoAtor(u), vistoriaId);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  if (v.obra.id !== id) notFound();
  const base = `/obras/${id}/qualidade/vistoria`;
  const voltar = <Link href={`${base}/${v.id}`} className="botao botao-neutro" data-voltar><ArrowLeft /> Voltar</Link>;
  if (v.situacao !== "respondida") {
    return (
      <div className="grade">
        <div className="barra-acoes">{voltar}</div>
        <div className="cartao vazio" data-comparativo="pendente">
          <b>O relatório comparativo sai quando a vistoria e a resposta estiverem concluídas</b>
          {v.situacao === "em_andamento" ? "A vistoria do inspetor ainda está em andamento." : `A contratada respondeu ${v.pontos.filter((p) => p.respondidoEm).length} de ${v.pontos.length} pontos e ainda não concluiu a resposta.`}
        </div>
      </div>
    );
  }
  const graves = v.pontos.filter((p) => p.gravidade === "grave").length;
  const comPlanta = v.pontos.filter((p) => p.anexo).length;
  const abertas = v.pontos.filter((p) => p.ncSituacao === "aberta" || p.ncSituacao === "corrigida").length;
  let s = 0;
  const n = () => ++s;

  return (
    <div className="grade">
      <div className="barra-acoes nao-imprimir">{voltar}<BotaoImprimir /></div>
      <article className="rel">
        <CabecalhoRelatorio orgao={u.orgaoNome} tipo="Relatório comparativo de vistoria" titulo={`${rotuloVistoria(v)} · ${v.obra.codigo}`} subtitulo={v.obra.nome}
          selo={{ texto: v.pontos.length ? `${v.pontos.length} ${v.pontos.length === 1 ? "ponto" : "pontos"}` : "Sem problemas", cor: v.pontos.length ? (graves ? "vermelho" : "laranja") : "verde" }}
          dados={[
            ["Obra", `${v.obra.codigo} · ${v.obra.nome}`], ["Data da vistoria", dataCurta(v.data)], ["Planta", v.planta.nome], ["Grade", `${v.colunas} × ${v.linhas} quadros`],
            ["Inspetor", v.concluidaPor ?? v.criadoPor ?? "—"], ["Vistoria concluída em", v.concluidaEm ? dataHora(v.concluidaEm) : "—"],
            ["Contratada", v.contratada ?? "—"], ["Resposta concluída em", v.respondidaEm && v.pontos.length ? `${dataHora(v.respondidaEm)} · ${v.respondidaPor}` : "—"],
          ]} />

        <Secao numero={n()} titulo="Resumo">
          <Indicadores itens={[
            { rotulo: "Pontos com problema", valor: String(v.pontos.length), destaque: true },
            { rotulo: "Graves", valor: String(graves) },
            { rotulo: "Respondidos pela contratada", valor: `${v.pontos.filter((p) => p.respondidoEm).length} de ${v.pontos.length}` },
            { rotulo: "Com planta anexada", valor: String(comPlanta) },
            { rotulo: "Não conformidades em aberto", valor: String(abertas) },
          ]} />
          {v.parecer && <ul className="rel-pontos"><li><b>Parecer do inspetor:</b> {v.parecer}</li></ul>}
          {v.apresentacao && (
            <ul className="rel-pontos"><li><b>Reunião de apresentação:</b> {dataCurta(v.apresentacao.data)} ({diaDaSemana(v.apresentacao.data)}), às {v.apresentacao.hora}
              {v.apresentacao.local ? ` · ${v.apresentacao.local}` : ""}{v.apresentacao.link ? ` · ${v.apresentacao.link}` : ""}</li></ul>
          )}
        </Secao>

        <Secao numero={n()} titulo="Planta com os pontos da vistoria" descricao="Cada quadro em vermelho é um ponto com problema. O número é o mesmo da comparação ponto a ponto.">
          <QuadroDaPlanta colunas={v.colunas} linhas={v.linhas} proporcao={proporcaoDaPlanta(v)} desenho={<DesenhoDaPlanta vistoria={v} />}>
            <GradeParada colunas={v.colunas} linhas={v.linhas} pontos={v.pontos.map((p) => ({ numero: p.numero, coluna: p.coluna, linha: p.linha }))} />
          </QuadroDaPlanta>
        </Secao>

        {v.pontos.length > 0 && (
          <Secao numero={n()} titulo="Comparação ponto a ponto" descricao="À esquerda, o que o inspetor registrou na vistoria. À direita, a resposta do engenheiro da contratada.">
            <div className="vis-comparativo">
              {v.pontos.map((p) => (
                <div key={p.id} id={`ponto-${p.numero}`} className="vis-par" data-par={p.numero}>
                  <header>
                    <span className="vis-numero num">{p.numero}</span>
                    <b>Quadro {p.quadro}</b>
                    <span>· {rotuloNc({ numero: p.ncNumero })} · {ROTULO_GRAVIDADE[p.gravidade]} · {ROTULO_SITUACAO_NC[p.ncSituacao]} · prazo {dataCurta(p.prazo)}</span>
                  </header>
                  <div className="vis-lados">
                    <div className="vis-lado" data-lado="inspetor">
                      <h4>A · Vistoria do inspetor</h4>
                      <dl>
                        <dt>Problema encontrado</dt><dd>{p.descricao}</dd>
                        <dt>Responsável pela correção</dt><dd>{p.responsavel}</dd>
                      </dl>
                      {p.fotos.length > 0 ? (
                        <div className="vis-fotos">
                          {p.fotos.slice(0, 4).map((f) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <figure key={f.id}><img src={`/fotos/${f.id}`} alt={f.legenda ?? `Foto do ponto ${p.numero}`} />{f.legenda && <figcaption>{f.legenda}</figcaption>}</figure>
                          ))}
                        </div>
                      ) : <p className="fraco" style={{ marginTop: 6 }}>Sem foto anexada.</p>}
                    </div>
                    <div className="vis-lado" data-lado="contratada">
                      <h4>B · Resposta da contratada</h4>
                      <dl>
                        <dt>Causa</dt><dd>{p.causa}</dd>
                        <dt>Solução</dt><dd>{p.solucao}</dd>
                        <dt>Respondido por</dt><dd>{p.respondidoPor}{p.respondidoEm ? ` · ${dataHora(p.respondidoEm)}` : ""}</dd>
                      </dl>
                      {p.anexo ? (
                        <figure>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {p.anexo.temPrevia && <img src={`${base}/anexo/${p.anexo.id}?previa`} alt={`Planta anexada ao ponto ${p.numero}`} />}
                          <figcaption>Planta anexada: {p.anexo.nome}</figcaption>
                        </figure>
                      ) : <p className="fraco" style={{ marginTop: 6 }}>Sem planta anexada.</p>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Secao>
        )}

        <div className="vis-metodologia"><Secao numero={n()} titulo="Metodologia e fontes">
          <ul className="rel-metodologia">
            <li><b>Fonte:</b> registros da {rotuloVistoria(v).toLowerCase()} desta obra no CiviObras. Nada é digitado no relatório.</li>
            <li><b>Vistoria (A):</b> o inspetor marca na planta em grade os quadros com problema. Cada ponto abre uma não conformidade, com gravidade, responsável e prazo.</li>
            <li><b>Resposta (B):</b> aberta só depois de a vistoria ser concluída. O engenheiro da contratada informa a causa, a solução e anexa a planta de cada ponto.</li>
            <li><b>Comparativo (C):</b> gerado quando A e B estão concluídos. Depois disso, a vistoria e a resposta não mudam.</li>
            <li><b>Situação da não conformidade:</b> a posição na data de emissão. A correção e a verificação seguem na página da não conformidade.</li>
          </ul>
        </Secao></div>
        <RodapeRelatorio texto={`CiviObras · ${u.orgaoNome} · ${v.obra.codigo} · relatório comparativo da ${rotuloVistoria(v).toLowerCase()} · gerado em ${dataHora(new Date())}`} />
      </article>
    </div>
  );
}
