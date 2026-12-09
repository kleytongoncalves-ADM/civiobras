"use client";

import { useState } from "react";
import Link from "@/componentes/Ligacao";
import { Plus, Trash2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { formatarDocumento } from "@/lib/documento";
import { acaoCadastrarExistente } from "../acoes";

type Acompanhamento = "itens" | "etapas" | "global";
/** Rótulos vindos do servidor (o módulo de contratos não entra no navegador). */
export type RotulosContrato = { tipos: Opcao[]; regimes: Opcao[]; indices: string[]; acompanhamento: Record<Acompanhamento, string> };

type Opcao = { id: string; rotulo: string };
type Orcamento = Opcao & { obraId: string | null; total: string };
type Pessoa = { id: string; nome: string };
type Empresa = { id: string; razaoSocial: string; cnpj: string };

const moeda = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Cadastro de um contrato já assinado fora do sistema: com ou sem obra, com ou sem orçamento. */
export function FormContratoExistente({ obras, orcamentos, empresas, pessoas, obraInicial, rotulos, voltar, rotuloEmpresa = "Contratada" }: {
  rotuloEmpresa?: string; voltar?: string; rotulos: RotulosContrato; obras: Opcao[]; orcamentos: Orcamento[]; empresas: Empresa[]; pessoas: Pessoa[]; obraInicial?: string;
}) {
  const [obraId, setObraId] = useState(obraInicial ?? "");
  const [acompanhamento, setAcompanhamento] = useState<Acompanhamento>("global");
  const [etapas, setEtapas] = useState([{ nome: "", valor: "" }, { nome: "", valor: "" }]);
  const [regime, setRegime] = useState("preco_global");
  const daObra = orcamentos.filter((o) => !obraId || !o.obraId || o.obraId === obraId);
  const somaEtapas = etapas.reduce((s, e) => s + (Number(e.valor.replace(/\./g, "").replace(",", ".")) || 0), 0);

  return (
    <FormAcao acao={acaoCadastrarExistente} className="cartao grade-form" style={{ maxWidth: 980 }} rascunho="contrato-existente">
      {voltar && <input type="hidden" name="voltar" value={voltar} />}
      <div className="campo c6"><label htmlFor="ce-obra">Obra</label>
        <select id="ce-obra" name="obraId" className="entrada-texto" value={obraId} onChange={(e) => setObraId(e.target.value)}>
          <option value="">Sem obra (contrato administrativo ou de fornecimento)</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
        </select>
        <small className="ajuda">Uma obra pode ter vários contratos. Dá para ligar a uma obra depois.</small>
      </div>
      <div className="campo c3"><label htmlFor="ce-tipo">Tipo de contrato</label>
        <select id="ce-tipo" name="tipo" className="entrada-texto" defaultValue="obra">
          {rotulos.tipos.map((t) => <option key={t.id} value={t.id}>{t.rotulo}</option>)}
        </select>
      </div>
      <div className="campo c3"><label htmlFor="ce-numero">Número do contrato</label><input id="ce-numero" name="numero" className="entrada-texto" required placeholder="012/2026" /></div>
      <div className="campo c12"><label htmlFor="ce-objeto">Objeto</label><input id="ce-objeto" name="objeto" className="entrada-texto" required /></div>
      <div className="campo c6"><label htmlFor="ce-empresa">{rotuloEmpresa}</label>
        <select id="ce-empresa" name="empresaId" className="entrada-texto" required={regime !== "direta"} defaultValue="">
          <option value="">{regime === "direta" ? "Nenhuma (execução direta)" : "Escolha a empresa"}</option>
          {empresas.map((e) => <option key={e.id} value={e.id}>{e.razaoSocial} · {formatarDocumento(e.cnpj)}</option>)}
        </select>
        {empresas.length === 0 && <small className="ajuda"><Link href="/contratos/empresas">Cadastre a empresa</Link> antes.</small>}
      </div>
      <div className="campo c6"><label htmlFor="ce-regime">Regime de execução</label>
        <select id="ce-regime" name="regime" className="entrada-texto" value={regime} onChange={(e) => setRegime(e.target.value)}>
          {rotulos.regimes.map((r) => <option key={r.id} value={r.id}>{r.rotulo}</option>)}
        </select>
      </div>

      <fieldset className="c12 campo-grupo">
        <legend>Como o contrato é acompanhado</legend>
        <div className="chips" role="radiogroup">
          {(Object.keys(rotulos.acompanhamento) as Acompanhamento[]).map((x) => (
            <label key={x} className={`chip ${acompanhamento === x ? "chip-ativo" : ""}`}>
              <input type="radio" name="acompanhamento" value={x} checked={acompanhamento === x} onChange={() => setAcompanhamento(x)} className="so-leitor" />
              {rotulos.acompanhamento[x]}
            </label>
          ))}
        </div>
        {acompanhamento === "global" && (
          <div className="grade-form" style={{ marginTop: 10 }}>
            <div className="campo c4"><label htmlFor="ce-valor">Valor do contrato (R$)</label><input id="ce-valor" name="valor" className="entrada-texto num" inputMode="decimal" required placeholder="0,00" /></div>
            <p className="c8 ajuda" style={{ alignSelf: "end" }}>Os serviços executados são registrados em reais, até o valor do contrato.</p>
          </div>
        )}
        {acompanhamento === "etapas" && (
          <div style={{ marginTop: 10 }}>
            {etapas.map((e, n) => (
              <div key={n} className="grade-form" style={{ marginBottom: 6 }}>
                <div className="campo c8"><label htmlFor={`ce-etapa-${n}`}>Etapa {n + 1}</label>
                  <input id={`ce-etapa-${n}`} name="etapaNome" className="entrada-texto" value={e.nome} placeholder={n === 0 ? "Fundações" : n === 1 ? "Estrutura" : ""}
                    onChange={(v) => setEtapas(etapas.map((x, i) => (i === n ? { ...x, nome: v.target.value } : x)))} /></div>
                <div className="campo c3"><label htmlFor={`ce-etapa-valor-${n}`}>Valor (R$)</label>
                  <input id={`ce-etapa-valor-${n}`} name="etapaValor" className="entrada-texto num" inputMode="decimal" value={e.valor} placeholder="0,00"
                    onChange={(v) => setEtapas(etapas.map((x, i) => (i === n ? { ...x, valor: v.target.value } : x)))} /></div>
                <div className="c1" style={{ alignSelf: "end" }}>
                  {etapas.length > 1 && <button type="button" className="botao botao-icone botao-texto" aria-label={`Remover etapa ${n + 1}`} onClick={() => setEtapas(etapas.filter((_, i) => i !== n))}><Trash2 /></button>}
                </div>
              </div>
            ))}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setEtapas([...etapas, { nome: "", valor: "" }])}><Plus /> Etapa</button>
              <span className="cartao-sub num">Total: {moeda(somaEtapas)}</span>
            </div>
          </div>
        )}
        {acompanhamento === "itens" && (
          <div className="grade-form" style={{ marginTop: 10 }}>
            <div className="campo c8"><label htmlFor="ce-orcamento">Orçamento com os itens</label>
              <select id="ce-orcamento" name="orcamentoId" className="entrada-texto" required defaultValue="">
                <option value="">Escolha o orçamento</option>
                {daObra.map((o) => <option key={o.id} value={o.id}>{o.rotulo} · {moeda(o.total)}</option>)}
              </select>
              <small className="ajuda">A planilha pode vir de uma importação em <Link href="/orcamentos/importar">Importar planilha</Link>.</small>
            </div>
            <div className="campo c4"><label htmlFor="ce-desconto">Desconto sobre o orçamento (%)</label><input id="ce-desconto" name="desconto" className="entrada-texto num" inputMode="decimal" defaultValue="0" /></div>
          </div>
        )}
      </fieldset>

      <div className="campo c6"><label htmlFor="ce-assinatura">Assinatura</label><input id="ce-assinatura" name="dataAssinatura" type="date" className="entrada-texto" required /></div>
      <div className="campo c6"><label htmlFor="ce-vigencia">Fim da vigência</label><input id="ce-vigencia" name="vigenciaFim" type="date" className="entrada-texto" required /></div>
      <details className="c12 mais-detalhes mais-detalhes-embutido">
        <summary><span className="cartao-titulo">Mais detalhes</span><span className="cartao-sub">Processo, ordem de serviço, prazo, reajuste, gestor, fiscal e observação. Pode completar depois.</span></summary>
        <div className="grade-form" style={{ marginTop: 12 }}>
        <div className="campo c3"><label htmlFor="ce-processo">Processo</label><input id="ce-processo" name="processo" className="entrada-texto" placeholder="Opcional" /></div>
        <div className="campo c3"><label htmlFor="ce-os">Ordem de serviço</label><input id="ce-os" name="dataOrdemServico" type="date" className="entrada-texto" /></div>
        <div className="campo c3"><label htmlFor="ce-prazo">Prazo de execução (dias)</label><input id="ce-prazo" name="prazoExecucaoDias" type="number" min={1} className="entrada-texto num" placeholder="Opcional" /></div>
        <div className="campo c3"><label htmlFor="ce-base">Data-base do reajuste</label><input id="ce-base" name="dataBase" type="date" className="entrada-texto" /></div>
        <div className="campo c3"><label htmlFor="ce-indice">Índice de reajuste</label>
          <select id="ce-indice" name="indiceReajuste" className="entrada-texto" defaultValue="">
            <option value="">Sem reajuste</option>
            {rotulos.indices.map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </div>
        <div className="campo c3"><label htmlFor="ce-gestor">Gestor do contrato</label>
          <select id="ce-gestor" name="gestorId" className="entrada-texto" defaultValue="">
            <option value="">Não usa o sistema</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </div>
        <div className="campo c3"><label htmlFor="ce-gestor-nome">Nome do gestor</label><input id="ce-gestor-nome" name="gestorNome" className="entrada-texto" placeholder="Se não usa o sistema" /></div>
        <div className="campo c3"><label htmlFor="ce-fiscal">Fiscal</label>
          <select id="ce-fiscal" name="fiscalId" className="entrada-texto" defaultValue="">
            <option value="">Não usa o sistema</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </div>
        <div className="campo c3"><label htmlFor="ce-fiscal-nome">Nome do fiscal</label><input id="ce-fiscal-nome" name="fiscalNome" className="entrada-texto" placeholder="Se não usa o sistema" /></div>
        <div className="campo c6"><label htmlFor="ce-obs">Observação</label><input id="ce-obs" name="observacao" className="entrada-texto" placeholder="Opcional" /></div>
        </div>
      </details>
      <p className="c12 ajuda" style={{ margin: 0 }}>O contrato entra vigente, como foi assinado. Mudanças depois são feitas por aditivo ou apostilamento.</p>
      <div className="c12 rodape-form">
        <Link href={voltar ?? "/contratos"} className="botao botao-texto">Cancelar</Link>
        <BotaoEnviar enviando="Registrando…"><Plus /> Registrar contrato</BotaoEnviar>
      </div>
    </FormAcao>
  );
}
