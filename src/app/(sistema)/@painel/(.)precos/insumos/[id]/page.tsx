import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/precos/insumos/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Insumo"><Ficha {...props} /></PainelContextual>;
}
