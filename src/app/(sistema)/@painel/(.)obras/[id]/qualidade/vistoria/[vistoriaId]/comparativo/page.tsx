import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/obras/[id]/qualidade/vistoria/[vistoriaId]/comparativo/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Comparativo da vistoria"><Ficha {...props} /></PainelContextual>;
}
