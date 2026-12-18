import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/orcamentos/[id]/contratacao/[proposta]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Proposta"><Ficha {...props} /></PainelContextual>;
}
