import { IMAGEM_ITEM } from "./tipos-obra";

const foto = (nome: string) => `/fotos/obra/p/${nome}.webp`;
const fotoNova = (nome: string) => `/fotos/modo-construcao/${nome}.webp`;

export const fotoDaCategoria = fotoNova;

/** Imagens ilustrativas das escolhas do assistente, inclusive dos tipos em preparação. */
export const FOTO_TIPO_OBRA: Readonly<Record<string, string>> = {
  casa: fotoNova("casa"), predio: fotoNova("edificacoes"), comercial: foto("faixa-obra"), galpao: foto("estrutura-metalica"),
  "reforma-geral": fotoNova("reformas"), "reforma-banheiro": foto("loucas"), "reforma-cozinha": foto("bancada"),
  "manutencao-predial": foto("pintura"), fachada: foto("textura"), cobertura: foto("telha-ceramica"),
  acessibilidade: foto("rampa-acessivel"), demolicao: foto("demolicao"), "recuperacao-estrutural": foto("armacao"),
  pavimentacao: fotoNova("vias"), "manutencao-viaria": foto("tapa-buraco"), calcadas: foto("calcada"),
  "drenagem-viaria": foto("boca-de-lobo"), "geometria-viaria": foto("meio-fio"), ciclovia: foto("sinalizacao"),
  "redes-via": fotoNova("saneamento"), iluminacao: foto("poste"), sinalizacao: foto("placa"), paradas: foto("mobiliario"),
  praca: fotoNova("urbanizacao"), parque: foto("paisagismo"), estacionamento: fotoNova("garagem"),
  lazer: foto("piscina"), "area-externa": foto("deck"), "drenagem-lote": foto("caixa-passagem"),
  agua: foto("tubo-pvc"), esgoto: foto("rede-esgoto"), reservatorio: foto("reservatorio"),
  "preparo-terreno": foto("escavacao"), contencao: fotoNova("terraplenagem"), taludes: foto("aterro"),
  ponte: fotoNova("especiais"), passarela: foto("ponte"),
};

/** Foto de cada ferramenta do catálogo: o material ou o serviço que ela orça, nunca a figura de outro item. */
export const FOTO_FERRAMENTA: Readonly<Record<string, string>> = {
  parede: foto("tijolo-ceramico"), muro: foto("tijolo-ceramico"), cerca: foto("cerca"), guia: foto("meio-fio"),
  porta: foto("porta"), janela: foto("janela"), portao: foto("portao"), pintura: foto("pintura"),
  revestimento: foto("azulejo"), impermeabilizacao: foto("impermeabilizacao"), piso: foto("piso-ceramico"),
  laje: foto("concreto"), telhado: foto("telha-ceramica"), piscina: foto("piscina"), deck: foto("deck"),
  calcada: foto("calcada-concreto"), canteiro: foto("paisagismo"), escavacao: foto("escavacao"), aterro: foto("aterro"),
  base: foto("base-brita"), tubo: foto("drenagem"), caixa: foto("caixa-passagem"), forro: foto("forro"),
  escada: foto("escada"), rampa: foto("rampa-acessivel"), pilar: foto("forma"), viga: foto("viga"),
  baldrame: foto("baldrame"), estaca: foto("estaca"), sapata: foto("sapata-corrida"),
  platibanda: foto("platibanda"), guardacorpo: foto("corrimao"), quadro: foto("quadro"),
  bacia: foto("bacia"), lavatorio: foto("lavatorio"),
  "conj-sala": fotoNova("sala"), "conj-quarto": fotoNova("quarto"), "conj-cozinha": foto("bancada"),
  "conj-banheiro": foto("loucas"), "conj-servico": fotoNova("lavanderia"), "conj-garagem": fotoNova("garagem"),
  "conj-varanda": fotoNova("varanda"), "conj-piscina": foto("piscina"),
  redeAgua: foto("tubo-pvc"), redeEsgoto: foto("rede-esgoto"), pvEsgoto: foto("pv-esgoto"),
  faixaPintada: foto("sinalizacao"), tacha: foto("tacha"),
  reservatorio: foto("reservatorio"), bomba: foto("bomba"), tabuleiro: foto("ponte"), passarela: foto("estrutura-metalica"),
  pilarPonte: foto("pilar-ponte"), reparoConcreto: foto("armacao"), fissura: foto("reboco"),
  ...IMAGEM_ITEM,
};

/**
 * Foto da variante escolhida, quando ela muda o que se vê (o material do muro, a telha, o tipo de calçada).
 * Chave: "item:propriedade:valor". A variante sem foto própria usa a foto do item.
 */
export const FOTO_VARIANTE: Readonly<Record<string, string>> = {
  "parede:material:bloco": foto("tijolo-ceramico"), "parede:material:drywall": foto("drywall"),
  "muro:material:ceramico": foto("tijolo-ceramico"), "muro:material:tijolo": foto("tijolo-macico"),
  "muro:material:concreto": foto("bloco-concreto"), "muro:material:estrutural": foto("bloco-concreto"),
  "muro:material:estruturalCeramico": foto("tijolo-ceramico"), "muro:material:premoldado": foto("muro-premoldado"),
  "muro:material:gabiao": foto("pedra"),
  "calcada:material:cimento": foto("calcada-concreto"), "calcada:material:intertravado": foto("bloquete"),
  "conj-calcada:material:intertravado": foto("bloquete"),
  "telhado:telha:ceramica": foto("telha-ceramica"), "telhado:telha:colonial": foto("telha-ceramica"),
  "telhado:telha:fibrocimento": foto("telha-fibrocimento"), "telhado:telha:metalica": foto("telha-metalica"),
  "telhado:telha:termoacustica": foto("telha-metalica"),
  "lavatorio:material:louca": foto("lavatorio"), "lavatorio:material:inox": foto("lavatorio-inox"),
  "forro:material:drywall": foto("drywall"),
};

/** Foto do item com as propriedades escolhidas: a da variante, quando houver, senão a do item. */
export function fotoDoItem(itemId: string, props?: Record<string, string | number | boolean | undefined> | null): string | undefined {
  if (props) for (const [chave, valor] of Object.entries(props)) {
    const f = FOTO_VARIANTE[`${itemId}:${chave}:${valor}`];
    if (f) return f;
  }
  return FOTO_FERRAMENTA[itemId];
}
