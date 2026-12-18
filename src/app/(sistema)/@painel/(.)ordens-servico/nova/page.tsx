import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/ordens-servico/nova/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Nova OS"><Ficha {...props} /></PainelContextual>;
}
