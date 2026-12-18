import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/orcamentos/[id]/equipe/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Equipe"><Ficha {...props} /></PainelContextual>;
}
