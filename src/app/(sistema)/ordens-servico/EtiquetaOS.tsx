import { ROTULO_SITUACAO_OS, type SituacaoOS } from "@/servicos/ordens-servico";

const COR: Record<SituacaoOS, string> = { aberta: "et-azul", em_andamento: "et-laranja", concluida: "et-verde", cancelada: "et-neutra" };

export function EtiquetaOS({ situacao }: { situacao: SituacaoOS }) {
  return <span className={`etiqueta ${COR[situacao]}`}>{ROTULO_SITUACAO_OS[situacao]}</span>;
}
