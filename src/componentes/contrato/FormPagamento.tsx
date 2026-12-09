"use client";

import { useEffect, useState } from "react";
import { CreditCard, Plus, Undo2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { Janela } from "@/componentes/Janela";

type Estado = { erro?: string; ok?: string };
type Acao = (estado: Estado, f: FormData) => Promise<Estado>;

export type DadosDoFormPagamento = {
  contrato: { id: string; numero: string; empresa: string | null; obra: string; valorAtual: string };
  medicoes: { id: string; numero: number; ajuste: boolean; competencia: string; aprovado: string; liquido: string; pago: string; falta: string }[];
  notas: { id: string; numero: string; data: string; valor: string; pago: string }[];
  empenho: string; pago: string; disponivel: string;
  /** Setor público mostra empenho, liquidação e ordem bancária. */
  publico?: boolean;
  /** Empresa executora registra o que recebeu do cliente. */
  executora?: boolean;
};

const moeda = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const campo = (v: string | number) => Number(v).toFixed(2).replace(".", ",");
const rotuloMed = (m: { numero: number; ajuste: boolean }) => `Medição ${String(m.numero).padStart(2, "0")}${m.ajuste ? " (ajuste)" : ""}`;
const mes = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

/**
 * Formulário único de pagamento: o que foi pago, quando e a que se refere. Medição, nota fiscal, empenho e comprovantes
 * são opcionais. O CiviObras registra o pagamento feito pela empresa; ele não transfere dinheiro.
 */
export function FormPagamento({ dados, acao, hoje, medicaoInicial, avisar }: {
  dados: DadosDoFormPagamento; acao: Acao; hoje: string; medicaoInicial?: string | null; avisar?: string;
}) {
  const inicial = dados.medicoes.find((m) => m.id === medicaoInicial) ?? null;
  const [medicaoId, setMedicao] = useState(inicial?.id ?? "");
  const med = dados.medicoes.find((m) => m.id === medicaoId) ?? null;
  const [valor, setValor] = useState(inicial ? campo(inicial.falta) : "");
  const [nota, setNota] = useState("");
  const [referencia, setReferencia] = useState(inicial?.competencia ?? hoje.slice(0, 7));
  const rec = !!dados.executora;
  const P = rec ? { nome: "recebimento", feito: "recebido", Feito: "Recebido", falta: "falta receber" } : { nome: "pagamento", feito: "pago", Feito: "Pago", falta: "falta pagar" };

  return (
    <FormAcao acao={acao} className="grade-form" avisar={avisar} confirmar={`Registrar o ${P.nome}? Confira data e valor antes de continuar.`}>
      <dl className="contas-pagamento c12">
        <div><dt>Valor atual do contrato</dt><dd className="num">{moeda(dados.contrato.valorAtual)}</dd></div>
        <div><dt>Já {P.feito}</dt><dd className="num">{moeda(dados.pago)}</dd></div>
        <div className="destaque"><dt>Ainda pode ser {P.feito}</dt><dd className="num">{moeda(dados.disponivel)}</dd></div>
      </dl>

      <div className="campo c12">
        <label htmlFor="fp-medicao">A que se refere</label>
        <select id="fp-medicao" name="medicaoId" className="entrada-texto" value={medicaoId}
          onChange={(e) => {
            setMedicao(e.target.value);
            const m = dados.medicoes.find((x) => x.id === e.target.value);
            if (m) { setValor(campo(m.falta)); setReferencia(m.competencia); }
          }}>
          <option value="">Sem medição (adiantamento, parcela, fornecimento ou outro)</option>
          {dados.medicoes.map((m) => <option key={m.id} value={m.id}>{rotuloMed(m)} · {mes(m.competencia)} · {P.falta} {moeda(m.falta)}</option>)}
        </select>
        <small className="ajuda">{med ? `Líquido ${moeda(med.liquido)}, já ${P.feito} ${moeda(med.pago)}.` : dados.medicoes.length ? `Se o ${P.nome} quita uma medição aprovada, escolha a medição.` : `Nenhuma medição aprovada com valor a ${rec ? "receber" : "pagar"} neste contrato.`}</small>
      </div>

      <div className="campo c4"><label htmlFor="fp-data">Data do {P.nome}</label><input id="fp-data" name="data" type="date" className="entrada-texto" required defaultValue={hoje} max={hoje} /></div>
      <div className="campo c4"><label htmlFor="fp-valor">Valor {P.feito} (R$)</label><input id="fp-valor" name="valor" className="entrada-texto num" inputMode="decimal" required value={valor} onChange={(e) => setValor(e.target.value)} /></div>
      <div className="campo c4"><label htmlFor="fp-ref">Mês de referência</label><input id="fp-ref" name="referencia" type="month" className="entrada-texto" value={referencia} onChange={(e) => setReferencia(e.target.value)} /></div>

      <div className="campo c12">
        <label htmlFor="fp-nota">Nota fiscal</label>
        <select id="fp-nota" name="notaFiscalId" className="entrada-texto" value={nota} onChange={(e) => setNota(e.target.value)}>
          <option value="">Sem nota fiscal</option>
          {dados.notas.map((x) => <option key={x.id} value={x.id}>{/^nf\b/i.test(x.numero) ? x.numero : `NF ${x.numero}`} · {moeda(x.valor)}{Number(x.pago) > 0 ? ` · já ${P.feito} ${moeda(x.pago)}` : ""}</option>)}
          <option value="nova">Registrar nota fiscal agora</option>
        </select>
      </div>
      {nota === "nova" && (
        <>
          <div className="campo c4"><label htmlFor="fp-nf-numero">Número da nota</label><input id="fp-nf-numero" name="notaNumero" className="entrada-texto" required /></div>
          <div className="campo c4"><label htmlFor="fp-nf-data">Data da nota</label><input id="fp-nf-data" name="notaData" type="date" className="entrada-texto" required defaultValue={hoje} max={hoje} /></div>
          <div className="campo c4"><label htmlFor="fp-nf-valor">Valor da nota (R$)</label><input id="fp-nf-valor" name="notaValor" className="entrada-texto num" inputMode="decimal" required key={med?.id ?? "sem"} defaultValue={med ? campo(med.aprovado) : valor} /></div>
        </>
      )}

      {dados.publico !== false && <details className="detalhe-acao c12">
        <summary>Empenho, liquidação e ordem bancária</summary>
        <div className="grade-form" style={{ marginTop: 8 }}>
          <div className="campo c4"><label htmlFor="fp-empenho">Nota de empenho</label><input id="fp-empenho" name="empenho" className="entrada-texto" defaultValue={dados.empenho} /></div>
          <div className="campo c4"><label htmlFor="fp-liq">Liquidação</label><input id="fp-liq" name="liquidacao" className="entrada-texto" /></div>
          <div className="campo c4"><label htmlFor="fp-ob">Ordem bancária</label><input id="fp-ob" name="ordemBancaria" className="entrada-texto" /></div>
        </div>
      </details>}

      <div className="campo c12"><label htmlFor="fp-obs">Observação</label><textarea id="fp-obs" name="observacao" className="entrada-texto" rows={2} maxLength={500} /></div>
      <div className="campo c12">
        <label htmlFor="fp-anexos">Comprovantes</label>
        <input id="fp-anexos" name="anexos" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls" className="entrada-texto" />
        <small className="ajuda">Comprovante de transferência, nota fiscal em PDF ou outro documento. Até 4 arquivos de 4 MB.</small>
      </div>
      <div className="c12 rodape-form"><BotaoEnviar className="botao botao-primario" enviando="Registrando…"><Plus /> Registrar {P.nome}</BotaoEnviar></div>
    </FormAcao>
  );
}

/** Botão que abre o formulário de pagamento numa janela. */
export function BotaoRegistrarPagamento({ dados, acao, hoje, medicaoInicial, compacto = false, rotulo }: {
  dados: DadosDoFormPagamento; acao: Acao; hoje: string; medicaoInicial?: string | null; compacto?: boolean; rotulo?: string;
}) {
  const [aberta, setAberta] = useState(false);
  const evento = `pagamento-registrado-${dados.contrato.id}`;
  return (
    <>
      <button type="button" className={compacto ? "botao botao-primario botao-pequeno sem-quebra" : "botao botao-primario"} onClick={() => setAberta(true)}><CreditCard /> {rotulo ?? (dados.executora ? "Registrar recebimento" : "Registrar pagamento")}</button>
      <Janela titulo={dados.executora ? "Registrar recebimento" : "Registrar pagamento"} subtitulo={`Contrato ${dados.contrato.numero}${dados.contrato.empresa ? ` · ${dados.contrato.empresa}` : ""}`} aberta={aberta} aoFechar={() => setAberta(false)} largura={640}>
        <Fechar evento={evento} aoFechar={() => setAberta(false)} />
        <FormPagamento dados={dados} acao={acao} hoje={hoje} medicaoInicial={medicaoInicial} avisar={evento} />
      </Janela>
    </>
  );
}

function Fechar({ evento, aoFechar }: { evento: string; aoFechar: () => void }) {
  useEffect(() => {
    window.addEventListener(evento, aoFechar);
    return () => window.removeEventListener(evento, aoFechar);
  }, [evento, aoFechar]);
  return null;
}

/** Estorno de um pagamento registrado por engano: lançamento negativo com o motivo. O original fica no histórico. */
export function BotaoEstornar({ acao, hoje, resumo, executora = false }: { acao: Acao; hoje: string; resumo: string; executora?: boolean }) {
  const nome = executora ? "recebimento" : "pagamento";
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" className="botao-texto sem-quebra" onClick={() => setAberta(true)}><Undo2 /> Estornar</button>
      <Janela titulo={`Estornar ${nome}`} aberta={aberta} aoFechar={() => setAberta(false)} largura={480}>
        <p className="fraco" style={{ marginTop: 0 }}>{resumo}</p>
        <FormAcao acao={acao} className="grade-form" confirmar={`Estornar este ${nome}? O estorno fica registrado no histórico e não pode ser desfeito.`}>
          <div className="campo c4"><label htmlFor="es-data">Data</label><input id="es-data" name="data" type="date" className="entrada-texto" required defaultValue={hoje} max={hoje} /></div>
          <div className="campo c8"><label htmlFor="es-motivo">Motivo</label><input id="es-motivo" name="motivo" className="entrada-texto" required maxLength={500} placeholder="Ex.: valor digitado errado" /></div>
          <div className="c12 rodape-form"><BotaoEnviar className="botao botao-perigo" enviando="Estornando…"><Undo2 /> Estornar</BotaoEnviar></div>
        </FormAcao>
      </Janela>
    </>
  );
}
