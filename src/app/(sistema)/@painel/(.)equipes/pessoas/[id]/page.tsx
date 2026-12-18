import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/equipes/pessoas/[id]/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Pessoa"><Ficha {...props} /></PainelContextual>;
}
