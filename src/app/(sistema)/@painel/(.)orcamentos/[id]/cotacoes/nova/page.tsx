import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/orcamentos/[id]/cotacoes/nova/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Nova cotação"><Ficha {...props} /></PainelContextual>;
}
