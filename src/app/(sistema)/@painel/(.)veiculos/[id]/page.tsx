import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/veiculos/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Veículo"><Ficha {...props} /></PainelContextual>;
}
