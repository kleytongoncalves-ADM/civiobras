import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/ordens-servico/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Ordem de serviço"><Ficha {...props} /></PainelContextual>;
}
