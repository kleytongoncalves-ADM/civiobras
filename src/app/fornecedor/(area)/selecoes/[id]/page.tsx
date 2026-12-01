import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Send } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, dataHora, mesAno, moeda, paraCampo, percentual, quantidade, unidadeMedida } from "@/lib/formato";
import { exigirFornecedor } from "@/lib/sessao";
import { ROTULO_CRITERIO, ROTULO_JULGAMENTO } from "@/servicos/contratacoes";
import { ROTULO_ESTADO_SELECAO, selecaoDoFornecedor } from "@/servicos/portal-selecao";
import { ROTULO_FONTE } from "@/servicos/precos";
import { acaoEnviarPropostaDaSelecao } from "../../../acoes";
import { FormaDaProposta } from "./FormaDaProposta";

export const metadata: Metadata = { title: "Seleção de obra · Fornecedor" };

export default async function Selecao({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await exigirFornecedor();
  const s = await selecaoDoFornecedor(f, id);
  if (!s) notFound();
  const p = s.proposta;
  const edita = s.aceitaEnvio && f.papel !== "consulta" && !(p && !p.peloPortal);
  const parcial = s.julgamento !== "global";
  const nItens = s.etapas.reduce((n, e) => n + e.itens.length, 0);

  return (
    <div className="grade">
      <div>
        <div className="sobretitulo">Seleção de obra · {s.orgao}</div>
        <h1 className="titulo">{s.objeto}</h1>
      </div>

      <section className="cartao">
        <div className="barra-acoes">
          <h2 className="cartao-titulo">Dados da seleção</h2>
          <span className={`etiqueta ${s.estado === "vencedora" ? "et-verde" : s.estado === "aberta" ? "et-laranja" : "et-azul"}`}>{ROTULO_ESTADO_SELECAO[s.estado]}</span>
        </div>
        <dl className="dados" style={{ marginTop: 10 }}>
          <div><dt>Obra</dt><dd>{s.obra}{s.municipio ? ` · ${s.municipio}` : ""}</dd></div>
          <div><dt>Critério</dt><dd>{ROTULO_CRITERIO[s.criterio]}</dd></div>
          <div><dt>Adjudicação</dt><dd>{ROTULO_JULGAMENTO[s.julgamento]}</dd></div>
          <div><dt>Enviar até</dt><dd className="num">{s.prazo ? dataCurta(s.prazo) : "Sem data limite informada"}</dd></div>
          <div><dt>Orçamento de referência</dt><dd className="num">{moeda(s.referencia)} · {nItens} {nItens === 1 ? "item" : "itens"}</dd></div>
          <div><dt>Data-base dos preços</dt><dd>{ROTULO_FONTE[s.fonte]} {s.uf} {mesAno(s.mes)}</dd></div>
        </dl>
        {parcial && (
          <p className="ajuda" style={{ marginTop: 10 }}>
            {s.julgamento === "lote"
              ? "Cada etapa é um lote. A empresa concorre nos lotes em que informar o preço de todos os itens, e pode vencer só parte deles."
              : "Cada item é julgado separado. A empresa pode cotar só os itens que quiser e vencer parte deles."} Valor acima da referência não concorre.
          </p>
        )}
      </section>

      {s.resultado && (
        <section className="cartao">
          <h2 className="cartao-titulo">Resultado</h2>
          {s.resultado.venceu ? (
            <>
              <p className="aviso aviso-ok" style={{ marginTop: 10 }}>A proposta da sua empresa foi a vencedora{s.resultado.lotes.length ? ` em ${s.resultado.lotes.length} ${s.julgamento === "item" ? (s.resultado.lotes.length === 1 ? "item" : "itens") : s.resultado.lotes.length === 1 ? "lote" : "lotes"}` : ""}. O órgão entra em contato para o contrato.</p>
              {s.resultado.lotes.length > 0 && (
                <ul className="lista-simples" style={{ marginTop: 10 }}>{s.resultado.lotes.map((l) => <li key={l.rotulo}>{l.rotulo} · <b className="num">{moeda(l.valor)}</b></li>)}</ul>
              )}
            </>
          ) : <p className="cartao-sub" style={{ marginTop: 8 }}>{p ? "A seleção foi concluída e a proposta da sua empresa não foi a vencedora." : "A seleção foi concluída sem proposta da sua empresa."}</p>}
        </section>
      )}

      {p && (
        <section className="cartao">
          <h2 className="cartao-titulo">Proposta {p.peloPortal ? "enviada" : "lançada pelo órgão"}</h2>
          <dl className="dados" style={{ marginTop: 10 }}>
            <div><dt>Valor</dt><dd className="num">{moeda(p.valor)} · desconto de {percentual(p.desconto)}</dd></div>
            <div><dt>Prazo de execução</dt><dd className="num">{p.prazoDias ? `${p.prazoDias} dias` : "—"}</dd></div>
            {p.validade && <div><dt>Válida até</dt><dd className="num">{dataCurta(p.validade)}</dd></div>}
            {p.enviadaEm && <div><dt>Enviada em</dt><dd className="num">{dataHora(p.enviadaEm)}</dd></div>}
            {p.situacao === "desclassificada" && <div><dt>Situação</dt><dd>Desclassificada{p.motivo ? `: ${p.motivo}` : ""}</dd></div>}
          </dl>
          {edita && <p className="ajuda" style={{ marginTop: 8 }}>Até o fim do prazo, um novo envio substitui esta proposta.</p>}
          {!p.peloPortal && s.aceitaEnvio && <p className="ajuda" style={{ marginTop: 8 }}>O órgão lançou a proposta em nome da sua empresa. Para corrigir, fale com quem conduz a seleção.</p>}
        </section>
      )}

      {!edita && s.estado === "encerrada" && <div className="cartao vazio"><b>O prazo para enviar propostas terminou</b></div>}
      {!edita && s.aceitaEnvio && f.papel === "consulta" && <div className="cartao vazio"><b>Seu usuário é só de consulta</b>Peça ao administrador da empresa para enviar a proposta.</div>}

      {edita && (
        <FormAcao acao={acaoEnviarPropostaDaSelecao.bind(null, id)} className="cartao" rascunho={`selecao:${id}`}>
          <h2 className="cartao-titulo">{p ? "Enviar nova proposta" : "Montar proposta"}</h2>
          <FormaDaProposta
            inicial={p?.forma ?? "desconto"} desconto={p?.forma === "desconto" ? paraCampo(p.desconto) : ""} permiteBranco={parcial}
            etapas={s.etapas.map((e) => ({
              nome: e.nome,
              itens: e.itens.map((i) => ({
                id: i.id, numero: i.numero, descricao: i.descricao, quantidade: `${quantidade(i.quantidade)} ${unidadeMedida(i.unidade)}`,
                referencia: moeda(i.precoReferencia), preco: i.preco == null ? "" : paraCampo(i.preco),
              })),
            }))}
          />
          <div className="grade-form" style={{ marginTop: 14 }}>
            <div className="campo c4"><label htmlFor="prazoDias">Prazo de execução (dias)</label><input id="prazoDias" name="prazoDias" type="number" min={1} max={3650} className="entrada-texto num" defaultValue={p?.prazoDias ?? ""} required /></div>
            <div className="campo c4"><label htmlFor="validade">Proposta válida até</label><input id="validade" name="validade" type="date" className="entrada-texto" defaultValue={p?.validade ?? ""} /></div>
            <div className="campo c12"><label htmlFor="observacao">Observação</label><input id="observacao" name="observacao" className="entrada-texto" defaultValue={p?.observacao ?? ""} maxLength={500} /></div>
            <div className="c12 rodape-form">
              <BotaoEnviar enviando="Enviando…" confirmar="Enviar a proposta ao órgão?"><Send /> Enviar proposta</BotaoEnviar>
            </div>
          </div>
        </FormAcao>
      )}
    </div>
  );
}
