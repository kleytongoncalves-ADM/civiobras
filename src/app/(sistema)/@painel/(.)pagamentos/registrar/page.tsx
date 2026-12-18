import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/pagamentos/registrar/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Registrar pagamento"><Ficha {...props} /></PainelContextual>;
}
