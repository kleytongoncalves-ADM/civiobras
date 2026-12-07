import { DefsPlanta, PlantaTecnica } from "@/app/(sistema)/estudos/[id]/PlantaTecnica";
import type { Vistoria } from "@/servicos/vistoria";

/** Pontos de pena do desenho para a largura de tela de referência (a planta ocupa até 950 px). */
const LARGURA_DE_REFERENCIA = 950;

type Planta = Pick<Vistoria, "id" | "planta" | "obra">;

export const proporcaoDaPlanta = (v: Pick<Vistoria, "planta">) =>
  v.planta.origem === "estudo" ? v.planta.caixa.largura / v.planta.caixa.altura : v.planta.largura / v.planta.altura;

/** O desenho da planta guardada na vistoria: a planta técnica do estudo ou a imagem do arquivo anexado. */
export function DesenhoDaPlanta({ vistoria: v }: { vistoria: Planta }) {
  if (v.planta.origem === "arquivo") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/obras/${v.obra.id}/qualidade/vistoria/${v.id}/planta`} alt={`Planta: ${v.planta.nome}`} />;
  }
  const c = v.planta.caixa, u = c.largura / LARGURA_DE_REFERENCIA;
  return (
    <svg viewBox={`${c.x} ${c.y} ${c.largura} ${c.altura}`} preserveAspectRatio="none" role="img" aria-label={`Planta: ${v.planta.nome}`}>
      <defs><DefsPlanta u={u} prefixo="vis" /></defs>
      <PlantaTecnica geo={v.planta.geometria} u={u} camadas={{ cotas: false, ambientes: true, esquadrias: false, acabamentos: false }} reforma={false} prefixo="vis" />
    </svg>
  );
}
