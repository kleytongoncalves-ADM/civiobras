"use client";

import { startTransition, useActionState, useState } from "react";
import { Lock, Save, Users } from "lucide-react";
import { Avisos } from "@/componentes/Avisos";
import Link from "@/componentes/Ligacao";
import { dec, lerValorBr, numeroDigitado, paraNumero, ZERO, type Regra } from "@/lib/decimal";
import { moeda } from "@/lib/formato";
import { calcularItem } from "@/servicos/calculo";
import { custoMensalInformado, FUNCOES_MENSAIS, type ChaveFuncao } from "@/servicos/equipe-tecnica";
import type { Estado } from "../../acoes";

export type FuncaoMensal = {
  /** Preço do SINAPI por mês, com encargos complementares; null quando a base não tem a função. */
  sinapi: number | null;
  /** Como a função está hoje no orçamento. */
  item: { numero: string; etapa: string; pessoas: number; meses: number; salario: string | null; alimentacao: string | null; transporte: string | null; epi: string | null; justificativa: string | null } | null;
};
type Props = {
  id: string; acao: (s: Estado, f: FormData) => Promise<Estado>; editavel: boolean; regra: Regra;
  /** Percentual de encargos de mensalista do orçamento, travado pela tabela; null quando a base não traz. */
  encargosPct: string | null; origemEncargos: string; bdiObraPct: string; mesesPadrao: number;
  funcoes: Partial<Record<ChaveFuncao, FuncaoMensal>>;
};
type Campos = { pessoas: string; meses: string; salario: string; alimentacao: string; transporte: string; epi: string; justificativa: string };

const br = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const reais = (v: string | null) => (v ? Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
const numero = (v: string) => { const x = numeroDigitado(v); return Number.isFinite(x) && x > 0 ? Math.round(x * 100) / 100 : 0; };
const valor = (v: string) => { const x = lerValorBr(v); return x != null && x > ZERO ? x : ZERO; };
const pct = (v: string) => `${Number(v).toFixed(2).replace(".", ",")}%`;

/**
 * Equipe técnica mensal: função, salário, pessoas e meses. Sem salário, vale o preço do SINAPI.
 * Com salário, o custo mensal é salário × (1 + encargos de mensalista do orçamento) + benefícios.
 */
export function EquipeMensal({ id, acao, editavel, regra, encargosPct, origemEncargos, bdiObraPct, mesesPadrao, funcoes }: Props) {
  const [estado, enviar, enviando] = useActionState<Estado, FormData>(acao, {});
  const [campos, setCampos] = useState<Record<string, Campos>>(() => Object.fromEntries(FUNCOES_MENSAIS.map((f) => {
    const i = funcoes[f.chave]?.item;
    return [f.chave, {
      pessoas: i ? br(i.pessoas) : "", meses: i ? br(i.meses) : String(mesesPadrao), salario: reais(i?.salario ?? null),
      alimentacao: reais(i?.alimentacao ?? null), transporte: reais(i?.transporte ?? null), epi: reais(i?.epi ?? null), justificativa: i?.justificativa ?? "",
    }];
  })));
  const mudar = (chave: string, campo: keyof Campos, v: string) => setCampos((c) => ({ ...c, [chave]: { ...c[chave], [campo]: v } }));
  const bdi = { obra: dec(bdiObraPct), fornecimento: ZERO };

  const linhas = FUNCOES_MENSAIS.map((f) => {
    const c = campos[f.chave], ref = funcoes[f.chave];
    const pessoas = numero(c.pessoas), meses = numero(c.meses), salario = valor(c.salario);
    const informado = salario > ZERO && encargosPct
      ? custoMensalInformado({ funcao: f, salario, encargosPct, beneficios: { alimentacao: valor(c.alimentacao), transporte: valor(c.transporte), epi: valor(c.epi) } }, regra)
      : null;
    const custo = informado ? informado.total : ref?.sinapi != null ? dec(ref.sinapi.toFixed(2)) : null;
    const ativa = pessoas > 0 && meses > 0;
    const item = ativa && custo != null
      ? calcularItem({ quantidade: dec((Math.round(pessoas * meses * 100) / 100).toFixed(2)), custoUnitario: custo, material: ZERO, maoDeObra: custo, equipamento: ZERO, tipoBdi: "obra" }, bdi, regra)
      : null;
    return { f, c, ref, pessoas, meses, informado, custo, ativa, item };
  });
  const semBdi = linhas.reduce((s, l) => s + (l.item ? paraNumero(l.item.custoTotal) : 0), 0);
  const comBdi = linhas.reduce((s, l) => s + (l.item ? paraNumero(l.item.total) : 0), 0);
  const noOrcamento = linhas.filter((l) => l.ref?.item).length;

  return (
    <form className="cartao em" id="equipe-mensal" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => enviar(f)); }}>
      <div className="passo-cabecalho">
        <span className="passo-icone"><Users /></span>
        <div>
          <h3 className="cartao-titulo">Equipe técnica mensal <span className="etiqueta et-neutra etiqueta-mini">Opcional</span></h3>
          <p className="cartao-sub">Engenheiro, mestre, encarregado e demais mensalistas da administração local. Sem salário informado, vale o preço do SINAPI. Cada função entra como item da etapa Administração local, em meses, com o BDI da obra.</p>
        </div>
      </div>
      <p className="em-encargos"><Lock size={13} /><span>Encargos sociais de mensalista: <b>{encargosPct ? pct(encargosPct) : "conforme a base"}</b>. {encargosPct ? origemEncargos : "Esta base não traz o percentual; use o preço do SINAPI."}</span></p>
      <Avisos erro={estado.erro} ok={estado.ok} />

      <div className="em-lista">
        <div className="em-linha em-cabeca" aria-hidden="true">
          <span>Função</span><span>Pessoas</span><span>Meses</span><span>Salário mensal (R$)</span><span>Custo mensal</span><span>Total sem BDI</span>
        </div>
        {linhas.map(({ f, c, ref, informado, custo, ativa, item }) => {
          const sinapi = ref?.sinapi ?? null;
          const diferenca = informado && sinapi != null ? paraNumero(informado.total) - sinapi : null;
          return (
            <div key={f.chave} className={`em-funcao${ativa ? " em-ativa" : ""}`}>
              <div className="em-linha">
                <div className="em-nome">
                  <b>{f.nome}</b>
                  <small>{f.papel} · SINAPI {f.codigo}{sinapi != null ? `: ${moeda(sinapi)} por mês` : ": sem preço na base"}{ref?.item ? ` · item ${ref.item.numero} do orçamento` : ""}</small>
                </div>
                <label className="em-campo"><span>Pessoas</span>
                  <input name={`pessoas_${f.chave}`} className="entrada-texto num" inputMode="decimal" placeholder="0" value={c.pessoas} disabled={!editavel} onChange={(e) => mudar(f.chave, "pessoas", e.target.value)} /></label>
                <label className="em-campo"><span>Meses</span>
                  <input name={`meses_${f.chave}`} className="entrada-texto num" inputMode="decimal" value={c.meses} disabled={!editavel} onChange={(e) => mudar(f.chave, "meses", e.target.value)} /></label>
                <label className="em-campo"><span>Salário mensal (R$)</span>
                  <input name={`salario_${f.chave}`} className="entrada-texto num" inputMode="decimal" placeholder="Preço do SINAPI" value={c.salario} disabled={!editavel || !encargosPct} onChange={(e) => mudar(f.chave, "salario", e.target.value)} /></label>
                <div className="em-valor"><span>Custo mensal</span><b className="num">{custo != null ? moeda(paraNumero(custo)) : "Sem preço"}</b><small>{informado ? "Salário informado" : "SINAPI"}</small></div>
                <div className="em-valor"><span>Total sem BDI</span><b className="num">{item ? moeda(paraNumero(item.custoTotal)) : "—"}</b>{item && <small>{moeda(paraNumero(item.total))} com BDI</small>}</div>
              </div>
              {informado && encargosPct && (
                <div className="em-detalhe">
                  <div className="em-beneficios">
                    <label className="em-campo"><span>Alimentação por mês (R$)</span>
                      <input name={`alimentacao_${f.chave}`} className="entrada-texto num" inputMode="decimal" placeholder="0,00" value={c.alimentacao} disabled={!editavel} onChange={(e) => mudar(f.chave, "alimentacao", e.target.value)} /></label>
                    <label className="em-campo"><span>Transporte por mês (R$)</span>
                      <input name={`transporte_${f.chave}`} className="entrada-texto num" inputMode="decimal" placeholder="0,00" value={c.transporte} disabled={!editavel} onChange={(e) => mudar(f.chave, "transporte", e.target.value)} /></label>
                    <label className="em-campo"><span>EPI e uniforme por mês (R$)</span>
                      <input name={`epi_${f.chave}`} className="entrada-texto num" inputMode="decimal" placeholder="0,00" value={c.epi} disabled={!editavel} onChange={(e) => mudar(f.chave, "epi", e.target.value)} /></label>
                  </div>
                  <label className="em-campo"><span>Justificativa do salário</span>
                    <textarea name={`justificativa_${f.chave}`} className="entrada-texto" rows={2} placeholder="Ex.: piso salarial da categoria, convenção coletiva 2026" value={c.justificativa} disabled={!editavel} onChange={(e) => mudar(f.chave, "justificativa", e.target.value)} /></label>
                  <dl className="em-conta">
                    <div><dt>Salário mensal</dt><dd className="num">{moeda(paraNumero(informado.salario))}</dd></div>
                    <div><dt>Encargos de mensalista ({pct(encargosPct)})</dt><dd className="num">{moeda(paraNumero(informado.encargos))}</dd></div>
                    <div><dt>Benefícios mensais</dt><dd className="num">{moeda(paraNumero(informado.beneficios))}</dd></div>
                    <div className="em-conta-total"><dt>Custo mensal de uma pessoa</dt><dd className="num">{moeda(paraNumero(informado.total))}</dd></div>
                    {diferenca != null && <div><dt>Diferença para o SINAPI {f.codigo} ({moeda(sinapi)})</dt><dd className={`num ${diferenca > 0 ? "vermelho" : "verde"}`}>{diferenca > 0 ? "+" : ""}{moeda(diferenca)}{sinapi ? ` (${diferenca > 0 ? "+" : ""}${br((diferenca / sinapi) * 100)}%)` : ""}</dd></div>}
                  </dl>
                  <p className="em-nota">13º salário (salário ÷ 12): {moeda(paraNumero(informado.decimoTerceiro))} por mês. Férias com um terço (salário ÷ 12 × 4/3): {moeda(paraNumero(informado.ferias))} por mês. Os dois já estão dentro dos encargos de mensalista e não são somados de novo.</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="em-rodape">
        <div className="em-totais">
          <div><span>Total da equipe, sem BDI</span><b className="num">{moeda(semBdi)}</b></div>
          <div><span>Com BDI da obra ({pct(bdiObraPct)})</span><b className="num">{moeda(comBdi)}</b></div>
        </div>
        {editavel && <button className="botao botao-primario" disabled={enviando}><Save />{enviando ? "Salvando…" : "Salvar equipe técnica"}</button>}
      </div>
      <p className="cartao-sub em-pe">
        {editavel ? "Para retirar uma função do orçamento, apague as pessoas e salve. " : ""}
        {noOrcamento > 0 ? "São os mesmos itens da tela Equipe técnica. " : ""}
        {editavel && <>Para horistas e conjuntos por porte da obra, <Link href={`/orcamentos/${id}/equipe`}>abra a tela Equipe técnica</Link>.</>}
      </p>
    </form>
  );
}
