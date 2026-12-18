import { PainelContextual } from "@/componentes/PainelContextual";
import Ficha from "@/app/(sistema)/veiculos/novo/page";

export default function Detalhe(props: React.ComponentProps<typeof Ficha>) {
  return <PainelContextual titulo="Novo veículo"><Ficha {...props} /></PainelContextual>;
}
