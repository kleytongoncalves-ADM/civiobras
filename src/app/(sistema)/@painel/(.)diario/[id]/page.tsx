import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/diario/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Registro do diário"><Ficha {...props} /></PainelContextual>;
}
