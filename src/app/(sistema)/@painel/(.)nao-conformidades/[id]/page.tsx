import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/nao-conformidades/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Não conformidade"><Ficha {...props} /></PainelContextual>;
}
