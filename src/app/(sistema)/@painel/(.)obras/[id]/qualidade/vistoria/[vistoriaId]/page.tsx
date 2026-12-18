import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/obras/[id]/qualidade/vistoria/[vistoriaId]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Vistoria"><Ficha {...props} /></PainelContextual>;
}
