import Link from "@/componentes/Ligacao";
import { ArrowRight, Wallet } from "lucide-react";
import { moeda } from "@/lib/formato";
import { rotuloMedicao } from "@/servicos/medicoes";
import { ROTULO_SALDO_ABERTO, type SaldoAbertoDaObra } from "@/servicos/saldo-obra-concluida";

/** Etiqueta curta para listas: a obra terminou no canteiro e ainda tem valor a pagar. */
export function EtiquetaSaldoAberto({ saldo }: { saldo: SaldoAbertoDaObra }) {
  return <span className="etiqueta et-laranja saldo-aberto-etiqueta" title={`${moeda(saldo.total)} a pagar em medições aprovadas`}>{ROTULO_SALDO_ABERTO}</span>;
}

/** Faixa da ficha da obra: quanto falta, em qual medição e o que fazer agora. */
export function FaixaSaldoAberto({ saldo }: { saldo: SaldoAbertoDaObra }) {
  const varios = new Set(saldo.medicoes.map((m) => m.contratoId)).size > 1;
  return (
    <section className="saldo-aberto" aria-label={ROTULO_SALDO_ABERTO}>
      <div className="saldo-aberto-topo">
        <Wallet aria-hidden="true" />
        <div>
          <h2>{ROTULO_SALDO_ABERTO}</h2>
          <p><b className="num">{moeda(saldo.total)}</b> a pagar em {saldo.medicoes.length === 1 ? "1 medição aprovada" : `${saldo.medicoes.length} medições aprovadas`}. {saldo.proximo.texto}</p>
        </div>
        <Link href={saldo.proximo.href} className="botao botao-neutro botao-pequeno">{saldo.proximo.rotulo} <ArrowRight /></Link>
      </div>
      <ul>
        {saldo.medicoes.map((m) => (
          <li key={m.id}>
            <Link href={`/medicoes/${m.id}`}>{rotuloMedicao(m)}{varios ? ` · contrato ${m.contratoNumero}` : ""}</Link>
            <span className="num">líquido {moeda(m.liquido)} − pago {moeda(m.pago)} = <b>{moeda(m.saldo)}</b></span>
          </li>
        ))}
      </ul>
    </section>
  );
}
