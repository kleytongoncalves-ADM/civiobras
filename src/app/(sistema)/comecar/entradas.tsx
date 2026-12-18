import { Building2, Calculator, FileSignature, HardHat } from "lucide-react";
import { pode } from "../../../servicos/permissoes";

/** O atalho do topo e o endereço antigo usam as mesmas permissões no servidor. */
export function entradasPermitidas(ator: Parameters<typeof pode>[0]) {
  return [
    { href: "/obras/nova", icone: Building2, titulo: "Nova obra", texto: "Obra que ainda vai começar. Orçamento, contratação e cronograma vêm em seguida, no ritmo da equipe.", pode: pode(ator, "obra.criar") },
    { href: "/comecar/em-andamento", icone: HardHat, titulo: "Obra em andamento", texto: "Obra que já está sendo executada. Registre a data de corte, os contratos e o que já foi medido e pago, sem refazer orçamento nem contratação.", pode: pode(ator, "obra.criar") || pode(ator, "obra.mudar_situacao") },
    { href: "/orcamentos/novo", icone: Calculator, titulo: "Novo orçamento", texto: "Orçar sem obra cadastrada: estudo, estimativa ou planilha para licitação. A obra pode ser ligada depois.", pode: pode(ator, "orcamento.editar") },
    { href: "/contratos/novo?forma=existente", icone: FileSignature, titulo: "Contrato existente", texto: "Acompanhar contratos já assinados, com ou sem obra: saldo, aditivos, vigência e pagamentos.", pode: pode(ator, "contrato.editar") },
  ].filter((e) => e.pode);
}
