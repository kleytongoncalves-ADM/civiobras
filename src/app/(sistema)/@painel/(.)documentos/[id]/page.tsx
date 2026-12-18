import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/documentos/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Documento"><Ficha {...props} /></PainelContextual>;
}
