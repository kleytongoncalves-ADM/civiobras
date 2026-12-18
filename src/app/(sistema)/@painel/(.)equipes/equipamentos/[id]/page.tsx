import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/equipes/equipamentos/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Equipamento"><Ficha {...props} /></PainelContextual>;
}
