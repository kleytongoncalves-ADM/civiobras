import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/contratos/[id]/itens/[itemId]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Item"><Ficha {...props} /></PainelContextual>;
}
