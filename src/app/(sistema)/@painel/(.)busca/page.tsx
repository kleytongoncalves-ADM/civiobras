import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/busca/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Resultados da busca"><Ficha {...props} /></PainelContextual>;
}
