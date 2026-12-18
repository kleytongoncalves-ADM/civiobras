import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/cotacoes/[id]/lancar/[conviteId]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Lançar proposta recebida"><Ficha {...props} /></PainelContextual>;
}
