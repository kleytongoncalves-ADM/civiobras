import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/aditivos/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Aditivo"><Ficha {...props} /></PainelContextual>;
}
