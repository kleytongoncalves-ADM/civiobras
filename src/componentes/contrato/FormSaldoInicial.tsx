import { Save } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { acaoSaldoInicial } from "@/app/(sistema)/comecar/acoes";

/** O que já tinha sido medido e pago no contrato antes da entrada no sistema, numa data de corte. */
export function FormSaldoInicial({ contratoId, obraId, dataCorte, executadoPct, maximo }: {
  contratoId: string; obraId: string | null; dataCorte: string; executadoPct?: string | null; maximo: string;
}) {
  const id = (x: string) => `si-${x}-${contratoId}`;
  return (
    <FormAcao acao={acaoSaldoInicial.bind(null, contratoId, obraId)} className="grade-form" style={{ marginTop: 8 }}
      confirmar="Registrar o saldo inicial? O medido vira uma medição inicial aprovada e o pago, um pagamento anterior. Não dá para refazer depois.">
      <div className="campo c3"><label htmlFor={id("corte")}>Data de corte</label><input id={id("corte")} name="dataCorte" type="date" className="entrada-texto" required max={maximo} defaultValue={dataCorte} /></div>
      <div className="campo c3"><label htmlFor={id("med")}>Medido e aprovado (R$)</label><input id={id("med")} name="medidoValor" className="entrada-texto num" inputMode="decimal" placeholder="0,00" /></div>
      <div className="campo c3"><label htmlFor={id("pago")}>Pago (R$)</label><input id={id("pago")} name="pagoValor" className="entrada-texto num" inputMode="decimal" placeholder="0,00" /></div>
      <div className="campo c3"><label htmlFor={id("exec")}>Executado (%)</label><input id={id("exec")} name="executadoPct" className="entrada-texto num" inputMode="decimal" placeholder="Opcional"
        defaultValue={executadoPct ? executadoPct.replace(/\.?0+$/, "").replace(".", ",") : ""} /></div>
      <div className="campo c9"><label htmlFor={id("obs")}>Observação</label><input id={id("obs")} name="observacao" className="entrada-texto" placeholder="Ex.: conforme 6ª medição e extrato de pagamentos" /></div>
      <div className="c3" style={{ alignSelf: "end" }}><BotaoEnviar enviando="Registrando…"><Save /> Registrar saldo</BotaoEnviar></div>
    </FormAcao>
  );
}
