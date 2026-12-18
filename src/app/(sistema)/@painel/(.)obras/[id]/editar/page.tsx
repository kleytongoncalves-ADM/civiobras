import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/obras/[id]/editar/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Editar dados"><Ficha {...props} /></PainelContextual>;
}
