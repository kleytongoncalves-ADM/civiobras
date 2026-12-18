import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/comunicacoes/conversas/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Conversa"><Ficha {...props} /></PainelContextual>;
}
