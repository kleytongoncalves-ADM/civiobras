import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/imoveis/[id]/editar/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Editar dados"><Ficha {...props} /></PainelContextual>;
}
