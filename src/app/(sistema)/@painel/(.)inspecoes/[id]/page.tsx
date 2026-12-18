import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/inspecoes/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Inspeção"><Ficha {...props} /></PainelContextual>;
}
