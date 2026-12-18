import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/precos/composicoes/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Composição"><Ficha {...props} /></PainelContextual>;
}
