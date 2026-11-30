import {
  Anchor, BrickWall, ClipboardList, Columns3, DoorOpen, Fan, Flame, Forklift, Grid3x3, Hammer, HardHat, House, Lamp, Layers,
  PaintRoller, Route, Shovel, Sparkles, TrafficCone, TrainTrack, Trees, Truck, Umbrella, WavesHorizontal, Zap, Droplets,
  type LucideIcon,
} from "lucide-react";

const ICONES: Record<string, LucideIcon> = {
  Anchor, BrickWall, ClipboardList, Columns3, DoorOpen, Fan, Flame, Forklift, Grid3x3, Hammer, HardHat, House, Lamp, Layers,
  PaintRoller, Route, Shovel, Sparkles, TrafficCone, TrainTrack, Trees, Truck, Umbrella, WavesHorizontal, Zap, Droplets,
};

/** Ilustração própria de cada assunto (public/icones/assuntos/<assunto>.webp), pelo nome do ícone gravado no banco. */
const ILUSTRACAO: Record<string, string> = {
  HardHat: "servicos-preliminares", Hammer: "demolicoes", Shovel: "movimento-terra", Anchor: "fundacoes", Columns3: "estrutura",
  BrickWall: "alvenaria", House: "cobertura", Umbrella: "impermeabilizacao", Layers: "revestimentos", Grid3x3: "pisos",
  DoorOpen: "esquadrias", PaintRoller: "pintura", Droplets: "hidrossanitarias", Zap: "eletricas", Flame: "incendio-gas",
  Fan: "climatizacao", WavesHorizontal: "drenagem", Route: "pavimentacao", Trees: "urbanizacao", TrafficCone: "sinalizacao",
  Lamp: "iluminacao-publica", TrainTrack: "obras-especiais", Truck: "transporte", Forklift: "equipamentos",
  Sparkles: "complementares", ClipboardList: "administracao",
};

/** Ícone do assunto pelo nome gravado no banco; usa a ilustração própria e, sem ela, o ícone de traço. */
export function IconeAssunto({ nome, className }: { nome: string; className?: string }) {
  const ilustracao = ILUSTRACAO[nome];
  if (ilustracao) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`icone-assunto ${className ?? ""}`} src={`/icones/assuntos/${ilustracao}.webp`} alt="" aria-hidden="true" width={128} height={128} loading="lazy" decoding="async" />;
  }
  const I = ICONES[nome] ?? Layers;
  return <I className={className} aria-hidden="true" />;
}

/**
 * Foto real que identifica o assunto ou o serviço; sem foto, o ícone ocupa o mesmo espaço.
 * Usa <img> simples: as fotos já são leves (WebP de até 640 px) e servidas de /public.
 */
export function FotoOuIcone({ src, icone, alt, className }: { src: string | null; icone: string; alt: string; className?: string }) {
  return (
    <span className={`foto-obra ${src ? "" : "foto-obra-icone"} ${className ?? ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt={alt} width={640} height={480} loading="lazy" decoding="async" /> : <IconeAssunto nome={icone} />}
    </span>
  );
}
