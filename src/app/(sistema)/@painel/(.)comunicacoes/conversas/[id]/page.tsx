import LayoutComunicacoes from "@/app/(sistema)/comunicacoes/layout";
import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/comunicacoes/conversas/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Conversa"><LayoutComunicacoes><Ficha {...props} /></LayoutComunicacoes></PainelContextual>;
}
