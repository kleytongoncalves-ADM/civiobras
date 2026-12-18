import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/precos/composicoes/nova/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Nova composição"><Ficha {...props} /></PainelContextual>;
}
