import { ROTULO_SITUACAO_VEICULO, type Veiculo } from "@/servicos/veiculos";

export function EtiquetaVeiculo({ situacao }: { situacao: Veiculo["situacao"] }) {
  const cor = situacao === "ativo" ? "et-verde" : situacao === "manutencao" ? "et-laranja" : "et-neutra";
  return <span className={`etiqueta ${cor}`}>{ROTULO_SITUACAO_VEICULO[situacao]}</span>;
}
