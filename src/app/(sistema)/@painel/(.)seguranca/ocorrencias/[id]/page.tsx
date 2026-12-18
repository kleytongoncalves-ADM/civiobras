import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/seguranca/ocorrencias/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Ocorrência"><Ficha {...props} /></PainelContextual>;
}
