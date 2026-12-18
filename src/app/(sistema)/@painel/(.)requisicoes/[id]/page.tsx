import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/requisicoes/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Requisição"><Ficha {...props} /></PainelContextual>;
}
