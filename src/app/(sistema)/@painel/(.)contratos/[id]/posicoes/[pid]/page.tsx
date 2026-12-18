import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/contratos/[id]/posicoes/[pid]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Posição na data de corte"><Ficha {...props} /></PainelContextual>;
}
