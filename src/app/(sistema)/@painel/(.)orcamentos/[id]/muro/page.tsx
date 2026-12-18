import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/orcamentos/[id]/muro/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Muro"><Ficha {...props} /></PainelContextual>;
}
