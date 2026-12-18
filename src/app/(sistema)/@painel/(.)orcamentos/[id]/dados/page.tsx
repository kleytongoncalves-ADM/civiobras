import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/orcamentos/[id]/dados/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Dados do orçamento"><Ficha {...props} /></PainelContextual>;
}
