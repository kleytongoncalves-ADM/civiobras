import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { HardHat, Plus } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, moeda, percentual } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarContratos, ROTULO_TIPO_CONTRATO, rotuloContrato } from "@/servicos/contratos";
import { listarObras, obterObra } from "@/servicos/obras";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { corteDaObra, saldoInicialDoContrato } from "@/servicos/saldo-inicial";
import { hoje } from "@/servicos/medicoes";
import { acaoObraEmAndamento } from "../acoes";
import { FormSaldoInicial } from "@/componentes/contrato/FormSaldoInicial";

export const metadata: Metadata = { title: "Obra em andamento" };

const ANTES_DA_EXECUCAO = ["em_estudo", "orcada", "licitada", "contratada"];

/**
 * Obra que já estava sendo executada: 1) os dados da obra; 2) a data de corte e o físico já feito;
 * 3) os contratos, cada um com o que já tinha sido medido e pago até o corte.
 */
export default async function ObraEmAndamento({ searchParams }: { searchParams: Promise<{ obra?: string }> }) {
  const { obra: obraId } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  const todas = await listarObras(ator);
  let obra = null;
  if (obraId) {
    try {
      obra = await obterObra(ator, obraId);
    } catch (e) {
      if (!(e instanceof ErroDeRegra || e instanceof SemPermissao)) throw e;
    }
  }
  const corte = obra ? await corteDaObra(ator, obra.id) : null;
  const emExecucao = !!obra && !ANTES_DA_EXECUCAO.includes(obra.situacao);
  const contratos = obra && pode(ator, "contrato.ver") ? await listarContratos(ator, { obraId: obra.id }) : [];
  const saldos = new Map(await Promise.all(contratos.map(async (k) => [k.id, await saldoInicialDoContrato(ator, k.id).catch(() => null)] as const)));
  const editarContrato = pode(ator, "contrato.editar");
  const dataCorte = corte?.inicioNoSistema ?? hoje();

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/comecar">Começar</Link><span>/</span><span>Obra em andamento</span></div>
          <h1 className="titulo">Obra em andamento</h1>
          <p className="subtitulo">Para a obra que já está sendo executada. Nada é refeito: o que aconteceu antes entra como saldo inicial, numa data de corte.</p>
        </div>
      </div>

      <div className="passos-andamento">
        <section className={`cartao ${obra ? "passo-feito" : ""}`}>
          <h2 className="cartao-titulo"><span className="passo-num">1</span>Obra</h2>
          {obra ? (
            <p className="cartao-sub"><Link href={`/obras/${obra.id}`} className="forte num">{obra.codigo}</Link> · {obra.nome}{" "}
              <Link href="/comecar/em-andamento" className="botao botao-texto botao-pequeno">Trocar</Link></p>
          ) : (
            <div className="grade-form" style={{ marginTop: 8 }}>
              <div className="campo c8">
                <label htmlFor="ea-obra">Obra já cadastrada</label>
                <SelecaoQueNavega id="ea-obra" parametro="obra" valor="" className="entrada-texto"
                  opcoes={[{ valor: "", rotulo: "Escolha a obra" }, ...todas.filter((o) => ANTES_DA_EXECUCAO.includes(o.situacao) || o.situacao === "em_execucao").map((o) => ({ valor: o.id, rotulo: `${o.codigo} · ${o.nome}` }))]} />
              </div>
              {pode(ator, "obra.criar") && (
                <div className="c4" style={{ alignSelf: "end" }}>
                  <Link href="/obras/nova?andamento=1" className="botao botao-primario"><Plus /> Cadastrar a obra</Link>
                </div>
              )}
            </div>
          )}
        </section>

        {obra && (
          <section className={`cartao ${emExecucao ? "passo-feito" : ""}`}>
            <h2 className="cartao-titulo"><span className="passo-num">2</span>Data de corte e executado</h2>
            {emExecucao ? (
              <p className="cartao-sub">
                Obra em execução{corte?.inicioNoSistema ? <>, acompanhada no sistema desde <b className="num">{dataCurta(corte.inicioNoSistema)}</b></> : ""}
                {corte?.executadoInicialPct != null ? <> com <b className="num">{percentual(corte.executadoInicialPct, 1)}</b> já executado até o corte</> : ""}.
              </p>
            ) : pode(ator, "obra.mudar_situacao") ? (
              <FormAcao acao={acaoObraEmAndamento.bind(null, obra.id)} className="grade-form" style={{ marginTop: 8 }}
                confirmar="Registrar a obra em execução a partir da data de corte? Orçamento, contratação, ordem de serviço e ART feitos fora do sistema não são cobrados.">
                <div className="campo c3"><label htmlFor="ea-corte">Data de corte</label><input id="ea-corte" name="dataCorte" type="date" className="entrada-texto" required max={hoje()} defaultValue={hoje()} /></div>
                <div className="campo c3"><label htmlFor="ea-exec">Executado até o corte (%)</label><input id="ea-exec" name="executadoPct" className="entrada-texto num" inputMode="decimal" placeholder="Ex.: 35" /></div>
                <div className="campo c6"><label htmlFor="ea-doc">Documento</label><input id="ea-doc" name="documento" className="entrada-texto" required placeholder="Ordem de serviço, contrato ou último relatório de medição" /></div>
                <p className="c12 ajuda" style={{ margin: 0 }}>O executado é o avanço físico medido em campo até a data de corte. A partir dela, o avanço vem do diário e das medições.</p>
                <div className="c12 rodape-form"><BotaoEnviar enviando="Registrando…"><HardHat /> Registrar em execução</BotaoEnviar></div>
              </FormAcao>
            ) : <p className="cartao-sub">Quem registra: direção, engenharia ou gestor do contrato.</p>}
          </section>
        )}

        {obra && emExecucao && (
          <section className="cartao">
            <div className="barra-acoes">
              <h2 className="cartao-titulo"><span className="passo-num">3</span>Contratos e saldo inicial</h2>
              {editarContrato && (
                <Link href={`/contratos/novo?forma=existente&obra=${obra.id}&voltar=${encodeURIComponent(`/comecar/em-andamento?obra=${obra.id}`)}`} className="botao botao-neutro botao-pequeno" style={{ marginLeft: "auto" }}>
                  <Plus /> Registrar contrato existente
                </Link>
              )}
            </div>
            <p className="cartao-sub">Uma obra pode ter vários contratos (obra, projeto, fornecimento). Em cada um, informe o que já tinha sido medido e pago até o corte. As próximas medições partem desse saldo.</p>
            {contratos.length === 0 ? (
              <p className="cartao-sub" style={{ marginTop: 12 }}>Nenhum contrato ainda. Obra por execução direta não precisa de contrato.</p>
            ) : contratos.map((k) => {
              const s = saldos.get(k.id) ?? null;
              return (
                <div key={k.id} className="cartao-interno" style={{ borderTop: "1px solid var(--linha)", paddingTop: 12, marginTop: 12 }}>
                  <div className="barra-acoes">
                    <div>
                      <Link href={`/contratos/${k.id}`} className="forte">{rotuloContrato(k)}</Link>
                      <span className="fraco"> · {ROTULO_TIPO_CONTRATO[k.tipo]} · {k.empresaNome ?? "Equipe própria"} · {moeda(k.valorAtual)}</span>
                    </div>
                    {s && <span className="etiqueta et-verde" style={{ marginLeft: "auto" }}>Saldo inicial registrado</span>}
                  </div>
                  {s ? (
                    <p className="cartao-sub num" style={{ marginTop: 6 }}>
                      Corte em {dataCurta(s.dataCorte)}: medido {moeda(s.medidoValor)}, pago {moeda(s.pagoValor)}{s.executadoPct != null ? `, executado ${percentual(s.executadoPct, 1)}` : ""}.
                    </p>
                  ) : k.situacao !== "vigente" ? (
                    <p className="cartao-sub" style={{ marginTop: 6 }}>Assine o contrato para registrar o saldo inicial.</p>
                  ) : Number(k.medido) > 0 || Number(k.pago) > 0 ? (
                    <p className="cartao-sub" style={{ marginTop: 6 }}>Já tem medições ou pagamentos no sistema: segue pelos registros normais.</p>
                  ) : editarContrato ? (
                    <FormSaldoInicial contratoId={k.id} obraId={obra.id} dataCorte={dataCorte} executadoPct={corte?.executadoInicialPct} maximo={hoje()} />
                  ) : null}
                </div>
              );
            })}
          </section>
        )}
      </div>
    </>
  );
}
